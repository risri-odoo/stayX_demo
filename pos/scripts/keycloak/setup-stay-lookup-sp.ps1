<#
.SYNOPSIS
  Creates the read-only service principal the POS uses to look up guests in HAIP
  (HAIP_STAY_LOOKUP=haip; AUDIT.md §15) on the LOCAL development Keycloak and HAIP, and
  writes its settings to ..\secrets\stayx-pos-sp.env. Windows PowerShell 5.1.
  Never changes HAIP's files: it runs HAIP's own compiled integration:link script
  inside the haip-api container.

.DESCRIPTION
  Safe to run again: the client and mappers are updated, the HAIP link is reused, and the
  existing client secret is kept (the file is rewritten with the same values).
    1. Keycloak client stayx-pos (realm haip): confidential, service account only, with an
       audience mapper (haip-api) and a hardcoded property_ids claim as a JSON array
       (a String claim gives a plain string that HAIP ignores, INTEGRATION_DESIGN.md N12).
    2. HAIP: links the client's service-account user to property role integration_stayx-pos
       with reservations.read and folios.read only (integration:link, --profile custom).
    3. Writes HAIP_STAY_LOOKUP, HAIP_STAFF_API_URL, HAIP_SP_TOKEN_URL, HAIP_SP_CLIENT_ID and
       HAIP_SP_CLIENT_SECRET to ..\secrets\stayx-pos-sp.env (outside both repos). The secret
       is never printed.

  The Keycloak admin password comes from $env:KC_ADMIN_PASSWORD or else from
  ..\secrets\keycloak-local.env (KC_ADMIN_PASSWORD=...), and is never printed.
  The kcadm helpers are the same as in setup-pos-login.ps1.

  Run against the local Keycloak 24 and HAIP 467b6d7 on 2026-12-28 (AUDIT.md §18): it updated
  the client and mappers set up by hand in Phase 1 (§15) without duplicating them, kept the
  secret, reused the HAIP link, and the room 101 live check passed with the file it wrote.

.EXAMPLE
  .\scripts\keycloak\setup-stay-lookup-sp.ps1
#>
[CmdletBinding()]
param(
  [string]$Container = 'haip-keycloak',
  [string]$ApiContainer = 'haip-api',
  [string]$Realm = 'haip',
  [string]$AdminUser = 'admin',
  [string]$ClientId = 'stayx-pos',
  [string[]]$PropertyIds = @('a0000001-0000-4000-a000-000000000001'),
  [string]$StaffApiUrl = 'http://localhost:3001/api/v1',
  [string]$TokenUrl = 'http://localhost:8080/realms/haip/protocol/openid-connect/token',
  # Other service accounts (e.g. the StayX guest app's stayx-guest) reuse this script with their
  # own permissions, settings file and name. Defaults are the POS stay lookup's.
  [string]$Permissions = 'reservations.read,folios.read',
  [string]$OutFile,
  [string]$DisplayName = 'StayX POS stay lookup (read-only service principal)'
)

$ErrorActionPreference = 'Stop'
$Kcadm = '/opt/keycloak/bin/kcadm.sh'
$SecretsDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\secrets'))
$SecretsFile = Join-Path $SecretsDir 'keycloak-local.env'
if (-not $OutFile) { $OutFile = Join-Path $SecretsDir 'stayx-pos-sp.env' }
# Least privilege for the stay lookup (decided 2026-11-23, AUDIT.md item 24): no guests.read.

