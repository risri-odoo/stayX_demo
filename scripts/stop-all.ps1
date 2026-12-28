<#
.SYNOPSIS
  Stops the StayX demo stack. Data (HAIP, Keycloak, POS) is kept unless -Reset is given.

.PARAMETER Reset
  Removes the containers AND all their data (HAIP and POS databases, Keycloak with the POS
  logins and service account). Asks for confirmation unless -Force is also given. The next
  .\scripts\setup-all.ps1 builds everything again from scratch.

.EXAMPLE
  .\scripts\stop-all.ps1
.EXAMPLE
  .\scripts\stop-all.ps1 -Reset
#>
[CmdletBinding()]
param(
  [switch]$Reset,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Secrets = Join-Path $Root 'secrets'
$KcEnv = Join-Path $Secrets 'keycloak-local.env'
$Compose = @('compose', '--project-directory', $Root, '-f', (Join-Path $Root 'docker-compose.yml'))
# Compose checks the whole file, including the Keycloak password variable, even to stop.
if (Test-Path $KcEnv) { $Compose += @('--env-file', $KcEnv) } elseif (-not $env:KC_ADMIN_PASSWORD) { $env:KC_ADMIN_PASSWORD = 'unused-for-stop' }

# Shows a native command's output (docker compose writes progress to stderr, which Windows
# PowerShell 5.1 would turn into errors when output is redirected) and returns its exit code.
function Invoke-Docker([string[]]$Arguments, [switch]$Quiet) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($Quiet) { & docker @Arguments 2>&1 | Out-Null } else { & docker @Arguments 2>&1 | ForEach-Object { Write-Host "$_" } }
    return $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
}

Invoke-Docker @('rm', '-f', 'stayx-pos-seed-api') -Quiet | Out-Null

if ($Reset) {
  if (-not $Force) {
    $answer = Read-Host 'This deletes all demo data (HAIP, Keycloak, POS). Type yes to continue'
    if ($answer -ne 'yes') { Write-Host 'Nothing changed.'; return }
  }
  $code = Invoke-Docker ($Compose + @('down', '-v', '--remove-orphans'))
  if ($code -ne 0) { throw "docker compose down failed (exit $code)." }
  # These describe the deleted Keycloak and HAIP data; setup-all.ps1 recreates them.
  # keycloak-local.env is kept (its passwords are reused on the fresh Keycloak).
  foreach ($f in 'stayx-pos-sp.env', 'haip-key-demo.env', 'keycloak-pos-login-state.json') {
    Remove-Item (Join-Path $Secrets $f) -ErrorAction SilentlyContinue
  }
  Write-Host 'Stack and data removed. Run .\scripts\setup-all.ps1 to start again.'
} else {
  $code = Invoke-Docker ($Compose + @('stop'))
  if ($code -ne 0) { throw "docker compose stop failed (exit $code)." }
  Write-Host 'Stopped (data kept). Start again with .\scripts\setup-all.ps1'
}
