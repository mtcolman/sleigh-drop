# Runs tests/smoke.html in headless Edge and prints the result lines.
# Also saves screenshots of the game to tests/*.png.
# Exit code: 0 = all checks passed, 1 = a check failed or the output could not be read.
# Edge's own exit codes (such as 21) are ignored, because they do not say if the game works.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$root = Split-Path -Parent $PSScriptRoot
$index = "file:///" + ((Join-Path $root "index.html") -replace '\\', '/')

# A fresh profile folder for each run, so two sessions running the test at once do not clash.
$profile = Join-Path $env:TEMP ("sleigh-edge-" + [guid]::NewGuid().ToString("N"))
$common = @("--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--user-data-dir=$profile", "--virtual-time-budget=4000")

function Get-PageUrl($name) { "file:///" + ((Join-Path $PSScriptRoot $name) -replace '\\', '/') }

# Runs Edge once and stops it after $limit seconds, so one stuck Edge window cannot hang
# the whole run. Returns Edge's standard output (used for --dump-dom).
function Invoke-Edge([string[]]$edgeArgs, [int]$limit = 45) {
    $out = Join-Path $env:TEMP ("sleigh-out-" + [guid]::NewGuid().ToString("N") + ".txt")
    $quoted = $edgeArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }
    $p = Start-Process -FilePath $edge -ArgumentList $quoted -RedirectStandardOutput $out `
        -RedirectStandardError "$out.err" -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit($limit * 1000)) {
        Write-Output "TIMEOUT: Edge took over $limit s and was stopped: $($edgeArgs[-1])"
        & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null
    }
    $text = if (Test-Path $out) { Get-Content $out -Raw } else { "" }
    Remove-Item $out, "$out.err" -ErrorAction SilentlyContinue
    $text
}

function Save-Shot($fileName, $url) {
    $path = Join-Path $PSScriptRoot $fileName
    $result = Invoke-Edge ($common + @("--window-size=960,540", "--screenshot=$path", $url))
    if ($result -match 'TIMEOUT') { $result.Trim() }
    "Screenshot: $path"
}

$passed = $false
$dom = Invoke-Edge ($common + @("--dump-dom", (Get-PageUrl "smoke.html"))) | Out-String
if ($dom -match '(?s)<pre id="out">(.*?)</pre>') {
    $text = [System.Net.WebUtility]::HtmlDecode($Matches[1])
    $text
    $passed = $text -match 'RESULT: all checks passed'
} else {
    "Could not read the test output."
}

# Boss fight checks drive the game's frames themselves (a manual 60 fps clock), so they run
# minutes of game time in a few real seconds and give the same result every run.
$fightDom = Invoke-Edge ($common + @("--dump-dom", (Get-PageUrl "boss-fight.html"))) 60 | Out-String
if ($fightDom -match '(?s)<pre id="out">(.*?)</pre>') {
    $fightText = [System.Net.WebUtility]::HtmlDecode($Matches[1])
    "", "--- Boss fight checks (tests/boss-fight.html) ---", $fightText
    if ($fightText -notmatch 'RESULT: all checks passed') { $passed = $false }
} else {
    "Could not read the boss fight test output."
    $passed = $false
}

# Music checks: a fake audio clock records what audio.js books (headless Edge has no real sound).
$audioDom = Invoke-Edge ($common + @("--dump-dom", (Get-PageUrl "audio.html"))) 45 | Out-String
if ($audioDom -match '(?s)<pre id="out">(.*?)</pre>') {
    $audioText = [System.Net.WebUtility]::HtmlDecode($Matches[1])
    "", "--- Music checks (tests/audio.html) ---", $audioText
    if ($audioText -notmatch 'RESULT: all checks passed') { $passed = $false }
} else {
    "Could not read the music test output."
    $passed = $false
}

Save-Shot "shot.png" $index                          # title screen
Save-Shot "shot-play.png" ($index + "#play")         # a round in play
Save-Shot "shot-aim.png" ($index + "#play-aim")      # aiming sight on (SleighGame.givePower)
Save-Shot "shot-orbs.png" (Get-PageUrl "orbs.html")  # all 4 orbs, big and at game size
Save-Shot "shot-orb-play.png" ($index + "#orb-aim")  # an aim orb in play (SleighGame.spawnOrb)
Save-Shot "shot-houses.png" (Get-PageUrl "houses.html") # Santa at 2x, and the 3 delivery looks
Save-Shot "shot-over.png" ($index + "#over")          # game-over screen with sample numbers
Save-Shot "shot-double.png" ($index + "#play-double") # Double points on (power-up bar row)
Save-Shot "shot-homing.png" ($index + "#play-homing") # Homing gifts on (power-up bar row)
Save-Shot "shot-ground.png" (Get-PageUrl "ground.html") # all 5 snow scenes
Save-Shot "shot-storm.png" ($index + "#storm-left")   # snowstorm on, wind blowing left
Save-Shot "shot-golden.png" ($index + "#golden")      # a round where the next house is golden
Save-Shot "shot-boss.png" (Get-PageUrl "boss.html")   # the Grumbler in all 4 moods, coal, health bar
Save-Shot "shot-boss-play.png" ($index + "#boss")     # the boss intro in play (SleighGame.startBoss)
Save-Shot "shot-combo.png" ($index + "#hud-combo")    # HUD with an x3 combo: badge apart from the score
Save-Shot "shot-over-boss.png" ($index + "#over-boss") # game over after losing to the Grumbler

Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
if ($passed) { exit 0 } else { exit 1 }
