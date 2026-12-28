<#
.SYNOPSIS
  Switches the demo hotel between INR and USD in the StayX guest app and the POS/KMS.
  Windows PowerShell 5.1 or later.

.DESCRIPTION
  - Refuses while the hotel has an open dining order (guest app or POS) or a POS outbox
    charge that is not posted or resolved. Finish or cancel them first.
  - StayX: hotel currency and symbol, menu prices, portion and add-on deltas.
  - POS: hotel currency and active menu prices (from the INR/USD prices that
    scripts\sync-menu.ps1 loads from menu\demo-menu.json).
  - HAIP is not changed: its property and folios stay in USD. In INR mode the POS posts the
    USD amount (converted at the menu file's fxInrPerUsd, or -FxInrPerUsd) and puts the INR
    total in the folio charge description.
  Restarts the POS API so it picks up the new currency at once.

.EXAMPLE
  .\scripts\switch-currency.ps1 -Currency INR
  .\scripts\switch-currency.ps1 -Currency USD
  .\scripts\switch-currency.ps1 -Currency INR -Check     # only list what is open
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidateSet('INR', 'USD')][string]$Currency,
  [string]$PropertyId = 'a0000001-0000-4000-a000-000000000001',
  [double]$FxInrPerUsd = 0,
  [switch]$Check
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
$FolioCurrency = 'USD'   # HAIP's demo property currency; not changed by this script.

foreach ($c in @('stayx-pos-api', 'stayx-guest-api')) {
  if ((docker inspect -f '{{.State.Running}}' $c 2>$null) -ne 'true') { throw "$c is not running. Run .\scripts\setup-all.ps1 first." }
}
if ($FxInrPerUsd -le 0) {
  $menu = [IO.File]::ReadAllText((Join-Path $Root 'menu\demo-menu.json')) | ConvertFrom-Json
  $FxInrPerUsd = [double]$menu.fxInrPerUsd
}
$fx = $FxInrPerUsd.ToString([Globalization.CultureInfo]::InvariantCulture)

function Invoke-Container([string[]]$Arguments, [string]$What) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $out = & docker @Arguments 2>&1
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
  $lines = @($out | ForEach-Object { "$_" })
  $json = $lines | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1
  $errors = ($lines | Where-Object { -not $_.TrimStart().StartsWith('{') }) -join ' '
  return [pscustomobject]@{ Code = $code; Json = $(if ($json) { $json | ConvertFrom-Json } else { $null }); Error = $errors.Trim(); What = $What }
}

$posBase = @('exec', 'stayx-pos-api', 'node', 'scripts/switch-currency.mjs', '--property', $PropertyId, '--currency', $Currency, '--folio-currency', $FolioCurrency, '--fx', $fx)
$guestBase = @('exec', 'stayx-guest-api', 'node', 'apps/api/dist/scripts/switchCurrency.js', '--currency', $Currency, '--fx', $fx)

# 1. Both sides must have nothing open.
$posCheck = Invoke-Container ($posBase + '--check') 'POS check'
$guestCheck = Invoke-Container ($guestBase + '--check') 'guest app check'
foreach ($r in @($posCheck, $guestCheck)) { if ($r.Code -ne 0 -or -not $r.Json) { throw "$($r.What) failed: $($r.Error)" } }
$openOrders = @($posCheck.Json.open.orders) + @($guestCheck.Json.open)
$openOutbox = @($posCheck.Json.open.outbox)
Write-Host "  now: POS $($posCheck.Json.currency), guest app $($guestCheck.Json.currency); HAIP folios stay $FolioCurrency"
if ($openOrders.Count -gt 0 -or $openOutbox.Count -gt 0) {
  if ($openOrders.Count -gt 0) { Write-Host "  open orders: $($openOrders -join ', ')" }
  if ($openOutbox.Count -gt 0) { Write-Host "  outbox charges not posted or resolved: $($openOutbox -join ', ')" }
  if ($Check) { return }
  throw 'Not switched: deliver or cancel the open orders, and let the outbox post or resolve them (POS Outbox/Errors), then run this again.'
}
if ($Check) { Write-Host '  nothing open; the switch can run'; return }

# 2. POS first; if the guest app then fails, the POS is switched back.
$previousPos = [string]$posCheck.Json.currency
$pos = Invoke-Container $posBase 'POS switch'
if ($pos.Code -ne 0) { throw "POS switch failed: $($pos.Error)" }
$guest = Invoke-Container $guestBase 'guest app switch'
if ($guest.Code -ne 0) {
  $back = @('exec', 'stayx-pos-api', 'node', 'scripts/switch-currency.mjs', '--property', $PropertyId, '--currency', $previousPos, '--folio-currency', $FolioCurrency, '--fx', $fx)
  $undo = Invoke-Container $back 'POS switch back'
  throw "Guest app switch failed: $($guest.Error). POS switched back to $previousPos (exit $($undo.Code))."
}

# 3. The POS API caches hotel settings for 30 s: restart it so the new currency applies at once.
docker restart stayx-pos-api | Out-Null
$ready = $false
for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
  Start-Sleep -Seconds 2
  try { $ready = ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 'http://localhost:4000/api/v1/health').StatusCode -eq 200) } catch { $ready = $false }
}
if (-not $ready) { throw 'The POS API did not come back within 120 s; check: docker logs stayx-pos-api' }

Write-Host "  POS: $($pos.Json.from) -> $($pos.Json.currency), $($pos.Json.menuItems) menu items; folio charges in $($pos.Json.folio)"
Write-Host "  guest app: $($guest.Json.from) -> $($guest.Json.currency), $($guest.Json.menuItems) menu items"
if ($Currency -ne $FolioCurrency) {
  Write-Host "  HAIP folios stay $FolioCurrency; charges are converted at $fx INR/USD and keep the INR total in the description."
}
Write-Host '  Guests and staff: reload the guest app and the POS/KMS screens to see the new prices.'
