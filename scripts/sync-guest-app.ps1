<#
.SYNOPSIS
  Syncs the StayX guest app with HAIP's in-house stays and writes the room QR/PIN sheet.
  Windows PowerShell 5.1 or later. Safe to run again; run it before a demo so new check-ins
  get a QR code and PIN, and guest sessions last at least 48 hours from now.

.DESCRIPTION
  Runs guest-app/apps/api/src/scripts/syncFromHaip.ts in the stayx-guest-api container:
  the StayX hotel is HAIP's property, rooms and stays come from HAIP (real reservation and
  folio ids), one QR code per room and one PIN per stay.
  Writes, outside git:
    secrets\demo-qr-pins.html   print this: one card per room (QR code, PIN, guest)
    secrets\demo-qr-pins.json   the raw QR tokens and PINs, so a re-run keeps them
  Use -NewCodes to replace every QR code and PIN.
#>
[CmdletBinding()]
param([switch]$NewCodes)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$Secrets = Join-Path $Root 'secrets'
$StateFile = Join-Path $Secrets 'demo-qr-pins.json'
$SheetFile = Join-Path $Secrets 'demo-qr-pins.html'

if ((docker inspect -f '{{.State.Running}}' stayx-guest-api 2>$null) -ne 'true') {
  throw 'stayx-guest-api is not running. Run .\scripts\setup-all.ps1 first.'
}

$state = if ((Test-Path $StateFile) -and -not $NewCodes) { [IO.File]::ReadAllText($StateFile) } else { '{}' }
$inFile = Join-Path $env:TEMP ('stayx-sync-' + [guid]::NewGuid().ToString('N') + '.json')
[IO.File]::WriteAllText($inFile, $state, (New-Object System.Text.UTF8Encoding($false)))
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  # cmd's < keeps the JSON byte-exact on stdin; stdout is read as UTF-8 text.
  $psi = New-Object Diagnostics.ProcessStartInfo 'cmd.exe', "/c docker exec -i stayx-guest-api node apps/api/dist/scripts/syncFromHaip.js < `"$inFile`""
  $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
  $p = [Diagnostics.Process]::Start($psi)
  $stdout = $p.StandardOutput.ReadToEnd(); $stderr = $p.StandardError.ReadToEnd(); $p.WaitForExit()
  $code = $p.ExitCode
} finally {
  $ErrorActionPreference = $previous
  Remove-Item $inFile -ErrorAction SilentlyContinue
}
if ($code -ne 0) { throw "HAIP sync failed (exit $code): $($stderr.Trim())" }

$result = $stdout | ConvertFrom-Json
$rooms = @($result.rooms | ForEach-Object { $_ })
$newState = @{ rooms = @{}; pins = @{} }
foreach ($r in $rooms) {
  $newState.rooms[[string]$r.roomNumber] = @{ qrToken = $r.qrToken; reservationId = $r.reservationId }
  $newState.pins[[string]$r.reservationId] = [string]$r.pin
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($StateFile, ($newState | ConvertTo-Json -Depth 5), $utf8)
[IO.File]::WriteAllText($SheetFile, $result.sheetHtml, $utf8)
foreach ($f in @($StateFile, $SheetFile)) { icacls $f /inheritance:r /grant:r "$($env:USERNAME):(M)" | Out-Null }

Write-Host "  hotel $($result.hotel.name) = HAIP property $($result.hotel.propertyId) ($($result.hotel.currency))"
foreach ($r in $rooms) { Write-Host "  room $($r.roomNumber): $($r.guestName), session until $($r.sessionExpiresAt)" }
if ($result.closedStays -gt 0) { Write-Host "  closed $($result.closedStays) stay(s) no longer in-house in HAIP" }
Write-Host "  QR/PIN sheet: $SheetFile (not in git; PINs are not shown here)"