function Import-LocalSecrets {
  if (-not (Test-Path $SecretsFile)) { return }
  foreach ($line in Get-Content $SecretsFile) {
    if ($line -match '^\s*([A-Z_]+)\s*=(.*)$' -and [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($Matches[1]))) {
      [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
  }
}
Import-LocalSecrets

function Get-RequiredSecret([string]$Name) {
  $value = [Environment]::GetEnvironmentVariable($Name)
  if ([string]::IsNullOrEmpty($value)) { throw "Set `$env:$Name or put it in $SecretsFile (it is never printed)." }
  return $value
}

# Runs kcadm in the container. Errors show only the command name, never its arguments.
function Invoke-Kcadm {
  param([string[]]$KcArgs, [string]$Json)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($Json) {
      $local = Join-Path $env:TEMP ("stayx-kcadm-" + [guid]::NewGuid().ToString('N') + '.json')
      $remote = '/tmp/' + (Split-Path $local -Leaf)
      [IO.File]::WriteAllText($local, $Json, (New-Object System.Text.UTF8Encoding($false)))
      docker cp $local "$($Container):$remote" 2>&1 | Out-Null
      $fileArgs = @($KcArgs | ForEach-Object { if ($_ -eq '-') { $remote } else { $_ } })
      $all = docker exec $Container $Kcadm @fileArgs 2>&1
      $code = $LASTEXITCODE
      docker exec $Container rm -f $remote 2>&1 | Out-Null
      Remove-Item $local -ErrorAction SilentlyContinue
    } else {
      $all = docker exec $Container $Kcadm @KcArgs 2>&1
      $code = $LASTEXITCODE
    }
  } finally {
    $ErrorActionPreference = $previous
  }
  $stdout = @($all | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } | ForEach-Object { "$_" })
  $stderr = @($all | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] } | ForEach-Object { "$_" })
  if ($code -ne 0) { throw "kcadm $($KcArgs[0]) $($KcArgs[1]) failed (exit $code): $($stderr -join ' ')" }
  return ($stdout -join "`n").Trim()
}

function Get-ClientUuid([string]$Id) {
  $uuid = Invoke-Kcadm @('get', 'clients', '-r', $Realm, '-q', "clientId=$Id", '--fields', 'id', '--format', 'csv', '--noquotes')
  if ($uuid) { return $uuid.Split("`n")[0].Trim() } else { return $null }
}

# Finds existing mappers by what they do (type plus the key setting given in $MatchKey), not by
# name, so a client set up by hand under other names is updated rather than duplicated. The first
# match is updated; any further matches are deleted.
function Set-Mapper([string]$ClientUuid, [hashtable]$Mapper, [string]$MatchKey) {
  # Windows PowerShell's ConvertFrom-Json returns a JSON array as ONE object; enumerate it.
  $existing = @(Invoke-Kcadm @('get', "clients/$ClientUuid/protocol-mappers/models", '-r', $Realm) | ConvertFrom-Json | ForEach-Object { $_ })
  $found = @($existing | Where-Object {
    $_.protocolMapper -eq $Mapper.protocolMapper -and $_.config.$MatchKey -eq $Mapper.config[$MatchKey]
  })
  if ($found.Count -gt 0) {
    $Mapper.id = $found[0].id
    Invoke-Kcadm @('update', "clients/$ClientUuid/protocol-mappers/models/$($found[0].id)", '-r', $Realm, '-f', '-') ($Mapper | ConvertTo-Json -Depth 6 -Compress) | Out-Null
    Write-Host "  updated mapper $($Mapper.name)"
    foreach ($extra in ($found | Select-Object -Skip 1)) {
      Invoke-Kcadm @('delete', "clients/$ClientUuid/protocol-mappers/models/$($extra.id)", '-r', $Realm) | Out-Null
      Write-Host "  removed duplicate mapper $($extra.name)"
    }
  } else {
    Invoke-Kcadm @('create', "clients/$ClientUuid/protocol-mappers/models", '-r', $Realm, '-f', '-') ($Mapper | ConvertTo-Json -Depth 6 -Compress) | Out-Null
    Write-Host "  created mapper $($Mapper.name)"
  }
}

# --- 0. Preconditions -------------------------------------------------------------
$adminPassword = Get-RequiredSecret 'KC_ADMIN_PASSWORD'
foreach ($c in @($Container, $ApiContainer)) {
  if ((docker inspect -f '{{.State.Running}}' $c 2>$null) -ne 'true') { throw "Container $c is not running." }
}
if (-not (Test-Path $SecretsDir)) { throw "No secrets folder at $SecretsDir (it must sit next to the pos and haip folders)." }

Write-Host "1. Signing in to Keycloak as $AdminUser (master realm)"
Invoke-Kcadm @('config', 'credentials', '--server', 'http://localhost:8080', '--realm', 'master', '--user', $AdminUser, '--password', $adminPassword) | Out-Null

