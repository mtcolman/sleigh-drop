// particles.js - snowfall and burst effects for a 2D canvas.
// Plain script, no modules. Exposes window.XmasFX.Snow and window.XmasFX.Burst.
//
// Usage:
//   const snow = new XmasFX.Snow(canvas.width, canvas.height, { count: 150 });
//   const bursts = new XmasFX.Burst();
//   // each frame (dt in seconds):
//   snow.update(dt); snow.draw(ctx);
//   bursts.update(dt); bursts.draw(ctx);
//   // on an event, e.g. a gift caught:
//   bursts.spawn(x, y, { count: 30, colors: ['#ffd700', '#ff3b3b'] });
//   // on canvas resize:
//   snow.resize(newWidth, newHeight);
(function () {
  'use strict';
  const XmasFX = (window.XmasFX = window.XmasFX || {});

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  class Snow {
    constructor(width, height, opts = {}) {
      this.width = width;
      this.height = height;
      this.count = opts.count ?? 120;
      this.wind = opts.wind ?? 20; // px per second, sideways
      this.color = opts.color ?? '#ffffff';
      this.flakes = [];
      for (let i = 0; i < this.count; i++) this.flakes.push(this._make(true));
    }

    _make(anywhere) {
      const r = rand(1, 3.5);
      return {
        x: rand(0, this.width),
        y: anywhere ? rand(0, this.height) : rand(-20, -5),
        r,
        speed: 20 + r * 18, // bigger flakes fall faster
        phase: rand(0, Math.PI * 2),
        sway: rand(10, 30),
        alpha: rand(0.5, 1),
      };
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
    }

    setWind(pxPerSecond) {
      this.wind = pxPerSecond;
    }

    update(dt) {
      for (const f of this.flakes) {
        f.phase += dt;
        f.y += f.speed * dt;
        f.x += (this.wind + Math.sin(f.phase) * f.sway) * dt;
        if (f.y > this.height + 5) Object.assign(f, this._make(false));
        if (f.x > this.width + 5) f.x = -5;
        if (f.x < -5) f.x = this.width + 5;
      }
    }

    draw(ctx) {
      ctx.save();
      ctx.fillStyle = this.color;
      for (const f of this.flakes) {
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  class Burst {
    constructor() {
      this.parts = [];
    }

    spawn(x, y, opts = {}) {
      const count = opts.count ?? 24;
      const colors = opts.colors ?? ['#ffd700', '#ff3b3b', '#3bff6b', '#ffffff'];
      const speed = opts.speed ?? 160;
      const life = opts.life ?? 0.8;
      for (let i = 0; i < count; i++) {
        const a = rand(0, Math.PI * 2);
        const s = rand(speed * 0.3, speed);
        this.parts.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life,
          maxLife: life,
          size: rand(2, 4),
          color: colors[(Math.random() * colors.length) | 0],
          star: opts.stars ?? Math.random() < 0.3,
        });
      }
    }

    update(dt) {
      const gravity = 220;
      for (const p of this.parts) {
        p.life -= dt;
        p.vy += gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.parts = this.parts.filter((p) => p.life > 0);
    }

    draw(ctx) {
      ctx.save();
      for (const p of this.parts) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        if (p.star) drawStar(ctx, p.x, p.y, p.size * 1.6);
        else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }

    clear() {
      this.parts = [];
    }
  }

  // Five-point star, filled with the current fillStyle.
  function drawStar(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
  }

  XmasFX.Snow = Snow;
  XmasFX.Burst = Burst;
  XmasFX.drawStar = drawStar;
})();
