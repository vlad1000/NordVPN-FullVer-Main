/*
 * BLITZ — Orbit Protocol
 * Game simulation: orbit physics, enemy waves, scoring, overdrive, pickups.
 * The canvas renderer lives in render.js and only reads public state.
 */

import {
  DIFFICULTIES,
  TAU,
  WAVE_DURATION,
  DASH_TIME,
  DASH_COOLDOWN,
  OVERDRIVE_TIME,
  COMBO_WINDOW,
  BASE_INTERVAL,
  ENEMY_COLORS,
  ENEMY_SCORE,
  waveIntro,
  clamp,
  rand,
  normAngle,
  angleDiff,
  turnToward,
  distPointSegment,
} from './config.js';
import { renderScene } from './render.js';

export class BlitzGame {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.audio = options.audio || null;
    this.settings = options.settings || {};
    this.onEvent = options.onEvent || (() => {});
    this.onFrame = options.onFrame || (() => {});

    this.mode = 'menu';
    this.time = 0;
    this.ambientTime = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = 'red';
    this.input = { steer: 0, pointerAngle: null };

    this.diffKey = 'pilot';
    this.diff = DIFFICULTIES.pilot;
    this.diffKey = options.difficulty && DIFFICULTIES[options.difficulty] ? options.difficulty : 'pilot';
    this.diff = DIFFICULTIES[this.diffKey];

    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.baseDpr = 1;
    this.quality = 1;
    this.perfAcc = 0;
    this.perfFrames = 0;
    this.fastFrames = 0;
    this.R = 160;
    this.u = 1;
    this.coreR = 36;
    this.cx = 0;
    this.cy = 0;
    this.spawnR = 0;
    this.stars = [];

    // Gameplay state
    this.wave = 1;
    this.waveTimer = 0;
    this.score = 0;
    this.combo = 0;
    this.maxChain = 0;
    this.comboTimer = 0;
    this.comboMax = COMBO_WINDOW;
    this.integrity = 3;
    this.maxIntegrity = 3;
    this.overdrive = 0;
    this.overdriveActive = false;
    this.overdriveTime = 0;
    this.overdriveDur = OVERDRIVE_TIME;
    this.coreInvuln = 0;
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.stats = { kills: 0, orbs: 0, dashes: 0, time: 0 };
    this.player = {
      angle: -Math.PI / 2,
      vel: 0,
      dir: 1,
      dashDir: 1,
      dashTime: 0,
      dashSpeed: 10.6,
      dashCd: 0,
      dashCdMax: DASH_COOLDOWN,
      invuln: 0,
      wasDashing: false,
      trail: [],
    };
    this.spawnTimer = 1.2;
    this.pickupTimer = 1.05;
    this.dyingTimer = 0;
    this.gameOverAt = 0;

    // Menu attract scene
    this.ghosts = [];
    this.ambientSpawn = 0;
    this.playAngle = -Math.PI / 2;
    this.ambientAngle = -Math.PI / 2;