# --- 2. The client ----------------------------------------------------------------
Write-Host "2. Client $ClientId (confidential, service account only)"
$spec = @{
  clientId = $ClientId; name = $DisplayName; enabled = $true; protocol = 'openid-connect'
  publicClient = $false; clientAuthenticatorType = 'client-secret'; serviceAccountsEnabled = $true
  standardFlowEnabled = $false; implicitFlowEnabled = $false; directAccessGrantsEnabled = $false
} | ConvertTo-Json -Compress
$uuid = Get-ClientUuid $ClientId
if ($uuid) {
  Invoke-Kcadm @('update', "clients/$uuid", '-r', $Realm, '-f', '-') $spec | Out-Null
  Write-Host "  updated (secret kept)"
} else {
  Invoke-Kcadm @('create', 'clients', '-r', $Realm, '-f', '-') $spec | Out-Null
  $uuid = Get-ClientUuid $ClientId
  Write-Host "  created"
}
Set-Mapper $uuid @{
  name = 'haip-api-audience'; protocol = 'openid-connect'; protocolMapper = 'oidc-audience-mapper'
  config = @{ 'included.client.audience' = 'haip-api'; 'access.token.claim' = 'true'; 'id.token.claim' = 'false' }
} -MatchKey 'included.client.audience'
Set-Mapper $uuid @{
  name = 'property-ids'; protocol = 'openid-connect'; protocolMapper = 'oidc-hardcoded-claim-mapper'
  config = @{
    'claim.name' = 'property_ids'; 'claim.value' = (ConvertTo-Json -InputObject @($PropertyIds) -Compress); 'jsonType.label' = 'JSON'
    'access.token.claim' = 'true'; 'id.token.claim' = 'false'; 'userinfo.token.claim' = 'false'
  }
} -MatchKey 'claim.name'

$sub = (Invoke-Kcadm @('get', "clients/$uuid/service-account-user", '-r', $Realm, '--fields', 'id') | ConvertFrom-Json).id
if (-not $sub) { throw "No service-account user for $ClientId." }
Write-Host "  service-account user (keycloak_sub): $sub"

# --- 3. HAIP: link the service account (HAIP's own integration:link, compiled) ----
Write-Host "3. HAIP principal: role integration_$ClientId with $Permissions"
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  $out = docker exec $ApiContainer node packages/database/dist/link-integration-principal.js `
    --property-id ($PropertyIds -join ',') --keycloak-sub $sub --label $ClientId --profile custom --permissions $Permissions 2>&1
  $code = $LASTEXITCODE
} finally { $ErrorActionPreference = $previous }
$out | ForEach-Object { "  $_" } | Write-Host
if ($code -ne 0) { throw "integration:link failed (exit $code)." }

# --- 4. Settings file (secret never printed) ---------------------------------------
Write-Host "4. Writing $OutFile"
$secret = (Invoke-Kcadm @('get', "clients/$uuid/client-secret", '-r', $Realm) | ConvertFrom-Json).value
if (-not $secret) { throw "Keycloak returned no client secret for $ClientId." }
$lines = @(
  'HAIP_STAY_LOOKUP=haip',
  "HAIP_STAFF_API_URL=$StaffApiUrl",
  "HAIP_SP_TOKEN_URL=$TokenUrl",
  "HAIP_SP_CLIENT_ID=$ClientId",
  "HAIP_SP_CLIENT_SECRET=$secret"
)
[IO.File]::WriteAllText([IO.Path]::GetFullPath($OutFile), (($lines -join "`r`n") + "`r`n"), (New-Object System.Text.ASCIIEncoding))
$secret = $null

# Check the client can get a token, without showing it.
$token = Invoke-RestMethod -Method Post -Uri $TokenUrl -ContentType 'application/x-www-form-urlencoded' `
  -Body @{ grant_type = 'client_credentials'; client_id = $ClientId; client_secret = ((Get-Content $OutFile | Select-String '^HAIP_SP_CLIENT_SECRET=(.*)$').Matches[0].Groups[1].Value) }
if (-not $token.access_token) { throw 'The new client could not get a token.' }
Write-Host "  token check: OK ($($token.expires_in) s)"

Write-Host ''
Write-Host "Done. Settings in $OutFile (the secret is not shown)."
