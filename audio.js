// audio.js - sound effects and a looping jingle made with WebAudio. No sound files.
// Plain script, no modules. Exposes window.XmasFX.Audio.
//
// Browsers block audio until the user interacts, so call XmasFX.Audio.unlock()
// from a click or keydown handler (for example the "Start" button).
//
// Usage:
//   XmasFX.Audio.unlock();
//   XmasFX.Audio.play('catch');     // 'catch' | 'miss' | 'jump' | 'powerup' | 'gameover' | 'click'
//   XmasFX.Audio.startMusic();      // loops a short original sleigh-bell tune
//   XmasFX.Audio.stopMusic();
//   XmasFX.Audio.setMuted(true);    // XmasFX.Audio.toggleMute() returns the new muted state
(function () {
  'use strict';
  const XmasFX = (window.XmasFX = window.XmasFX || {});

  let ctx = null;
  let master = null;
  let muted = false;
  let musicTimer = null;
  // Music goes through its own gain node (musicBus), so stopMusic can fade it out at once.
  // musicNodes = notes already booked ahead of time; stopMusic stops them too.
  let musicBus = null;
  let musicNodes = [];
  let musicNext = 0; // audio time where the next loop starts

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function tone(freq, start, dur, type = 'square', vol = 0.3, slideTo = null, out = master) {
    if (!ctx) return null;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    return osc;
  }

  // Short noise hit that sounds like a sleigh bell.
  function bell(start, vol = 0.15, out = master) {
    if (!ctx) return null;
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6000;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(hp).connect(g).connect(out);
    src.start(start);
    return src;
  }

  const SFX = {
    catch(t) {
      tone(880, t, 0.08, 'triangle', 0.3);
      tone(1320, t + 0.06, 0.12, 'triangle', 0.3);
      bell(t, 0.1);
    },
    miss(t) {
      tone(300, t, 0.25, 'sawtooth', 0.2, 120);
    },
    jump(t) {
      tone(400, t, 0.15, 'square', 0.15, 800);
    },
    powerup(t) {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.07, 0.12, 'triangle', 0.25));
    },
    gameover(t) {
      [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.18, 0.3, 'triangle', 0.25));
    },
    click(t) {
      tone(1000, t, 0.04, 'square', 0.1);
    },
  };

  function play(name) {
    if (!ctx || muted) return;
    const fn = SFX[name];
    if (fn) fn(ctx.currentTime);
  }

  // Original melody (not a known song): [MIDI note, beats]. 0 = rest.
  const MELODY = [
    [72, 1], [76, 1], [79, 1], [76, 1], [77, 1], [74, 1], [71, 2],
    [69, 1], [72, 1], [76, 1], [74, 1], [72, 2], [0, 2],
    [72, 1], [76, 1], [79, 1], [81, 1], [79, 1], [77, 1], [76, 2],
    [74, 1], [71, 1], [74, 1], [76, 1], [72, 2], [0, 2],
  ];
  const BEAT = 0.22; // seconds per beat

  function midi(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  function keepNode(n) {
    if (!n) return;
    n.onended = () => {
      musicNodes = musicNodes.filter((m) => m !== n);
    };
    musicNodes.push(n);
  }

  // Books one pass of the melody at musicNext, then wakes up about 0.3 s before
  // the pass ends to book the next one. The loop runs on audio time, so it does not drift.
  function scheduleLoop() {
    if (!ctx || !musicBus) return;
    let t = Math.max(musicNext, ctx.currentTime + 0.05);
    for (const [note, len] of MELODY) {
      if (note) keepNode(tone(midi(note), t, len * BEAT * 0.9, 'triangle', 0.12, null, musicBus));
      t += len * BEAT;
    }
    let beats = 0;
    let bt = Math.max(musicNext, ctx.currentTime + 0.05);
    for (const [, len] of MELODY) {
      if (beats % 2 === 0) keepNode(bell(bt, 0.05, musicBus));
      bt += len * BEAT;
      beats += len;
    }
    musicNext = t;
    const wait = Math.max(0.05, musicNext - ctx.currentTime - 0.3);
    musicTimer = setTimeout(scheduleLoop, wait * 1000);
  }

  function startMusic() {
    if (!ctx || musicTimer) return; // already playing: never start a second copy
    musicBus = ctx.createGain();
    musicBus.gain.value = 1;
    musicBus.connect(master);
    musicNext = 0;
    scheduleLoop();
  }

  // Stops the music now: cancels the next pass, fades out quickly, and stops every
  // note that was already booked, so nothing keeps playing over the game-over sound.
  function stopMusic() {
    clearTimeout(musicTimer);
    musicTimer = null;
    if (!ctx || !musicBus) return;
    const now = ctx.currentTime;
    const bus = musicBus;
    musicBus = null;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + 0.08);
    for (const n of musicNodes) {
      try {
        n.stop(now + 0.1);
      } catch (e) {
        // already stopped
      }
    }
    musicNodes = [];
    setTimeout(() => bus.disconnect(), 200);
  }

  function setMuted(m) {
    muted = !!m;
    if (master) master.gain.value = muted ? 0 : 0.35;
  }

  function toggleMute() {
    setMuted(!muted);
    return muted;
  }

  XmasFX.Audio = { unlock, play, startMusic, stopMusic, setMuted, toggleMute, isMuted: () => muted };
})();
