# Sleigh Drop: request checklist

The coordinating session ("Christmas HTML game idea") keeps this list. An item is ticked only after the coordinator checks the real file or a screenshot, not just a report.

Last full check: 93 of 93 checks passed (`tests/run-smoke.ps1`, exit 0). It runs 3 test pages:
- `tests/smoke.html`: every file loads, every function runs, hooks refuse bad input.
- `tests/boss-fight.html`: real boss fights, on a manual 60 fps clock.
- `tests/audio.html`: what the music would play, on a fake audio clock. Each Edge step stops after 45 s and prints a TIMEOUT line, so a stuck Edge cannot hang the run.

| # | User request | Owner | File | Status |
|---|---|---|---|---|
| 1 | Game builds and runs, looks really cool | all | all | Done (smoke test, shot-play.png) |
| 2 | "Missed a house!" text fully on screen | coordinator | game.js | Done in code. Needs a play check |
| 3 | Dotted aiming arc, earned from a power-up | Connection check | game.js | Done (shot-aim.png) |
| 4 | Other power-ups: triple drop, shield, extra life | Connection check | game.js | Done in code and test. Needs a play check |
| 5 | Power-up bar on screen | coordinator | main.js | Done (shot-double.png, shot-homing.png) |
| 6 | Better Santa artwork | helper | scene.js | Done (shot-houses.png) |
| 7 | Chimney = 2 x combo points, roof = 1 point | Connection check | game.js | Done in code. Needs a play check |
| 8 | Roof and chimney deliveries look different | helper | scene.js | Done (shot-houses.png) |
| 9 | Game easier (5 lives, slower speed-up, bigger chimney area) | Connection check | game.js | Done in code |
| 10 | Lives display up to 7 hearts | coordinator | main.js | Done in code |
| 11 | Orbs easy to spot: bigger, edge warning, label, slower | Connection check | game.js | Done (shot-orb-play.png). Edge warning needs a play check |
| 12 | A different symbol on each power-up orb, 48 px, matching colours | helper | scene.js | Done (shot-orbs.png) |
| 13 | First orb of a round is always the aiming sight, at 5 s | Connection check | game.js | Replaced by #26 (user decision) |
| 14 | More cool ideas for the user | coordinator | (reply) | Done. Waiting for the user to pick any |
| 15 | Title: "g" tail cut off | coordinator | index.html, style.css | Done (shot.png) |
| 16 | Title: shorter wording, no clashing colours | coordinator | index.html, style.css | Done (shot.png) |
| 17 | Random fun scenes on the snow (penguins, elves, bears, snowman, rabbit) | helper + Connection check | scene.js, game.js | Done (shot-ground.png; test: at most 1 at a time) |
| 18 | All files UTF-8 | coordinator | all | Done (valid UTF-8, no BOM, meta charset) |
| 19 | OWASP Top 10 hardening | coordinator | index.html, main.js, style.css, game.js | Done (strict CSP, no inline code, no innerHTML, input checks) |
| 20 | Game-over screen: presents delivered, points and best score shown clearly and apart | coordinator | index.html, main.js, style.css | Done (shot-over.png) |
| 21 | More power-up variety: shuffled bag, 'double' and 'homing' | all | scene.js, game.js, main.js | Done (shot-orbs.png, shot-double.png, shot-homing.png; givePower refuses unsafe names) |
| 24 | Bug: polar bears look like they walk backwards (all snow scenes slide at 0.85 x world speed) | helper | scene.js | Done (test: all 5 kinds keep pace with the ground) |
| 25 | Homing gifts always land in a chimney (target the nearest undelivered chimney ahead, even off screen) | Connection check | game.js | Done in code (Connection check's own test: every homing present landed). Needs a play check |
| 26 | First power-up of a round is random, from the shuffled bag (replaces #13) | Connection check | game.js | Done in code (forced first 'aim' removed) |
| 22 | Golden chimney: about 1 house in 8, 5x chimney points | helper + Connection check | scene.js, game.js | Done (shot-houses.png, shot-golden.png; makeGolden test) |
| 23 | Snowstorm: 8 s of wind that pushes presents sideways, with a 2 s warning; the aiming arc shows the wind | Connection check + coordinator | game.js, main.js, style.css | Done (shot-storm.png; startStorm tests; doubled text removed) |
| 27 | Boss level at 200 points. Original boss "the Grumbler", not the Grinch (protected character) | all | scene.js, game.js, main.js, index.html, style.css | Done (shot-boss.png, shot-boss-play.png; startBoss tests; no "Grinch" in any file). Fight balance needs a play check |
| 28 | HUD: no space between the score and the combo | coordinator | style.css | Done (shot-combo.png) |
| 29 | Set BOSS_FIRST back to 200 (it was 5 for boss testing) | Connection check | game.js | Done (game.js line 44; user asked for it) |
| 36 | One .html file to share | coordinator | build/build-single.ps1, dist/sleigh-drop.html | Done (build/check-single.ps1: 17 checks pass with the file alone in an empty folder; shot-single.png, shot-single-boss.png) |
| 31 | Bug: boss too easy, never throws coal (each hit stunned him and reset his throw; 12 hp went in about 5 s) | Connection check + helper | game.js, scene.js | Done (boss-fight.html: 9 coals thrown in 12 s of steady hits; bigger coal in shot-boss.png) |
| 32 | Bug: losing to the boss was unclear (he vanished, then "Sleigh grounded!") | all | game.js, scene.js, main.js, index.html, style.css | Game-over screen done (shot-over-boss.png; normal screen unchanged, shot-over.png). Done (boss-fight.html: no game over during the ending, mood 'gloat', then lostToBoss true with boss health; a normal game over says false) |
| 33 | Bug: sometimes no safe place to dodge the coal (flight band 200 px, 3-coal spread only 40 px apart) | Connection check | game.js | Done in code (band 40 to 340, spread 110 px, safe-spot check). Connection check's own test: 400 of 400 volleys dodgeable. Needs a play check |
| 34 | Bug: presents still drop downwards during the 2.5 s boss intro (forward throw starts only in 'fight', game.js line 707) | Connection check | game.js | Done (boss-fight.html: 0 presents dropped during the intro) |
| 35 | Bug: duplicate music at "Sleigh grounded!" (stopMusic left up to 6 s of booked notes playing) | helper | audio.js | Done (audio.html: 0 music notes after stopMusic; 3 startMusic calls book 1 copy; game-over jingle still plays) |
| 30 | Test runner: one stuck Edge window hung the whole run | coordinator | tests/run-smoke.ps1, tests/smoke.html | Done (45 s limit per Edge step; full run 17 s; fixed check count) |
| 37 | Phone held upright: show "Turn your phone sideways to play" instead of a thin strip | coordinator | index.html, style.css | Done (shot-phone-portrait.png, touch-screen emulation in build/check-phone.ps1) |
| 38 | Phone held sideways: title and game-over boxes fit, "Fly again" not cut off | coordinator | style.css | Done (shot-phone-landscape.png, shot-phone-landscape-over.png) |
| 39 | Phone sideways: whole game fits the visible screen (100dvh, so browser bars do not hide the top or bottom) | coordinator | style.css | Done in code. Needs a check on a real phone |
| 40 | Touch screens show only tap and drag tips (no Space or M) | coordinator | index.html, style.css | Done (shot-phone-landscape.png) |
| 41 | Birds easier to see: 1.4x bigger, bright red with a white outline (hit box unchanged) | helper | scene.js | Done (shot-birds.png) |
| 42 | Game fills wide screens (laptop and phone landscape) with no side strips: the game width grows from 16:9 up to 2.4:1; the height and hit boxes are unchanged | coordinator | game.js, main.js, style.css | Done (shot-laptop-wide.png, shot-laptop-play.png, shot-phone-landscape-play.png). Needs a check on a real phone |