    this.makeStars();
    this.resize = this.resize.bind(this);
    this.frame = this.frame.bind(this);
    window.addEventListener('resize', this.resize);
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(canvas);
    }
    this.resize(true);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------------ layout

  makeStars() {
    this.stars = [];
    for (let i = 0; i < 110; i++) {
      this.stars.push({
        nx: Math.random(),
        ny: Math.random(),
        size: rand(1.9, 0.5),
        alpha: rand(0.5, 0.12),
        tw: rand(1.6, 0.4),
        ph: rand(TAU, 0),
      });
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    this.baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    // Internal render resolution may dip below device pixels when frames run
    // slow (see frame()); CSS keeps the canvas full-bleed and crisp UI stays DOM.
    const dpr = Math.max(0.5, Math.min(2, this.baseDpr * this.quality));
    if (w === this.W && h === this.H && dpr === this.dpr) return;
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cx = w / 2;
    this.cy = h / 2;
    this.R = clamp(Math.min(w, h) * 0.205, 68, 220);
    this.u = clamp(this.R / 165, 0.72, 1.18);
    this.coreR = clamp(this.R * 0.27, 24, 50);
    this.spawnR = Math.hypot(w, h) / 2 + 42;
    if (this.player) this.player.r = 9 * this.u;
  }

  // ------------------------------------------------------------------ control

  start(difficulty) {
    if (DIFFICULTIES[difficulty]) this.diffKey = difficulty;
    this.diff = DIFFICULTIES[this.diffKey];
    this.audio?.unlock();
    this.audio?.setEnergy(0.8);

    this.mode = 'playing';
    this.time = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.score = 0;
    this.combo = 0;
    this.maxChain = 0;
    this.comboTimer = 0;
    this.integrity = this.diff.integrity;
    this.maxIntegrity = this.diff.integrity;
    this.overdrive = 0;
    this.overdriveActive = false;
    this.overdriveTime = 0;
    this.coreInvuln = 0;
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.ghosts = [];
    this.stats = { kills: 0, orbs: 0, dashes: 0, time: 0 };
    this.player = {
      angle: -Math.PI / 2,
      vel: 0,
      dir: 1,
      dashDir: 1,
      dashTime: 0,
      dashSpeed: 10.6,
      dashCd: 0,
      dashCdMax: DASH_COOLDOWN,
      invuln: 0.7,
      wasDashing: false,
      trail: [],
      r: 9 * this.u,
    };
    this.input.steer = 0;
    this.input.pointerAngle = null;
    this.spawnTimer = 1.25;
    this.pickupTimer = 1.05;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = 'red';
    this.dyingTimer = 0;
    this.onEvent('start', { difficulty: this.diffKey, intro: waveIntro(1) });
  }

  restart() {
    this.start(this.diffKey);
  }

  setSteer(dir) {
    this.input.steer = Math.sign(dir) || 0;
    if (this.input.steer !== 0) this.input.pointerAngle = null;
  }

  setPointerAngle(angle) {
    if (this.mode !== 'playing') return;
    this.input.pointerAngle = angle;
    this.input.steer = 0;
  }

  clearPointerAngle() {
    this.input.pointerAngle = null;
  }

  dash() {
    if (this.mode !== 'playing') return false;
    const p = this.player;
    if (p.dashCd > 0 || p.dashTime > 0) return false;
    let dir = 1;
    if (this.input.steer !== 0) {
      dir = Math.sign(this.input.steer);
    } else if (this.input.pointerAngle !== null) {
      dir = Math.sign(angleDiff(this.input.pointerAngle, p.angle)) || p.dir;
    } else if (Math.abs(p.vel) > 0.4) {
      dir = Math.sign(p.vel);
    } else {
      dir = p.dir || 1;
    }
    p.dashDir = dir;
    p.dir = dir;
    p.dashTime = DASH_TIME;
    p.dashSpeed = this.overdriveActive ? 12.4 : 10.6;
    p.dashCdMax = this.overdriveActive ? 0.34 : DASH_COOLDOWN;
    p.dashCd = p.dashCdMax;
    p.invuln = Math.max(p.invuln, 0.1);
    this.stats.dashes++;
    const pp = this.playerPoint();
    const tint = this.overdriveActive ? '#ffd23f' : '#67e8f9';
    this.burst(pp.x, pp.y, tint, 7, 130, 2.3);
    this.rings.push({ x: pp.x, y: pp.y, r: 8 * this.u, vr: 160 * this.u, life: 0.25, max: 0.25, color: tint, width: 2 });
    this.shake = Math.max(this.shake, 1.4);
    this.audio?.dash();
    this.onEvent('dash');
    return true;
  }

  tryOverdrive() {
    if (this.mode !== 'playing') return false;
    if (this.overdriveActive || this.overdrive < 100) {
      if (!this.overdriveActive) this.audio?.deny();
      return false;
    }
    const p = this.player;
    this.overdriveActive = true;
    this.overdrive = 0;
    this.overdriveTime = OVERDRIVE_TIME;
    p.dashCdMax = 0.34;
    p.dashCd = Math.min(p.dashCd, 0.34);

    const pp = this.playerPoint();
    this.rings.push({ x: this.cx, y: this.cy, r: this.coreR, vr: this.spawnR * 2.3, life: 0.85, max: 0.85, color: '#ffd23f', width: 8 });
    this.rings.push({ x: this.cx, y: this.cy, r: this.coreR, vr: this.spawnR * 1.55, life: 0.68, max: 0.68, color: '#67e8f9', width: 4 });
    this.rings.push({ x: pp.x, y: pp.y, r: 10 * this.u, vr: this.R * 3.6, life: 0.5, max: 0.5, color: '#ffffff', width: 3 });
    this.burst(pp.x, pp.y, '#ffd23f', 18, 270, 3.4);
    this.burst(this.cx, this.cy, '#ffe66d', 22, 290, 3.6);
    this.popups.push({
      x: this.cx,
      y: this.cy - Math.min(this.R * 0.55, 70),
      text: 'OVERDRIVE',
      life: 1.3,
      max: 1.3,
      vy: -14,
      color: '#ffe66d',
      size: 30 * this.u,
    });
    this.flash = 0.42;
    this.flashColor = 'gold';
    this.shake = Math.max(this.shake, 14);
    this.audio?.setEnergy(1);
    this.audio?.overdrive();
    this.onEvent('overdrive', { active: true, duration: OVERDRIVE_TIME });

    const snapshot = [...this.enemies];
    for (const e of snapshot) {
      if (!e.dead) this.killEnemy(e, 'overdrive', { silent: true });
    }
    return true;
  }

  endOverdrive() {
    if (!this.overdriveActive) return;
    this.overdriveActive = false;
    this.overdriveTime = 0;
    const p = this.player;
    p.dashCdMax = DASH_COOLDOWN;
    p.dashCd = Math.min(p.dashCd, DASH_COOLDOWN);
    this.rings.push({
      x: this.cx,
      y: this.cy,
      r: this.coreR * 1.4,
      vr: this.R * 2.8,
      life: 0.5,
      max: 0.5,
      color: '#67e8f9',
      width: 3,
    });
    this.audio?.setEnergy(0.8);
    this.onEvent('overdrive', { active: false });
  }

  pause() {
    if (this.mode !== 'playing') return false;
    this.mode = 'paused';
    this.input.steer = 0;
    this.input.pointerAngle = null;
    this.audio?.setEnergy(0.35);
    return true;
  }

  resume() {
    if (this.mode !== 'paused') return false;
    this.mode = 'playing';
    this.last = performance.now();
    this.audio?.setEnergy(this.overdriveActive ? 1 : 0.8);
    return true;
  }

  toMenu() {
    this.mode = 'menu';
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.ghosts = [];
    this.ambientSpawn = 0;
    this.shake = 0;
    this.flash = 0;
    this.overdriveActive = false;
    this.overdriveTime = 0;
    this.input.steer = 0;
    this.input.pointerAngle = null;
    this.audio?.setEnergy(0.45);
    this.onEvent('menu');
  }

  // ------------------------------------------------------------------ helpers

  playerPoint(angle = this.player.angle) {
    return {
      x: this.cx + Math.cos(angle) * this.R,
      y: this.cy + Math.sin(angle) * this.R,
    };
  }

  multiplier() {
    return 1 + Math.min(8, this.combo);
  }

  spawnInterval() {
    const w = this.wave;
    let base = Math.max(0.27, BASE_INTERVAL - (w - 1) * 0.058);
    base *= this.diff.spawn;
    if (this.overdriveActive) base *= 0.84;
    return base;
  }

  enemySpeed() {
    const w = Math.min(this.wave, 28);
    return (150 + (w - 1) * 7.2) * this.diff.speed * clamp(this.R / 170, 0.64, 1.18);
  }

  summary() {
    return {
      score: Math.round(this.score),
      wave: this.wave,
      chain: this.maxChain,
      streak: 1 + Math.min(8, this.maxChain),
      kills: this.stats.kills,
      orbs: this.stats.orbs,
      dashes: this.stats.dashes,
      time: this.time,
      difficulty: this.diffKey,
      diffName: this.diff.name,
      integrity: this.integrity,
    };
  }

  // ------------------------------------------------------------------ effects

  burst(x, y, color, count = 12, speed = 180, size = 3) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 640) break;
      const a = rand(TAU, 0);
      const sp = rand(1, 0.22) * speed * this.u;
      const life = rand(0.66, 0.28);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        max: life,
        size: rand(1.15, 0.55) * size * this.u,
        color: Math.random() < 0.28 ? '#ffffff' : color,
        spark: Math.random() < 0.38,
        drag: rand(3.2, 2.1),
      });
    }
  }

  updateEffects(dt) {
    const dragBase = dt;
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-p.drag * dragBase);
      p.vx *= drag;
      p.vy *= drag;
    }
    if (this.particles.length) this.particles = this.particles.filter((p) => p.life > 0);

    for (const r of this.rings) {
      r.life -= dt;
      r.r += r.vr * dt;
    }
    if (this.rings.length) this.rings = this.rings.filter((r) => r.life > 0);

    for (const p of this.popups) {
      p.life -= dt;
      p.y += p.vy * dt;
    }
    if (this.popups.length) this.popups = this.popups.filter((p) => p.life > 0);

    this.shake *= Math.exp(-8.5 * dt);
    if (this.shake < 0.05) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt * 2.5);
  }

  // ------------------------------------------------------------------ scoring

  award(base, x, y, colorOverride = null) {
    const mult = this.multiplier() * (this.overdriveActive ? 2 : 1) * this.diff.score;
    const pts = Math.max(1, Math.round(base * mult));
    this.score += pts;
    const color = colorOverride || (this.overdriveActive ? '#ffe66d' : mult >= 3 ? '#fff3b0' : '#d6fbff');
    const px = clamp(x, 46 * this.u, this.W - 46 * this.u);
    const py = clamp(y, 82, this.H - 76);
    this.popups.push({
      x: px,
      y: py,
      text: `+${pts}`,
      life: 0.9,
      max: 0.9,
      vy: -44,
      color,
      size: (mult >= 4 ? 19 : 15.5) * this.u,
    });
    if (this.popups.length > 42) this.popups.splice(0, this.popups.length - 42);
  }

  registerChain() {
    this.combo = Math.min(999, this.combo + 1);
    this.maxChain = Math.max(this.maxChain, this.combo);
    this.comboTimer = COMBO_WINDOW;
    this.onEvent('chain', { combo: this.combo, mult: this.multiplier(), reset: false });
  }

  addOverdrive(amount) {
    if (this.overdriveActive || this.mode !== 'playing') return;
    const before = this.overdrive;
    this.overdrive = clamp(before + amount, 0, 100);
    if (before < 100 && this.overdrive >= 100) {
      this.audio?.ready();
      const pp = this.playerPoint();
      this.rings.push({ x: pp.x, y: pp.y, r: 14 * this.u, vr: this.R * 2.4, life: 0.45, max: 0.45, color: '#ffe66d', width: 3 });
      this.burst(pp.x, pp.y, '#ffe66d', 10, 170, 2.6);
      this.onEvent('ready');
    }
  }

  collectPickup(o) {
    this.stats.orbs++;
    this.award(50, o.x, o.y, '#ffe66d');
    this.registerChain();
    if (!this.overdriveActive) this.addOverdrive(14);
    this.audio?.orb();
    this.burst(o.x, o.y, '#ffe66d', 13, 155, 2.7);
    this.burst(o.x, o.y, '#ffffff', 4, 105, 2);
    this.rings.push({ x: o.x, y: o.y, r: 6 * this.u, vr: 210 * this.u, life: 0.32, max: 0.32, color: '#ffe66d', width: 2 });
  }

  killEnemy(e, method = 'dash', opts = {}) {
    if (e.dead) return;
    e.dead = true;
    this.stats.kills++;
    this.burst(e.x, e.y, e.color, 11, 180, 3.1);
    this.burst(e.x, e.y, '#ffffff', 4, 115, 2.1);
    this.rings.push({ x: e.x, y: e.y, r: e.size * 0.4, vr: 200 * this.u, life: 0.3, max: 0.3, color: e.color, width: 2 });
    this.award(e.score, e.x, e.y);
    this.registerChain();
    if (method === 'dash' && !this.overdriveActive) {
      this.addOverdrive(e.type === 'splitter' ? 5 : 4);
    }
    if (!opts.silent) this.audio?.kill(this.combo);
    if (e.type === 'splitter' && method === 'dash') this.spawnFragments(e);
  }

  damagePlayer(e) {
    e.dead = true;
    const p = this.player;
    const pp = this.playerPoint();
    this.integrity = Math.max(0, this.integrity - 1);
    this.combo = 0;
    this.comboTimer = 0;
    p.invuln = 1.65;
    this.shake = Math.max(this.shake, 16);
    this.flash = Math.max(this.flash, 0.58);
    this.flashColor = 'red';
    this.burst(e.x, e.y, e.color, 14, 215, 3.2);
    this.burst(pp.x, pp.y, '#ff416c', 15, 230, 3.2);
    this.burst(pp.x, pp.y, '#ffffff', 6, 170, 2.4);
    this.rings.push({ x: pp.x, y: pp.y, r: 8 * this.u, vr: this.R * 3.2, life: 0.42, max: 0.42, color: '#ff416c', width: 3 });
    this.audio?.hit();
    this.onEvent('hit', { integrity: this.integrity, max: this.maxIntegrity, source: 'spark' });
    this.onEvent('chain', { combo: 0, mult: 1, reset: true });
    if (this.integrity <= 0) this.beginDying();
  }

  beginDying() {
    if (this.mode !== 'playing') return;
    this.mode = 'dying';
    this.dyingTimer = 0.95;
    this.overdriveActive = false;
    this.overdriveTime = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.input.steer = 0;
    this.input.pointerAngle = null;
    this.audio?.setEnergy(0.2);

    for (const e of this.enemies) this.burst(e.x, e.y, e.color, 5, 150, 2.7);
    this.enemies = [];
    this.pickups = [];

    this.burst(this.cx, this.cy, '#38e8ff', 46, 400, 4.2);
    this.burst(this.cx, this.cy, '#ff416c', 30, 310, 3.8);
    this.burst(this.cx, this.cy, '#ffffff', 20, 240, 3);
    this.rings.push({ x: this.cx, y: this.cy, r: this.coreR, vr: this.R * 4.4, life: 0.9, max: 0.9, color: '#ff416c', width: 7 });
    this.rings.push({ x: this.cx, y: this.cy, r: this.coreR, vr: this.R * 2.9, life: 0.72, max: 0.72, color: '#38e8ff', width: 4 });
    this.shake = 26;
    this.flash = 0.95;
    this.flashColor = 'red';
    this.onEvent('dying', this.summary());
  }

  // ------------------------------------------------------------------ spawning

  pickType() {
    const w = this.wave;
    const pool = [['dart', w >= 9 ? 7 : 10]];
    if (w >= 2) pool.push(['seeker', 2.4 + w * 0.16]);
    if (w >= 4) pool.push(['splitter', 2.2 + w * 0.07]);
    if (w >= 6) pool.push(['spiral', 2.5 + w * 0.08]);
    let total = 0;
    for (const entry of pool) total += entry[1];
    let roll = Math.random() * total;
    for (const entry of pool) {
      if (roll < entry[1]) return entry[0];
      roll -= entry[1];
    }
    return 'dart';
  }

  spawnVolley() {
    if (this.enemies.length >= 56) return;
    const w = this.wave;
    const base = rand(TAU, 0);
    let count = 1;
    const roll = Math.random();
    if (w >= 8 && roll < 0.28) count = 3;
    else if (w >= 3 && roll < (w >= 8 ? 0.62 : 0.34)) count = 2;

    if (count === 1) {
      this.spawnEnemy(this.pickType(), base);
      return;
    }
    if (count === 2) {
      const opposite = w >= 5 && Math.random() < 0.38;
      if (opposite) {
        this.spawnEnemy(this.pickType(), base);
        this.spawnEnemy(this.pickType(), base + Math.PI + rand(0.32, -0.32));
      } else {
        const spread = rand(1.05, 0.38) * (Math.random() < 0.5 ? 1 : -1);
        this.spawnEnemy(this.pickType(), base);
        this.spawnEnemy(this.pickType(), base + spread);
      }
      return;
    }
    const spread = rand(1.0, 0.58);
    this.spawnEnemy(this.pickType(), base);
    this.spawnEnemy(this.pickType(), base + spread);
    this.spawnEnemy(this.pickType(), base - spread);
  }

  spawnEnemy(type, angle) {
    const a = normAngle(angle);
    const d = this.spawnR * rand(1.03, 0.94);
    this.spawnEnemyAt(type, this.cx + Math.cos(a) * d, this.cy + Math.sin(a) * d);
  }

  spawnEnemyAt(type, x, y, opts = {}) {
    const u = this.u;
    const base = this.enemySpeed();
    const speedMul = opts.speedMul ?? { dart: 1, seeker: 0.8, splitter: 0.55, spiral: 0.5 }[type];
    const sizeBase = { dart: 11, seeker: 11.5, splitter: 14.5, spiral: 11.5 }[type];
    const size = sizeBase * (opts.sizeMul ?? 1) * u;
    const e = {
      type,
      x,
      y,
      size,
      color: ENEMY_COLORS[type],
      rot: rand(TAU, 0),
      rotSpeed: type === 'spiral' ? rand(4.6, 2.4) * (Math.random() < 0.5 ? -1 : 1) : rand(1.4, 0.35),
      age: 0,
      grace: opts.grace ?? 0.08,
      dead: false,
      score: opts.score ?? ENEMY_SCORE[type],
      speed: base * speedMul,
      maxSpeed: base * 1.05,
      dir: Math.atan2(this.cy - y, this.cx - x),
      homing: type === 'seeker',
      homingTime: type === 'seeker' ? 2.25 : 0,
      seed: rand(10, 0),
    };
    if (type === 'spiral') {
      const dx = x - this.cx;
      const dy = y - this.cy;
      e.rad = Math.hypot(dx, dy);
      e.theta = Math.atan2(dy, dx);
      e.spin = Math.random() < 0.5 ? 1 : -1;
      e.speed = base * 0.5;
    }
    this.enemies.push(e);
    return e;
  }

  spawnFragments(e) {
    const ang = Math.atan2(this.cy - e.y, this.cx - e.x);
    const px = Math.cos(ang + Math.PI / 2);
    const py = Math.sin(ang + Math.PI / 2);
    const off = 14 * this.u;
    for (const s of [-1, 1]) {
      this.spawnEnemyAt('dart', e.x + px * s * off, e.y + py * s * off, {
        speedMul: 1.14,
        grace: 0.14,
        sizeMul: 0.82,
        score: 60,
      });
    }
  }

  spawnPickup() {
    const angle = rand(TAU, 0);
    const d = this.spawnR * rand(1.0, 0.86);
    this.pickups.push({
      x: this.cx + Math.cos(angle) * d,
      y: this.cy + Math.sin(angle) * d,
      size: 11 * this.u,
      age: rand(2, 0),
      seed: rand(10, 0),
      speed: (118 + Math.min(this.wave, 18) * 2.2) * clamp(this.R / 170, 0.7, 1.15),
      dead: false,
    });
  }

  // ------------------------------------------------------------------ ambient menu

  spawnGhost() {
    const types = ['dart', 'dart', 'dart', 'seeker', 'splitter', 'spiral', 'pickup'];
    const type = types[Math.floor(Math.random() * types.length)];
    const angle = rand(TAU, 0);
    const radialDist = this.spawnR * rand(1.06, 0.86);
    const color = type === 'pickup' ? '#ffe66d' : ENEMY_COLORS[type];
    this.ghosts.push({
      type,
      color,
      angle,
      angularVel: rand(0.16, -0.16),
      radialDist,
      radial: rand(112, 62) * clamp(this.R / 165, 0.65, 1.2),
      size: (type === 'splitter' ? 14 : type === 'pickup' ? 10.5 : 11.5) * this.u,
      rot: rand(TAU, 0),
      rotSpeed: rand(1.1, -1.1),
      age: 1,
      seed: rand(10, 0),
      x: 0,
      y: 0,
      dir: angle + Math.PI,
      rad: radialDist,
      theta: angle,
      spin: 1,
    });
  }

  updateAmbient(dt) {
    dt = Math.min(dt, 0.05);
    this.ambientTime += dt;
    this.playAngle = normAngle(this.playAngle + dt * 0.82);
    this.ambientAngle = this.playAngle;
    this.ambientSpawn -= dt;
    if (this.ambientSpawn <= 0 && this.ghosts.length < 20) {
      this.spawnGhost();
      this.ambientSpawn = rand(0.52, 0.24);
    }
    for (const g of this.ghosts) {
      g.age += dt;
      g.angle += g.angularVel * dt;
      g.radialDist -= g.radial * dt;
      g.rot += g.rotSpeed * dt;
      g.x = this.cx + Math.cos(g.angle) * g.radialDist;
      g.y = this.cy + Math.sin(g.angle) * g.radialDist;
      g.dir = g.angle + Math.PI;
      g.rad = g.radialDist;
      g.theta = g.angle;
    }
    this.ghosts = this.ghosts.filter((g) => g.radialDist > this.R * 0.8);
    this.updateEffects(dt);
  }

  // ------------------------------------------------------------------ simulation

  update(dt) {
    if (this.mode === 'menu') {
      this.updateAmbient(dt);
      return;
    }
    if (this.mode === 'paused') return;
    if (this.mode === 'dying') {
      this.dyingTimer -= dt;
      this.updateEffects(dt * 0.55);
      if (this.dyingTimer <= 0) {
        this.mode = 'gameover';
        this.gameOverAt = performance.now();
        this.audio?.gameover();
        this.onEvent('gameover', this.summary());
      }
      return;
    }
    if (this.mode === 'gameover') {
      this.updateEffects(dt);
      return;
    }
    if (this.mode === 'playing') this.updatePlaying(Math.min(dt, 0.05));
  }

  updatePlaying(dt) {
    const p = this.player;
    const cx = this.cx;
    const cy = this.cy;
    this.time += dt;
    this.stats.time = this.time;
    this.coreInvuln = Math.max(0, this.coreInvuln - dt);
    this.updateEffects(dt);

    if (this.overdriveActive) {
      this.overdriveTime -= dt;
      if (this.overdriveTime <= 0) this.endOverdrive();
    }

    // --- waves
    this.waveTimer += dt;
    if (this.waveTimer >= WAVE_DURATION) {
      this.waveTimer -= WAVE_DURATION;
      this.wave++;
      this.onEvent('wave', waveIntro(this.wave));
      this.audio?.wave();
      this.rings.push({ x: cx, y: cy, r: this.coreR * 1.5, vr: this.R * 2.4, life: 0.6, max: 0.6, color: '#67e8f9', width: 2.5 });
    }

    // --- player movement
    const prevPoint = this.playerPoint();
    const prevAngle = p.angle;
    const wasDashing = p.dashTime > 0;
    p.wasDashing = wasDashing;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    if (wasDashing) {
      p.dashTime -= dt;
      p.angle += p.dashDir * p.dashSpeed * dt;
      p.vel = p.dashDir * 2.5;
      if (p.dashTime <= 0) p.dashTime = 0;
    } else {
      const maxSpd = 3.15 * (this.overdriveActive ? 1.22 : 1);
      let target = 0;
      if (this.input.steer !== 0) {
        target = this.input.steer * maxSpd;
      } else if (this.input.pointerAngle !== null) {
        target = clamp(angleDiff(this.input.pointerAngle, p.angle) * 7, -maxSpd, maxSpd);
      }
      const accel = 30;
      p.vel += clamp(target - p.vel, -accel * dt, accel * dt);
      p.angle += p.vel * dt;
      if (target > 0.1) p.dir = 1;
      else if (target < -0.1) p.dir = -1;
    }
    p.angle = normAngle(p.angle);
    const curPoint = this.playerPoint();
    p.trail.push({
      x: curPoint.x,
      y: curPoint.y,
      life: 0.26,
      max: 0.26,
      dash: wasDashing || p.dashTime > 0,
      od: this.overdriveActive,
    });
    if (p.trail.length > 28) p.trail.shift();
    for (const t of p.trail) t.life -= dt;
    p.trail = p.trail.filter((t) => t.life > 0);

    // --- spawn timers
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnVolley();
      this.spawnTimer += this.spawnInterval() * rand(1.08, 0.88);
      if (this.spawnTimer < 0) this.spawnTimer = this.spawnInterval() * 0.7;
    }
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      const maxPickups = Math.min(3, 2 + Math.floor(this.wave / 7));
      if (this.pickups.length < maxPickups) this.spawnPickup();
      this.pickupTimer += rand(2.75, 1.65) * (this.overdriveActive ? 1.05 : 1);
    }

    // --- move enemies
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.age += dt;
      e.grace = Math.max(0, e.grace - dt);
      e.rot += e.rotSpeed * dt;
      if (e.type === 'spiral') {
        e.rad -= e.speed * dt;
        e.theta += e.spin * 0.92 * dt;
        e.x = cx + Math.cos(e.theta) * e.rad;
        e.y = cy + Math.sin(e.theta) * e.rad;
        e.dir = e.theta + (Math.PI / 2) * e.spin;
      } else if (e.type === 'seeker' && e.homing) {
        e.homingTime -= dt;
        const desired = Math.atan2(curPoint.y - e.y, curPoint.x - e.x);
        e.dir = turnToward(e.dir, desired, 2.15 * dt);
        e.speed = Math.min(e.maxSpeed, e.speed + 85 * dt);
        e.x += Math.cos(e.dir) * e.speed * dt;
        e.y += Math.sin(e.dir) * e.speed * dt;
        if (e.homingTime <= 0) e.homing = false;
      } else {
        const dx = cx - e.x;
        const dy = cy - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.dir = Math.atan2(dy, dx);
        e.x += (dx / d) * e.speed * dt;
        e.y += (dy / d) * e.speed * dt;
      }
    }

    // --- player collisions (swept segment protects fast dashes from tunnelling)
    const swept = wasDashing || Math.abs(angleDiff(p.angle, prevAngle)) > 0.03;
    const attackByDash = wasDashing || p.dashTime > 0;
    const attacking = attackByDash || this.overdriveActive;
    for (const e of this.enemies) {
      if (e.dead || e.grace > 0) continue;
      // Dashing/overdrive adds a small blade reach so near-misses along the
      // orbit still count as clean sweeps.
      const hitR = e.size * 0.8 + p.r + (attacking ? 9 * this.u : 0);
      let hit;
      if (swept) {
        hit = distPointSegment(e.x, e.y, prevPoint.x, prevPoint.y, curPoint.x, curPoint.y) < hitR;
      } else {
        hit = Math.hypot(e.x - curPoint.x, e.y - curPoint.y) < hitR;
      }
      if (!hit) continue;
      if (attacking) {
        this.killEnemy(e, attackByDash ? 'dash' : 'overdrive');
      } else if (p.invuln <= 0) {
        this.damagePlayer(e);
        if (this.mode !== 'playing') return;
      }
    }

    // --- core collisions
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d > this.coreR * 0.92 + e.size * 0.35) continue;
      e.dead = true;
      this.burst(e.x, e.y, e.color, 12, 190, 3);
      this.burst(e.x, e.y, '#ffffff', 4, 120, 2.2);
      this.rings.push({ x: e.x, y: e.y, r: e.size * 0.4, vr: 200 * this.u, life: 0.3, max: 0.3, color: e.color, width: 2 });
      if (this.coreInvuln > 0) {
        this.burst(cx, cy, '#ffffff', 3, 80, 2);
        continue;
      }
      this.coreInvuln = 0.95;
      this.integrity = Math.max(0, this.integrity - 1);
      this.combo = 0;
      this.comboTimer = 0;
      this.shake = Math.max(this.shake, 19);
      this.flash = Math.max(this.flash, 0.62);
      this.flashColor = 'red';
      this.audio?.hit();
      this.onEvent('hit', { integrity: this.integrity, max: this.maxIntegrity, source: 'core' });
      this.onEvent('chain', { combo: 0, mult: 1, reset: true });
      if (this.integrity <= 0) {
        this.beginDying();
        return;
      }
    }

    // --- pickups
    for (const o of this.pickups) {
      if (o.dead) continue;
      o.age += dt;
      const dx = cx - o.x;
      const dy = cy - o.y;
      const d = Math.hypot(dx, dy) || 1;
      o.x += (dx / d) * o.speed * dt;
      o.y += (dy / d) * o.speed * dt;
      const hitR = p.r + o.size * 1.2 + 5;
      let got = Math.hypot(o.x - curPoint.x, o.y - curPoint.y) < hitR;
      if (!got && swept) got = distPointSegment(o.x, o.y, prevPoint.x, prevPoint.y, curPoint.x, curPoint.y) < hitR + 2;
      if (got) {
        o.dead = true;
        this.collectPickup(o);
        continue;
      }
      if (Math.hypot(cx - o.x, cy - o.y) < this.coreR * 0.72 + o.size * 0.4) {
        o.dead = true;
        if (!this.overdriveActive) this.addOverdrive(4);
        this.burst(o.x, o.y, '#ffe66d', 6, 90, 2.2);
        this.rings.push({ x: cx, y: cy, r: this.coreR, vr: this.R * 1.3, life: 0.3, max: 0.3, color: '#ffe66d', width: 1.6 });
      }
    }

    // --- chain decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
        this.onEvent('chain', { combo: 0, mult: 1, reset: true });
      }
    }

    if (this.enemies.length && this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.pickups.length && this.pickups.some((o) => o.dead)) this.pickups = this.pickups.filter((o) => !o.dead);
  }

  // ------------------------------------------------------------------ main loop

  adaptQuality(real) {
    // Ignore tab-switch gaps and implausible samples.
    if (!(real > 0.002) || real > 0.4) { this.perfAcc = 0; this.perfFrames = 0; return; }
    this.perfAcc += real;
    this.perfFrames++;
    if (this.perfFrames < 8) { if (real > 0.0175) this.fastFrames = 0; else this.fastFrames++; return; }
    const avg = this.perfAcc / this.perfFrames;
    this.perfAcc = 0;
    this.perfFrames = 0;
    if (avg > 0.042 && this.quality > 0.5) {
      this.quality = Math.max(0.5, this.quality - 0.25);
      this.fastFrames = 0;
      this.resize();
    } else if (avg < 0.0168) {
      this.fastFrames += 8;
      if (this.fastFrames >= 90 && this.quality < 1) {
        this.quality = Math.min(1, this.quality + 0.125);
        this.fastFrames = 0;
        this.resize();
      }
    } else {
      this.fastFrames = 0;
    }
  }

  frame(ts) {
    const raw = (ts - this.last) / 1000;
    this.last = ts;
    const real = Number.isFinite(raw) ? Math.max(0, raw) : 0.016;
    this.adaptQuality(real);
    // Substep slow frames (up to 250 ms) so the simulation keeps real-time pace
    // even when rendering is heavy; each step stays <= 50 ms for safe sweeps.
    let remaining = Math.min(real, 0.25);
    let steps = 0;
    do {
      const dt = Math.min(remaining, 0.05);
      this.update(dt);
      remaining -= dt;
      steps++;
    } while (remaining > 0.0005 && steps < 6);
    renderScene(this);
    this.onFrame(this);
    this.raf = requestAnimationFrame(this.frame);
  }
}
