// main.js - wires game.js to the HTML HUD and screens in index.html.
// Kept out of index.html so the Content Security Policy can use script-src 'self' with no 'unsafe-inline'.
// Security rules for this file:
// - Write text to the page only with textContent or createElement, never innerHTML.
// - Treat location.hash as untrusted: accept only names from a fixed allowlist.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const Game = window.SleighGame;
  const Audio = window.XmasFX && window.XmasFX.Audio;
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  if (!Game) {
    $('wait').textContent = 'game.js is not ready yet.';
    $('startBtn').disabled = true;
    return;
  }

  // Power-up bar: one row per active timed power-up, from onHud().powers.
  // Colours match POWERS in game.js and drawPowerup in scene.js.
  const POWER_INFO = {
    aim:    { name: 'Aiming sight', ico: '🎯', c: '#7cf5c4' },
    multi:  { name: 'Triple drop',  ico: '🎁', c: '#ffd166' },
    shield: { name: 'Shield',       ico: '🛡️', c: '#7ab8ff' },
    double: { name: 'Double points', ico: 'x2', c: '#b48cff' },
    homing: { name: 'Homing gifts',  ico: '🧲', c: '#ff8a3d' },
  };
  const powerRows = new Map();

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function makePowerRow(info) {
    const row = el('div', 'power');
    row.style.setProperty('--c', info.c);
    const bar = el('span', 'bar');
    const fill = el('i');
    bar.appendChild(fill);
    row.append(el('span', 'ico', info.ico), el('span', '', info.name), bar);
    row.fill = fill;
    return row;
  }

  function renderPowers(list) {
    const seen = new Set();
    for (const p of Array.isArray(list) ? list : []) {
      if (!p || !hasOwn(POWER_INFO, p.kind)) continue;
      seen.add(p.kind);
      let row = powerRows.get(p.kind);
      if (!row) {
        row = makePowerRow(POWER_INFO[p.kind]);
        $('powers').appendChild(row);
        powerRows.set(p.kind, row);
      }
      const left = Number(p.left), total = Number(p.total);
      const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
      row.fill.style.width = (frac * 100) + '%';
      row.classList.toggle('ending', left < 2.5);
    }
    for (const [kind, row] of powerRows) {
      if (!seen.has(kind)) { row.remove(); powerRows.delete(kind); }
    }
  }

  // Snowstorm banner, from onHud().storm = { phase: 'warn' | 'on', dir: -1 | 1, left } or null.
  const STORM_LEN = 8; // seconds; must match the storm length in game.js
  function renderStorm(st) {
    const box = $('storm');
    const phase = st && (st.phase === 'warn' || st.phase === 'on') ? st.phase : null;
    if (!phase) { box.hidden = true; return; }
    const dir = Number(st.dir) < 0 ? -1 : 1;
    box.hidden = false;
    box.classList.toggle('warn', phase === 'warn');
    box.classList.toggle('on', phase === 'on');
    box.querySelector('.storm-title').textContent = phase === 'warn' ? '❄️ Storm coming!' : '❄️ SNOWSTORM!';
    $('stormArrow').textContent = dir < 0 ? '←' : '→';
    box.style.setProperty('--gust', dir < 0 ? '-5px' : '5px');
    const left = Number(st.left);
    const frac = Number.isFinite(left) ? Math.max(0, Math.min(1, left / STORM_LEN)) : 0;
    $('stormBar').style.width = (frac * 100) + '%';
  }

  // Boss banner, from onHud().boss = { phase: 'intro' | 'fight' | 'won', hp, maxHp, bonus } or null.
  // The health bar and the boss name are drawn on the canvas by game.js.
  function renderBoss(b) {
    const box = $('bossBanner');
    const phase = b && (b.phase === 'intro' || b.phase === 'won') ? b.phase : null;
    if (!phase) { box.hidden = true; box.dataset.phase = ''; return; }
    if (box.dataset.phase === phase) return; // already showing; keep the entry animation
    box.dataset.phase = phase;
    box.classList.toggle('won', phase === 'won');
    $('bossTitle').textContent = phase === 'won' ? 'You saved Christmas!' : 'The Grumbler is stealing Christmas!';
    const bonus = safeInt(b.bonus);
    $('bossSub').textContent = phase === 'won' ? (bonus ? '+' + bonus + ' bonus points' : 'The presents are back!')
                                               : 'Hit him with presents!';
    box.hidden = false;
  }

  // Shows a whole number from 0 to 9,999,999; anything else shows as 0.
  function safeInt(v) {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 0 ? Math.min(n, 9999999) : 0;
  }

  let lastScore = 0;
  let maxLivesSeen = 5;
  Game.onHud = function (s) {
    const score = safeInt(s.score), lives = Math.min(safeInt(s.lives), 7), combo = safeInt(s.combo);
    $('score').textContent = score;
    $('best').textContent = safeInt(s.best);
    // 5 starting lives; the heart power-up can raise this to 7. Black hearts only fill up to 5.
    if (lives > maxLivesSeen) maxLivesSeen = lives;
    $('lives').textContent = '❤️'.repeat(lives) + '🖤'.repeat(Math.max(0, Math.min(5, maxLivesSeen) - lives));
    renderPowers(s.powers);
    renderStorm(s.storm);
    renderBoss(s.boss);
    const c = $('combo');
    c.textContent = combo > 1 ? 'x' + combo + ' combo' : '';
    if (score > lastScore && combo > 1) {
      c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
    }
    lastScore = score;
  };
  Game.onGameOver = function (r) {
    $('finalScore').textContent = safeInt(r.score);          // points
    $('finalDelivered').textContent = safeInt(r.delivered);  // presents: chimney + roof hits
    $('finalBest').textContent = safeInt(r.best);
    $('newBest').hidden = !r.newBest;
    // Lost to the Grumbler: say so, and show how close the fight was.
    const lostToBoss = r.lostToBoss === true;
    $('over').classList.toggle('lost-boss', lostToBoss);
    $('overTitle').textContent = lostToBoss ? 'The Grumbler stole Christmas!' : 'Sleigh grounded!';
    $('bossLoss').hidden = !lostToBoss;
    if (lostToBoss) {
      const maxHp = safeInt(r.bossMaxHp), hp = Math.min(safeInt(r.bossHp), maxHp);
      $('lossHp').textContent = hp;
      $('lossMax').textContent = maxHp;
      $('lossBar').style.width = (maxHp > 0 ? (hp / maxHp) * 100 : 0) + '%';
    }
    const bosses = safeInt(r.bossesBeaten);
    $('finalBosses').textContent = bosses;
    $('bossLine').hidden = bosses === 0;
    renderBoss(null);
    setTimeout(() => $('over').classList.remove('hidden'), 600);
  };

  function begin() {
    if (Audio) { Audio.unlock(); Audio.play('click'); Audio.startMusic(); }
    $('title').classList.add('hidden');
    $('over').classList.add('hidden');
    lastScore = 0;
    maxLivesSeen = 5;
    Game.start();
  }
  $('startBtn').addEventListener('click', begin);
  $('againBtn').addEventListener('click', begin);

  function setMuteIcon(m) { $('mute').textContent = m ? '🔇' : '🔊'; }
  $('mute').addEventListener('click', (e) => {
    e.stopPropagation();
    if (Audio) { Audio.unlock(); setMuteIcon(Audio.toggleMute()); }
  });
  window.addEventListener('keydown', (e) => {
    // game.js toggles mute on M; read the new state after its handler runs.
    if ((e.key === 'm' || e.key === 'M') && Audio) setTimeout(() => setMuteIcon(Audio.isMuted()), 0);
    if (e.key !== 'Enter') return;
    if (!$('title').classList.contains('hidden') || !$('over').classList.contains('hidden')) begin();
  });

  Game.init(canvas);

  // Fill the screen: match the stage shape to the window (16:9 up to 2.4:1), and tell the
  // game its new width. style.css reads --ar for the stage size.
  function fitScreen() {
    const ar = Math.max(16 / 9, Math.min(2.4, window.innerWidth / Math.max(1, window.innerHeight)));
    $('stage').style.setProperty('--ar', ar.toFixed(4));
    if (typeof Game.setAspect === 'function') Game.setAspect(ar);
  }
  fitScreen();
  window.addEventListener('resize', fitScreen);

  // Test hooks, used by tests/run-smoke.ps1. Only these exact hashes do anything:
  //   #play          start a round at once
  //   #play-<kind>   start a round with that power-up on (SleighGame.givePower)
  //   #orb-<kind>    start a round with that orb on screen (SleighGame.spawnOrb)
  //   #over          show the game-over screen with sample numbers (no round runs)
  //   #storm-left / #storm-right   start a round with a snowstorm on (SleighGame.startStorm)
  //   #golden        start a round; the next house is golden (SleighGame.makeGolden)
  //   #hud-combo     show the HUD with a sample x3 combo (no round runs)
  if (location.hash === '#hud-combo') {
    $('title').classList.add('instant', 'hidden');
    Game.onHud({ score: 24, combo: 3, lives: 5, best: 160, powers: [] });
    return;
  }
  //   #boss          start a round with the boss intro on (SleighGame.startBoss)
  const ev = /^#(storm-(left|right)|golden|boss)$/.exec(location.hash);
  if (ev) {
    $('title').classList.add('instant');
    begin();
    if (ev[2] && typeof Game.startStorm === 'function') Game.startStorm(ev[2] === 'left' ? -1 : 1);
    if (ev[1] === 'golden' && typeof Game.makeGolden === 'function') Game.makeGolden();
    if (ev[1] === 'boss' && typeof Game.startBoss === 'function') Game.startBoss();
    return;
  }
  //   #over-boss     the same, after losing to the Grumbler
  if (location.hash === '#over' || location.hash === '#over-boss') {
    $('title').classList.add('instant', 'hidden');
    $('over').classList.add('instant');
    const lost = location.hash === '#over-boss';
    Game.onGameOver({ score: 97, delivered: 31, best: 160, newBest: false,
                      lostToBoss: lost, bossHp: lost ? 4 : 0, bossMaxHp: lost ? 20 : 0 });
    return;
  }
  const HOOK_KINDS = ['aim', 'multi', 'shield', 'heart', 'double', 'homing'];
  const m = /^#(play|orb)(?:-([a-z]{1,10}))?$/.exec(location.hash);
  if (m && (m[2] === undefined || HOOK_KINDS.includes(m[2]))) {
    $('title').classList.add('instant');
    begin();
    const kind = m[2];
    if (kind && m[1] === 'play' && typeof Game.givePower === 'function') Game.givePower(kind);
    if (kind && m[1] === 'orb' && typeof Game.spawnOrb === 'function') Game.spawnOrb(kind, 600);
  }
})();
