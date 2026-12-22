# check-single.ps1 - tests dist/sleigh-drop.html on its own, the way someone you share it with
# would get it. It copies the file alone into an empty temp folder (so it cannot load any of
# the source files by accident), then in headless Edge it checks:
#   - the page logs no script errors and no Content Security Policy blocks,
#   - all 4 parts of the game load (XmasFX, XmasScene, SleighGame, the HUD wiring),
#   - both fonts come from the file itself,
#   - a round starts, and screenshots the title and a boss fight.
# Exit code: 0 = all checks passed, 1 = a check failed.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "dist\sleigh-drop.html"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$fails = 0
function Write-Check($good, $msg) {
    if ($good) { "PASS $msg" } else { "FAIL $msg"; $script:fails++ }
}

$alone = Join-Path $env:TEMP ("sleigh-alone-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory $alone | Out-Null
Copy-Item $src $alone
$html = [IO.File]::ReadAllText((Join-Path $alone "sleigh-drop.html"), $utf8)

# Static checks on the file itself.
Write-Check ($html -notmatch '<script[^>]+src=') "no external script files"
Write-Check ($html -notmatch '<link[^>]+stylesheet') "no external stylesheets"
Write-Check ($html -notmatch 'https?://') "no web addresses anywhere in the file"
$cspText = if ($html -match 'http-equiv="Content-Security-Policy" content="([^"]*)"') { $Matches[1] } else { "" }
Write-Check ($cspText -ne "") "has a Content Security Policy"
Write-Check ($cspText -notmatch "unsafe-inline|unsafe-eval|\*") "CSP has no unsafe-inline, unsafe-eval or wildcard"
Write-Check ($cspText -match "connect-src 'none'") "CSP blocks all network connections"
Write-Check ($html -match '<meta charset="utf-8">') "declares UTF-8"
Write-Check ($html -notmatch '(?i)grinch') "no 'Grinch' anywhere"
Write-Check ($html -match 'BOSS_FIRST = 200') "boss comes at 200 points"

# Add a probe script by its CSP hash, so the strict policy allows it (in the temp copy only).
$probe = @"
window.__probe = [];
window.addEventListener('error', function (e) { window.__probe.push('ERROR ' + e.message); });
document.addEventListener('securitypolicyviolation', function (e) { window.__probe.push('CSP ' + e.violatedDirective + ' ' + e.blockedURI + ' [' + (e.sample || '') + ']'); });
setTimeout(function () {
  var p = window.__probe, out = document.createElement('pre'); out.id = 'probe';
  p.push('XmasFX=' + !!(window.XmasFX && window.XmasFX.Audio && window.XmasFX.Snow));
  p.push('XmasScene=' + !!(window.XmasScene && window.XmasScene.drawBoss));
  p.push('SleighGame=' + !!(window.SleighGame && window.SleighGame.start));
  p.push('hudWired=' + (typeof (window.SleighGame && window.SleighGame.onHud) === 'function'));
  p.push('fontTitle=' + document.fonts.check('700 40px "Mountains of Christmas"'));
  p.push('fontBody=' + document.fonts.check('800 16px Nunito'));
  out.textContent = p.join('\n'); document.body.appendChild(out);
}, 2500);
"@
$probe = $probe -replace "`r`n?", "`n"   # browsers hash inline code with LF line endings
$sha = [Security.Cryptography.SHA256]::Create()
$probeHash = "'sha256-" + [Convert]::ToBase64String($sha.ComputeHash($utf8.GetBytes($probe))) + "'"
# Change only the CSP meta tag: the words "script-src" also appear in a comment in main.js, and
# changing that comment would change main.js's hash. Plain string edits, not regex, so no $ surprises.
# 'report-sample' makes a blocked script report its first 40 characters, so a failure names the file.
$oldMeta = 'http-equiv="Content-Security-Policy" content="' + $cspText + '"'
$newMeta = 'http-equiv="Content-Security-Policy" content="' + $cspText.Replace("script-src ", "script-src 'report-sample' $probeHash ") + '"'
$headEnd = $html.IndexOf('</head>')
$probed = $html.Substring(0, $headEnd).Replace($oldMeta, $newMeta) + "<script>" + $probe + "</script>`n" + $html.Substring($headEnd)
Write-Check ($probed.Length -gt $html.Length -and $probed.Contains($newMeta)) "test probe added to the CSP meta tag only"
[IO.File]::WriteAllText((Join-Path $alone "probe.html"), $probed, $utf8)

function Invoke-Edge([string[]]$edgeArgs) {
    $prof = Join-Path $env:TEMP ("sleigh-p-" + [guid]::NewGuid().ToString("N"))
    $out = Join-Path $env:TEMP ("sleigh-o-" + [guid]::NewGuid().ToString("N") + ".txt")
    $all = @("--headless=new", "--disable-gpu", "--user-data-dir=$prof", "--virtual-time-budget=5000") + $edgeArgs
    $quoted = $all | ForEach-Object { '"' + $_ + '"' }
    $p = Start-Process -FilePath $edge -ArgumentList $quoted -RedirectStandardOutput $out -RedirectStandardError "$out.err" -WindowStyle Hidden -PassThru
    if (-not $p.WaitForExit(45000)) { & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null; "TIMEOUT" }
    if (Test-Path $out) { Get-Content $out -Raw }
    Remove-Item -Recurse -Force $prof, $out, "$out.err" -ErrorAction SilentlyContinue
}
$url = "file:///" + ((Join-Path $alone "probe.html") -replace '\\', '/')
$dom = (Invoke-Edge @("--dump-dom", $url)) | Out-String
if ($dom -match '(?s)<pre id="probe">(.*?)</pre>') {
    $r = [System.Net.WebUtility]::HtmlDecode($Matches[1])
    $errs = ($r -split "`n") | Where-Object { $_ -match '^(ERROR|CSP)' }
    Write-Check ($errs.Count -eq 0) ("no script errors and no CSP blocks" + $(if ($errs) { ": " + ($errs -join ' | ') }))
    foreach ($k in 'XmasFX', 'XmasScene', 'SleighGame', 'hudWired', 'fontTitle', 'fontBody') {
        Write-Check ($r -match "$k=true") "$k loaded"
    }
} else {
    Write-Check $false "probe output could not be read"
}

# Screenshots of the real file (not the probe copy): title, and a boss fight via the #boss hook.
$page = "file:///" + ((Join-Path $alone "sleigh-drop.html") -replace '\\', '/')
$shotDir = Join-Path $root "tests"
Invoke-Edge @("--window-size=960,540", "--screenshot=$shotDir\shot-single.png", $page) | Out-Null
Invoke-Edge @("--window-size=960,540", "--screenshot=$shotDir\shot-single-boss.png", ($page + "#boss")) | Out-Null
"Screenshots: tests\shot-single.png, tests\shot-single-boss.png"

Remove-Item -Recurse -Force $alone -ErrorAction SilentlyContinue
""
if ($fails) { "RESULT: $fails problem(s)"; exit 1 } else { "RESULT: all checks passed"; exit 0 }
