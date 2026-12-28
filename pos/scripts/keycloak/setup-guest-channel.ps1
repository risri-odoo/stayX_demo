<#
.SYNOPSIS
  Keycloak service account for the StayX guest app to place guest orders in the POS
  (the guest channel, POST /guest-channel/orders). Windows PowerShell 5.1. Safe to run again.

.DESCRIPTION
  Realm haip:
    1. Client role pos_guest_channel on stayx-pos-api (a machine role: never opens the kitchen
       socket, allowed only on /guest-channel routes).
    2. Client stayx-guest-channel: confidential, service account only, with an audience mapper
       (stayx-pos-api) and a fixed property_ids claim (the hotels it may order for).
    3. Its service-account user gets pos_guest_channel.
    4. Writes POS_CLIENT_ID and POS_CLIENT_SECRET to ..\secrets\stayx-guest-channel.env.
  The secret is kept on re-runs and never printed. The Keycloak admin password comes from
  $env:KC_ADMIN_PASSWORD or ..\secrets\keycloak-local.env.
#>
[CmdletBinding()]
param(
  [string]$Container = 'stayx-keycloak',
  [string]$Realm = 'haip',
  [string]$AdminUser = 'admin',
  [string]$ClientId = 'stayx-guest-channel',
  [string[]]$PropertyIds = @('a0000001-0000-4000-a000-000000000001'),
  [string]$TokenUrl = 'http://localhost:8080/realms/haip/protocol/openid-connect/token',
  [string]$OutFile
)

$ErrorActionPreference = 'Stop'
$Kcadm = '/opt/keycloak/bin/kcadm.sh'
$SecretsDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\secrets'))
$SecretsFile = Join-Path $SecretsDir 'keycloak-local.env'
if (-not $OutFile) { $OutFile = Join-Path $SecretsDir 'stayx-guest-channel.env' }
$Role = 'pos_guest_channel'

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
if ((docker inspect -f '{{.State.Running}}' $Container 2>$null) -ne 'true') { throw "Container $Container is not running." }

Write-Host "1. Signing in to Keycloak as $AdminUser (master realm)"
Invoke-Kcadm @('config', 'credentials', '--server', 'http://localhost:8080', '--realm', 'master', '--user', $AdminUser, '--password', $adminPassword) | Out-Null

# --- 1. The role ---------------------------------------------------------------------
Write-Host "2. Role $Role on stayx-pos-api"
$apiUuid = Get-ClientUuid 'stayx-pos-api'
if (-not $apiUuid) { throw 'Client stayx-pos-api not found: run setup-pos-login.ps1 first.' }
$roleNames = @(Invoke-Kcadm @('get', "clients/$apiUuid/roles", '-r', $Realm) | ConvertFrom-Json | ForEach-Object { $_ } | ForEach-Object { $_.name })
if ($roleNames -notcontains $Role) {
  Invoke-Kcadm @('create', "clients/$apiUuid/roles", '-r', $Realm, '-s', "name=$Role", '-s', 'description=StayX guest app placing guest orders (machine to machine)') | Out-Null
  Write-Host '  created'
} else { Write-Host '  exists' }

# --- 2. The client -------------------------------------------------------------------
Write-Host "3. Client $ClientId (confidential, service account only)"
$spec = @{
  clientId = $ClientId; name = 'StayX guest app to POS guest channel (service principal)'; enabled = $true; protocol = 'openid-connect'
  publicClient = $false; clientAuthenticatorType = 'client-secret'; serviceAccountsEnabled = $true
  standardFlowEnabled = $false; implicitFlowEnabled = $false; directAccessGrantsEnabled = $false
} | ConvertTo-Json -Compress
$uuid = Get-ClientUuid $ClientId
if ($uuid) {
  Invoke-Kcadm @('update', "clients/$uuid", '-r', $Realm, '-f', '-') $spec | Out-Null
  Write-Host '  updated (secret kept)'
} else {
  Invoke-Kcadm @('create', 'clients', '-r', $Realm, '-f', '-') $spec | Out-Null
  $uuid = Get-ClientUuid $ClientId
  Write-Host '  created'
}
Set-Mapper $uuid @{
  name = 'stayx-pos-api audience'; protocol = 'openid-connect'; protocolMapper = 'oidc-audience-mapper'
  config = @{ 'included.client.audience' = 'stayx-pos-api'; 'access.token.claim' = 'true'; 'id.token.claim' = 'false' }
} -MatchKey 'included.client.audience'
Set-Mapper $uuid @{
  name = 'property-ids'; protocol = 'openid-connect'; protocolMapper = 'oidc-hardcoded-claim-mapper'
  config = @{
    'claim.name' = 'property_ids'; 'claim.value' = (ConvertTo-Json -InputObject @($PropertyIds) -Compress); 'jsonType.label' = 'JSON'
    'access.token.claim' = 'true'; 'id.token.claim' = 'false'; 'userinfo.token.claim' = 'false'
  }
} -MatchKey 'claim.name'

# --- 3. Role for the service-account user --------------------------------------------
Write-Host "4. Service account gets $Role"
Invoke-Kcadm @('add-roles', '-r', $Realm, '--uusername', "service-account-$ClientId", '--cclientid', 'stayx-pos-api', '--rolename', $Role) | Out-Null

# --- 4. Settings file ------------------------------------------------------------------
Write-Host "5. Writing $OutFile"
$secret = (Invoke-Kcadm @('get', "clients/$uuid/client-secret", '-r', $Realm) | ConvertFrom-Json).value
if (-not $secret) { throw "Keycloak returned no client secret for $ClientId." }
[IO.File]::WriteAllText($OutFile, ((@("POS_CLIENT_ID=$ClientId", "POS_CLIENT_SECRET=$secret") -join "`r`n") + "`r`n"), (New-Object System.Text.ASCIIEncoding))
icacls $OutFile /inheritance:r /grant:r "$($env:USERNAME):(M)" | Out-Null

# Token check: the role and hotel are in it (the token itself is never shown).
$token = Invoke-RestMethod -Method Post -Uri $TokenUrl -ContentType 'application/x-www-form-urlencoded' `
  -Body @{ grant_type = 'client_credentials'; client_id = $ClientId; client_secret = $secret }
$secret = $null
$payload = $token.access_token.Split('.')[1].Replace('-', '+').Replace('_', '/')
$payload += '=' * ((4 - $payload.Length % 4) % 4)
$claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json
$roles = @($claims.resource_access.'stayx-pos-api'.roles)
if ($roles -notcontains $Role) { throw "The token has no $Role role (roles: $($roles -join ', '))." }
Write-Host "  token check: OK (aud $($claims.aud -join ','), roles $($roles -join ','), property_ids $($claims.property_ids -join ','))"
Write-Host ''
Write-Host "Done. Settings in $OutFile (the secret is not shown)."
