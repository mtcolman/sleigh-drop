# check-phone.ps1 - screenshots dist/sleigh-drop.html at phone sizes, with phone touch input.
# It uses Edge's mobile mode (touch events, phone pixel ratio, an iPhone user agent).
# This is a layout check only: it is not a real iPhone or Android browser.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$root = Split-Path -Parent $PSScriptRoot
$page = "file:///" + ((Join-Path $root "dist\sleigh-drop.html") -replace '\\', '/')
$ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
$sizes = @(
    @{ name = "phone-portrait";  w = 390; h = 844; hash = "" },      # iPhone 14, held upright
    @{ name = "phone-landscape"; w = 844; h = 390; hash = "" },      # the same phone, sideways
    @{ name = "phone-landscape-play"; w = 844; h = 390; hash = "#boss" },
    @{ name = "phone-landscape-over"; w = 844; h = 390; hash = "#over-boss" }
)
foreach ($s in $sizes) {
    $prof = Join-Path $env:TEMP ("sleigh-ph-" + [guid]::NewGuid().ToString("N"))
    $shot = Join-Path $root ("tests\shot-" + $s.name + ".png")
    $args = @("--headless=new", "--disable-gpu", "--user-data-dir=$prof", "--virtual-time-budget=4000",
              "--window-size=$($s.w),$($s.h)", "--force-device-scale-factor=2", "--touch-events=enabled",
              # Report a touch screen with no mouse, so the phone-only CSS (hover: none, pointer: coarse) applies.
              "--blink-settings=primaryPointerType=2,primaryHoverType=1,availablePointerTypes=2,availableHoverTypes=1",
              "--user-agent=$ua", "--screenshot=$shot", ($page + $s.hash))
    $p = Start-Process -FilePath $edge -ArgumentList ($args | ForEach-Object { '"' + $_ + '"' }) -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit(45000)) { & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null; "TIMEOUT $($s.name)" }
    Remove-Item -Recurse -Force $prof -ErrorAction SilentlyContinue
    "Screenshot: tests\shot-$($s.name).png  ($($s.w) x $($s.h))"
}
