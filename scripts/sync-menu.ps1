<#
.SYNOPSIS
  Loads the shared demo menu (menu\demo-menu.json) into the POS and the StayX guest app.
  Windows PowerShell 5.1 or later. Safe to run again; run it after editing the menu file.

.DESCRIPTION
  Both sides match items by code, so the guest app, the POS and the kitchen show the same
  items. Every item gets an INR and a USD price (a missing one is converted with the file's
  fxInrPerUsd); the active price follows each hotel's currency (scripts\switch-currency.ps1).
    POS:   pos/scripts/menu-sync.mjs in stayx-pos-api (POS items not in the file are listed)
    StayX: guest-app/apps/api/src/scripts/syncMenu.ts in stayx-guest-api (StayX items not in
           the file are made unavailable)
#>
[CmdletBinding()]
param(
  [string]$PropertyId = 'a0000001-0000-4000-a000-000000000001',
  [string]$MenuFile
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
if (-not $MenuFile) { $MenuFile = Join-Path $Root 'menu\demo-menu.json' }
if (-not (Test-Path $MenuFile)) { throw "Menu file not found: $MenuFile" }
foreach ($c in @('stayx-pos-api', 'stayx-guest-api')) {
  if ((docker inspect -f '{{.State.Running}}' $c 2>$null) -ne 'true') { throw "$c is not running. Run .\scripts\setup-all.ps1 first." }
}

function Invoke-WithStdin([string]$Command, [string]$InFile, [string]$What) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    # cmd's < keeps the JSON byte-exact on stdin.
    $psi = New-Object Diagnostics.ProcessStartInfo 'cmd.exe', "/c $Command < `"$InFile`""
    $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $p = [Diagnostics.Process]::Start($psi)
    $stdout = $p.StandardOutput.ReadToEnd(); $stderr = $p.StandardError.ReadToEnd(); $p.WaitForExit()
  } finally { $ErrorActionPreference = $previous }
  if ($p.ExitCode -ne 0) { throw "$What failed (exit $($p.ExitCode)): $($stderr.Trim())" }
  return ($stdout.Trim() -split "`n")[-1] | ConvertFrom-Json
}

$menuPath = (Resolve-Path $MenuFile).Path
$pos = Invoke-WithStdin "docker exec -i stayx-pos-api node scripts/menu-sync.mjs --property $PropertyId" $menuPath 'POS menu sync'
Write-Host "  POS ($($pos.currency)): $(@($pos.created).Count) added, $(@($pos.updated).Count) updated"
if (@($pos.notInFile).Count -gt 0) { Write-Host "  POS items not in the menu file (left as they are): $(@($pos.notInFile) -join ', ')" }

$guest = Invoke-WithStdin 'docker exec -i stayx-guest-api node apps/api/dist/scripts/syncMenu.js' $menuPath 'StayX menu sync'
Write-Host "  StayX ($($guest.currency)): $(@($guest.created).Count) added, $(@($guest.updated).Count) updated"
if (@($guest.madeUnavailable).Count -gt 0) { Write-Host "  StayX items not in the menu file (made unavailable): $(@($guest.madeUnavailable) -join ', ')" }
if ($pos.currency -ne $guest.currency) {
  Write-Warning "The POS uses $($pos.currency) but StayX uses $($guest.currency). Run .\scripts\switch-currency.ps1 to line them up."
}
