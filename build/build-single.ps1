# build-single.ps1 - builds Sleigh Drop into ONE self-contained file: dist/sleigh-drop.html
#
# The game is written as 7 files (index.html, style.css, 5 .js files). This script inlines them
# all, plus the 2 fonts, so the result works offline and can be sent to anyone as one file.
# Run it again after any change to the game files:   & .\build\build-single.ps1
#
# Security: the bundle keeps a strict Content Security Policy. Inline code is allowed only by its
# SHA-256 hash (no 'unsafe-inline'), so no other script can run, and the page cannot connect to
# any server. The fonts are embedded as data: URLs, so the page loads nothing from the internet.
# Fonts: Mountains of Christmas and Nunito, both SIL Open Font License 1.1 (embedding allowed).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)   # UTF-8, no BOM
# Line endings become LF. Browsers turn CR LF into LF before they hash inline code, so the
# CSP hashes only match if the text is hashed with LF endings too.
function Read-Text($rel) { ([IO.File]::ReadAllText((Join-Path $root $rel), $utf8)) -replace "`r`n?", "`n" }
function Get-CspHash([string]$text) {
    $sha = [Security.Cryptography.SHA256]::Create()
    "'sha256-" + [Convert]::ToBase64String($sha.ComputeHash($utf8.GetBytes($text))) + "'"
}

# 1. Fonts as data: URLs (Latin subset only; the game text is all Latin).
function Get-FontUrl($file) {
    $bytes = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot "fonts\$file"))
    if ([Text.Encoding]::ASCII.GetString($bytes, 0, 4) -ne 'wOF2') { throw "Not a WOFF2 font: $file" }
    "data:font/woff2;base64," + [Convert]::ToBase64String($bytes)
}
$mountains = Get-FontUrl "mountains-latin.woff2"
$nunito = Get-FontUrl "nunito-latin.woff2"
$fontCss = (@"
/* Fonts: Mountains of Christmas and Nunito. SIL Open Font License 1.1. */
@font-face { font-family: 'Mountains of Christmas'; font-style: normal; font-weight: 700; font-display: swap; src: url($mountains) format('woff2'); }
@font-face { font-family: 'Nunito'; font-style: normal; font-weight: 600 800; font-display: swap; src: url($nunito) format('woff2'); }
"@) -replace "`r`n?", "`n"
$css = $fontCss + "`n" + (Read-Text "style.css")
if ($css -match '</style') { throw "style.css contains '</style', which would end the style block early." }

# 2. Scripts, in the same order as index.html. Each one becomes its own inline <script>.
$scriptFiles = @("particles.js", "audio.js", "scene.js", "game.js", "main.js")
$scripts = foreach ($f in $scriptFiles) {
    $js = Read-Text $f
    if ($js -match '</script') { throw "$f contains '</script', which would end the script block early." }
    "`n// ---- $f ----`n" + $js
}

# 3. Content Security Policy with hashes of the exact inline code.
$scriptHashes = ($scripts | ForEach-Object { Get-CspHash $_ }) -join ' '
$styleHash = Get-CspHash $css
$csp = "default-src 'none'; script-src $scriptHashes; style-src $styleHash; font-src data:; img-src data:; " +
       "connect-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; " +
       "manifest-src 'none'; base-uri 'none'; form-action 'none'"

# 4. Take the page body from index.html, so the bundle always matches the source.
$index = Read-Text "index.html"
if ($index -notmatch '(?s)<body>(.*?)<script src=') { throw "Could not find the page body in index.html." }
$body = $Matches[1].TrimEnd()

$sb = New-Object System.Text.StringBuilder
function Add-Line($text) { [void]$sb.Append($text).Append("`n") }   # LF only, to match the hashes
Add-Line '<!doctype html>'
Add-Line '<html lang="en">'
Add-Line '<head>'
Add-Line '<meta charset="utf-8">'
Add-Line '<meta name="viewport" content="width=device-width, initial-scale=1">'
Add-Line "<meta http-equiv=`"Content-Security-Policy`" content=`"$csp`">"
Add-Line '<meta name="referrer" content="no-referrer">'
Add-Line '<title>Sleigh Drop</title>'
Add-Line '<!-- Sleigh Drop: one self-contained file. Built by build/build-single.ps1 from the source files; edit those, not this file. -->'
Add-Line ('<style>' + $css + '</style>')
Add-Line '</head>'
Add-Line '<body>'
Add-Line $body
foreach ($s in $scripts) { Add-Line ('<script>' + $s + '</script>') }
Add-Line '</body>'
Add-Line '</html>'

$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force $dist | Out-Null
$out = Join-Path $dist "sleigh-drop.html"
[IO.File]::WriteAllText($out, $sb.ToString(), $utf8)
"Built: $out"
"Size:  {0:N0} KB" -f ((Get-Item $out).Length / 1KB)
