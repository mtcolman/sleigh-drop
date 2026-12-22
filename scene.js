// scene.js - all drawing for "Sleigh Drop". Plain script, exposes window.XmasScene.
// Owner: the "Christmas HTML game helper files" session. Ask the owner for changes.
//
// Canvas: 960 x 540 logical px, GROUND_Y = 470. t = seconds. Angles in radians.
// API:
//   drawSky(ctx, w, h, t)                     night gradient, aurora, stars, moon
//   drawHills(ctx, w, h, scrollX)             3 parallax snow layers (0.2, 0.4, 0.6)
//   drawGround(ctx, w, h, groundY, scrollX)   snowy ground strip with sparkles
//   drawCloud(ctx, x, y, scale)               moonlit cloud, about 140 x 70 px at scale 1
//   makeHouse(x, groundY) -> house            random house (1 in 4 has no chimney). Fields:
//       x, w, bodyH (wall height), roofH, groundY, hasChimney, delivered, color, roofColor,
//       chimneyOffset, chimneyW, seed. h = bodyH (old name, kept for compatibility).
//       The game may move house.x every frame; nothing here caches positions.
//   drawHouse(ctx, house, t)
//   chimneyRect(house) -> {x, y, w, h} | null  hit box of the chimney opening; null if no chimney
//   roofY(house, px) -> y | null              y of the roof surface at x = px; groundY outside the roof
//   houseTopY(house) -> y                     highest point of the house (chimney top or roof peak)
//   drawSleigh(ctx, x, y, t, tilt)            (x, y) = sleigh centre; reindeer extend to about x + 125 (nose), sack to about x - 45
//   drawPresent(ctx, x, y, size, color, rot)  (x, y) = box centre; color = '#rrggbb'
//   drawBird(ctx, x, y, t)                    about 50 x 42 px (drawn at 1.4x), faces left
//   drawPowerup(ctx, x, y, kind, t)           glowing orb about 48 px across (radius 24), centred on (x, y).
//       kind: 'aim' (mint), 'multi' (gold), 'shield' (blue), 'heart' (red),
//       'double' (purple, x2 points), 'homing' (orange, present finds a chimney). No label text.
//   new GroundLife(groundY) -> .update(dt, speed) .draw(ctx, t) .reset()
//       fun scenes on the snow, one at a time at random gaps: 'penguins' (skating),
//       'elves' (snowball fight), 'bears' (polar bear and cub), 'snowman', 'rabbit'
//   drawGroundScene(ctx, kind, x, y, t)       draws one scene by name, (x, y) = centre at foot level
//   drawBoss(ctx, x, y, t, state)             the Grumbler boss on a storm cloud, about 120 x 130 px, faces left.
//       state = { mood: 'idle'|'throw'|'hurt'|'defeated'|'gloat', moodT: seconds in that mood }
//       'gloat' = he has won: grows 15% over 0.5 s, laughs, waves the sack. Move x to fly him off.
//   bossHitBox(x, y) -> {x, y, w, h}          hit box of the boss body, from the same geometry
//   drawCoal(ctx, x, y, r, rot)               glowing lump of coal the boss throws, r about 9
//   drawBossBar(ctx, x, y, w, hp, maxHp, t)   boss health bar, 10 px tall, no text
(function () {
  'use strict';
  const TAU = Math.PI * 2;

  // ---------- helpers ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  const HEX = /^#[0-9a-f]{6}$/i;
  function hexToRgb(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  // amt > 0 mixes toward white, amt < 0 toward black. Range -1..1. Needs '#rrggbb'.
  function shade(hex, amt) {
    if (!HEX.test(hex)) return hex;
    const [r, g, b] = hexToRgb(hex);
    const tgt = amt > 0 ? 255 : 0;
    const k = Math.abs(amt);
    const m = (c) => Math.round(c + (tgt - c) * k);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }

  // Soft additive glow. color can be hex or rgba().
  function glow(ctx, x, y, r, color, alpha) {
    if (alpha <= 0 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function pixelScale(ctx) {
    return ctx.getTransform ? Math.abs(ctx.getTransform().a) || 1 : 1;
  }

  // ---------- sky ----------
  let starCache = null;
  function getStars(w, h) {
    if (starCache && starCache.w === w && starCache.h === h) return starCache.stars;
    const rnd = mulberry32(1225);
    const stars = [];
    for (let i = 0; i < 170; i++) {
      const big = rnd() < 0.08;
      stars.push({
        x: rnd() * w,
        y: rnd() * h * 0.7,
        r: big ? 1.6 + rnd() * 0.8 : 0.4 + rnd() * 1.0,
        phase: rnd() * TAU,
        speed: 0.8 + rnd() * 2.5,
      });
    }
    starCache = { w, h, stars };
    return stars;
  }

  function drawAurora(ctx, w, h, t) {
    const bands = [
      { y: h * 0.16, amp: 22, rgb: '70,255,170', a: 0.2, sp: 0.25, k: 2 },
      { y: h * 0.25, amp: 28, rgb: '80,170,255', a: 0.14, sp: 0.18, k: 3 },
      { y: h * 0.11, amp: 16, rgb: '190,110,255', a: 0.11, sp: 0.32, k: 5 },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of bands) {
      const a = b.a * (0.7 + 0.3 * Math.sin(t * 0.5 + b.k));
      const g = ctx.createLinearGradient(0, b.y - b.amp, 0, b.y + b.amp + 90);
      g.addColorStop(0, `rgba(${b.rgb},0)`);
      g.addColorStop(0.25, `rgba(${b.rgb},${a})`);
      g.addColorStop(1, `rgba(${b.rgb},0)`);
      ctx.fillStyle = g;
      const yAt = (x) =>
        b.y + Math.sin(x * 0.003 * b.k + t * b.sp) * b.amp + Math.sin(x * 0.017 + t * b.sp * 1.7) * b.amp * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, yAt(0));
      for (let x = 16; x <= w + 16; x += 16) ctx.lineTo(x, yAt(x));
      for (let x = w + 16; x >= 0; x -= 16) ctx.lineTo(x, yAt(x) + 70 + Math.sin(x * 0.02 + t) * 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMoon(ctx, x, y, r) {
    glow(ctx, x, y, r * 6, 'rgba(150,180,255,0.45)', 1);
    glow(ctx, x, y, r * 2.2, 'rgba(255,250,220,0.55)', 1);
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, '#fffdf2');
    g.addColorStop(0.7, '#f3ecc8');
    g.addColorStop(1, '#d6cc98');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,140,100,0.22)';
    for (const [cx, cy, cr] of [[-0.3, -0.1, 0.18], [0.25, 0.22, 0.13], [0.1, -0.38, 0.09], [-0.12, 0.42, 0.1]]) {
      ctx.beginPath();
      ctx.arc(x + cx * r, y + cy * r, cr * r, 0, TAU);
      ctx.fill();
    }
  }

  function drawSky(ctx, w, h, t) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#03040f');
    g.addColorStop(0.45, '#0a1638');
    g.addColorStop(0.8, '#1a2d5e');
    g.addColorStop(1, '#2d3f73');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    drawAurora(ctx, w, h, t);

    ctx.save();
    for (const s of getStars(w, h)) {
      const a = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.r > 1.5) {
        const L = s.r * 4 * a;
        ctx.strokeStyle = '#cfe0ff';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(s.x - L, s.y);
        ctx.lineTo(s.x + L, s.y);
        ctx.moveTo(s.x, s.y - L);
        ctx.lineTo(s.x, s.y + L);
        ctx.stroke();
      }
    }
    ctx.restore();

    drawMoon(ctx, w * 0.8, h * 0.2, 42);
  }

  // ---------- hills ----------
  const HILL_LAYERS = [
    { speed: 0.2, base: 0.6, amp: 36, top: '#43568c', bottom: '#1f2d58', rim: 'rgba(200,215,255,0.35)', trees: 12, treeH: [16, 28], tree: '#1a284f', seed: 11 },
    { speed: 0.4, base: 0.7, amp: 26, top: '#6479b0', bottom: '#2a3b6b', rim: 'rgba(225,235,255,0.5)', trees: 15, treeH: [24, 40], tree: '#13203f', seed: 22 },
    { speed: 0.6, base: 0.8, amp: 18, top: '#94a8d8', bottom: '#4a5f96', rim: 'rgba(245,250,255,0.75)', trees: 9, treeH: [36, 58], tree: '#0c1530', seed: 33 },
  ];

  function drawPine(g, x, by, ht, color) {
    const wd = ht * 0.55;
    g.fillStyle = '#1a1210';
    g.fillRect(x - ht * 0.04, by - ht * 0.16, ht * 0.08, ht * 0.16);
    for (let i = 0; i < 3; i++) {
      const top = by - ht + i * ht * 0.22;
      const bot = by - ht * 0.14 - (2 - i) * ht * 0.22;
      const half = (wd / 2) * (0.55 + 0.225 * i);
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x + half, bot);
      g.lineTo(x - half, bot);
      g.closePath();
      g.fill();
      // snow on the tier
      const sh = (bot - top) * 0.4;
      g.fillStyle = 'rgba(235,242,255,0.85)';
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x + half * 0.42, top + sh);
      g.quadraticCurveTo(x, top + sh * 0.7, x - half * 0.42, top + sh);
      g.closePath();
      g.fill();
    }
  }

  function buildHillLayer(L, w, h, scale) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    const rnd = mulberry32(L.seed);
    const p = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    // Whole-number wave counts across w make the layer tile without a seam.
    const yAt = (x) =>
      L.base * h +
      L.amp * (0.6 * Math.sin((TAU * 2 * x) / w + p[0]) + 0.3 * Math.sin((TAU * 5 * x) / w + p[1]) + 0.15 * Math.sin((TAU * 9 * x) / w + p[2]));

    const grad = g.createLinearGradient(0, L.base * h - L.amp, 0, h);
    grad.addColorStop(0, L.top);
    grad.addColorStop(1, L.bottom);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, yAt(x));
    g.lineTo(w, yAt(w));
    g.lineTo(w, h);
    g.closePath();
    g.fill();

    g.strokeStyle = L.rim;
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) (x === 0 ? g.moveTo : g.lineTo).call(g, x, yAt(x) + 1);
    g.stroke();

    for (let i = 0; i < L.trees; i++) {
      const tx = rnd() * w;
      const th = L.treeH[0] + rnd() * (L.treeH[1] - L.treeH[0]);
      for (const off of [-w, 0, w]) {
        const xx = tx + off;
        if (xx > -40 && xx < w + 40) drawPine(g, xx, yAt(tx) + 4, th, L.tree);
      }
    }
    return c;
  }

  let hillCache = null;
  function drawHills(ctx, w, h, scrollX) {
    const scale = pixelScale(ctx);
    if (!hillCache || hillCache.w !== w || hillCache.h !== h || hillCache.scale !== scale) {
      hillCache = { w, h, scale, layers: HILL_LAYERS.map((L) => buildHillLayer(L, w, h, scale)) };
    }
    hillCache.layers.forEach((c, i) => {
      const L = HILL_LAYERS[i];
      const off = Math.round(((((scrollX || 0) * L.speed) % w) + w) % w);
      ctx.drawImage(c, -off, 0, w, h);
      ctx.drawImage(c, w - off, 0, w, h);
      // thin mist in front of each layer gives depth
      const mistY = L.base * h + L.amp;
      const mg = ctx.createLinearGradient(0, mistY - 40, 0, mistY + 20);
      mg.addColorStop(0, 'rgba(150,170,230,0)');
      mg.addColorStop(0.7, 'rgba(150,170,230,0.12)');
      mg.addColorStop(1, 'rgba(150,170,230,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(0, mistY - 40, w, 60);
    });
  }

  // ---------- ground ----------
  function drawGround(ctx, w, h, groundY, scrollX) {
    scrollX = scrollX || 0;
    const g = ctx.createLinearGradient(0, groundY - 8, 0, h);
    g.addColorStop(0, '#f4f8ff');
    g.addColorStop(0.25, '#d6e2fa');
    g.addColorStop(1, '#8a9fd0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) {
      const wx = x + scrollX;
      ctx.lineTo(x, groundY - 3 - Math.sin(wx * 0.021) * 2.5 - Math.sin(wx * 0.0067 + 1) * 3);
    }
    ctx.lineTo(w + 8, h);
    ctx.closePath();
    ctx.fill();

    // sparkles that move with the ground
    const sp = 23;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = Math.floor(scrollX / sp) - 1; i * sp - scrollX < w + sp; i++) {
      const tw = Math.sin(now * (1.5 + hash(i + 1) * 3) + i * 1.7);
      if (tw < 0.55) continue;
      const a = (tw - 0.55) / 0.45;
      const sx = i * sp - scrollX + hash(i) * sp;
      const sy = groundY + 6 + hash(i + 0.5) * (h - groundY - 12);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(sx - 0.8, sy - 0.8, 1.6, 1.6);
      ctx.fillStyle = `rgba(200,225,255,${a * 0.6})`;
      ctx.fillRect(sx - 3 * a, sy - 0.3, 6 * a, 0.6);
      ctx.fillRect(sx - 0.3, sy - 3 * a, 0.6, 6 * a);
    }
    ctx.restore();
  }

  // ---------- clouds ----------
  const PUFFS = [[-44, 6, 20], [-22, -8, 26], [6, -14, 30], [34, -4, 24], [56, 6, 16], [0, 8, 26]];
  function drawCloud(ctx, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale || 1, scale || 1);
    ctx.globalAlpha = 0.85;
    const g = ctx.createLinearGradient(0, -44, 0, 34);
    g.addColorStop(0, '#dbe4fb');
    g.addColorStop(0.55, '#8d9cc8');
    g.addColorStop(1, '#46548a');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (const [px, py, r] of PUFFS) {
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
  }

  // ---------- houses ----------
  const WALLS = ['#a04040', '#3d5a8a', '#6a5296', '#2f7a62', '#b07a3c', '#8a5440', '#4a6f8f'];
  const ROOFS = ['#3a2626', '#26324e', '#4e1f2c', '#2b3a2b', '#3d3048'];
  const BULBS = ['#ff4040', '#40ff70', '#ffd040', '#40a0ff', '#ff60e0'];
  const EAVE = 8; // roof overhang on each side, px

  function makeHouse(x, groundY) {
    const r = Math.random;
    const w = Math.round(110 + r() * 60);
    const bodyH = Math.round(70 + r() * 55);
    const chimneyW = Math.round(22 + r() * 6);
    // keep the chimney on one roof slope, away from the peak and the eaves
    const leftSide = r() < 0.5;
    const span = w * 0.5 - chimneyW - 14;
    const chimneyOffset = Math.round(leftSide ? 8 + r() * span * 0.8 : w * 0.5 + 6 + r() * span * 0.8);
    return {
      x,
      w,
      bodyH,
      h: bodyH,
      groundY,
      color: WALLS[(r() * WALLS.length) | 0],
      roofColor: ROOFS[(r() * ROOFS.length) | 0],
      hasChimney: r() >= 0.25,
      chimneyOffset,
      chimneyW,
      delivered: false,
      roofH: Math.round(w * (0.34 + r() * 0.14)),
      seed: (r() * 1e9) | 0,
    };
  }

  function roofH(house) {
    return house.roofH || Math.round(house.w * 0.4);
  }

  function bodyH(house) {
    return house.bodyH ?? house.h ?? 100;
  }

  function wallTop(house) {
    return house.groundY - bodyH(house);
  }

  function roofY(house, px) {
    const cx = house.x + house.w / 2;
    const half = house.w / 2 + EAVE;
    const d = Math.abs(px - cx);
    if (d > half) return house.groundY;
    return wallTop(house) - roofH(house) * (1 - d / half);
  }

  function chimneyGeom(house) {
    const cx = house.x + house.chimneyOffset;
    const cw = house.chimneyW;
    const yA = roofY(house, cx);
    const yB = roofY(house, cx + cw);
    const top = Math.min(yA, yB) - 22;
    const bottom = Math.max(yA, yB) + 2;
    return { x: cx, w: cw, top, bottom };
  }

  // Hit box of the chimney opening: the top of the chimney, a little wider than the gap.
  function chimneyRect(house) {
    if (!house.hasChimney) return null;
    const c = chimneyGeom(house);
    return { x: c.x - 2, y: c.top - 6, w: c.w + 4, h: 14 };
  }

  function houseTopY(house) {
    const peak = wallTop(house) - roofH(house);
    return house.hasChimney ? Math.min(peak, chimneyGeom(house).top - 4) : peak;
  }

  function drawSmoke(ctx, c, t, seed) {
    const ox = c.x + c.w / 2;
    for (let i = 0; i < 6; i++) {
      const life = (t * 0.35 + i / 6 + hash(seed + i) * 0.1) % 1;
      const px = ox + Math.sin(life * 5 + i) * 6 - life * 26;
      const py = c.top - 6 - life * 70;
      const r = 6 + life * 16;
      ctx.fillStyle = `rgba(190,200,225,${0.28 * (1 - life)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fill();
    }
  }

  function drawWreath(ctx, x, y, r) {
    ctx.save();
    ctx.lineWidth = r * 0.55;
    ctx.strokeStyle = '#1f6a34';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#e02828';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(x, y + r);
    ctx.lineTo(x - 4, y + r + 5);
    ctx.lineTo(x + 4, y + r + 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLights(ctx, house, t) {
    const x0 = house.x - EAVE + 3;
    const x1 = house.x + house.w + EAVE - 3;
    const n = Math.max(8, Math.round((x1 - x0) / 11));
    ctx.save();
    ctx.strokeStyle = 'rgba(20,20,20,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const px = x0 + ((x1 - x0) * i) / n;
      const py = roofY(house, px) + 4 + Math.abs(Math.sin((i * Math.PI) / 2)) * 3;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    for (let i = 0; i <= n; i++) {
      const px = x0 + ((x1 - x0) * i) / n;
      const py = roofY(house, px) + 6 + Math.abs(Math.sin((i * Math.PI) / 2)) * 3;
      const col = BULBS[(i + Math.floor(t * 2)) % BULBS.length];
      const on = 0.6 + 0.4 * Math.sin(t * 4 + i * 1.3);
      glow(ctx, px, py, 9, col, 0.5 * on);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWindow(ctx, x, y, w, h, lit, warm) {
    glow(ctx, x + w / 2, y + h / 2, w * 2.2, warm, 0.35 * lit);
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 1, x + w / 2, y + h / 2, w);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(1, warm);
    ctx.globalAlpha = 0.35 + 0.65 * lit;
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#2a1a12';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w / 2, y + h);
    ctx.moveTo(x, y + h / 2);
    ctx.lineTo(x + w, y + h / 2);
    ctx.stroke();
    // snow on the sill
    ctx.fillStyle = '#eef4ff';
    roundRect(ctx, x - 3, y + h - 1, w + 6, 4, 2);
    ctx.fill();
  }

  function drawHouse(ctx, house, t) {
    const { x, w, groundY } = house;
    const h = bodyH(house);
    const seed = house.seed || Math.round(w * 7 + h * 13);
    const top = wallTop(house);
    const rh = roofH(house);
    const cx = x + w / 2;
    const done = !!house.delivered;
    // deliveredBy: 'chimney' (full reward, the default) or 'roof' (smaller reward)
    const byRoof = done && house.deliveredBy === 'roof';
    const byChimney = done && !byRoof;

    // soft shadow on the snow
    ctx.save();
    ctx.fillStyle = 'rgba(10,20,50,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx + 10, groundY + 2, w * 0.62, 7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // chimney body goes behind the roof
    const c = house.hasChimney ? chimneyGeom(house) : null;
    const golden = !!house.golden && !!c;
    if (golden) {
      drawGoldChimneyBody(ctx, c);
    } else if (c) {
      const cg = ctx.createLinearGradient(c.x, 0, c.x + c.w, 0);
      cg.addColorStop(0, '#7a3a2c');
      cg.addColorStop(1, '#4a2018');
      ctx.fillStyle = cg;
      ctx.fillRect(c.x, c.top, c.w, c.bottom - c.top);
      ctx.strokeStyle = 'rgba(30,10,5,0.5)';
      ctx.lineWidth = 1;
      for (let by = c.top + 6; by < c.bottom; by += 6) {
        ctx.beginPath();
        ctx.moveTo(c.x, by);
        ctx.lineTo(c.x + c.w, by);
        ctx.stroke();
      }
    }

    // walls
    const wg = ctx.createLinearGradient(x, top, x + w, groundY);
    wg.addColorStop(0, shade(house.color, -0.15));
    wg.addColorStop(1, shade(house.color, -0.55));
    ctx.fillStyle = wg;
    ctx.fillRect(x, top, w, h);

    // windows
    const warm = done ? '#ffd860' : '#ffb340';
    const rows = h > 95 ? 2 : 1;
    const ww = 18;
    const wh = 20;
    const doorW = 22;
    const doorX = cx - doorW / 2 + (hash(seed) - 0.5) * w * 0.3;
    for (let row = 0; row < rows; row++) {
      const wy = top + 14 + row * (wh + 14);
      for (const wx of [x + 14, x + w - 14 - ww]) {
        const flick = done ? 1 : 0.75 + 0.25 * Math.sin(t * (2 + hash(seed + wx) * 3) + wx);
        const lit = hash(seed + row * 3 + wx) < 0.8 || done ? flick : 0.1;
        drawWindow(ctx, wx, wy, ww, wh, lit, warm);
      }
    }

    // door
    const doorH = Math.min(36, h - 20);
    const dg = ctx.createLinearGradient(doorX, 0, doorX + doorW, 0);
    dg.addColorStop(0, '#5a3420');
    dg.addColorStop(1, '#3a2012');
    ctx.fillStyle = dg;
    roundRect(ctx, doorX, groundY - doorH, doorW, doorH + 2, 4);
    ctx.fill();
    ctx.fillStyle = '#ffd770';
    ctx.beginPath();
    ctx.arc(doorX + doorW - 5, groundY - doorH / 2, 1.6, 0, TAU);
    ctx.fill();
    if (byChimney) drawWreath(ctx, doorX + doorW / 2, groundY - doorH + 10, 6);

    // roof
    const rg = ctx.createLinearGradient(0, top - rh, 0, top);
    rg.addColorStop(0, shade(house.roofColor, 0.1));
    rg.addColorStop(1, shade(house.roofColor, -0.3));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(x - EAVE, top + 2);
    ctx.lineTo(cx, top - rh);
    ctx.lineTo(x + w + EAVE, top + 2);
    ctx.closePath();
    ctx.fill();

    // snow on the roof, with a wavy lower edge
    ctx.fillStyle = '#f2f6ff';
    ctx.beginPath();
    ctx.moveTo(x - EAVE - 2, top + 2);
    ctx.lineTo(cx, top - rh - 4);
    ctx.lineTo(x + w + EAVE + 2, top + 2);
    const steps = 14;
    for (let i = steps; i >= 0; i--) {
      const px = x - EAVE + ((w + EAVE * 2) * i) / steps;
      const ry = roofY(house, px);
      const depth = 7 + hash(seed + i) * 6;
      ctx.lineTo(px, ry + depth);
    }
    ctx.closePath();
    ctx.fill();
    // icicles
    ctx.fillStyle = 'rgba(220,235,255,0.9)';
    for (let i = 0; i < 10; i++) {
      const px = x - EAVE + 4 + ((w + EAVE * 2 - 8) * (i + hash(seed + i * 9) * 0.5)) / 10;
      if (Math.abs(px - cx) < 10) continue;
      const len = 4 + hash(seed + i * 5) * 8;
      const ry = roofY(house, px) + 9;
      ctx.beginPath();
      ctx.moveTo(px - 1.5, ry);
      ctx.lineTo(px + 1.5, ry);
      ctx.lineTo(px, ry + len);
      ctx.closePath();
      ctx.fill();
    }

    drawLights(ctx, house, t);

    // chimney cap, snow and smoke go in front of the roof
    if (golden) {
      drawGoldChimneyTop(ctx, house, c, t, byChimney, byRoof);
    } else if (c) {
      ctx.fillStyle = '#5a2a20';
      ctx.fillRect(c.x - 3, c.top - 2, c.w + 6, 6);
      ctx.fillStyle = '#f2f6ff';
      roundRect(ctx, c.x - 4, c.top - 5, c.w + 8, 5, 2.5);
      ctx.fill();
      // dark opening with a warm glow inside
      ctx.fillStyle = '#140806';
      ctx.fillRect(c.x + 3, c.top - 3, c.w - 6, 3);
      glow(ctx, c.x + c.w / 2, c.top - 2, c.w * 0.9, '#ff7a20', done ? 0.15 : 0.45);
      drawSmoke(ctx, c, t, seed);
    }

    if (byChimney) {
      glow(ctx, cx, top - rh * 0.3, w * 0.9, '#ffe080', 0.18 + 0.06 * Math.sin(t * 3));
      // gold star above the chimney (above the roof peak if the house has no chimney)
      const sx = c ? c.x + c.w / 2 : cx;
      const sy = (c ? c.top : top - rh) - 26 + Math.sin(t * 2.5) * 2;
      drawGoldStar(ctx, sx, sy, golden ? 9 : 7, t);
    } else if (byRoof) {
      glow(ctx, cx, top - rh * 0.3, w * 0.7, '#ffc860', 0.1);
      drawRoofPresent(ctx, house, c);
    }
  }

  // ---------- golden chimney (house.golden = true) ----------
  function goldMetal(ctx, x0, x1) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, '#b8860b');
    g.addColorStop(0.3, '#fff3b0');
    g.addColorStop(0.55, '#ffd166');
    g.addColorStop(1, '#b8860b');
    return g;
  }

  function drawGoldChimneyBody(ctx, c) {
    ctx.fillStyle = goldMetal(ctx, c.x, c.x + c.w);
    ctx.fillRect(c.x, c.top, c.w, c.bottom - c.top);
    // engraved bands in place of bricks
    ctx.strokeStyle = 'rgba(120,80,0,0.45)';
    ctx.lineWidth = 1;
    for (let by = c.top + 7; by < c.bottom; by += 7) {
      ctx.beginPath();
      ctx.moveTo(c.x, by);
      ctx.lineTo(c.x + c.w, by);
      ctx.stroke();
    }
  }

  // Small crown, (x, y) = centre of its base. About 18 x 13 px.
  function drawCrown(ctx, x, y, t) {
    const pulse = 0.75 + 0.25 * Math.sin(t * 4);
    glow(ctx, x, y - 6, 26, '#ffd84a', 0.6 * pulse);
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(-9, -8);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(0, -12);
    ctx.lineTo(4.5, -4);
    ctx.lineTo(9, -8);
    ctx.lineTo(9, 0);
    ctx.closePath();
    ctx.fillStyle = goldMetal(ctx, -9, 9);
    ctx.fill();
    ctx.strokeStyle = '#7a5200';
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#ff3b5c'; // jewels
    for (const [jx, jy] of [[-9, -8], [0, -12], [9, -8]]) {
      ctx.beginPath();
      ctx.arc(jx, jy, 1.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // Cap, glow, rising sparkles and crown for a golden chimney.
  function drawGoldChimneyTop(ctx, house, c, t, byChimney, byRoof) {
    const mx = c.x + c.w / 2;
    // cap with a bright rim on the top edge, and a little snow
    ctx.fillStyle = goldMetal(ctx, c.x - 3, c.x + c.w + 3);
    ctx.fillRect(c.x - 3, c.top - 4, c.w + 6, 7);
    ctx.fillStyle = 'rgba(255,255,235,0.95)';
    ctx.fillRect(c.x - 3, c.top - 4, c.w + 6, 1.6);
    ctx.fillStyle = '#f2f6ff';
    roundRect(ctx, c.x - 1, c.top - 6.5, c.w * 0.45, 3, 1.5);
    ctx.fill();
    ctx.fillStyle = '#2a1a04'; // opening
    ctx.fillRect(c.x + 3, c.top - 2.4, c.w - 6, 2.4);

    // Remember when the chimney delivery first showed, for a short burst.
    if (byChimney && house._goldHitT == null) house._goldHitT = t;
    if (!byChimney) house._goldHitT = null;
    const since = byChimney ? t - house._goldHitT : -1;

    if (byChimney && since < 1.2) {
      // burst of gold stars that spreads out and fades
      const k = since / 1.2;
      glow(ctx, mx, c.top - 4, 40 + k * 40, '#ffd84a', 0.9 * (1 - k));
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10 - 0.5) * 2.6;
        const d = 8 + k * (40 + hash(i + 3) * 25);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = i % 2 ? '#fff3b0' : '#ffd166';
        drawStarShape(ctx, mx + Math.cos(a) * d, c.top - 4 + Math.sin(a) * d + k * k * 18, 3.6 * (1 - k * 0.5));
      }
      ctx.globalAlpha = 1;
    } else if (byChimney) {
      glow(ctx, mx, c.top - 4, 34, '#ffd84a', 0.35 + 0.05 * Math.sin(t * 2));
    } else {
      // soft pulsing glow and rising sparkles in place of grey smoke
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      glow(ctx, mx, c.top - 4, 40, '#ffd84a', byRoof ? 0.25 : 0.45 + 0.25 * pulse);
      if (!byRoof) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const life = (t * 0.6 + i / 4) % 1;
          const sx = mx + Math.sin(life * 6 + i * 2) * 7;
          const sy = c.top - 6 - life * 46;
          ctx.globalAlpha = 1 - life;
          ctx.fillStyle = '#ffe680';
          drawStarShape(ctx, sx, sy, 2.8 * (1 - life * 0.4));
        }
        ctx.restore();
        drawCrown(ctx, mx, c.top - 22 + Math.sin(t * 2.5) * 2, t);
      }
    }
  }

  function drawStarShape(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawGoldStar(ctx, x, y, r, t) {
    const pulse = 0.8 + 0.2 * Math.sin(t * 4);
    glow(ctx, x, y, r * 5, '#ffd84a', 0.55 * pulse);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 1.5) * 0.15);
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, 0.5, 0, 0, r);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.5, '#ffd84a');
    g.addColorStop(1, '#d08a10');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // A present resting on the roof slope, on the side away from the chimney.
  function drawRoofPresent(ctx, house, c) {
    const size = 14;
    const cx = house.x + house.w / 2;
    const leftSide = c ? c.x + c.w / 2 > cx : true;
    const half = house.w / 2 + EAVE;
    const k = roofH(house) / half; // roof slope
    const px = cx + (leftSide ? -1 : 1) * house.w * 0.24;
    const py = roofY(house, px) + 3; // sink a little into the roof snow
    const n = Math.hypot(1, k);
    const nx = (leftSide ? -k : k) / n; // outward normal of the slope
    const ny = -1 / n;
    const ang = leftSide ? -Math.atan(k) : Math.atan(k);
    const col = PRESENT_COLORS[(house.seed || 0) % PRESENT_COLORS.length];
    drawPresent(ctx, px + nx * size * 0.5, py + ny * size * 0.5, size, col, ang);
  }

  const PRESENT_COLORS = ['#e0303c', '#3b7dff', '#2fbf5a', '#b04ad8'];

  // ---------- sleigh: reindeer ----------
  // Two-part leg: upper and lower segment, swinging with the run cycle.
  function deerLeg(ctx, hx, hy, swing, color) {
    const kx = hx + Math.sin(swing) * 5;
    const ky = hy + 7;
    const fx = kx + Math.sin(swing - 0.9) * 5;
    const fy = ky + 7;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.fillStyle = '#1e140c'; // hoof
    ctx.beginPath();
    ctx.ellipse(fx + 0.8, fy + 0.6, 2.2, 1.5, 0, 0, TAU);
    ctx.fill();
  }

  function antler(ctx, bx, by, dir) {
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + dir * 2, by - 7, bx - dir * 2, by - 13);
    ctx.moveTo(bx + dir * 0.6, by - 5);
    ctx.quadraticCurveTo(bx + dir * 5, by - 7, bx + dir * 7, by - 11);
    ctx.moveTo(bx - dir * 0.6, by - 9);
    ctx.quadraticCurveTo(bx - dir * 5, by - 10, bx - dir * 7, by - 12);
    ctx.moveTo(bx - dir * 1.4, by - 12);
    ctx.lineTo(bx + dir * 1.5, by - 16);
    ctx.stroke();
  }

  function drawReindeer(ctx, x, y, t, phase, rudolph) {
    const cyc = t * 9 + phase;
    ctx.save();
    ctx.translate(x, y + Math.sin(cyc * 2) * 1.2);

    // far legs (darker), then near legs over the body
    deerLeg(ctx, -9, 3, cyc + Math.PI, '#3a2312');
    deerLeg(ctx, 9, 3, cyc, '#3a2312');

    // body: one smooth shape with a deep chest and a rounded rump
    const body = ctx.createLinearGradient(0, -9, 0, 9);
    body.addColorStop(0, '#b98052');
    body.addColorStop(0.6, '#86532c');
    body.addColorStop(1, '#5a361a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-17, -1);
    ctx.bezierCurveTo(-18, -8, -8, -9, 2, -8);
    ctx.bezierCurveTo(10, -8, 14, -10, 17, -15); // up into the neck
    ctx.lineTo(22, -12);
    ctx.bezierCurveTo(19, -5, 16, 2, 12, 5);
    ctx.bezierCurveTo(4, 8, -8, 8, -13, 5);
    ctx.bezierCurveTo(-16, 4, -17, 2, -17, -1);
    ctx.closePath();
    ctx.fill();
    // pale belly
    ctx.fillStyle = 'rgba(240,220,190,0.35)';
    ctx.beginPath();
    ctx.ellipse(1, 4, 9, 2.4, 0, 0, TAU);
    ctx.fill();
    // harness strap with a bell
    ctx.fillStyle = '#9a1c1c';
    ctx.beginPath();
    ctx.moveTo(12, -9);
    ctx.lineTo(15, -11);
    ctx.lineTo(18, 0);
    ctx.lineTo(15, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.arc(16.5, 2, 1.8, 0, TAU);
    ctx.fill();

    deerLeg(ctx, -12, 3, cyc + 0.6, '#5e3a1e');
    deerLeg(ctx, 11, 3, cyc + Math.PI + 0.6, '#5e3a1e');

    // tail
    ctx.fillStyle = '#f4ece0';
    ctx.beginPath();
    ctx.ellipse(-17.5, -4, 2.6, 3.4, -0.5, 0, TAU);
    ctx.fill();

    // head: skull plus a tapered snout
    const hg = ctx.createLinearGradient(18, -20, 28, -8);
    hg.addColorStop(0, '#b98052');
    hg.addColorStop(1, '#7a4a26');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(21, -16, 5.2, 4.4, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(22, -19);
    ctx.quadraticCurveTo(28, -17, 29, -13);
    ctx.quadraticCurveTo(27, -10.5, 22, -12);
    ctx.closePath();
    ctx.fill();
    // ear
    ctx.fillStyle = '#7a4a26';
    ctx.beginPath();
    ctx.ellipse(16.8, -18.5, 3.2, 1.4, -0.6, 0, TAU);
    ctx.fill();

    // antlers
    ctx.strokeStyle = '#e2cca4';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    antler(ctx, 19, -19.5, -1);
    antler(ctx, 22, -20, 1);

    // eye with a highlight
    ctx.fillStyle = '#120a04';
    ctx.beginPath();
    ctx.arc(23, -17, 1.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(23.2, -17.7, 0.6, 0.6);

    // nose
    if (rudolph) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 6);
      glow(ctx, 29, -13, 26, '#ff2020', 0.85 * pulse);
      glow(ctx, 29, -13, 9, '#ffc0b0', 0.9 * pulse);
      const ng = ctx.createRadialGradient(28.4, -13.8, 0.3, 29, -13, 3.2);
      ng.addColorStop(0, '#ffd0c8');
      ng.addColorStop(0.4, '#ff3838');
      ng.addColorStop(1, '#b00a0a');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(29, -13, 3.1, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = '#2a1408';
      ctx.beginPath();
      ctx.arc(29, -13, 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- sleigh: Santa ----------
  // (x, y) = centre of Santa's body. Faces right. About 34 x 46 px.
  function drawSanta(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    const sway = Math.sin(t * 3);

    // coat: rounded body, dark red edge to bright red middle
    const coat = ctx.createRadialGradient(-2, -3, 2, 0, 0, 16);
    coat.addColorStop(0, '#ff4a4a');
    coat.addColorStop(0.6, '#d21e24');
    coat.addColorStop(1, '#7c0a10');
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(-12, 10);
    ctx.bezierCurveTo(-16, 0, -12, -12, -2, -12);
    ctx.bezierCurveTo(9, -12, 15, -2, 13, 10);
    ctx.closePath();
    ctx.fill();

    // fur trim down the front of the coat
    ctx.fillStyle = '#f6f6f2';
    roundRect(ctx, 5, -9, 4.5, 19, 2.2);
    ctx.fill();

    // belt with a gold buckle
    ctx.fillStyle = '#18120e';
    ctx.fillRect(-13, 2, 26.5, 4.2);
    ctx.strokeStyle = '#ffd04a';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(3.5, 1.6, 6, 5);
    glow(ctx, 6.5, 4, 7, '#ffd04a', 0.35);

    // arm reaching forward to the reins
    const arm = ctx.createLinearGradient(0, -8, 0, 0);
    arm.addColorStop(0, '#e4282e');
    arm.addColorStop(1, '#8a0c12');
    ctx.fillStyle = arm;
    ctx.beginPath();
    ctx.moveTo(-1, -8);
    ctx.quadraticCurveTo(10, -9, 17, -5);
    ctx.lineTo(16, -0.5);
    ctx.quadraticCurveTo(8, -3, -1, -1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f6f6f2'; // cuff
    roundRect(ctx, 14.5, -6.2, 3.4, 6.4, 1.6);
    ctx.fill();
    ctx.fillStyle = '#1c1c1c'; // mitten
    ctx.beginPath();
    ctx.ellipse(20, -3, 3.2, 2.8, 0, 0, TAU);
    ctx.fill();

    // face
    const face = ctx.createRadialGradient(3, -21, 1, 3, -20, 8);
    face.addColorStop(0, '#ffdcc4');
    face.addColorStop(1, '#e8a888');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(3, -20, 7.2, 0, TAU);
    ctx.fill();
    // rosy cheek and nose
    ctx.fillStyle = 'rgba(240,90,90,0.55)';
    ctx.beginPath();
    ctx.arc(6.5, -18.2, 2.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f08a7a';
    ctx.beginPath();
    ctx.arc(9.4, -19.6, 1.8, 0, TAU);
    ctx.fill();

    // full fluffy beard: overlapping round curls
    const beard = [[-2, -15, 4.6], [2, -13, 5.2], [7, -14, 4.6], [-1, -10, 4.2], [4, -8.5, 4.6], [8.5, -10.5, 3.6], [1.5, -5.5, 3.4]];
    ctx.fillStyle = '#d8dce6'; // shadow layer gives depth
    for (const [bx, by, br] of beard) {
      ctx.beginPath();
      ctx.arc(bx + 0.6, by + 0.9, br, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    for (const [bx, by, br] of beard) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
    }
    // moustache: two curls under the nose
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath();
    ctx.ellipse(6.5, -16.6, 3.6, 1.9, -0.25, 0, TAU);
    ctx.ellipse(11, -16.8, 3, 1.7, 0.35, 0, TAU);
    ctx.fill();
    // eye: a happy closed curve
    ctx.strokeStyle = '#2a1a12';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(6.6, -21.6, 1.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    // eyebrow
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(4.6, -24);
    ctx.lineTo(8.6, -24.4);
    ctx.stroke();

    // hat flopping back, pompom swaying with t
    const tipX = -14 + sway * 2;
    const tipY = -31 + Math.cos(t * 3) * 1.2;
    const hat = ctx.createLinearGradient(-10, -36, 8, -24);
    hat.addColorStop(0, '#8a0c12');
    hat.addColorStop(0.5, '#e0262c');
    hat.addColorStop(1, '#b0141a');
    ctx.fillStyle = hat;
    ctx.beginPath();
    ctx.moveTo(-4, -25);
    ctx.bezierCurveTo(-2, -37, 6, -36, 10, -26);
    ctx.quadraticCurveTo(2, -33, tipX + 2, tipY + 1);
    ctx.quadraticCurveTo(-6, -29, -4, -25);
    ctx.closePath();
    ctx.fill();
    // hat fur band
    ctx.fillStyle = '#f6f6f2';
    ctx.beginPath();
    ctx.moveTo(-5.5, -24);
    ctx.quadraticCurveTo(3, -29, 11.5, -25.5);
    ctx.quadraticCurveTo(12.5, -22.5, 11, -21.5);
    ctx.quadraticCurveTo(3, -25, -5, -21);
    ctx.quadraticCurveTo(-6.8, -22, -5.5, -24);
    ctx.fill();
    // pompom
    const pg = ctx.createRadialGradient(tipX - 1, tipY - 1, 0.5, tipX, tipY, 4);
    pg.addColorStop(0, '#ffffff');
    pg.addColorStop(1, '#d4d8e2');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ---------- sleigh: sack, body, assembly ----------
  function drawSack(ctx, x, y) {
    // presents poking out of the top
    drawPresent(ctx, x - 7, y - 15, 9, '#3bd16f', -0.35);
    drawPresent(ctx, x + 5, y - 17, 10, '#4a8cff', 0.25);
    drawPresent(ctx, x - 1, y - 20, 8, '#ff3b5c', 0.05);
    const sg = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, 16);
    sg.addColorStop(0, '#b07a46');
    sg.addColorStop(0.7, '#7a4a24');
    sg.addColorStop(1, '#4a2a12');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 11);
    ctx.bezierCurveTo(x - 20, y - 6, x - 18, y + 12, x - 2, y + 13);
    ctx.bezierCurveTo(x + 14, y + 13, x + 17, y - 4, x + 9, y - 11);
    ctx.quadraticCurveTo(x, y - 8, x - 9, y - 11);
    ctx.closePath();
    ctx.fill();
    // fold lines
    ctx.strokeStyle = 'rgba(40,20,8,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 7);
    ctx.quadraticCurveTo(x - 9, y + 2, x - 6, y + 9);
    ctx.moveTo(x + 5, y - 7);
    ctx.quadraticCurveTo(x + 8, y + 1, x + 6, y + 8);
    ctx.stroke();
    // tie
    ctx.strokeStyle = '#d8b46a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 9);
    ctx.quadraticCurveTo(x, y - 6, x + 9, y - 9);
    ctx.stroke();
    ctx.fillStyle = '#d8b46a';
    ctx.beginPath();
    ctx.ellipse(x - 2, y - 7, 2.4, 1.6, 0.4, 0, TAU);
    ctx.ellipse(x + 2.5, y - 7, 2.4, 1.6, -0.4, 0, TAU);
    ctx.fill();
  }

  // Path of the sleigh body: high curved back, low seat, front rising into a scroll.
  function sleighBodyPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(-42, -14);
    ctx.bezierCurveTo(-46, -6, -42, 10, -32, 14);
    ctx.lineTo(16, 14);
    ctx.bezierCurveTo(28, 14, 36, 6, 36, -4);
    ctx.bezierCurveTo(36, -12, 28, -14, 26, -8);
    ctx.bezierCurveTo(24, -3, 30, -2, 30, -6);
    ctx.bezierCurveTo(28, 2, 20, 2, 14, 0);
    ctx.lineTo(-26, 0);
    ctx.bezierCurveTo(-32, 0, -34, -10, -42, -14);
    ctx.closePath();
  }

  function drawSleighBody(ctx) {
    const sg = ctx.createLinearGradient(0, -14, 0, 16);
    sg.addColorStop(0, '#ff3a42');
    sg.addColorStop(0.45, '#c8141e');
    sg.addColorStop(1, '#5e060c');
    ctx.fillStyle = sg;
    sleighBodyPath(ctx);
    ctx.fill();
    ctx.strokeStyle = '#ffcf4a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // gold trim stripe and side swirl
    ctx.beginPath();
    ctx.moveTo(-36, 7);
    ctx.bezierCurveTo(-12, 9, 8, 9, 26, 5);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(-8, 6.5, 3.2, Math.PI, TAU * 0.95);
    ctx.moveTo(4, 7);
    ctx.arc(8, 6.5, 3.2, Math.PI, TAU * 0.95);
    ctx.stroke();
    glow(ctx, 0, 7, 34, '#ffcf4a', 0.18);
    // shine highlight along the top edge
    ctx.save();
    sleighBodyPath(ctx);
    ctx.clip();
    const sh = ctx.createLinearGradient(0, -2, 0, 6);
    sh.addColorStop(0, 'rgba(255,255,255,0.4)');
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(-6, 2, 30, 3, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawRunners(ctx) {
    const rg = ctx.createLinearGradient(0, 14, 0, 24);
    rg.addColorStop(0, '#ffe58a');
    rg.addColorStop(1, '#b8861e');
    ctx.strokeStyle = rg;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    // struts
    ctx.moveTo(-24, 14);
    ctx.lineTo(-26, 21);
    ctx.moveTo(4, 14);
    ctx.lineTo(4, 21);
    // runner with a curl at the front and a small curl at the back
    ctx.moveTo(-34, 19);
    ctx.quadraticCurveTo(-38, 21, -35, 22.5);
    ctx.lineTo(30, 22.5);
    ctx.bezierCurveTo(44, 22.5, 46, 10, 38, 9);
    ctx.bezierCurveTo(33, 9, 33, 15, 37, 15);
    ctx.stroke();
  }

  function drawSleigh(ctx, x, y, t, tilt) {
    const bob = Math.sin(t * 2.4) * 3;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(tilt || 0);

    glow(ctx, 15, 0, 120, 'rgba(255,215,120,0.6)', 0.22);
    // soft shadow under the sleigh
    ctx.fillStyle = 'rgba(5,10,30,0.28)';
    ctx.beginPath();
    ctx.ellipse(40, 32, 80, 5, 0, 0, TAU);
    ctx.fill();

    // magic sparkle trail behind the sleigh
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const k = (t * 1.6 + i / 14) % 1;
      const sx = -42 - k * 90;
      const sy = 20 + Math.sin(k * 9 + i) * 6 + k * 12;
      ctx.fillStyle = `rgba(255,${200 + ((i * 5) % 55)},120,${(1 - k) * 0.85})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6 * (1 - k) + 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // harness poles and traces to the reindeer
    ctx.strokeStyle = '#6a4020';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(34, 8);
    ctx.lineTo(66, 6);
    ctx.moveTo(72, 5);
    ctx.lineTo(103, 4);
    ctx.stroke();

    drawReindeer(ctx, 99, 5, t, 0, true); // lead reindeer with the red nose
    drawReindeer(ctx, 62, 7, t, 1.6, false);

    drawSack(ctx, -27, -15);
    drawSanta(ctx, 0, -8, t);
    drawSleighBody(ctx);
    drawRunners(ctx);

    // reins from Santa's hand to both reindeer
    ctx.strokeStyle = '#c0242a';
    ctx.lineWidth = 1.1;
    const sag = Math.sin(t * 2.4 + 1) * 1.5;
    ctx.beginPath();
    ctx.moveTo(20, -11);
    ctx.quadraticCurveTo(50, -2 + sag, 79, -9);
    ctx.moveTo(79, -9);
    ctx.quadraticCurveTo(98, -6 + sag, 116, -11);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- presents ----------
  function drawPresent(ctx, x, y, size, color, rot) {
    const s = size || 20;
    const col = color || '#e0303c';
    const ribbon = '#ffd84a';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
    g.addColorStop(0, shade(col, 0.25));
    g.addColorStop(1, shade(col, -0.35));
    ctx.fillStyle = g;
    roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.08);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // ribbon cross
    const rw = s * 0.18;
    ctx.fillStyle = ribbon;
    ctx.fillRect(-rw / 2, -s / 2, rw, s);
    ctx.fillRect(-s / 2, -rw / 2, s, rw);
    // bow
    ctx.beginPath();
    ctx.ellipse(-s * 0.16, -s / 2 - s * 0.05, s * 0.17, s * 0.1, -0.5, 0, TAU);
    ctx.ellipse(s * 0.16, -s / 2 - s * 0.05, s * 0.17, s * 0.1, 0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = shade(ribbon, -0.3);
    ctx.beginPath();
    ctx.arc(0, -s / 2, s * 0.07, 0, TAU);
    ctx.fill();
    // shine
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-s / 2 + s * 0.08, -s / 2 + s * 0.08, s * 0.18, s * 0.3);
    ctx.restore();
  }

  // ---------- birds ----------
  // Bright red with a white outline and a 1.4x size, so birds are easy to see on the dark sky.
  // (They were dark blue-grey and hard to spot.) The hit box in game.js is unchanged.
  const BIRD_SCALE = 1.4;
  function drawBird(ctx, x, y, t) {
    const flap = Math.sin(t * 12 + x * 0.05);
    ctx.save();
    ctx.translate(x, y);
    glow(ctx, 0, 0, 40, 'rgba(255,90,90,0.7)', 0.35);
    ctx.scale(BIRD_SCALE, BIRD_SCALE);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    // far wing
    ctx.fillStyle = '#b3122a';
    ctx.beginPath();
    ctx.moveTo(-2, -2);
    ctx.quadraticCurveTo(4, -2 - flap * 14, 12, -4 - flap * 12);
    ctx.quadraticCurveTo(8, 0, 4, 1);
    ctx.closePath();
    ctx.fill();
    // body
    const g = ctx.createLinearGradient(0, -7, 0, 7);
    g.addColorStop(0, '#ff5a6a');
    g.addColorStop(1, '#d01a34');
    ctx.fillStyle = g;
    // body, tail and head as one outlined shape
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 6.5, 0, 0, TAU);
    ctx.moveTo(11, -1);
    ctx.lineTo(19, -5);
    ctx.lineTo(19, 4);
    ctx.closePath();
    ctx.moveTo(-6.5, -3);
    ctx.arc(-12, -3, 5.5, 0, TAU);
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#ffd030';
    ctx.beginPath();
    ctx.moveTo(-17, -4);
    ctx.lineTo(-23, -2);
    ctx.lineTo(-17, -1);
    ctx.closePath();
    ctx.fill();
    // angry eye: white with a dark pupil, so it shows on the red head
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-13, -4, 2.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1a0a10';
    ctx.beginPath();
    ctx.arc(-13.5, -4, 1.1, 0, TAU);
    ctx.fill();
    // near wing
    ctx.fillStyle = '#ff8a95';
    ctx.beginPath();
    ctx.moveTo(-4, -1);
    ctx.quadraticCurveTo(0, -4 - flap * 16, 8, -6 - flap * 15);
    ctx.quadraticCurveTo(6, 0, 2, 2);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // ---------- power-ups ----------
  // Colours match game.js and the HUD.
  const POWERUP_COLORS = {
    aim: '#7cf5c4',
    multi: '#ffd166',
    shield: '#7ab8ff',
    heart: '#ff4d6d',
    double: '#b48cff', // purple
    homing: '#ff8a3d', // orange
  };
  const SYMBOL_FILL = '#ffffff';
  const SYMBOL_EDGE = 'rgba(10,20,40,0.85)';

  // Fill and outline the current path: dark outline first, white symbol on top.
  function symbolPaint(ctx, lw) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = SYMBOL_EDGE;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.fillStyle = SYMBOL_FILL;
    ctx.fill();
  }

  // Thick white line with a dark outline, for crosshair and snowflake strokes.
  function symbolStroke(ctx, path, w) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    path();
    ctx.strokeStyle = SYMBOL_EDGE;
    ctx.lineWidth = w + 2.6;
    ctx.stroke();
    path();
    ctx.strokeStyle = SYMBOL_FILL;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  // Symbols are drawn for an orb of radius 24, centred on (0, 0). About 60% of the orb.
  function iconAim(ctx) {
    symbolStroke(ctx, () => {
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, TAU);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * 5, dy * 5);
        ctx.lineTo(dx * 14.5, dy * 14.5);
      }
    }, 3);
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, TAU);
    symbolPaint(ctx, 2.6);
  }

  // One gift: white box with a lid, a ribbon cross and a small bow, in the orb colour.
  function drawGiftSymbol(ctx, s, ribbon) {
    ctx.beginPath();
    ctx.rect(-s / 2, -s / 2 + 2, s, s - 2); // box
    ctx.rect(-s / 2 - 1.2, -s / 2 - 1, s + 2.4, 3.4); // lid
    symbolPaint(ctx, 2.6);
    ctx.fillStyle = ribbon;
    ctx.fillRect(-1.1, -s / 2 - 1, 2.2, s + 1);
    ctx.fillRect(-s / 2, 1, s, 2);
    // bow: two small triangles above the lid
    ctx.beginPath();
    ctx.moveTo(0, -s / 2 - 1);
    ctx.lineTo(-3.6, -s / 2 - 4.4);
    ctx.lineTo(-3.6, -s / 2 - 0.6);
    ctx.closePath();
    ctx.moveTo(0, -s / 2 - 1);
    ctx.lineTo(3.6, -s / 2 - 4.4);
    ctx.lineTo(3.6, -s / 2 - 0.6);
    ctx.closePath();
    ctx.strokeStyle = SYMBOL_EDGE;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fill();
  }

  function iconMulti(ctx) {
    // a fan of three gifts; the middle one sits higher and in front
    for (const [gx, gy, rot] of [[-10, 5, -0.22], [10, 5, 0.22], [0, -2.5, 0]]) {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      drawGiftSymbol(ctx, 10.5, '#c8901e');
      ctx.restore();
    }
  }

  function iconShield(ctx) {
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.quadraticCurveTo(7, -10.5, 12.5, -11);
    ctx.bezierCurveTo(12.5, 2, 8, 10, 0, 14.5);
    ctx.bezierCurveTo(-8, 10, -12.5, 2, -12.5, -11);
    ctx.quadraticCurveTo(-7, -10.5, 0, -14.5);
    ctx.closePath();
    symbolPaint(ctx, 2.8);
    // snowflake in the orb colour on the white shield
    ctx.strokeStyle = '#2a6ac8';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.moveTo(0, -0.5);
      ctx.lineTo(c * 7, s * 7 - 0.5);
      for (const side of [0.75, -0.75]) {
        ctx.moveTo(c * 4.2, s * 4.2 - 0.5);
        ctx.lineTo(c * 4.2 + Math.cos(a + side) * 2.6, s * 4.2 - 0.5 + Math.sin(a + side) * 2.6);
      }
    }
    ctx.stroke();
  }

  // 'double': a gift with a bold "x2" badge (presents are worth double points).
  function iconDouble(ctx) {
    ctx.save();
    ctx.translate(-5, 3);
    ctx.rotate(-0.12);
    drawGiftSymbol(ctx, 15, '#7a4ad8');
    ctx.restore();
    ctx.save();
    ctx.translate(7.5, -6);
    ctx.font = '900 15px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = SYMBOL_EDGE;
    ctx.strokeText('x2', 0, 0);
    ctx.fillStyle = SYMBOL_FILL;
    ctx.fillText('x2', 0, 0);
    ctx.restore();
  }

  // 'homing': a small gift on a curved arrow that dives into a chimney.
  function iconHoming(ctx) {
    // chimney with a cap
    ctx.beginPath();
    ctx.rect(3, 2, 10, 12);
    ctx.rect(1, -1.5, 14, 4);
    symbolPaint(ctx, 2.6);
    ctx.fillStyle = '#b0501a';
    ctx.fillRect(4.5, 5.5, 7, 1.4);
    ctx.fillRect(4.5, 9.5, 7, 1.4);
    // dotted path from top left, curving down into the chimney
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.quadraticCurveTo(-2, -18, 8, -5.5);
    };
    symbolStroke(ctx, path, 2.6);
    // arrow head pointing into the chimney
    ctx.beginPath();
    ctx.moveTo(8, -2.5);
    ctx.lineTo(3.2, -8.5);
    ctx.lineTo(11.5, -9.5);
    ctx.closePath();
    symbolPaint(ctx, 2.4);
    // the gift at the start of the path
    ctx.save();
    ctx.translate(-11, 2);
    ctx.rotate(-0.2);
    drawGiftSymbol(ctx, 9, '#c85a1a');
    ctx.restore();
  }

  function iconHeart(ctx) {
    ctx.save();
    ctx.translate(-2, 1);
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.bezierCurveTo(-16, 1, -12, -13, -5.5, -11.5);
    ctx.bezierCurveTo(-2, -10.8, 0, -8, 0, -6);
    ctx.bezierCurveTo(0, -8, 2, -10.8, 5.5, -11.5);
    ctx.bezierCurveTo(12, -13, 16, 1, 0, 12);
    ctx.closePath();
    symbolPaint(ctx, 2.8);
    ctx.restore();
    // small "+" at the top right
    ctx.beginPath();
    const px = 11;
    const py = -10;
    const a = 5.5;
    const b = 1.9;
    ctx.moveTo(px - b, py - a);
    ctx.lineTo(px + b, py - a);
    ctx.lineTo(px + b, py - b);
    ctx.lineTo(px + a, py - b);
    ctx.lineTo(px + a, py + b);
    ctx.lineTo(px + b, py + b);
    ctx.lineTo(px + b, py + a);
    ctx.lineTo(px - b, py + a);
    ctx.lineTo(px - b, py + b);
    ctx.lineTo(px - a, py + b);
    ctx.lineTo(px - a, py - b);
    ctx.lineTo(px - b, py - b);
    ctx.closePath();
    symbolPaint(ctx, 2.6);
  }

  // (x, y) = orb centre. Orb is about 48 px across (radius 24) and pulses about 6% with t.
  // No text is drawn: game.js draws the label.
  function drawPowerup(ctx, x, y, kind, t) {
    t = t || 0;
    const col = POWERUP_COLORS[kind] || POWERUP_COLORS.aim;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    const scale = 1 + 0.06 * pulse;
    const R = 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // strong outer glow so the orb stands out on dark sky and clouds
    glow(ctx, 0, 0, R * 3, col, 0.55 + 0.25 * pulse);
    glow(ctx, 0, 0, R * 1.6, '#ffffff', 0.18 + 0.1 * pulse);

    // orb body
    const og = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    og.addColorStop(0, shade(col, 0.55));
    og.addColorStop(0.6, col);
    og.addColorStop(1, shade(col, -0.45));
    ctx.fillStyle = og;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();

    // bright white outline ring, with a thin dark edge outside it
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(10,20,40,0.6)';
    ctx.beginPath();
    ctx.arc(0, 0, R + 1.2, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.save();
    if (kind === 'multi') iconMulti(ctx);
    else if (kind === 'shield') iconShield(ctx);
    else if (kind === 'heart') iconHeart(ctx);
    else if (kind === 'double') iconDouble(ctx);
    else if (kind === 'homing') iconHoming(ctx);
    else iconAim(ctx);
    ctx.restore();

    // glass shine
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(-R * 0.42, -R * 0.55, R * 0.28, R * 0.12, -0.6, 0, TAU);
    ctx.fill();

    // sparkles turning slowly round the orb
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const a = t * 1.2 + (i / 5) * TAU;
      const rr = R + 7 + Math.sin(t * 3 + i) * 2;
      const sx = Math.cos(a) * rr;
      const sy = Math.sin(a) * rr;
      const tw = 0.6 + 0.4 * Math.sin(t * 5 + i * 2);
      const L = 3.2 * tw;
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * tw})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sx - L, sy);
      ctx.lineTo(sx + L, sy);
      ctx.moveTo(sx, sy - L);
      ctx.lineTo(sx, sy + L);
      ctx.stroke();
      glow(ctx, sx, sy, 6, col, 0.6 * tw);
    }
    ctx.restore();
    ctx.restore();
  }

  // ---------- ground life: fun scenes on the snow ----------
  // Each scene sits on the ground and scrolls with the world. All motion comes from t,
  // so there is no state to keep. (x, y) = centre of the scene at foot level.
  function critterShadow(ctx, x, y, rx) {
    ctx.fillStyle = 'rgba(20,30,70,0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1, rx, rx * 0.18, 0, 0, TAU);
    ctx.fill();
  }

  // Penguin facing right when dir = 1. Feet at (0, 0). About 20 x 30 px.
  function drawPenguin(ctx, x, y, dir, lean, t, scarf) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    ctx.rotate(lean);
    // skate blades
    ctx.strokeStyle = '#c8d4e8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, 0.5);
    ctx.lineTo(7, 0.5);
    ctx.stroke();
    ctx.fillStyle = '#ff9a20'; // feet
    ctx.beginPath();
    ctx.ellipse(-1, -1.5, 3.5, 1.6, 0, 0, TAU);
    ctx.ellipse(4, -1.5, 3.5, 1.6, 0, 0, TAU);
    ctx.fill();
    // body
    const bg = ctx.createLinearGradient(-9, -26, 9, 0);
    bg.addColorStop(0, '#2a3148');
    bg.addColorStop(1, '#0c0f1c');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(1, -12, 9, 12.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f6f8ff'; // belly
    ctx.beginPath();
    ctx.ellipse(3.5, -10.5, 5.6, 9.5, 0.1, 0, TAU);
    ctx.fill();
    // head
    ctx.fillStyle = '#141828';
    ctx.beginPath();
    ctx.arc(2, -25, 6.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f6f8ff';
    ctx.beginPath();
    ctx.ellipse(4.5, -24.5, 3, 3.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(5, -25.5, 1.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffa21e'; // beak
    ctx.beginPath();
    ctx.moveTo(7.5, -25);
    ctx.lineTo(12, -23.6);
    ctx.lineTo(7.5, -22.5);
    ctx.closePath();
    ctx.fill();
    // flipper, flapping for balance
    ctx.fillStyle = '#1a1f33';
    ctx.save();
    ctx.translate(-4, -16);
    ctx.rotate(0.5 + Math.sin(t * 7) * 0.35);
    ctx.beginPath();
    ctx.ellipse(0, 6, 2.6, 7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (scarf) {
      ctx.fillStyle = '#e8283a';
      ctx.fillRect(-4, -20.5, 12, 3);
      ctx.beginPath();
      ctx.moveTo(-3, -19.5);
      ctx.lineTo(-11, -18 + Math.sin(t * 9) * 2);
      ctx.lineTo(-10, -15 + Math.sin(t * 9 + 1) * 2);
      ctx.lineTo(-2, -17.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Two penguins skating loops on a frozen pond. About 170 x 40 px.
  function scenePenguins(ctx, x, y, t) {
    const rx = 72;
    const ry = 9;
    const pg = ctx.createLinearGradient(0, y - ry, 0, y + ry);
    pg.addColorStop(0, '#bfe6ff');
    pg.addColorStop(1, '#6fa6dc');
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, y, rx + 5, ry + 3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; // shine on the ice
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x - 20, y - 2, 22, 2.5, 0, Math.PI * 1.1, Math.PI * 1.7);
    ctx.stroke();
    const skaters = [0, Math.PI].map((ph, i) => {
      const a = t * 1.3 + ph;
      return { a, px: x + Math.cos(a) * (rx - 16), py: y + Math.sin(a) * (ry - 3), i };
    });
    skaters.sort((p, q) => p.py - q.py); // the one further back is drawn first
    for (const s of skaters) {
      const dir = -Math.sin(s.a) >= 0 ? 1 : -1;
      // little sparkle trail from the blades
      glow(ctx, s.px - dir * 10, s.py, 7, '#ffffff', 0.35);
      drawPenguin(ctx, s.px, s.py, dir, Math.cos(s.a) * -0.18 * dir, t + s.i, s.i === 0);
    }
  }

  // Elf facing right when dir = 1. Feet at (0, 0). About 18 x 34 px.
  // arm: throwing arm angle (0 = straight up, negative = back). duck: 0..1 crouch.
  function drawElf(ctx, x, y, dir, arm, duck, hatColor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1 - duck * 0.25);
    // striped legs and curly shoes
    for (const lx of [-3, 3]) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx - 1.6, -9, 3.2, 8);
      ctx.fillStyle = '#e02838';
      for (let sy = -9; sy < -1; sy += 3) ctx.fillRect(lx - 1.6, sy, 3.2, 1.5);
      ctx.fillStyle = '#2a7a3a';
      ctx.beginPath();
      ctx.moveTo(lx - 2.5, -1.5);
      ctx.lineTo(lx + 4, -1.5);
      ctx.quadraticCurveTo(lx + 6.5, -2, lx + 5.5, -4.5);
      ctx.lineTo(lx + 3, 0.5);
      ctx.lineTo(lx - 2.5, 0.5);
      ctx.closePath();
      ctx.fill();
    }
    // tunic with a zigzag hem and a belt
    ctx.fillStyle = '#2fa84a';
    ctx.beginPath();
    ctx.moveTo(-5, -21);
    ctx.lineTo(5, -21);
    ctx.lineTo(8, -9);
    for (let i = 0; i < 4; i++) ctx.lineTo(8 - i * 4 - 2, -7 + (i % 2) * -2);
    ctx.lineTo(-8, -9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(-6.5, -13, 13, 2);
    ctx.fillStyle = '#ffd04a';
    ctx.fillRect(-1.5, -13.2, 3, 2.4);
    // throwing arm with a mitten
    ctx.save();
    ctx.translate(2, -19);
    ctx.rotate(arm);
    ctx.fillStyle = '#2fa84a';
    ctx.fillRect(-1.5, -9, 3, 9);
    ctx.fillStyle = '#e02838';
    ctx.beginPath();
    ctx.arc(0, -10, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
    // head with pointy ears
    ctx.fillStyle = '#f6c8a8';
    ctx.beginPath();
    ctx.moveTo(-4, -27);
    ctx.lineTo(-9, -30);
    ctx.lineTo(-4.5, -24.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -25.5, 4.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,100,100,0.5)';
    ctx.beginPath();
    ctx.arc(2.6, -24, 1.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(2.4, -26.5, 0.8, 0, TAU);
    ctx.fill();
    // floppy hat with a bell
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.moveTo(-5.5, -28);
    ctx.quadraticCurveTo(0, -40, -9, -38);
    ctx.quadraticCurveTo(0, -35, 5.5, -28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-6, -29.5, 12, 2.4);
    ctx.fillStyle = '#ffd04a';
    ctx.beginPath();
    ctx.arc(-9, -38, 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawSnowFort(ctx, x, y) {
    ctx.fillStyle = '#eef4ff';
    ctx.strokeStyle = 'rgba(120,145,200,0.5)';
    ctx.lineWidth = 1;
    for (const [bx, by, bw] of [[-13, -7, 9], [-4, -7, 9], [5, -7, 9], [-9, -13, 9], [0, -13, 9]]) {
      roundRect(ctx, x + bx, y + by, bw, 6.5, 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Two elves throwing snowballs at each other over their snow forts. About 170 x 70 px.
  function sceneElves(ctx, x, y, t) {
    const gap = 62;
    const P = 2.6; // seconds for one throw each way
    const u = (t % P) / P;
    const leftThrows = u < 0.5;
    const k = (u % 0.5) / 0.5; // 0..1 inside one throw
    const fromX = leftThrows ? x - gap + 8 : x + gap - 8;
    const toX = leftThrows ? x + gap - 10 : x - gap + 10;
    const windArm = k < 0.15 ? -2.4 * (k / 0.15) : k < 0.25 ? -2.4 + 3.6 * ((k - 0.15) / 0.1) : 1.2;
    const restArm = 0.6;
    const duck = k > 0.55 && k < 0.85 ? Math.sin(((k - 0.55) / 0.3) * Math.PI) : 0;

    critterShadow(ctx, x - gap, y, 14);
    critterShadow(ctx, x + gap, y, 14);
    drawElf(ctx, x - gap - 4, y, 1, leftThrows ? windArm : restArm, leftThrows ? 0 : duck, '#e02838');
    drawElf(ctx, x + gap + 4, y, -1, leftThrows ? restArm : windArm, leftThrows ? duck : 0, '#2a6ac8');
    drawSnowFort(ctx, x - gap + 10, y);
    drawSnowFort(ctx, x + gap - 10, y);

    // snowball in flight, then a puff where it lands
    if (k >= 0.2 && k < 0.75) {
      const f = (k - 0.2) / 0.55;
      const bx = fromX + (toX - fromX) * f;
      const by = y - 30 - Math.sin(f * Math.PI) * 42 + f * 12;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 3.2, 0, TAU);
      ctx.fill();
      glow(ctx, bx, by, 8, '#dfe9ff', 0.4);
    } else if (k >= 0.75) {
      const f = (k - 0.75) / 0.25;
      ctx.fillStyle = `rgba(255,255,255,${1 - f})`;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * (0.1 + 0.8 * (i / 5));
        ctx.beginPath();
        ctx.arc(toX + Math.cos(a) * f * 12, y - 16 + Math.sin(a) * f * 12, 2 * (1 - f) + 0.6, 0, TAU);
        ctx.fill();
      }
    }
  }

  // Polar bear walking left with a cub following. About 130 x 45 px.
  function drawBear(ctx, x, y, s, t) {
    const step = t * 4.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    critterShadow(ctx, 0, 0, 30);
    const fur = ctx.createLinearGradient(0, -34, 0, 0);
    fur.addColorStop(0, '#ffffff');
    fur.addColorStop(1, '#cfd8ea');
    // legs, swinging in pairs
    const legs = [[-16, 0], [-8, Math.PI], [12, Math.PI], [20, 0]];
    for (const [lx, ph] of legs) {
      const sw = Math.sin(step + ph) * 3;
      ctx.fillStyle = ph ? '#c2cde2' : '#e6ecf8';
      roundRect(ctx, lx - 4 + sw * 0.5, -14, 8, 14, 3.5);
      ctx.fill();
    }
    // body with a hump at the shoulders
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.moveTo(26, -10);
    ctx.bezierCurveTo(30, -26, 18, -32, 4, -30);
    ctx.bezierCurveTo(-8, -32, -18, -30, -22, -24);
    ctx.bezierCurveTo(-28, -20, -27, -10, -20, -8);
    ctx.lineTo(22, -8);
    ctx.closePath();
    ctx.fill();
    // head, low and forward (walking left)
    const nod = Math.sin(step * 2) * 1;
    ctx.beginPath();
    ctx.ellipse(-28, -22 + nod, 9, 7, -0.15, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-36, -19 + nod, 6, 4.2, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-24, -29 + nod, 2.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-41.5, -20 + nod, 1.8, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-31, -24 + nod, 1.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function sceneBears(ctx, x, y, t) {
    // a red scarf on the big bear makes it festive
    drawBear(ctx, x - 22, y, 1, t);
    ctx.fillStyle = '#d8202e';
    ctx.fillRect(x - 46, y - 25, 7, 9);
    ctx.beginPath();
    ctx.moveTo(x - 42, y - 18);
    ctx.lineTo(x - 36 + Math.sin(t * 6) * 2, y - 9);
    ctx.lineTo(x - 41, y - 9);
    ctx.closePath();
    ctx.fill();
    // the cub bounces a little as it trots behind
    drawBear(ctx, x + 45, y - Math.abs(Math.sin(t * 6)) * 2, 0.55, t * 1.5 + 1);
  }

  // Snowman whose top hat pops up and down, waving a stick arm. About 50 x 75 px.
  function sceneSnowman(ctx, x, y, t) {
    critterShadow(ctx, x, y, 22);
    const sg = (cx, cy, r) => {
      const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#c6d2ea');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
    };
    sg(x, y - 15, 17);
    sg(x, y - 41, 12);
    sg(x, y - 61, 9);
    // waving arm and still arm
    ctx.strokeStyle = '#5a3a1e';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const wave = Math.sin(t * 5) * 0.4;
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 44);
    ctx.lineTo(x - 26, y - 50);
    ctx.moveTo(x + 10, y - 44);
    ctx.lineTo(x + 10 + Math.cos(-0.9 + wave) * 18, y - 44 + Math.sin(-0.9 + wave) * 18);
    ctx.stroke();
    // buttons, eyes, carrot nose
    ctx.fillStyle = '#222';
    for (const by of [-46, -38, -22]) {
      ctx.beginPath();
      ctx.arc(x + 1, y + by, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x - 3, y - 63, 1.3, 0, TAU);
    ctx.arc(x + 4, y - 63, 1.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff8a1e';
    ctx.beginPath();
    ctx.moveTo(x, y - 60);
    ctx.lineTo(x - 11, y - 58);
    ctx.lineTo(x, y - 57.5);
    ctx.closePath();
    ctx.fill();
    // scarf
    ctx.fillStyle = '#2a8a4a';
    ctx.fillRect(x - 9, y - 54, 18, 3.5);
    ctx.fillRect(x + 3, y - 53, 4, 10);
    // top hat that hops up every few seconds
    const hop = Math.max(0, Math.sin(t * 2.2)) ** 6 * 9;
    ctx.save();
    ctx.translate(x, y - 69 - hop);
    ctx.rotate(Math.sin(t * 2.2) * 0.08);
    ctx.fillStyle = '#16161e';
    ctx.fillRect(-10, -1, 20, 3);
    ctx.fillRect(-6.5, -13, 13, 12);
    ctx.fillStyle = '#c81e28';
    ctx.fillRect(-6.5, -4, 13, 2.5);
    ctx.restore();
  }

  // A rabbit hopping along. About 60 x 30 px.
  function sceneRabbit(ctx, x, y, t) {
    const ph = (t * 1.8) % 1;
    const hop = Math.sin(ph * Math.PI);
    const hx = x;
    const hy = y - hop * 16;
    critterShadow(ctx, hx, y, 10 - hop * 4);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = '#f2f4fa';
    ctx.beginPath();
    ctx.ellipse(0, -7, 9, 6.5, -0.2 + hop * -0.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-8, -12, 4.5, 0, TAU);
    ctx.fill();
    ctx.beginPath(); // ears
    ctx.ellipse(-8, -20, 1.8, 6, -0.25 - hop * 0.3, 0, TAU);
    ctx.ellipse(-5.5, -20, 1.8, 6, 0.1 - hop * 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f4a8b8';
    ctx.beginPath();
    ctx.ellipse(-8, -20, 0.8, 4, -0.25 - hop * 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8.5, -8, 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-10, -13, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const GROUND_SCENES = [
    // walk = px/s the scene moves left over the snow, on top of the world scroll.
    // 0 = fixed to the ground. Walkers face left, so they must move faster than the ground.
    { kind: 'penguins', w: 170, walk: 0, draw: scenePenguins },
    { kind: 'elves', w: 180, walk: 0, draw: sceneElves },
    { kind: 'bears', w: 130, walk: 30, draw: sceneBears },
    { kind: 'snowman', w: 60, walk: 0, draw: sceneSnowman },
    { kind: 'rabbit', w: 90, walk: 45, draw: sceneRabbit },
  ];

  // GroundLife: spawns one fun scene at a time on the snow, at random gaps.
  // The scenes scroll with the world and are drawn in front of the houses' feet.
  // Usage (game.js):
  //   const life = new XmasScene.GroundLife(GROUND_Y);
  //   life.update(dt, speed);        // each frame; speed = world scroll speed in px/s
  //   life.draw(ctx, t);             // after drawHouse, before the presents
  //   life.reset();                  // on a new round (optional)
  class GroundLife {
    constructor(groundY, opts = {}) {
      this.groundY = groundY;
      this.width = opts.width ?? 960;
      this.minGap = opts.minGap ?? 4; // seconds between scenes
      this.maxGap = opts.maxGap ?? 9;
      this.reset();
    }

    reset() {
      this.items = [];
      this.timer = 2 + Math.random() * 2;
      this.last = '';
    }

    _spawn() {
      const pool = GROUND_SCENES.filter((s) => s.kind !== this.last);
      const s = pool[(Math.random() * pool.length) | 0];
      this.last = s.kind;
      this.items.push({ s, x: this.width + s.w / 2 + 10, y: this.groundY + 14 + Math.random() * 30, ph: Math.random() * 10 });
    }

    update(dt, speed) {
      for (const it of this.items) it.x -= ((speed || 0) + it.s.walk) * dt;
      this.items = this.items.filter((it) => it.x > -it.s.w);
      this.timer -= dt;
      // only one scene on screen at a time
      if (this.timer <= 0 && this.items.length === 0) {
        this._spawn();
        this.timer = this.minGap + Math.random() * (this.maxGap - this.minGap);
      }
    }

    draw(ctx, t) {
      for (const it of this.items) {
        ctx.save();
        it.s.draw(ctx, it.x, it.y, t + it.ph);
        ctx.restore();
      }
    }
  }

  // Draws one named scene directly, for previews and the title screen.
  function drawGroundScene(ctx, kind, x, y, t) {
    const s = GROUND_SCENES.find((g) => g.kind === kind);
    if (s) {
      ctx.save();
      s.draw(ctx, x, y, t);
      ctx.restore();
    }
  }

  // ---------- boss: the Grumbler ----------
  // An original grumpy, furry green present thief who floats on a storm cloud.
  // (x, y) = centre of the body. About 120 x 130 px with the cloud. Faces left (toward the sleigh).
  // state: { hp, maxHp, mood: 'idle' | 'throw' | 'hurt' | 'defeated', moodT (seconds in mood) }
  const BOSS = { bodyR: 34, cloudY: 46 };

  // Hit box for presents and the sleigh. Same geometry as the drawing.
  function bossHitBox(x, y) {
    return { x: x - 38, y: y - 62, w: 76, h: 100 };
  }

  function drawStormCloud(ctx, x, y, t, dark) {
    const puffs = [[-46, 6, 20], [-24, -4, 26], [4, -8, 30], [32, -2, 24], [52, 8, 17], [0, 10, 26]];
    const g = ctx.createLinearGradient(0, y - 40, 0, y + 30);
    g.addColorStop(0, dark ? '#6a6f8a' : '#9aa2c2');
    g.addColorStop(1, dark ? '#262a3e' : '#4a5274');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (const [px, py, r] of puffs) {
      const wob = Math.sin(t * 2 + px) * 1.5;
      ctx.moveTo(x + px + r, y + py);
      ctx.arc(x + px, y + py + wob, r, 0, TAU);
    }
    ctx.fill();
    // a small lightning flicker under the cloud now and then
    const f = Math.sin(t * 7.3) * Math.sin(t * 2.1);
    if (f > 0.85) {
      glow(ctx, x + 10, y + 30, 40, '#d8e4ff', (f - 0.85) * 4);
      ctx.strokeStyle = 'rgba(240,245,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 26);
      ctx.lineTo(x + 14, y + 38);
      ctx.lineTo(x + 6, y + 40);
      ctx.lineTo(x + 16, y + 54);
      ctx.stroke();
    }
  }

  // Lump of coal the boss throws. (x, y) = centre, r = radius (about 9; drawn a little larger
  // so it is easy to see). rot spins it, and also drives the flicker of the fire trail.
  function drawCoal(ctx, x, y, r, rot) {
    const R = r * 1.35;
    const flick = 0.8 + 0.2 * Math.sin((rot || 0) * 5);
    // fiery trail behind it (the coal flies left, so the trail goes right)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 1; i <= 5; i++) {
      const k = i / 5;
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.fillStyle = i < 3 ? '#ffb040' : '#ff4a1e';
      ctx.beginPath();
      ctx.arc(x + i * R * 0.9, y - i * R * 0.25, R * (1 - k * 0.6), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    glow(ctx, x, y, R * 4, '#ff3a10', 0.75 * flick);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    const g = ctx.createRadialGradient(-R * 0.3, -R * 0.3, 1, 0, 0, R);
    g.addColorStop(0, '#6a6a78');
    g.addColorStop(1, '#141418');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const rr = R * (0.8 + 0.25 * hash(i + 9));
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    // bright red outline so it stands out on the dark sky
    ctx.strokeStyle = `rgba(255,90,40,${0.9 * flick})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    // hot glowing cracks
    ctx.strokeStyle = '#ffd060';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-R * 0.5, -R * 0.1);
    ctx.lineTo(0, R * 0.05);
    ctx.lineTo(R * 0.45, -R * 0.3);
    ctx.moveTo(0, R * 0.05);
    ctx.lineTo(-R * 0.1, R * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  // Fur outline: a circle with small tufts, for a scruffy look.
  function furBlob(ctx, cx, cy, r, tufts, seed) {
    ctx.beginPath();
    for (let i = 0; i <= tufts * 2; i++) {
      const a = (i / (tufts * 2)) * TAU;
      const rr = i % 2 ? r : r + 3 + hash(seed + i) * 3;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
  }

  function drawBoss(ctx, x, y, t, state) {
    const st = state || {};
    const mood = st.mood || 'idle';
    const mt = st.moodT || 0;
    const hurt = mood === 'hurt' && mt < 0.4;
    const down = mood === 'defeated';
    // 'gloat': he has won. He grows a little, shakes with laughter and waves his sack.
    const gloat = mood === 'gloat';
    const laugh = gloat ? Math.abs(Math.sin(t * 14)) : 0;
    const bob = down ? mt * 40 : gloat ? -laugh * 4 : Math.sin(t * 1.8) * 6;
    const spin = down ? Math.min(mt, 2) * 2.5 : 0;
    ctx.save();
    ctx.translate(x, y + bob);
    if (gloat) {
      const g = 1 + Math.min(1, mt / 0.5) * 0.15;
      ctx.scale(g, g);
      glow(ctx, 0, -20, 110, '#8aff40', 0.25);
    }
    if (down) ctx.globalAlpha = Math.max(0, 1 - mt / 2);

    drawStormCloud(ctx, 0, BOSS.cloudY, t, !down);
    ctx.save();
    ctx.rotate(spin);
    if (hurt) ctx.translate(Math.sin(mt * 80) * 3, 0);

    // sack of stolen presents behind the body (held up high and shaken when he gloats)
    ctx.save();
    if (gloat) {
      ctx.translate(6, -26 - laugh * 6);
      ctx.rotate(Math.sin(t * 7) * 0.25);
    }
    ctx.fillStyle = '#6a5a3a';
    ctx.beginPath();
    ctx.ellipse(28, -10, 20, 24, 0.3, 0, TAU);
    ctx.fill();
    drawPresent(ctx, 30, -36, 12, '#ff3b5c', 0.4);
    drawPresent(ctx, 40, -28, 10, '#3bd16f', -0.3);
    if (gloat) drawPresent(ctx, 18, -38, 11, '#4a8cff', -0.2);
    ctx.restore();

    // furry green body, darker at the edge
    const body = ctx.createRadialGradient(-8, -12, 4, 0, 0, BOSS.bodyR + 6);
    body.addColorStop(0, hurt ? '#e8ff9a' : '#a8d84a');
    body.addColorStop(0.7, hurt ? '#c0e060' : '#5e9a22');
    body.addColorStop(1, '#2e5410');
    ctx.fillStyle = body;
    furBlob(ctx, 0, 2, BOSS.bodyR, 14, 3);
    ctx.fill();
    // a patched purple waistcoat, so it is clearly its own character
    ctx.fillStyle = '#5a2a7a';
    ctx.beginPath();
    ctx.moveTo(-22, -6);
    ctx.quadraticCurveTo(0, 2, 22, -6);
    ctx.lineTo(18, 28);
    ctx.quadraticCurveTo(0, 34, -18, 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a4ab0';
    ctx.fillRect(-12, 8, 8, 7);
    ctx.strokeStyle = '#d8c070';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(-12, 8, 8, 7);
    ctx.setLineDash([]);

    // throwing arm: winds back, then flings forward (left)
    let arm = gloat ? 2.4 + Math.sin(t * 9) * 0.4 : 0.4; // gloat: fist pumping in the air
    if (mood === 'throw') arm = mt < 0.35 ? 0.4 + (mt / 0.35) * 1.6 : 2 - Math.min(1, (mt - 0.35) / 0.15) * 3;
    ctx.save();
    ctx.translate(-20, -6);
    ctx.rotate(-arm);
    ctx.fillStyle = '#5e9a22';
    furBlob(ctx, -14, 0, 8, 7, 11);
    ctx.fill();
    ctx.fillStyle = '#4a7e18';
    ctx.beginPath();
    ctx.arc(-24, 0, 6, 0, TAU);
    ctx.fill();
    if (mood === 'throw' && mt < 0.45) drawCoal(ctx, -28, -2, 7, t * 4);
    ctx.restore();

    // head: wide, flat-topped, with long droopy ears
    ctx.fillStyle = body;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 26, -40, 14, 5, s * 0.5, 0, TAU);
      ctx.fill();
    }
    furBlob(ctx, 0, -40, 24, 12, 7);
    ctx.fill();
    // big bushy eyebrows that frown
    const frown = down ? -0.2 : hurt ? 0.1 : gloat ? -0.35 : 0.4;
    ctx.fillStyle = '#2e5410';
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * 9 - 2, -50);
      ctx.rotate(s * frown);
      ctx.fillRect(-8, -3, 16, 5);
      ctx.restore();
    }
    // eyes: orange with slit pupils that look toward the sleigh
    for (const s of [-1, 1]) {
      const ex = s * 9 - 2;
      ctx.fillStyle = '#ffd23a';
      ctx.beginPath();
      if (gloat) {
        // happy squint: upside-down arcs
        ctx.strokeStyle = '#1a1206';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, -41, 5, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        continue;
      }
      ctx.ellipse(ex, -43, 6, hurt || down ? 1.5 : 5, 0, 0, TAU);
      ctx.fill();
      if (!hurt && !down) {
        ctx.fillStyle = '#1a1206';
        ctx.fillRect(ex - 3, -46, 2, 6);
      }
    }
    glow(ctx, -2, -43, 26, '#ffd23a', down ? 0 : 0.25);
    // nose and a wide toothy grin (or a wobbly frown when hurt)
    ctx.fillStyle = '#3e7014';
    ctx.beginPath();
    ctx.ellipse(-6, -36, 5, 3.5, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1e3608';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (gloat) {
      // wide-open laughing mouth
      const open = 5 + laugh * 5;
      ctx.moveTo(-17, -26);
      ctx.quadraticCurveTo(-3, -24 + open * 2.4, 11, -26);
      ctx.closePath();
      ctx.fillStyle = '#3a0a10';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffbe8';
      for (const tx of [-11, -5, 1, 7]) ctx.fillRect(tx - 1.8, -26, 3.6, 3);
      ctx.fillStyle = '#e0506a'; // tongue
      ctx.beginPath();
      ctx.ellipse(-3, -26 + open * 1.4, 5, 2.4, 0, 0, TAU);
      ctx.fill();
    } else if (hurt || down) ctx.arc(-3, -20, 9, Math.PI * 1.15, Math.PI * 1.85);
    else ctx.arc(-3, -34, 14, Math.PI * 0.2, Math.PI * 0.8);
    if (!gloat) ctx.stroke();
    if (!hurt && !down && !gloat) {
      ctx.fillStyle = '#fffbe8';
      for (const tx of [-9, -3, 3]) {
        ctx.beginPath();
        ctx.moveTo(tx - 2.2, -23.5);
        ctx.lineTo(tx + 2.2, -23.5);
        ctx.lineTo(tx, -20);
        ctx.closePath();
        ctx.fill();
      }
    }
    // battered top hat, tilted
    ctx.save();
    ctx.translate(4, -64);
    ctx.rotate(0.25 + Math.sin(t * 1.8) * 0.05);
    ctx.fillStyle = '#2a1e30';
    ctx.fillRect(-14, 0, 28, 4);
    ctx.fillRect(-9, -18, 18, 18);
    ctx.fillStyle = '#c8202a';
    ctx.fillRect(-9, -5, 18, 3);
    ctx.restore();

    ctx.restore();
    ctx.restore();

    // a sparkle burst when hurt
    if (hurt) {
      const k = mt / 0.4;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#fff3b0';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        drawStarShape(ctx, x + Math.cos(a) * (30 + k * 30), y + bob - 10 + Math.sin(a) * (30 + k * 30), 4);
      }
      ctx.restore();
    }
  }

  // Boss health bar, for the top centre of the screen. No text: the game draws the name.
  function drawBossBar(ctx, x, y, w, hp, maxHp, t) {
    const k = Math.max(0, Math.min(1, hp / (maxHp || 1)));
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,30,0.75)';
    roundRect(ctx, x - 3, y - 3, w + 6, 16, 8);
    ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#3e7014');
    g.addColorStop(1, '#a8d84a');
    ctx.fillStyle = g;
    if (k > 0) {
      roundRect(ctx, x, y, w * k, 10, 5);
      ctx.fill();
    }
    glow(ctx, x + w * k, y + 5, 14, '#c8ff6a', 0.4 + 0.2 * Math.sin(t * 6));
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x - 3, y - 3, w + 6, 16, 8);
    ctx.stroke();
    ctx.restore();
  }

  window.XmasScene = {
    drawSky,
    drawHills,
    drawGround,
    drawCloud,
    makeHouse,
    drawHouse,
    chimneyRect,
    roofY,
    houseTopY,
    drawSleigh,
    drawPresent,
    drawBird,
    drawPowerup,
    GroundLife,
    drawBoss,
    bossHitBox,
    drawCoal,
    drawBossBar,
    drawGroundScene,
    shade,
    glow,
  };
})();
