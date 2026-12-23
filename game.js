// game.js - Sleigh Drop game logic.
// Owner: "Connection check" session. Plain script, exposes window.SleighGame.
// Uses XmasFX (particles.js, audio.js) and XmasScene (scene.js) when they exist,
// and simple placeholder shapes when they do not.
(function () {
  'use strict';

  // H is fixed. W grows on wide screens (see setAspect), so the game fills the screen
  // with no side strips. W is never under 960, so the game is never narrower than before.
  const H = 540, GROUND_Y = 470, W_MIN = 960, ASPECT_MIN = 16 / 9, ASPECT_MAX = 2.4;
  let W = W_MIN;
  const SLEIGH_X = 210, MIN_Y = 60, MAX_Y = 260;
  const BOSS_MIN_Y = 40, BOSS_MAX_Y = 340; // wider flight band while a boss is out
  // Easier than before (the user found 3 lives too hard): 5 lives, slower speed-up.
  const GRAVITY = 900, DROP_COOLDOWN = 0.35, LIVES = 5;
  const SPEED_START = 180, SPEED_MAX = 400, SPEED_UP = 3; // px/s, px/s, px/s per second
  const CATCH_PAD = 8; // extra px each side of a chimney opening that still counts
  const BEST_KEY = 'sleighDropBest';
  const PRESENT_COLORS = ['#e63946', '#2a9d8f', '#ffd166', '#8338ec', '#3a86ff', '#ff6fb5'];

  // Power-ups. dur = seconds (0 = instant). Kinds are dealt from a shuffled bag, so
  // every kind comes up once before any kind repeats (see pickKind).
  const MAX_LIVES = 7;
  const ORB_FIRST = 5, ORB_GAP_MIN = 8, ORB_GAP_MAX = 12, HUD_TICK = 0.25;
  const ORB_WARN = 1.2;      // seconds of edge warning before an orb comes on screen
  const ORB_SPEED = 0.6;     // orbs move at this part of the world speed
  const ORB_PICK_DX = 15, ORB_PICK_DY = 45; // pickup area: bird hit box + 15 px each side, dy < 45
  const POWERS = {
    aim:    { name: 'Aiming sight',    dur: 12, colors: ['#7cf5c4', '#c8fff0', '#ffffff'] },
    multi:  { name: 'Triple drop',     dur: 10, colors: ['#ffd166', '#ff9f1c', '#ffffff'] },
    shield: { name: 'Shield',          dur: 12, colors: ['#7ab8ff', '#cfe6ff', '#ffffff'] },
    heart:  { name: 'Extra life',      dur: 0,  colors: ['#ff4d6d', '#ffb3c1', '#ffffff'] },
    double: { name: 'Double points',   dur: 12, colors: ['#b48cff', '#e4d4ff', '#ffffff'] },
    homing: { name: 'Homing gifts',    dur: 10, colors: ['#ff8a3d', '#ffd0a8', '#ffffff'] },
  };
  const MULTI_SPREAD = [-40, 0, 40];

  // Golden chimney: about 1 in 8 chimney houses during play, never 2 in a row.
  const GOLDEN_CHANCE = 1 / 8, GOLDEN_MULT = 5;

  // Snowstorm event (not a power-up). Times in seconds, wind in px/s per second.
  const STORM_FIRST = 35, STORM_GAP_MIN = 40, STORM_GAP_MAX = 60;
  const STORM_WARN = 2, STORM_DUR = 8, STORM_EASE = 1, STORM_WIND = 160;
  const SNOW_WIND_BACK = -30, SNOW_WIND_FRONT = -70; // normal snow wind (px/s)

  // Boss fight: the Grumbler. The first comes at BOSS_FIRST points, then every BOSS_STEP more.
  const BOSS_FIRST = 200, BOSS_STEP = 200;
  const BOSS_HP = 20, BOSS_HP_STEP = 6;      // hp of boss n = 20, 26, 32, ...
  const BOSS_X = 600;                         // where the boss floats, in reach of a forward throw
  const BOSS_Y_MIN = 120, BOSS_Y_MAX = 260;   // the boss bobs between these
  const BOSS_INTRO = 2.5, BOSS_WON = 3, BOSS_DEFEAT_ANIM = 2;
  // He throws every 1.0 to 1.8 s, whatever his mood. The wind-up lasts BOSS_THROW_AT s
  // (with a red "!" warning), then the coal leaves his hand.
  const BOSS_THROW_MIN = 1.3, BOSS_THROW_MAX = 2.1, BOSS_THROW_AT = 0.4, BOSS_THROW_END = 0.75;
  const BOSS_HURT_FLASH = 0.4;    // seconds the hurt look shows after a hit
  const BOSS_HIT_COOLDOWN = 0.6;  // seconds after a hit when presents just bounce off
  const BOSS_SPREAD = [-110, 0, 110]; // below half hp: 3 coals this far apart, with gaps to fly through
  const COAL_LEAD = 0.3;          // how much of the sleigh's up/down speed the aim allows for
  const COAL_SCATTER = 45;        // px: random aim error (one value for the whole volley)
  const COAL_HIT_DY = 22;         // coal hit box: the sleigh body only (dx -50..+40, |dy| < 22 + r)
  const SLEIGH_DODGE = 380;       // px/s: about how fast the sleigh can move up or down
  const DODGE_MARGIN = 0.7;       // a safe spot must be reachable in 70% of the flight time
  const COAL_SAFE = 2.5;          // seconds of safety after a coal hit (birds give 1.5)
  const BOSS_BONUS = 50;
  const BOSS_THROW_VX = 520, BOSS_THROW_VY = 120, BOSS_THROW_G = 300; // throw during a fight
  const COAL_SPEED = 330, COAL_GRAVITY = 160, COAL_R = 9;
  const BOSS_ENDING = 2.5, BOSS_GLOAT_STAY = 1.2; // 'Grumbler wins': total s, s before he flies off

  const FX = () => window.XmasFX || {};
  const SC = () => window.XmasScene || null;
  const sound = (n) => { const a = FX().Audio; if (a && state === 'play') a.play(n); };

  let canvas, ctx, dpr = 1;
  let state = 'attract'; // 'attract' | 'play' | 'over'
  let t = 0, scrollX = 0, speed = 180;
  let sleigh, houses, presents, birds, clouds, trail, texts;
  let score, combo, lives, best, delivered, dropTimer, hurtTimer, shake, birdTimer, nextHouseX;
  let snowBack = null, snowFront = null, burst = null;
  let groundLife = null; // fun scenes on the snow (XmasScene.GroundLife), drawing only
  let orb = null, orbTimer = ORB_FIRST, powers = {}, hudTick = 0;
  let orbWarn = null; // orbWarn = { kind, baseY, left } while the edge marker shows
  let lastHouseGolden = false, forceGolden = false;
  // storm = null, or { phase: 'warn' | 'on', dir: -1 | 1, left: seconds left in this phase }
  let storm = null, stormTimer = STORM_FIRST, stormHudTick = 0, streaks = [];
  // boss = null, or { phase: 'intro' | 'fight' | 'won', x, y, hp, maxHp, mood, moodT,
  //                    phaseT, throwT, thrown, bonus }
  let boss = null, coals = [], bossesBeaten = 0, nextBossAt = BOSS_FIRST;
  let bandMin = MIN_Y, bandMax = MAX_Y; // the sleigh's current flight band (eases between the two)
  let bossEnding = null; // { t, hp, maxHp } while the 'Grumbler wins' ending plays
  const keys = {};
  const api = { onHud: null, onGameOver: null, init, start, setAspect: (ar) => setAspect(ar),
                getWidth: () => W,
                givePower: (kind) => givePower(kind), spawnOrb: (kind, x) => spawnOrb(kind, x),
                startStorm: (dir) => startStorm(dir), makeGolden: () => makeGolden(),
                startBoss: () => startBoss(), getBoss: () => bossState(),
                loseToBoss: () => loseToBoss(),
                // Test hook: a copy of the presents in the air (plain data, not the live objects).
                getPresents: () => presents.filter((p) => !p.dead).map((p) => ({
                  x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(p.vx), vy: Math.round(p.vy),
                  homing: !!p.homing })) };

  // ---------- storage ----------
  function loadBest() {
    // Stored data is untrusted (anyone can edit it in dev tools): accept only a whole number in range.
    try {
      const n = Number(localStorage.getItem(BEST_KEY));
      return Number.isSafeInteger(n) && n >= 0 && n <= 9999999 ? n : 0;
    } catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage blocked */ }
  }

  function emitHud() {
    if (typeof api.onHud !== 'function') return;
    const list = [];
    for (const kind in powers) {
      const p = powers[kind];
      list.push({ kind, left: Math.max(0, Math.round(p.left * 10) / 10), total: p.total });
    }
    const st = storm ? { phase: storm.phase, dir: storm.dir, left: Math.max(0, Math.round(storm.left * 10) / 10) } : null;
    const bs = boss ? { phase: boss.phase, hp: boss.hp, maxHp: boss.maxHp } : null;
    if (bs && boss.phase === 'won') bs.bonus = boss.bonus;
    api.onHud({ score, combo, lives, best, powers: list, storm: st, boss: bs });
  }

  function clearPowers() {
    orb = null; orbTimer = ORB_FIRST; powers = {}; hudTick = 0;
    orbWarn = null; bag = []; lastKind = null;
  }
  const hasPower = (kind) => !!powers[kind];

  // ---------- world setup ----------
  function resetWorld() {
    sleigh = { y: 150, vy: 0, tilt: 0, targetY: null };
    bandMin = MIN_Y; bandMax = MAX_Y; bossEnding = null;
    houses = []; presents = []; birds = []; trail = []; texts = [];
    clouds = [];
    for (let i = 0; i < 6; i++) clouds.push(makeCloud(Math.random() * W * 1.4));
    nextHouseX = W * 0.75;
    while (nextHouseX < W + 400) addHouse();
    speed = SPEED_START; dropTimer = 0; hurtTimer = 0; shake = 0; birdTimer = 4;
    clearPowers();
    clearStorm();
    clearBoss();
    lastHouseGolden = false; forceGolden = false;
    if (burst && burst.clear) burst.clear();
  }

  function makeCloud(x) {
    return { x, y: 40 + Math.random() * 180, s: 0.6 + Math.random() * 0.8, k: 0.25 + Math.random() * 0.25 };
  }

  function addHouse() {
    const sc = SC();
    let h = sc && sc.makeHouse ? sc.makeHouse(nextHouseX, GROUND_Y) : null;
    if (!h) {
      const w = 120 + Math.random() * 60;
      h = { x: nextHouseX, w, bodyH: 80 + Math.random() * 50, roofH: 50,
            hasChimney: Math.random() > 0.18, hue: Math.floor(Math.random() * 360) };
    }
    if (h.w == null) h.w = h.width || 140;
    if (h.hasChimney == null) h.hasChimney = true;
    h.x = nextHouseX;
    h.delivered = false;
    // Golden: play only, chimney houses only, never 2 in a row (makeGolden() overrides the dice).
    h.golden = false;
    if (state === 'play' && h.hasChimney) {
      if (forceGolden) { h.golden = true; forceGolden = false; }
      else if (!lastHouseGolden && Math.random() < GOLDEN_CHANCE) h.golden = true;
    }
    lastHouseGolden = h.golden;
    houses.push(h);
    nextHouseX += h.w + 90 + Math.random() * 200;
  }

  // ---------- geometry helpers ----------
  function chimneyOf(h) {
    if (!h.hasChimney) return null;
    const sc = SC();
    if (sc && sc.chimneyRect) return sc.chimneyRect(h);
    return { x: h.x + h.w * 0.68, y: GROUND_Y - h.bodyH - h.roofH * 0.75, w: 22, h: 34 };
  }

  function roofYAt(h, px) {
    const sc = SC();
    // Returns Infinity when px is not over the roof (scene.js gives groundY there).
    if (sc && sc.roofY) { const y = sc.roofY(h, px); return y == null || y >= GROUND_Y - 1 ? Infinity : y; }
    if (px < h.x - 8 || px > h.x + h.w + 8) return Infinity;
    const bodyTop = GROUND_Y - (h.bodyH || 110);
    const roofH = h.roofH || 50;
    const cx = h.x + h.w / 2;
    return bodyTop - roofH + (Math.abs(px - cx) / (h.w / 2 + 8)) * roofH;
  }

  // Where a present moving from prevY to y at x lands on house h: 'chimney', 'roof' or null.
  // Used by updatePresents() and by the aiming sight, so both agree.
  function landingOn(h, x, prevY, y) {
    if (x < h.x - 10 || x > h.x + h.w + 10) return null;
    const c = chimneyOf(h);
    const overOpening = c && x > c.x - CATCH_PAD && x < c.x + c.w + CATCH_PAD;
    if (overOpening && prevY <= c.y && y >= c.y) return 'chimney';
    if (y >= roofYAt(h, x) && !(overOpening && y < c.y + c.h)) return 'roof';
    return null;
  }

  // ---------- input ----------
  function drop() {
    if (state !== 'play' && state !== 'attract') return;
    if (bossEnding) return; // input is frozen during the 'Grumbler wins' ending
    // While the Grumbler flies in, no present is dropped (no houses come, and he cannot
    // be hit yet), so the player does not waste presents or lose a combo.
    if (boss && boss.phase === 'intro') {
      if (!texts.some((x) => x.str === 'Get ready!')) addText(SLEIGH_X + 60, sleigh.y - 50, 'Get ready!', '#c8f5a0', 24);
      return;
    }
    if (dropTimer > 0) return;
    dropTimer = DROP_COOLDOWN;
    const spread = hasPower('multi') ? MULTI_SPREAD : [0];
    for (const dvx of spread) {
      const s = dropStart();
      presents.push({
        x: s.x, y: s.y, vx: s.vx + dvx * (s.g === GRAVITY ? 1 : 0), vy: s.vy + (s.g === GRAVITY ? 0 : dvx * 2), g: s.g, baseVx: s.vx + dvx,
        rot: 0, vr: (Math.random() - 0.5) * 6, size: 18,
        color: PRESENT_COLORS[(Math.random() * PRESENT_COLORS.length) | 0], dead: false,
        homing: state === 'play' && hasPower('homing'),
      });
    }
    sound('jump');
  }

  // Start point and speed of a dropped present. The aiming sight uses the same values.
  function dropStart() {
    // During a boss fight, presents are thrown forward on a flat arc (less gravity), so
    // they reach the Grumbler at about the height they leave the sleigh.
    if (bossFight()) return { x: SLEIGH_X + 20, y: sleigh.y + 10, vx: BOSS_THROW_VX, vy: -BOSS_THROW_VY, g: BOSS_THROW_G };
    return { x: SLEIGH_X - 10, y: sleigh.y + 18, vx: 30 + speed * 0.05, vy: sleigh.vy * 0.3, g: GRAVITY };
  }

  function canvasY(clientY) {
    const r = canvas.getBoundingClientRect();
    return ((clientY - r.top) / (r.height || 1)) * H;
  }

  function bindInput() {
    window.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === ' ' || k === 'Spacebar') {
        if (state === 'play') { e.preventDefault(); if (!e.repeat) drop(); }
      } else if (k === 'm' || k === 'M') {
        const a = FX().Audio; if (a) { a.unlock(); a.toggleMute(); }
      } else {
        keys[k.toLowerCase()] = true;
        if (state === 'play' && (k === 'ArrowUp' || k === 'ArrowDown')) e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

    let ptr = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (state !== 'play') return;
      ptr = { id: e.pointerId, y0: canvasY(e.clientY), sy: sleigh.y, time: performance.now(), moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ptr || e.pointerId !== ptr.id) return;
      const dy = canvasY(e.clientY) - ptr.y0;
      if (Math.abs(dy) > 8) ptr.moved = true;
      if (ptr.moved) sleigh.targetY = clamp(ptr.sy + dy, bandMin, bandMax);
    });
    const end = (e) => {
      if (!ptr || e.pointerId !== ptr.id) return;
      if (!ptr.moved && performance.now() - ptr.time < 400) drop();
      ptr = null; sleigh.targetY = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  // ---------- update ----------
  function update(dt) {
    t += dt;
    if (state === 'play') speed = Math.min(SPEED_MAX, speed + dt * SPEED_UP);
    scrollX += speed * dt;
    dropTimer = Math.max(0, dropTimer - dt);
    hurtTimer = Math.max(0, hurtTimer - dt);
    shake = Math.max(0, shake - dt * 30);

    updateSleigh(dt);
    updateHouses(dt);
    updatePresents(dt);
    updateBirds(dt);
    updatePowerups(dt);
    updateStorm(dt);
    updateBoss(dt);

    for (const c of clouds) {
      c.x -= speed * c.k * dt;
      if (c.x < -200) Object.assign(c, makeCloud(W + 150 + Math.random() * 200));
    }
    if (Math.random() < 0.8) {
      trail.push({ x: SLEIGH_X - 40 + (Math.random() - 0.5) * 12, y: sleigh.y + 14 + (Math.random() - 0.5) * 10,
                   vx: -speed * 0.5 - Math.random() * 60, vy: (Math.random() - 0.5) * 30,
                   life: 0.5 + Math.random() * 0.5, max: 1, s: 1 + Math.random() * 2 });
    }
    for (let i = trail.length - 1; i >= 0; i--) {
      const p = trail[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) trail.splice(i, 1);
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const x = texts[i];
      x.life -= dt; x.y -= 45 * dt;
      if (x.life <= 0) texts.splice(i, 1);
    }
    if (snowBack) snowBack.update(dt);
    if (snowFront) snowFront.update(dt);
    if (groundLife) groundLife.update(dt, speed); // all states, so the title screen is lively
    if (burst) burst.update(dt);
  }

  function updateSleigh(dt) {
    // Flight band: wider while a boss is out. Ease the edges, so the sleigh is never snapped.
    const wantMin = boss ? BOSS_MIN_Y : MIN_Y, wantMax = boss ? BOSS_MAX_Y : MAX_Y;
    const ease = Math.min(1, dt * 2);
    bandMin += (wantMin - bandMin) * ease;
    bandMax += (wantMax - bandMax) * ease;
    let target;
    if (state === 'play' && !bossEnding) {
      const up = keys['arrowup'] || keys['w'], down = keys['arrowdown'] || keys['s'];
      if (sleigh.targetY != null) target = sleigh.targetY;
      else if (up || down) target = clamp(sleigh.y + (down ? 1 : -1) * 60, bandMin, bandMax);
      else target = sleigh.y;
    } else if (bossEnding) {
      target = sleigh.y; // input is frozen during the 'Grumbler wins' ending
    } else {
      target = 150 + Math.sin(t * 0.9) * 55 + Math.sin(t * 2.3) * 12;
      autoDrop();
    }
    const prev = sleigh.y;
    sleigh.y += (target - sleigh.y) * Math.min(1, dt * 7);
    sleigh.y = clamp(sleigh.y + Math.sin(t * 3) * 0.25, bandMin, bandMax);
    sleigh.vy = (sleigh.y - prev) / Math.max(dt, 0.001);
    sleigh.tilt += (clamp(sleigh.vy / 900, -0.25, 0.25) - sleigh.tilt) * Math.min(1, dt * 6);
  }

  // Attract and game-over modes: drop at the right moment, no score.
  function autoDrop() {
    for (const h of houses) {
      const c = chimneyOf(h);
      if (!c || h.delivered || h.autoTried) continue;
      const fall = Math.sqrt((2 * Math.max(10, c.y - sleigh.y)) / GRAVITY);
      const landX = SLEIGH_X - 10 + (30 + speed * 0.05) * fall + speed * fall;
      if (Math.abs(landX - (c.x + c.w / 2)) < 12) { h.autoTried = true; dropTimer = 0; drop(); }
    }
  }

  function updateHouses(dt) {
    for (const h of houses) h.x -= speed * dt;
    nextHouseX -= speed * dt;
    if (bossOn()) nextHouseX = Math.max(nextHouseX, W + 60); // no new houses during a boss
    else while (nextHouseX < W + 400) addHouse();
    for (let i = houses.length - 1; i >= 0; i--) {
      const h = houses[i];
      if (h.x + h.w < -20) {
        if (state === 'play' && !bossOn() && h.hasChimney && !h.delivered) loseLife('Missed a house!', 70, 300);
        houses.splice(i, 1);
      }
    }
  }

  function updatePresents(dt) {
    for (const p of presents) {
      const prevY = p.y;
      // A homing present that has a target flies to it and skips the normal physics.
      // flyHoming() returns false when no undelivered chimney exists ahead at all.
      if (p.homing && flyHoming(p, dt)) continue;
      p.vx += stormWind() * dt; // the snowstorm pushes every falling present sideways
      p.vy += (p.g || GRAVITY) * dt;
      // The present keeps the sleigh's forward speed, so on screen it only drifts by vx
      // while the houses scroll left under it.
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (hitBoss(p)) continue;
      for (const h of houses) {
        const where = landingOn(h, p.x, prevY, p.y);
        if (!where) continue;
        if (where === 'chimney' && !h.delivered) hitChimney(h, chimneyOf(h), p);
        else if (where === 'roof' && h.hasChimney && !h.delivered) hitRoof(h, p);
        else missPresent(p);
        break;
      }
      if (!p.dead && p.y >= GROUND_Y - 6) missPresent(p);
      if (p.x > W + 40) p.dead = true;
    }
    presents = presents.filter((p) => !p.dead);
  }

  // Homing gifts always land in a chimney.
  // A homing present picks the nearest undelivered chimney ahead of it, including one that
  // has not scrolled on screen yet. Golden chimneys count as half the distance, so they win.
  // Each present takes its own chimney, but shares one if there are not enough.
  // Then it flies: it eases its x toward the chimney centre and stays at least
  // HOMING_HOVER px above the opening until it is over the chimney, then drops in.
  // While homing, it skips the roof and ground checks and ignores the wind.
  // If every chimney ahead is already delivered, it waits in the air near the right
  // edge until the next chimney house comes, so it still lands in a chimney.
  // It falls normally only outside play (state is not 'play').
  const HOMING_HOVER = 30;     // px above the opening while it is not yet over the chimney
  const HOMING_EASE = 4;       // how fast x closes the gap (per second, as a part of it)
  const HOMING_MAX_VX = 900;   // px/s: top sideways speed on screen, so it never jumps
  const HOMING_DROP = 520;     // px/s: speed of the final drop into the chimney
  const HOMING_WAIT_Y = 300;   // flight height while waiting for the next chimney

  // During a fight, homing presents fly straight at the Grumbler's body.
  function flyToBoss(p, dt) {
    p.homeTarget = null;
    p.homingLocked = true;
    const dx = boss.x - p.x, dy = boss.y - 10 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const v = 620;
    p.vx = (dx / d) * v; p.vy = (dy / d) * v;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (!hitBoss(p)) homingSparkle(p);
    return true;
  }

  function homingTarget(p) {
    let best = null, bestCost = Infinity, shared = null, sharedCost = Infinity;
    for (const h of houses) {
      if (h.delivered) continue;
      const c = chimneyOf(h);
      if (!c) continue;
      const cx = c.x + c.w / 2;
      if (cx < p.x - 40) continue; // behind the present: it cannot fly backward that far
      const dist = Math.abs(cx - p.x);
      const cost = h.golden ? dist / 2 : dist;
      const taken = presents.some((q) => q !== p && !q.dead && q.homeTarget === h);
      if (!taken && cost < bestCost) { best = h; bestCost = cost; }
      if (taken && cost < sharedCost) { shared = h; sharedCost = cost; }
    }
    return best || shared;
  }

  function flyHoming(p, dt) {
    if (bossFight()) return flyToBoss(p, dt);
    // Keep the target while it is valid, so the present does not switch back and forth.
    let h = p.homeTarget;
    if (!h || h.delivered || houses.indexOf(h) < 0) h = homingTarget(p);
    p.homeTarget = h;
    p.homingLocked = !!h;
    if (!h) {
      if (state !== 'play') return false; // round over: fall normally
      // Wait in the air for the next chimney: drift to the right edge at flight height.
      p.vx = clamp((W - 60 - p.x) * 2, -400, 400);
      p.vy = clamp((HOMING_WAIT_Y - p.y) * 3, -300, 300);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      homingSparkle(p);
      return true;
    }

    const c = chimneyOf(h);
    const cx = c.x + c.w / 2;
    const dx = cx - p.x;
    // x: match the chimney's own speed (it scrolls left at `speed`) and ease out the gap,
    // with a top speed. Without the -speed part, the present would lag behind for ever.
    const vx = clamp(-speed + dx * HOMING_EASE, -HOMING_MAX_VX, HOMING_MAX_VX);
    // Wait at the right edge for a chimney that is still off screen.
    p.x = Math.min(W - 30, p.x + vx * dt);
    // y: hover above the opening until over the chimney, then drop in.
    const over = Math.abs(cx - p.x) < c.w / 2;
    const floor = c.y - HOMING_HOVER;
    let vy;
    if (over) vy = HOMING_DROP;
    else if (p.y > floor) vy = (floor - p.y) * 6;         // rise back above the chimney
    else vy = Math.min(p.vy + GRAVITY * dt, (floor - p.y) * 6 + 40); // fall, but slow near floor
    const prevY = p.y;
    p.y += vy * dt;
    p.vy = vy;
    p.vx = vx;
    p.rot += p.vr * dt;
    // Land when it crosses the opening while over the chimney.
    if (over && prevY <= c.y && p.y >= c.y) {
      p.y = c.y;
      hitChimney(h, c, p);
    } else if (over && p.y > c.y) {
      // Safety net (a very long frame): it is inside the chimney, so it counts.
      hitChimney(h, c, p);
    }
    if (!p.dead) homingSparkle(p);
    return true;
  }

  function homingSparkle(p) {
    if (Math.random() >= 0.5) return;
    const col = POWERS.homing.colors[Math.random() < 0.7 ? 0 : 1];
    trail.push({ x: p.x, y: p.y, vx: -speed * 0.3, vy: -20, life: 0.4, max: 0.4, s: 1.2, c: col });
  }

  // Points for a delivery, doubled while 'double' is active. Returns [points, suffix].
  function award(base) {
    const mult = hasPower('double') ? 2 : 1;
    const pts = base * mult;
    score += pts;
    return [pts, mult > 1 ? ' x2' : ''];
  }

  function hitChimney(h, c, p) {
    p.dead = true;
    h.delivered = true;
    h.deliveredBy = 'chimney';
    const cx = c.x + c.w / 2;
    if (state === 'play') {
      combo += 1;
      delivered += 1;
      // Golden chimney: 5 x the normal chimney points. award() then applies Double points.
      const base = 2 * combo * (h.golden ? GOLDEN_MULT : 1);
      const [pts, x2] = award(base);
      if (h.golden) addText(cx, c.y - 22, '+' + pts + ' GOLDEN!' + x2, '#ffd700', 38);
      else addText(cx, c.y - 18, '+' + pts + ' Chimney!' + x2, '#ffd166', 30);
      if (combo >= 3) addText(cx, c.y - (h.golden ? 64 : 52), combo + 'x combo!', '#ff8fab', 22);
      emitHud();
    }
    if (burst) {
      burst.spawn(cx, c.y, { count: 34, colors: ['#ffd700', '#fff3b0', '#ffffff', '#ffb703'], speed: 220 });
      burst.spawn(cx, c.y, { count: 10, colors: [p.color], speed: 120, stars: true });
      if (h.golden) {
        burst.spawn(cx, c.y, { count: 70, colors: ['#ffd700', '#ffffff', '#fff3b0'], speed: 380, life: 1.1, stars: true });
      }
    }
    sound('catch');
    if (h.golden && state === 'play') { sound('powerup'); shake = Math.max(shake, 6); }
  }

  // A roof hit on a house that wants a present: 1 point, the house counts as delivered
  // (so it costs no life), but the combo resets.
  function hitRoof(h, p) {
    p.dead = true;
    h.delivered = true;
    h.deliveredBy = 'roof';
    if (state === 'play') {
      if (combo > 1) addText(p.x, p.y - 48, 'combo lost', '#bcd3ff', 18);
      combo = 0;
      delivered += 1;
      const [pts, x2] = award(1);
      addText(p.x, p.y - 20, '+' + pts + ' Roof' + x2, '#ffffff', 24);
      emitHud();
    }
    if (burst) burst.spawn(p.x, p.y, { count: 16, colors: ['#ffffff', '#eef4ff', p.color], speed: 130, life: 0.6 });
    sound('click');
  }

  function missPresent(p) {
    p.dead = true;
    if (burst) burst.spawn(p.x, p.y, { count: 14, colors: ['#ffffff', '#dfe9ff', p.color], speed: 110, life: 0.5 });
    if (state === 'play') {
      if (combo > 1) addText(p.x, p.y - 20, 'combo lost', '#bcd3ff', 18);
      combo = 0;
      emitHud();
    }
    sound('miss');
  }

  function updateBirds(dt) {
    if (!bossOn()) birdTimer -= dt;
    if (birdTimer <= 0) {
      const level = Math.min(1, (speed - 180) / 250);
      birdTimer = 4.5 - level * 2.5 + Math.random() * 2;
      birds.push({ x: W + 40, baseY: MIN_Y + Math.random() * (MAX_Y - MIN_Y), y: 0,
                   vx: 90 + Math.random() * 80, amp: 15 + Math.random() * 25, ph: Math.random() * 6 });
    }
    for (const b of birds) {
      b.x -= (speed + b.vx) * dt;
      b.y = b.baseY + Math.sin(t * 2.5 + b.ph) * b.amp;
      if (state === 'play' && hurtTimer <= 0 && !b.hit) {
        // Hit box covers the sleigh (about 50 px behind centre) and the reindeer (about 125 px ahead).
        const dx = b.x - SLEIGH_X, dy = b.y - sleigh.y;
        if (dx > -50 && dx < 125 && Math.abs(dy) < 26) {
          b.hit = true;
          if (burst) burst.spawn(b.x, b.y, { count: 20, colors: ['#3a3a4a', '#888', '#ffffff'], speed: 200 });
          if (hasPower('shield')) breakShield();
          else loseLife('Ouch!', SLEIGH_X, sleigh.y - 40);
        }
      }
    }
    birds = birds.filter((b) => b.x > -60 && !b.hit);
  }

  // ---------- snowstorm ----------
  // Wind strength 0..1 during the 'on' phase: eases in over the first STORM_EASE s and
  // out over the last STORM_EASE s. `ahead` = seconds into the future (for the aim arc).
  function stormStrength(ahead) {
    if (!storm) return 0;
    const a = ahead || 0;
    // Seconds left in the 'on' phase at time `ahead`. During the warning, the 'on'
    // phase starts when the warning ends, so a present dropped then still feels it.
    const left = storm.phase === 'on' ? storm.left - a : STORM_DUR - (a - storm.left);
    if (left <= 0 || left > STORM_DUR) return 0;
    const done = STORM_DUR - left;
    return clamp(Math.min(done / STORM_EASE, left / STORM_EASE), 0, 1);
  }
  function stormWind(ahead) { return storm ? storm.dir * STORM_WIND * stormStrength(ahead) : 0; }

  function setSnowWind(k, dir) {
    if (snowBack && snowBack.setWind) snowBack.setWind(SNOW_WIND_BACK + (dir * 140 - SNOW_WIND_BACK) * k);
    if (snowFront && snowFront.setWind) snowFront.setWind(SNOW_WIND_FRONT + (dir * 260 - SNOW_WIND_FRONT) * k);
  }

  function clearStorm() {
    storm = null; stormTimer = STORM_FIRST; stormHudTick = 0; streaks = [];
    setSnowWind(0, 1);
  }

  function beginStormOn(dir) {
    storm = { phase: 'on', dir, left: STORM_DUR };
    shake = Math.max(shake, 4);
    sound('miss');
    stormHudTick = 0;
  }

  function updateStorm(dt) {
    if (state !== 'play') { if (storm) clearStorm(); return; }
    if (!storm) {
      if (!bossOn()) stormTimer -= dt; // no storm can start during a boss fight
      if (stormTimer <= 0) {
        storm = { phase: 'warn', dir: Math.random() < 0.5 ? -1 : 1, left: STORM_WARN };
        sound('click');
        emitHud();
      }
    } else {
      storm.left -= dt;
      if (storm.left <= 0) {
        if (storm.phase === 'warn') beginStormOn(storm.dir);
        else {
          storm = null;
          stormTimer = STORM_GAP_MIN + Math.random() * (STORM_GAP_MAX - STORM_GAP_MIN);
          setSnowWind(0, 1);
          emitHud();
        }
      }
    }
    if (storm) {
      setSnowWind(stormStrength(), storm.dir);
      stormHudTick -= dt;
      if (stormHudTick <= 0) { stormHudTick = HUD_TICK; emitHud(); }
    }
    // About 120 fast streak flakes while the wind blows; they thin out as it eases.
    const k = stormStrength();
    const want = Math.round(120 * k);
    while (streaks.length < want) streaks.push(makeStreak(true));
    for (let i = streaks.length - 1; i >= 0; i--) {
      const s = streaks[i];
      s.x += (storm ? storm.dir : 0) * s.v * dt - speed * 0.3 * dt;
      s.y += s.fall * dt;
      const out = s.y > H + 10 || s.x < -40 || s.x > W + 40;
      if (out) { if (streaks.length > want) streaks.splice(i, 1); else Object.assign(s, makeStreak(false)); }
    }
  }

  function makeStreak(anywhere) {
    const dir = storm ? storm.dir : 1;
    return { x: anywhere ? Math.random() * W : (dir > 0 ? -20 : W + 20) + (Math.random() - 0.5) * 40,
             y: anywhere ? Math.random() * H : Math.random() * H * 0.8,
             v: 380 + Math.random() * 260, fall: 90 + Math.random() * 120, len: 10 + Math.random() * 16 };
  }

  function drawStorm() {
    const k = storm && storm.phase === 'on' ? stormStrength() : 0;
    if (k <= 0 && !streaks.length) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(235,242,255,0.75)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    const dir = storm ? storm.dir : 1;
    ctx.beginPath();
    for (const s of streaks) {
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - dir * s.len, s.y - s.len * 0.25);
    }
    ctx.globalAlpha = 0.4 + 0.6 * k;
    ctx.stroke();
    ctx.restore();
  }

  // Test hook: starts a storm now, with no warning. dir must be exactly -1 or +1.
  function startStorm(dir) {
    if (state !== 'play' || (dir !== -1 && dir !== 1)) return false;
    beginStormOn(dir);
    emitHud();
    return true;
  }

  // Test hook: makes the next house that spawns golden (if it has a chimney).
  // Test hook: makes a chimney house golden. If one is on screen and not delivered, the
  // nearest one turns golden at once; otherwise the next chimney house that spawns does.
  function makeGolden() {
    if (state !== 'play') return false;
    const onScreen = houses.find((h) => h.hasChimney && !h.delivered && !h.golden &&
                                        h.x + h.w > SLEIGH_X && h.x < W);
    if (onScreen) onScreen.golden = true;
    else forceGolden = true;
    return true;
  }

  // ---------- boss: the Grumbler ----------
  // Phases: 'intro' (flies in, BOSS_INTRO s), 'fight', 'won' (BOSS_WON s, after a
  // BOSS_DEFEAT_ANIM s defeat animation inside 'fight'). While a boss is out, no new houses,
  // birds or storms come, and no house costs a life. Orbs keep coming.
  const bossOn = () => !!boss;
  const bossFight = () => !!boss && boss.phase === 'fight' && !boss.defeated;

  function clearBoss() {
    boss = null; coals = []; bossesBeaten = 0; nextBossAt = BOSS_FIRST;
  }

  function bossState() {
    if (!boss) return null;
    return { phase: boss.phase, hp: boss.hp, maxHp: boss.maxHp, mood: boss.mood,
             x: Math.round(boss.x), y: Math.round(boss.y), coals: coals.length,
             coalsThrown: boss.coalsThrown,
             bossesBeaten, nextBossAt };
  }

  function beginBoss() {
    const maxHp = BOSS_HP + BOSS_HP_STEP * bossesBeaten;
    boss = { phase: 'intro', x: W + 110, y: (BOSS_Y_MIN + BOSS_Y_MAX) / 2, hp: maxHp, maxHp,
             mood: 'idle', moodT: 0, phaseT: 0, throwT: BOSS_THROW_MAX, thrown: false, bonus: 0,
             defeated: false, hurtT: 0, hitCool: 0, coalsThrown: 0 };
    birds = [];
    shake = Math.max(shake, 5);
    sound('gameover');
    emitHud();
  }

  // Test hook: starts a boss if none is out, sets lives to 1, then takes the last life,
  // so the round ends as a loss to the Grumbler. False outside play.
  function loseToBoss() {
    if (state !== 'play' || bossEnding) return false;
    if (!boss || boss.phase === 'won') { boss = null; beginBoss(); }
    lives = 1;
    hurtTimer = 0;
    loseLife('Coal!', SLEIGH_X, sleigh.y - 40);
    return true;
  }

  // Test hook: starts the boss intro now. False outside play or while a boss is out.
  function startBoss() {
    if (state !== 'play' || boss) return false;
    beginBoss();
    return true;
  }

  function setMood(m) { boss.mood = m; boss.moodT = 0; }

  function updateBoss(dt) {
    if (state !== 'play') { if (boss || coals.length) { boss = null; coals = []; } return; }
    if (bossEnding) { updateBossEnding(dt); return; }
    if (!boss) {
      if (score >= nextBossAt) beginBoss();
      updateCoals(dt);
      return;
    }
    boss.phaseT += dt;
    boss.moodT += dt;
    const bobY = BOSS_Y_MIN + (BOSS_Y_MAX - BOSS_Y_MIN) * (0.5 + 0.5 * Math.sin(boss.phaseT * 0.9));

    if (boss.phase === 'intro') {
      const k = clamp(boss.phaseT / BOSS_INTRO, 0, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      boss.x = W + 110 + (BOSS_X - (W + 110)) * ease;
      boss.y += (bobY - boss.y) * Math.min(1, dt * 2);
      if (boss.phaseT >= BOSS_INTRO) { boss.phase = 'fight'; boss.phaseT = 0; boss.throwT = 1.2; emitHud(); }
    } else if (boss.phase === 'fight') {
      if (boss.defeated) {
        // Defeated animation: the Grumbler spins and sinks.
        if (boss.moodT >= BOSS_DEFEAT_ANIM) winBoss();
      } else {
        boss.x += (BOSS_X - boss.x) * Math.min(1, dt * 3);
        boss.y += (bobY - boss.y) * Math.min(1, dt * 3);
        // Hits never interrupt him: the hurt flash and the hit cooldown run on their own
        // timers, and the throw timer counts down in every mood.
        boss.hurtT = Math.max(0, boss.hurtT - dt);
        boss.hitCool = Math.max(0, boss.hitCool - dt);
        if (boss.mood === 'throw') {
          if (!boss.thrown && boss.moodT >= BOSS_THROW_AT) { throwCoal(); boss.thrown = true; }
          if (boss.moodT >= BOSS_THROW_END) setMood('idle');
        } else {
          boss.throwT -= dt;
          if (boss.throwT <= 0) {
            setMood('throw');
            boss.thrown = false;
            boss.throwT = BOSS_THROW_MIN + Math.random() * (BOSS_THROW_MAX - BOSS_THROW_MIN);
          }
        }
      }
    } else if (boss.phase === 'won') {
      boss.y += 120 * dt;
      if (boss.phaseT >= BOSS_WON) {
        boss = null;
        // Next boss at the next multiple of BOSS_STEP above the score (200 -> 400 -> 600).
        nextBossAt = (Math.floor(score / BOSS_STEP) + 1) * BOSS_STEP;
        nextHouseX = Math.max(nextHouseX, W + 60);
        emitHud();
      }
    }
    updateCoals(dt);
  }

  // Coal flies from the boss's hand toward where the sleigh is now, with a little gravity.
  // Lands of a volley: the y values the coals cross the sleigh's x at.
  // Safe = a y in the band, at least (COAL_HIT_DY + COAL_R) from every coal.
  // Returns the distance from y0 to the nearest safe y (Infinity if there is none).
  function nearestSafe(lands, y0) {
    const hit = COAL_HIT_DY + COAL_R + 2;
    let bestD = Infinity;
    for (let y = bandMin; y <= bandMax; y += 2) {
      if (lands.every((ly) => Math.abs(ly - y) >= hit)) bestD = Math.min(bestD, Math.abs(y - y0));
    }
    return bestD;
  }

  // A fair throw always has a way out. Try random scatter values (one for the whole
  // volley, so the gaps stay the same) and keep the first one whose nearest safe spot
  // the sleigh can reach in time. If none passes, use the fairest one.
  function fairScatter(offsets, aimY, T) {
    const reach = SLEIGH_DODGE * T * DODGE_MARGIN;
    let bestS = 0, bestD = Infinity;
    for (let i = 0; i < 12; i++) {
      const sc = (Math.random() * 2 - 1) * COAL_SCATTER;
      const d = nearestSafe(offsets.map((o) => aimY + o + sc), sleigh.y);
      if (d <= reach) return sc;
      if (d < bestD) { bestD = d; bestS = sc; }
    }
    return bestS;
  }

  // Coal flies from his hand toward where the sleigh will be. The aim leads the sleigh by
  // part of its up/down speed, so sitting still gets you hit but a late swerve still dodges.
  // Below half hp he throws 3 coals in a spread.
  function throwCoal() {
    const x0 = boss.x - 40, y0 = boss.y - 10;
    const tx = SLEIGH_X + 30;
    const T = Math.hypot(tx - x0, sleigh.y - y0) / COAL_SPEED;
    const lead = sleigh.vy * T * COAL_LEAD;
    const offsets = boss.hp <= boss.maxHp / 2 ? BOSS_SPREAD : [0];
    const scatter = fairScatter(offsets, sleigh.y + lead, T);
    for (const off of offsets) {
      const ty = sleigh.y + lead + off + scatter; // may fall outside the band: that is a miss
      // Aim so that, with gravity, the coal reaches (tx, ty) after T seconds.
      const vx = (tx - x0) / T;
      const vy = (ty - y0 - 0.5 * COAL_GRAVITY * T * T) / T;
      coals.push({ x: x0, y: y0, vx, vy, rot: Math.random() * 6, dead: false });
      boss.coalsThrown += 1;
    }
    sound('jump');
  }

  function updateCoals(dt) {
    for (const c of coals) {
      c.vy += COAL_GRAVITY * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += 6 * dt;
      if (state === 'play' && hurtTimer <= 0) {
        // Coal hits only the sleigh body (not the reindeer), widened by the coal radius.
        const dx = c.x - SLEIGH_X, dy = c.y - sleigh.y;
        if (dx > -50 - COAL_R && dx < 40 + COAL_R && Math.abs(dy) < COAL_HIT_DY + COAL_R) {
          c.dead = true;
          if (burst) burst.spawn(c.x, c.y, { count: 22, colors: ['#ff6b35', '#3a3a4a', '#ffd166'], speed: 210 });
          if (hasPower('shield')) breakShield();
          else { loseLife('Coal!', SLEIGH_X, sleigh.y - 40); hurtTimer = Math.max(hurtTimer, COAL_SAFE); }
        }
      }
      if (c.x < -30 || c.y > GROUND_Y) c.dead = true;
    }
    coals = coals.filter((c) => !c.dead);
  }

  // A present that enters the boss hit box: hp -1 (or -2 with Double points).
  function hitBoss(p) {
    if (!boss || boss.phase !== 'fight' || boss.defeated) return false;
    const sc = SC();
    const hb = sc && sc.bossHitBox ? sc.bossHitBox(boss.x, boss.y) : { x: boss.x - 38, y: boss.y - 62, w: 76, h: 100 };
    if (p.x < hb.x || p.x > hb.x + hb.w || p.y < hb.y || p.y > hb.y + hb.h) return false;
    p.dead = true;
    if (boss.hitCool > 0) {
      // Too soon after the last hit: the present bounces off and does no damage.
      if (burst) burst.spawn(p.x, p.y, { count: 8, colors: ['#ffffff', '#c8d4ff'], speed: 120, life: 0.4 });
      sound('click');
      return true;
    }
    boss.hitCool = BOSS_HIT_COOLDOWN;
    const dmg = hasPower('double') ? 2 : 1;
    boss.hp = Math.max(0, boss.hp - dmg);
    if (burst) burst.spawn(p.x, p.y, { count: 26, colors: ['#ffd166', '#ffffff', p.color], speed: 230, stars: true });
    addText(p.x, p.y - 30, dmg > 1 ? 'Bonk! x2' : 'Bonk!', '#ffd166', 26);
    sound('catch');
    if (boss.hp <= 0) {
      boss.defeated = true;
      setMood('defeated');
      coals = [];
      shake = Math.max(shake, 8);
    } else {
      boss.hurtT = BOSS_HURT_FLASH; // a flash only: it does not cancel a throw
    }
    emitHud();
    return true;
  }

  function winBoss() {
    boss.phase = 'won';
    boss.phaseT = 0;
    bossesBeaten += 1;
    // The bonus is awarded once, here. Double points does not apply to it.
    boss.bonus = BOSS_BONUS;
    score += BOSS_BONUS;
    lives = Math.min(MAX_LIVES, lives + 1);
    if (burst) {
      burst.spawn(boss.x, boss.y, { count: 90, colors: ['#ffd700', '#ffffff', '#fff3b0'], speed: 420, life: 1.3, stars: true });
      burst.spawn(boss.x, boss.y, { count: 40, colors: ['#ff4d6d', '#7cf5c4', '#7ab8ff'], speed: 300, life: 1.1 });
    }
    addText(boss.x, boss.y - 80, '+' + BOSS_BONUS + ' and an extra life!', '#ffd700', 30);
    sound('powerup');
    shake = Math.max(shake, 10);
    emitHud();
  }

  function drawBossScene() {
    const sc = SC();
    for (const c of coals) {
      if (sc && sc.drawCoal) sc.drawCoal(ctx, c.x, c.y, COAL_R, c.rot);
      else { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(c.x, c.y, COAL_R, 0, Math.PI * 2); ctx.fill(); }
    }
    if (!boss) return;
    // Show 'hurt' only while he is not throwing, so the throw animation always plays out.
    let mood = boss.mood, moodT = boss.moodT;
    if (mood === 'idle' && boss.hurtT > 0 && !bossEnding) { mood = 'hurt'; moodT = BOSS_HURT_FLASH - boss.hurtT; }
    const st = { mood, moodT, hp: boss.hp, maxHp: boss.maxHp };
    if (sc && sc.drawBoss) sc.drawBoss(ctx, boss.x, boss.y, t, st);
    else { ctx.fillStyle = '#4c8f3a'; ctx.beginPath(); ctx.arc(boss.x, boss.y, 40, 0, Math.PI * 2); ctx.fill(); }
    // Wind-up warning: a pulsing red glow and "!" at his throwing hand before the release.
    if (boss.mood === 'throw' && !boss.thrown && !boss.defeated) {
      const hx = boss.x - 40, hy = boss.y - 10;
      const pulse = 0.6 + 0.4 * Math.sin(t * 30);
      ctx.save();
      const g = ctx.createRadialGradient(hx, hy, 2, hx, hy, 26);
      g.addColorStop(0, `rgba(255,80,60,${(0.85 * pulse).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,80,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(hx, hy, 26, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawLabel('!', hx, hy - 34, '#ff5a4a', 30);
    }
    if ((boss.phase === 'fight' || boss.phase === 'intro') && !bossEnding) {
      const barX = W / 2 - 150; // centred on any screen width
      drawLabel('THE GRUMBLER', W / 2, 76, '#c8f5a0', 14);
      if (sc && sc.drawBossBar) sc.drawBossBar(ctx, barX, 92, 300, boss.hp, boss.maxHp, t);
      else {
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(barX, 92, 300, 10);
        ctx.fillStyle = '#7cd651'; ctx.fillRect(barX, 92, 300 * boss.hp / boss.maxHp, 10);
      }
    }
  }

  // ---------- power-ups ----------
  // Own keys only, so names such as "constructor" or "__proto__" are rejected.
  const isKind = (kind) => typeof kind === 'string' && Object.prototype.hasOwnProperty.call(POWERS, kind);

  // Shuffled bag: every kind comes up once, in random order, before any kind repeats.
  // A new bag never starts with the kind that came last, so no kind comes twice in a row.
  // 'heart' is skipped while lives are at the maximum.
  let bag = [], lastKind = null;
  function fillBag() {
    bag = Object.keys(POWERS);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    // pop() takes from the end, so move lastKind away from the end.
    if (bag.length > 1 && bag[bag.length - 1] === lastKind) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
  }
  function pickKind() {
    for (let tries = 0; tries < 20; tries++) {
      if (!bag.length) fillBag();
      const kind = bag.pop();
      if (kind === 'heart' && lives >= MAX_LIVES) continue; // dropped from this bag
      lastKind = kind;
      return kind;
    }
    return 'aim';
  }
  function updatePowerups(dt) {
    if (state !== 'play') { orb = null; orbWarn = null; return; }

    // Spawn: one orb at a time. The first comes at ORB_FIRST s, then one every
    // ORB_GAP_MIN to ORB_GAP_MAX s. Every kind, the first included, comes from the
    // shuffled bag. An edge warning shows for ORB_WARN s before each orb.
    if (!orb && !orbWarn) {
      orbTimer -= dt;
      if (orbTimer <= ORB_WARN) {
        const kind = pickKind();
        orbWarn = { kind, baseY: 60 + Math.random() * 180, left: Math.max(0, orbTimer) };
        sound('click');
      }
    }
    if (orbWarn) {
      orbWarn.left -= dt;
      if (orbWarn.left <= 0) {
        placeOrb(orbWarn.kind, W + 40, orbWarn.baseY);
        orbWarn = null;
        orbTimer = ORB_GAP_MIN + Math.random() * (ORB_GAP_MAX - ORB_GAP_MIN);
      }
    }
    if (orb) {
      orb.x -= speed * ORB_SPEED * dt;
      orb.y = orb.baseY + Math.sin(t * 2 + orb.ph) * 10;
      // Sparkle trail behind the orb, in its colour.
      if (Math.random() < 0.6) {
        const col = POWERS[orb.kind].colors[Math.random() < 0.7 ? 0 : 1];
        trail.push({ x: orb.x + 16 + Math.random() * 10, y: orb.y + (Math.random() - 0.5) * 22,
                     vx: -speed * 0.25 - Math.random() * 30, vy: (Math.random() - 0.5) * 25,
                     life: 0.4 + Math.random() * 0.5, max: 0.9, s: 1 + Math.random() * 1.8, c: col });
      }
      const dx = orb.x - SLEIGH_X, dy = orb.y - sleigh.y;
      if (dx > -50 - ORB_PICK_DX && dx < 125 + ORB_PICK_DX && Math.abs(dy) < ORB_PICK_DY) {
        const o = orb; orb = null;
        givePower(o.kind, o.x, o.y);
      } else if (orb.x < -40) orb = null;
    }

    // Count down the timed power-ups.
    let any = false, ended = false;
    for (const kind in powers) {
      powers[kind].left -= dt;
      if (powers[kind].left <= 0) { delete powers[kind]; ended = true; } else any = true;
    }
    hudTick -= dt;
    if (ended || (any && hudTick <= 0)) { hudTick = HUD_TICK; emitHud(); }
  }

  function placeOrb(kind, x, baseY) {
    orb = { kind, x, baseY, y: baseY, ph: Math.random() * 6 };
  }

  // Test hook: puts an orb of this kind on screen at x (y = 150), during play only.
  function spawnOrb(kind, x) {
    if (!isKind(kind) || state !== 'play') return false;
    orbWarn = null;
    placeOrb(kind, x == null ? W - 120 : x, 150);
    orb.ph = -t * 2; // sin(t * 2 + ph) = 0 now, so the orb starts at exactly y = 150
    orbTimer = ORB_GAP_MIN + Math.random() * (ORB_GAP_MAX - ORB_GAP_MIN);
    return true;
  }

  // Gives a power-up as if the sleigh collected an orb. Also the public test hook.
  function givePower(kind, x, y) {
    const def = isKind(kind) ? POWERS[kind] : null;
    if (!def || state !== 'play') return false;
    const px = x == null ? SLEIGH_X : x, py = y == null ? sleigh.y : y;
    if (kind === 'heart') {
      lives = Math.min(MAX_LIVES, lives + 1);
    } else {
      powers[kind] = { left: def.dur, total: def.dur }; // same kind again resets the timer
    }
    sound('powerup');
    if (burst) burst.spawn(px, py, { count: 30, colors: def.colors, speed: 200, stars: true });
    addText(px, py - 34, def.name + '!', def.colors[0], 26);
    hudTick = HUD_TICK;
    emitHud();
    return true;
  }

  function breakShield() {
    delete powers.shield;
    hurtTimer = 1.0; // short safe time so the next bird does not hit at once
    shake = 6;
    if (burst) burst.spawn(SLEIGH_X + 30, sleigh.y, { count: 26, colors: POWERS.shield.colors, speed: 240 });
    addText(SLEIGH_X, sleigh.y - 40, 'Shield broke!', POWERS.shield.colors[0], 24);
    sound('miss');
    emitHud();
  }

  function loseLife(msg, x, y) {
    if (state !== 'play') return;
    lives -= 1;
    combo = 0;
    hurtTimer = 1.5;
    shake = 12;
    addText(x, y, msg, '#ff6b6b', 26);
    sound('miss');
    emitHud();
    if (lives <= 0) {
      if (boss && boss.phase !== 'won' && !bossEnding) startBossEnding();
      else if (!bossEnding) gameOver();
    }
  }

  // The last life went during a boss fight: the Grumbler gloats, then flies off with his
  // sack, and only then does the round end. Input and new throws stop.
  function startBossEnding() {
    bossEnding = { t: 0, hp: boss.hp, maxHp: boss.maxHp };
    coals = [];
    presents = [];
    boss.mood = 'gloat'; boss.moodT = 0;
    addText(W / 2, H / 2 - 40, 'The Grumbler wins!', '#7cd651', 46);
    texts[texts.length - 1].life = texts[texts.length - 1].max = BOSS_ENDING;
    sound('gameover');
    const a = FX().Audio; if (a && a.stopMusic) a.stopMusic();
  }

  function updateBossEnding(dt) {
    bossEnding.t += dt;
    boss.moodT += dt;
    if (bossEnding.t > BOSS_GLOAT_STAY) boss.x += (300 + (bossEnding.t - BOSS_GLOAT_STAY) * 600) * dt; // flies off right
    boss.y += Math.sin(t * 6) * 0.6;
    if (bossEnding.t >= BOSS_ENDING) {
      const lost = { lostToBoss: true, bossHp: bossEnding.hp, bossMaxHp: bossEnding.maxHp };
      bossEnding = null;
      gameOver(lost);
    }
  }

  function gameOver(extra) {
    state = 'over';
    clearPowers();
    clearStorm();
    const beaten = bossesBeaten;
    boss = null; coals = []; bossEnding = null;
    const newBest = score > best;
    if (newBest) { best = score; saveBest(best); }
    const a = FX().Audio;
    if (a) { a.play('gameover'); if (a.stopMusic) a.stopMusic(); }
    emitHud();
    if (typeof api.onGameOver === 'function') api.onGameOver(Object.assign({ score, best, newBest, delivered, bossesBeaten: beaten, lostToBoss: false }, extra || {}));
  }

  function addText(x, y, str, color, size) {
    texts.push({ x, y, str, color, size, life: 1.1, max: 1.1 });
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- draw ----------
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    const sc = SC();

    if (sc && sc.drawSky) sc.drawSky(ctx, W, H, t);
    else { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#060a24'); g.addColorStop(1, '#2b2f6b'); ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40); }

    // The sky darkens during a storm (0.18 alpha at full strength), before the houses.
    const dark = storm && storm.phase === 'on' ? 0.18 * stormStrength() : 0;
    if (dark > 0) { ctx.fillStyle = `rgba(10,16,48,${dark.toFixed(3)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }

    if (snowBack) snowBack.draw(ctx);
    for (const c of clouds) {
      if (sc && sc.drawCloud) sc.drawCloud(ctx, c.x, c.y, c.s);
      else { ctx.fillStyle = 'rgba(200,210,255,0.12)'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 70 * c.s, 22 * c.s, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (sc && sc.drawHills) sc.drawHills(ctx, W, H, scrollX);

    if (sc && sc.drawGround) sc.drawGround(ctx, W, H, GROUND_Y, scrollX);
    else { ctx.fillStyle = '#e8f0ff'; ctx.fillRect(-20, GROUND_Y, W + 40, H - GROUND_Y + 20); }

    for (const h of houses) {
      if (sc && sc.drawHouse) sc.drawHouse(ctx, h, t);
      else drawHouseFallback(h);
    }
    if (groundLife) groundLife.draw(ctx, t);

    for (const p of presents) {
      if (sc && sc.drawPresent) sc.drawPresent(ctx, p.x, p.y, p.size, p.color, p.rot);
      else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-9, -9, 18, 18); ctx.fillStyle = '#ffd166'; ctx.fillRect(-2, -9, 4, 18); ctx.restore(); }
    }

    for (const b of birds) {
      if (sc && sc.drawBird) sc.drawBird(ctx, b.x, b.y, t + b.ph);
      else { ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.beginPath(); const f = Math.sin(t * 12 + b.ph) * 8; ctx.moveTo(b.x - 14, b.y - f); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x + 14, b.y - f); ctx.stroke(); }
    }

    drawBossScene();
    drawTrail();
    if (orb) drawOrb(orb);
    if (orbWarn) drawOrbWarning(orbWarn);
    // The arc follows normal physics, so hide it while homing gifts change the path.
    if (hasPower('aim') && !hasPower('homing') && state === 'play') drawAim();

    if (hasPower('shield')) drawShield();
    const blink = hurtTimer > 0 && Math.floor(hurtTimer * 12) % 2 === 0;
    if (!blink) {
      if (sc && sc.drawSleigh) sc.drawSleigh(ctx, SLEIGH_X, sleigh.y, t, sleigh.tilt);
      else { ctx.save(); ctx.translate(SLEIGH_X, sleigh.y); ctx.rotate(sleigh.tilt); ctx.fillStyle = '#c1121f'; ctx.fillRect(-40, -10, 80, 26); ctx.fillStyle = '#ffd166'; ctx.fillRect(-46, 16, 92, 4); ctx.restore(); }
    }

    if (burst) burst.draw(ctx);
    if (snowFront) snowFront.draw(ctx);
    drawStorm();
    drawTexts();
    ctx.restore();
  }

  function drawHouseFallback(h) {
    const top = GROUND_Y - h.bodyH;
    ctx.fillStyle = `hsl(${h.hue},35%,28%)`;
    ctx.fillRect(h.x, top, h.w, h.bodyH);
    ctx.fillStyle = '#f4f8ff';
    ctx.beginPath(); ctx.moveTo(h.x - 8, top); ctx.lineTo(h.x + h.w / 2, top - h.roofH); ctx.lineTo(h.x + h.w + 8, top); ctx.closePath(); ctx.fill();
    const c = chimneyOf(h);
    if (c) { ctx.fillStyle = '#8d3b2f'; ctx.fillRect(c.x, c.y, c.w, c.h); }
    ctx.fillStyle = h.hasChimney && !h.delivered ? '#ffd166' : '#334';
    ctx.fillRect(h.x + 18, top + 22, 22, 22); ctx.fillRect(h.x + h.w - 40, top + 22, 22, 22);
  }

  function drawOrb(o) {
    const sc = SC();
    const col = POWERS[o.kind].colors[0];
    if (sc && sc.drawPowerup) sc.drawPowerup(ctx, o.x, o.y, o.kind, t);
    else {
      // Fallback: glowing circle, radius 24, with a white ring.
      const r = 24 * (1 + Math.sin(t * 5) * 0.06);
      ctx.save();
      const g = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, r * 1.9);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(o.x, o.y, r * 1.9, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Label under the orb, in the kind's colour, with the floating-text outline.
    drawLabel(POWERS[o.kind].name, o.x, o.y + 44, col, 15);
  }

  function drawLabel(str, x, y, color, size) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px Nunito, system-ui, sans-serif`;
    const half = ctx.measureText(str).width / 2 + 6;
    const tx = Math.max(half, Math.min(W - half, x));
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(8,12,36,0.85)';
    ctx.strokeText(str, tx, y);
    ctx.shadowColor = color; ctx.shadowBlur = 10;
    ctx.fillStyle = color;
    ctx.fillText(str, tx, y);
    ctx.restore();
  }

  // Pulsing arrow at the right edge, at the orb's height, before the orb comes on screen.
  function drawOrbWarning(wn) {
    const col = POWERS[wn.kind].colors[0];
    const x = W - 28, y = wn.baseY;
    const pulse = 0.55 + 0.45 * Math.sin(t * 14);
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.5 * pulse;
    ctx.fillStyle = col;
    ctx.shadowColor = col; ctx.shadowBlur = 10 + 10 * pulse;
    const s = 12 + 3 * pulse;
    ctx.beginPath();
    ctx.moveTo(x + s, y);          // arrow points right, toward where the orb comes from
    ctx.lineTo(x - s * 0.6, y - s);
    ctx.lineTo(x - s * 0.2, y);
    ctx.lineTo(x - s * 0.6, y + s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    drawLabel(POWERS[wn.kind].name, W - 70, y + 30, col, 13);
  }

  // Simulates a present dropped now, with the same physics as drop() and updatePresents().
  // Houses scroll left at `speed` while the present falls, so the path is worked out
  // relative to the houses where they are now: x moves by (vx + speed) each second.
  // That puts the arc and the ring on the house the present will really land on.
  // The storm wind is part of the simulation, with the same ease in and out as in play.
  function aimPath() {
    const s = dropStart(), step = 0.03, pts = [];
    // During a boss fight the boss does not scroll, so no +speed for it; houses still do.
    const fight = bossFight();
    let relVx = s.vx + (fight ? 0 : speed);
    let x = s.x, y = s.y, vy = s.vy;
    const sc = SC();
    const hb = fight ? (sc && sc.bossHitBox ? sc.bossHitBox(boss.x, boss.y) : { x: boss.x - 38, y: boss.y - 62, w: 76, h: 100 }) : null;
    for (let i = 0; i < 200; i++) {
      const prevY = y;
      relVx += stormWind(i * step) * step;
      vy += s.g * step;
      x += relVx * step;
      y += vy * step;
      if (hb && x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) {
        pts.push({ x, y });
        return { pts, result: 'golden' };
      }
      if (fight && x > W + 20) { pts.push({ x, y }); return { pts, result: 'none' }; }
      for (const h of houses) {
        const where = landingOn(h, x, prevY, y);
        if (!where) continue;
        const c = chimneyOf(h);
        if (where === 'chimney') y = c.y;
        pts.push({ x, y });
        let result = 'none';
        if (!h.delivered && where === 'chimney') result = h.golden ? 'golden' : 'chimney';
        else if (!h.delivered && h.hasChimney) result = 'roof';
        return { pts, result };
      }
      if (y >= GROUND_Y - 6) { pts.push({ x, y: GROUND_Y - 6 }); return { pts, result: 'none' }; }
      pts.push({ x, y });
    }
    return { pts, result: 'none' };
  }

  const AIM_RING = { golden: '#fff1a8', chimney: '#ffd166', roof: '#ffffff', none: '#ff5a67' };

  function drawAim() {
    const path = aimPath();
    if (path.pts.length < 2) return;
    const s = dropStart();
    ctx.save();
    ctx.fillStyle = '#e8fff8';
    ctx.shadowColor = '#7cf5c4';
    ctx.shadowBlur = 8;
    // Dots about 12 px apart along the arc, fading with distance.
    let px = s.x, py = s.y, dist = 0, next = 12;
    const n = path.pts.length;
    for (let i = 0; i < n; i++) {
      const p = path.pts[i];
      dist += Math.hypot(p.x - px, p.y - py);
      px = p.x; py = p.y;
      while (dist >= next) {
        ctx.globalAlpha = 0.9 * (1 - (i / n) * 0.65);
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2); ctx.fill();
        next += 12;
      }
    }
    const end = path.pts[n - 1];
    const col = AIM_RING[path.result];
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 3;
    ctx.strokeStyle = col;
    ctx.shadowColor = col;
    const gold = path.result === 'golden';
    ctx.shadowBlur = gold ? 26 : path.result === 'chimney' ? 16 : 8;
    if (gold) ctx.lineWidth = 4;
    const r = (gold ? 15 : 10) + Math.sin(t * 8) * (gold ? 2.5 : 1.5);
    ctx.beginPath(); ctx.arc(end.x, end.y, r, 0, Math.PI * 2); ctx.stroke();
    if (gold) { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(end.x, end.y, r + 7, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  function drawShield() {
    const cx = SLEIGH_X + 35, cy = sleigh.y;
    const left = powers.shield.left;
    // Flicker in the last 2 seconds so the player knows it is about to end.
    const a = left < 2 ? 0.35 + 0.35 * (Math.sin(t * 20) > 0 ? 1 : 0) : 0.7;
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(cx, cy, 30, cx, cy, 105);
    g.addColorStop(0, 'rgba(122,184,255,0)');
    g.addColorStop(0.75, 'rgba(122,184,255,0.18)');
    g.addColorStop(1, 'rgba(207,230,255,0.55)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, 105, 52, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(207,230,255,0.8)';
    ctx.shadowColor = '#7ab8ff'; ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();
  }

  function drawTrail() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of trail) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.c || (Math.random() < 0.8 ? '#ffe9a8' : '#bde0ff');
      const s = p.s * (0.5 + a);
      ctx.fillRect(p.x - s * 2, p.y - 0.5, s * 4, 1);
      ctx.fillRect(p.x - 0.5, p.y - s * 2, 1, s * 4);
      ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const x of texts) {
      const k = x.life / x.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.font = `800 ${Math.round(x.size * (1 + (1 - k) * 0.25))}px Nunito, system-ui, sans-serif`;
      // Keep the whole text on screen: clamp its centre to half its width plus a margin.
      const half = ctx.measureText(x.str).width / 2 + 12;
      const tx = Math.max(half, Math.min(W - half, x.x));
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(8,12,36,0.85)';
      ctx.strokeText(x.str, tx, x.y);
      ctx.shadowColor = x.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = x.color;
      ctx.fillText(x.str, tx, x.y);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  // ---------- loop and public API ----------
  let last = 0, running = false;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - (last || now)) / 1000));
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // Sets the game width from the screen shape (width / height). Called by main.js on load and
  // on resize. Only the width changes: the height, flight band and hit boxes stay the same.
  function setAspect(ar) {
    const n = Number(ar);
    if (!Number.isFinite(n) || !canvas) return;
    const w = Math.round(H * Math.max(ASPECT_MIN, Math.min(ASPECT_MAX, n)));
    if (w === W) return;
    W = w;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    // New snow for the new width, with the same density and the current wind.
    const fx = FX();
    if (fx.Snow && snowBack && snowFront) {
      snowBack = new fx.Snow(W, H, { count: Math.round(90 * W / W_MIN), wind: snowBack.wind });
      snowFront = new fx.Snow(W, H, { count: Math.round(40 * W / W_MIN), wind: snowFront.wind });
    }
    if (groundLife) groundLife.width = W;
    if (state !== 'play') resetWorld(); // fill the new width with houses and clouds
  }

  function init(c) {
    canvas = c;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx = canvas.getContext('2d');
    best = loadBest();
    score = 0; combo = 0; lives = LIVES; delivered = 0;
    const fx = FX();
    if (fx.Snow) {
      snowBack = new fx.Snow(W, H, { count: 90, wind: SNOW_WIND_BACK });
      snowFront = new fx.Snow(W, H, { count: 40, wind: SNOW_WIND_FRONT });
    }
    if (fx.Burst) burst = new fx.Burst();
    const sc = SC();
    groundLife = sc && sc.GroundLife ? new sc.GroundLife(GROUND_Y) : null;
    resetWorld();
    bindInput();
    state = 'attract';
    emitHud();
    if (!running) { running = true; requestAnimationFrame(frame); }
  }

  function start() {
    if (!ctx) return;
    resetWorld();
    if (groundLife) groundLife.reset();
    score = 0; combo = 0; lives = LIVES; delivered = 0;
    state = 'play';
    emitHud();
  }

  window.SleighGame = api;
})();
