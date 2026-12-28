<#
.SYNOPSIS
  One command for the whole StayX demo: HAIP (with Keycloak and the login-on API), the POS API,
  the POS and kitchen screens, and everything they need to talk to each other.
  Windows PowerShell 5.1 or later. Safe to run again.

.DESCRIPTION
  1. Secrets (secrets\keycloak-local.env): a random Keycloak admin password, and the password
     for the four POS test users. Asked once at a prompt, unless given with -TestUserPassword
     or $env:POS_TEST_USER_PASSWORD (for unattended runs). Once saved, the file wins.
  2. Builds and starts the stack (docker-compose.yml) and waits for it.
  3. POS logins in Keycloak: pos\scripts\keycloak\setup-pos-login.ps1 -AllowPropertyIdsAttribute
  4. Stay-lookup service account: pos\scripts\keycloak\setup-stay-lookup-sp.ps1
  5. The demo hotel's HAIP folio key (secrets\haip-key-demo.env), only if there isn't a working one.
  6. Restarts the POS API so it reads the files from steps 4 and 5.
  7. The demo menu, through a temporary POS API with login off (it never leaves Docker).
  8. Guest app HAIP service account (stayx-guest).
  9. Guest channel: Keycloak client for guest app orders into the POS, and the status webhook secret.
  10. Guest app sync with HAIP and the QR/PIN sheet (scripts\sync-guest-app.ps1).
  11. Shared menu, INR and USD prices, into the POS and the guest app (scripts\sync-menu.ps1).
  The demo hotel itself is registered by the stack's pos-init job.
  Passwords and keys are never printed.

.PARAMETER TestUserPassword
  Password for the four POS test users, for unattended runs (otherwise you are asked). Only
  used when secrets\keycloak-local.env doesn't have one yet.

.EXAMPLE
  .\scripts\setup-all.ps1
.EXAMPLE
  $env:POS_TEST_USER_PASSWORD = '...'; .\scripts\setup-all.ps1    # unattended
#>
[CmdletBinding()]
param(
  [string]$TestUserPassword,
  [string]$PropertyId = 'a0000001-0000-4000-a000-000000000001',
  # Address phones use to reach the guest app. Default: this PC's Wi-Fi/LAN address on port 8088.
  # Give a tunnel address here (e.g. https://name.trycloudflare.com) to reach it from anywhere.
  [string]$GuestPublicUrl
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Secrets = Join-Path $Root 'secrets'
$KcEnv = Join-Path $Secrets 'keycloak-local.env'
$KeyEnv = Join-Path $Secrets 'haip-key-demo.env'
$GuestEnv = Join-Path $Secrets 'stayx-guest.env'
$Compose = @('compose', '--project-directory', $Root, '-f', (Join-Path $Root 'docker-compose.yml'), '--env-file', $KcEnv)

function Write-Step([string]$Text) { Write-Host ''; Write-Host "== $Text" -ForegroundColor Cyan }

# Runs a native command and shows its output; fails only on a non-zero exit code.
# docker compose writes its progress to stderr. Windows PowerShell 5.1 turns stderr into errors
# when output is redirected (e.g. piped to a log), which would stop the script on the first
# progress line, so stderr lines are shown as plain text instead.
function Invoke-Native([string]$Exe, [string[]]$Arguments, [string]$What) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host "$_" }
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
  if ($code -ne 0) { throw "$What failed (exit $code)." }
}

# Runs a native command whose failure is expected and harmless (e.g. removing a container that
# doesn't exist). Windows PowerShell 5.1 would otherwise turn its stderr into a terminating error.
function Invoke-Quiet([string]$Exe, [string[]]$Arguments) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Exe @Arguments 2>&1 | Out-Null; return $LASTEXITCODE } finally { $ErrorActionPreference = $previous }
}

function Wait-Http([string]$Url, [int]$Seconds, [string]$What) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
      if ($r.StatusCode -eq 200) { Write-Host "  $What is up"; return }
    } catch { }
    Start-Sleep -Seconds 3
  }
  throw "$What did not answer at $Url within $Seconds s. See: docker compose logs (in $Root)."
}

function New-RandomPassword {
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  # Letters and digits only, so it is safe in env files and shells.
  return (([Convert]::ToBase64String($bytes)) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
}

function Read-EnvFile([string]$Path) {
  $values = @{}
  if (Test-Path $Path) {
    foreach ($line in Get-Content $Path) { if ($line -match '^\s*([A-Z_0-9]+)\s*=(.*)$') { $values[$Matches[1]] = $Matches[2] } }
  }
  return $values
}

# Only the current Windows user can read the file.
function Protect-File([string]$Path) {
  icacls $Path /inheritance:r /grant:r "$($env:USERNAME):(M)" | Out-Null
}

# Sets keys in an env file, keeping every other line (and its values) as it is.
function Set-EnvValues([string]$Path, [hashtable]$NewValues) {
  # (PowerShell names ignore case: the merged table must not be called $newValues.)
  $merged = Read-EnvFile $Path
  foreach ($k in $NewValues.Keys) { $merged[$k] = $NewValues[$k] }
  Write-SecretFile $Path @($merged.Keys | Sort-Object | ForEach-Object { "$_=$($merged[$_])" })
}

# This PC's IPv4 address on the network with the default route (Wi-Fi or Ethernet).
function Get-LanAddress {
  $cfg = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
    Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|VirtualBox|VMware' } |
    Select-Object -First 1
  if ($cfg) { return ($cfg.IPv4Address | Select-Object -First 1).IPAddress }
  return $null
}

function Write-SecretFile([string]$Path, [string[]]$Lines) {
  [IO.File]::WriteAllText($Path, (($Lines -join "`r`n") + "`r`n"), (New-Object System.Text.ASCIIEncoding))
  Protect-File $Path
}

# --- 0. Preconditions --------------------------------------------------------------------
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop and wait for "Engine running".' }
if (-not (Test-Path $Secrets)) { New-Item -ItemType Directory -Path $Secrets | Out-Null }

# --- 1. Secrets ----------------------------------------------------------------------------
Write-Step '1. Secrets'
$kc = Read-EnvFile $KcEnv
if (-not $kc['KC_ADMIN_PASSWORD'] -or -not $kc['POS_TEST_USER_PASSWORD']) {
  $admin = if ($kc['KC_ADMIN_PASSWORD']) { $kc['KC_ADMIN_PASSWORD'] } else { New-RandomPassword }
  $users = if ($kc['POS_TEST_USER_PASSWORD']) { $kc['POS_TEST_USER_PASSWORD'] } elseif ($TestUserPassword) { $TestUserPassword } else { $env:POS_TEST_USER_PASSWORD }
  if (-not $users) {
    $secure = Read-Host 'Choose a password for the 4 POS test users (you will type it to sign in)' -AsSecureString
    $users = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
    if (-not $users) { throw 'The test-user password cannot be empty.' }
  }
  Write-SecretFile $KcEnv @("KC_ADMIN_PASSWORD=$admin", "POS_TEST_USER_PASSWORD=$users")
  $admin = $null; $users = $null
  Write-Host "  written $KcEnv (Keycloak admin password generated; not shown)"
} else {
  Write-Host "  using $KcEnv"
}

# Guest app (StayX): its own secrets, and the address printed in the room QR codes.
$guest = Read-EnvFile $GuestEnv
if (-not $GuestPublicUrl) {
  $lan = Get-LanAddress
  $GuestPublicUrl = if ($lan) { "http://$($lan):8088" } else { 'http://localhost:8088' }
}
$GuestPublicUrl = $GuestPublicUrl.TrimEnd('/')
$origins = @('http://localhost:8088', $GuestPublicUrl) | Select-Object -Unique
Set-EnvValues $GuestEnv @{
  SESSION_SECRET       = $(if ($guest['SESSION_SECRET']) { $guest['SESSION_SECRET'] } else { New-RandomPassword })
  QR_TOKEN_PEPPER      = $(if ($guest['QR_TOKEN_PEPPER']) { $guest['QR_TOKEN_PEPPER'] } else { New-RandomPassword })
  PUBLIC_GUEST_APP_URL = $GuestPublicUrl
  GUEST_APP_ORIGIN     = ($origins -join ',')
  API_PUBLIC_URL       = $GuestPublicUrl
}
Write-Host "  guest app address: $GuestPublicUrl (secrets kept in $GuestEnv)"

# --- 2. The stack --------------------------------------------------------------------------
Write-Step '2. Building and starting the stack (the first run takes several minutes)'
Invoke-Native 'docker' ($Compose + @('up', '-d', '--build')) 'docker compose up'
Wait-Http 'http://localhost:8080/realms/haip' 300 'Keycloak'
Wait-Http 'http://localhost:3000/api/v1/health' 180 'HAIP API (3000, login off)'
Wait-Http 'http://localhost:3001/api/v1/health' 180 'HAIP API (3001, login on)'
Wait-Http 'http://localhost:8088/api/v1/health' 180 'StayX guest app (8088)'

# --- 3 and 4. Keycloak: POS logins and the stay-lookup service account ---------------------
Write-Step '3. POS logins in Keycloak'
& (Join-Path $Root 'pos\scripts\keycloak\setup-pos-login.ps1') -Container 'stayx-keycloak' -AllowPropertyIdsAttribute -PropertyA $PropertyId

Write-Step '4. Stay-lookup service account'
& (Join-Path $Root 'pos\scripts\keycloak\setup-stay-lookup-sp.ps1') -Container 'stayx-keycloak' -ApiContainer 'stayx-haip-api' -PropertyIds @($PropertyId)

# --- 5. The demo hotel's HAIP folio key -----------------------------------------------------
Write-Step '5. Demo hotel HAIP key'
$credentialsUrl = "http://localhost:3000/api/v1/admin/connect/credentials?propertyId=$PropertyId"
$existing = Read-EnvFile $KeyEnv
$keep = $false
if ($existing['HAIP_KEY_DEMO'] -and $existing['HAIP_KEY_DEMO_CREDENTIAL_ID']) {
  $list = @(Invoke-RestMethod -Uri $credentialsUrl -Method Get | ForEach-Object { $_ })
  $keep = [bool]($list | Where-Object { $_.id -eq $existing['HAIP_KEY_DEMO_CREDENTIAL_ID'] -and -not $_.revoked })
}
if ($keep) {
  Write-Host "  keeping the existing key ($KeyEnv)"
} else {
  $created = Invoke-RestMethod -Uri $credentialsUrl -Method Post -ContentType 'application/json' -Body '{"name":"StayX POS demo"}'
  if (-not $created.key) { throw 'HAIP did not return a key.' }
  Write-SecretFile $KeyEnv @("HAIP_KEY_DEMO=$($created.key)", "HAIP_KEY_DEMO_CREDENTIAL_ID=$($created.id)")
  $created = $null
  Write-Host "  created a new key; saved to $KeyEnv (not shown)"
}

# --- 6. POS API with the new settings ------------------------------------------------------
Write-Step '6. Restarting the POS API with the stay lookup and the key'
Invoke-Native 'docker' ($Compose + @('up', '-d', '--no-deps', '--force-recreate', 'pos-api')) 'restarting pos-api'
Wait-Http 'http://localhost:4000/api/v1/health/ready' 120 'POS API (4000)'

# --- 7. Demo menu ---------------------------------------------------------------------------
Write-Step '7. Demo menu'
$seedName = 'stayx-pos-seed-api'
Invoke-Quiet 'docker' @('rm', '-f', $seedName) | Out-Null
Invoke-Native 'docker' ($Compose + @('run', '-d', '--rm', '--no-deps', '--name', $seedName,
    '-e', 'POS_AUTH_ENABLED=false', '-e', 'HAIP_BRIDGE_ENABLED=false', 'pos-api')) 'starting the temporary API'
try {
  $ready = $false
  for ($i = 0; $i -lt 40 -and -not $ready; $i++) {
    Start-Sleep -Seconds 2
    $ready = ((Invoke-Quiet 'docker' @('exec', $seedName, 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:4000/api/v1/health')) -eq 0)
  }
  if (-not $ready) { throw 'The temporary API did not start.' }
  Invoke-Native 'docker' @('exec', $seedName, 'node', 'scripts/seed-demo.mjs') 'loading the demo menu'
} finally {
  Invoke-Quiet 'docker' @('stop', $seedName) | Out-Null
}

# --- 8. Guest app: HAIP service account ---------------------------------------------------
Write-Step '8. Guest app HAIP service account (stayx-guest)'
$GuestSpEnv = Join-Path $Secrets 'stayx-guest-haip-sp.env'
& (Join-Path $Root 'pos\scripts\keycloak\setup-stay-lookup-sp.ps1') -Container stayx-keycloak -ApiContainer stayx-haip-api `
  -ClientId 'stayx-guest' -PropertyIds @($PropertyId) -Permissions 'reservations.read,folios.read,ops.manage' `
  -OutFile $GuestSpEnv -DisplayName 'StayX guest app (HAIP service principal)'
# ops.read and housekeeping.read (read service requests and their linked housekeeping tasks
# back, read-only) are not in HAIP's integration:link allowlist, so they are added to the role
# through HAIP's own admin API. integration:link resets the role, hence every run.
$rolesUrl = "http://localhost:3000/api/v1/admin/roles?propertyId=$PropertyId"
$role = @(Invoke-RestMethod -Uri $rolesUrl | ForEach-Object { $_ }) | Where-Object { $_.key -eq 'integration_stayx-guest' } | Select-Object -First 1
if (-not $role) { throw 'HAIP role integration_stayx-guest not found after integration:link.' }
$perms = @(@($role.permissions | ForEach-Object { $_ }) + 'ops.read' + 'housekeeping.read' | Select-Object -Unique)
Invoke-RestMethod -Method Put -Uri "http://localhost:3000/api/v1/admin/roles/$($role.id)/permissions?propertyId=$PropertyId" `
  -ContentType 'application/json' -Body (@{ permissionKeys = $perms } | ConvertTo-Json -Compress) | Out-Null
Write-Host "  role integration_stayx-guest: $($perms -join ', ')"
$sp = Read-EnvFile $GuestSpEnv
Set-EnvValues $GuestEnv @{ HAIP_CLIENT_ID = $sp['HAIP_SP_CLIENT_ID']; HAIP_CLIENT_SECRET = $sp['HAIP_SP_CLIENT_SECRET'] }
$sp = $null

# --- 9. Guest app to POS: the guest channel ---------------------------------------------------
Write-Step '9. Guest channel: guest app orders into the POS, status back to the guest app'
& (Join-Path $Root 'pos\scripts\keycloak\setup-guest-channel.ps1') -Container stayx-keycloak -PropertyIds @($PropertyId)
$GuestChannelEnv = Join-Path $Secrets 'guest-channel.env'
$gc = Read-EnvFile $GuestChannelEnv
if (-not $gc['GUEST_CHANNEL_WEBHOOK_SECRET']) {
  Set-EnvValues $GuestChannelEnv @{ GUEST_CHANNEL_WEBHOOK_SECRET = (New-RandomPassword) }
  Write-Host "  status webhook secret generated in $GuestChannelEnv (not shown)"
}
$gc = $null
Invoke-Native 'docker' ($Compose + @('up', '-d', '--no-deps', '--force-recreate', 'pos-api', 'guest-api')) 'restarting pos-api and guest-api'
Wait-Http 'http://localhost:4000/api/v1/health/ready' 120 'POS API (4000)'
Wait-Http 'http://localhost:8088/api/v1/health' 120 'StayX guest app (8088)'

# --- 10. Guest app: hotel, rooms and stays from HAIP; QR/PIN sheet -----------------------------
Write-Step '10. Guest app: sync with HAIP and write the QR/PIN sheet'
& (Join-Path $PSScriptRoot 'sync-guest-app.ps1')

Write-Step '11. Shared menu (menu\demo-menu.json) into the POS and the guest app'
& (Join-Path $PSScriptRoot 'sync-menu.ps1')

# --- Done ------------------------------------------------------------------------------------
Write-Step 'Ready'
Write-Host @"
  POS screen:       http://localhost:5180   sign in as pos-staff-1 (or pos-manager-1)
  Kitchen display:  http://localhost:5181   sign in as kitchen-t1 (kitchen-t2 = another hotel)
  HAIP dashboard:   http://localhost:3000   (folios: /folios/<id>)
  Guest app:        $GuestPublicUrl   (phones on the same Wi-Fi; QR/PIN sheet in secrets\)
  Test-user password: POS_TEST_USER_PASSWORD in $KcEnv
  Try room 101 (David P.). Stop everything with .\scripts\stop-all.ps1
"@
