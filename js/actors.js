/* BLITZ — canvas actors: core, player, enemies, pickups and effects. */

import { TAU, clamp, rgba } from './config.js';
import { drawGlow, orbSprite } from './sprites.js';

// Golden charge orb sprite: 44px orb radius inside a 64px half-canvas.
const ORB_SPRITE_SCALE = 64 / 44;

export function corePalette(game) {
  if (game.mode === 'dying' || game.mode === 'gameover') {
    return { light: '#ffd6dd', mid: '#ff416c', deep: '#4d0b21', glow: '#ff416c', accent: '#ff9f43' };
  }
  if (game.overdriveActive) {
    return { light: '#fffbe0', mid: '#ffd23f', deep: '#8c4a00', glow: '#ffd23f', accent: '#67e8f9' };
  }
  const ratio = game.maxIntegrity ? game.integrity / game.maxIntegrity : 1;
  if (game.mode !== 'menu' && ratio <= 0.34) {
    return { light: '#ffe0e6', mid: '#ff5c7c', deep: '#5a0f2b', glow: '#ff416c', accent: '#c06bff' };
  }
  return { light: '#eaffff', mid: '#32d8f5', deep: '#0a2d78', glow: '#38e8ff', accent: '#c06bff' };
}

export function drawCore(ctx, game, palette, opts = {}) {
  const glowOn = game.settings.glow !== false;
  const r = game.coreR;
  const t = game.mode === 'menu' ? game.ambientTime : game.time;
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0.01) return;
  const dying = game.mode === 'dying' || game.mode === 'gameover';
  const jitter = dying ? 3 * game.u : 0;

  ctx.save();
  ctx.translate(game.cx + (jitter ? (Math.random() - 0.5) * jitter : 0), game.cy + (jitter ? (Math.random() - 0.5) * jitter : 0));
  ctx.globalAlpha = alpha;

  // Soft halo around the reactor (cached glow sprite).
  const haloR = r * (game.overdriveActive ? 5 : 4.2);
  drawGlow(ctx, palette.glow, 0, 0, haloR, 1, glowOn ? 0.34 : 0.18, glowOn ? 0.11 : 0.06);

  // Overdrive rays.
  if (game.overdriveActive) {
    ctx.save();
    ctx.rotate(t * 0.9);
    ctx.strokeStyle = rgba('#ffd23f', 0.32);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      const inner = r * 2.55;
      const outer = r * (i % 2 === 0 ? 3.5 : 3.05);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Rotating sentence rings.
  ctx.save();
  ctx.rotate(t * 0.35);
  ctx.strokeStyle = rgba(palette.mid, 0.62);
  ctx.lineWidth = 2.2;
  ctx.setLineDash([r * 0.72, r * 0.42]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.62, 0, TAU);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(-t * 0.52);
  ctx.strokeStyle = rgba(palette.accent, 0.42);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([r * 0.24, r * 0.5]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.96, 0, TAU);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(t * 0.2);
  ctx.strokeStyle = rgba(palette.light, 0.2);
  ctx.lineWidth = 1.2;
  ctx.setLineDash([r * 0.08, r * 0.34]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.34, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Inner diamond frame.
  ctx.save();
  ctx.rotate(-t * 0.75);
  ctx.strokeStyle = rgba(palette.light, 0.5);
  ctx.lineWidth = 1.5;
  const dr = r * 0.86;
  ctx.beginPath();
  ctx.moveTo(dr, 0);
  ctx.lineTo(0, dr);
  ctx.lineTo(-dr, 0);
  ctx.lineTo(0, -dr);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Plasma orb.
  const pulse = 1 + Math.sin(t * 3.2) * 0.035 + (game.overdriveActive ? 0.04 : 0);
  const orbR = r * pulse;
  if (glowOn) drawGlow(ctx, palette.glow, 0, 0, orbR * 2.7, 1, 0.8, 0.26);
  ctx.save();
  const orb = ctx.createRadialGradient(-orbR * 0.28, -orbR * 0.32, orbR * 0.04, 0, 0, orbR);
  orb.addColorStop(0, '#ffffff');
  orb.addColorStop(0.26, palette.light);
  orb.addColorStop(0.62, palette.mid);
  orb.addColorStop(1, palette.deep);
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(0, 0, orbR, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = rgba('#ffffff', 0.62);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, orbR * 0.72, 0, TAU);
  ctx.stroke();

  // Arcade lightning cracking across the plasma.
  if (!dying) {
    ctx.save();
    ctx.strokeStyle = rgba('#ffffff', 0.82);
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let b = 0; b < 3; b++) {
      const a0 = t * (1.3 + b * 0.4) + b * 2.1;
      let x = Math.cos(a0) * r * 0.08;
      let y = Math.sin(a0) * r * 0.08;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 1; s <= 3; s++) {
        const rr = r * 0.22 * s;
        const aa = a0 + (Math.random() - 0.5) * 0.75;
        x = Math.cos(aa) * rr;
        y = Math.sin(aa) * rr;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Orbiting energy motes.
  for (let i = 0; i < 3; i++) {
    const a = t * (0.9 + i * 0.22) + i * (TAU / 3);
    const R = r * 1.62;
    const mx = Math.cos(a) * R;
    const my = Math.sin(a) * R;
    if (glowOn) drawGlow(ctx, palette.glow, mx, my, r * 0.62, 0.9, 0.8, 0.25);
    ctx.fillStyle = palette.light;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2, r * 0.085), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawPlayer(ctx, game, opts = {}) {
  const glowOn = game.settings.glow !== false;
  const u = game.u;
  const ambient = !!opts.ambient;
  const p = game.player;
  const angle = ambient ? game.ambientAngle : p.angle;
  const px = game.cx + Math.cos(angle) * game.R;
  const py = game.cy + Math.sin(angle) * game.R;
  const overdrive = !ambient && game.overdriveActive;
  const t = game.mode === 'menu' ? game.ambientTime : game.time;

  // Wake behind the ship.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  if (ambient) {
    const layers = [
      [0.78, 0.1, 11],
      [0.48, 0.16, 8],
      [0.24, 0.26, 5.5],
    ];
    for (const [span, alpha, width] of layers) {
      ctx.strokeStyle = rgba('#38e8ff', alpha);
      ctx.lineWidth = width * u;
      ctx.beginPath();
      ctx.arc(game.cx, game.cy, game.R, angle - span, angle);
      ctx.stroke();
    }
  } else {
    const trail = p.trail;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i];
      const b = trail[i - 1];
      const al = clamp(a.life / a.max, 0, 1);
      if (al <= 0.02) continue;
      const color = a.od ? '#ffd23f' : a.dash ? '#c8faff' : '#38e8ff';
      ctx.strokeStyle = rgba(color, al * (a.dash ? 0.42 : 0.3));
      ctx.lineWidth = (a.dash ? 12 : 7) * u * al;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.strokeStyle = rgba(color, al * (a.dash ? 0.92 : 0.6));
      ctx.lineWidth = (a.dash ? 5.2 : 2.8) * u * al;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Ship body.
  const dir = ambient ? 1 : p.dir || 1;
  const rotation = angle + (dir >= 0 ? Math.PI / 2 : -Math.PI / 2);
  const dashing = !ambient && p.dashTime > 0;
  const flicker = !ambient && p.invuln > 0 && !dashing && Math.floor(t * 28) % 2 === 0;
  ctx.save();
  ctx.translate(px, py);
  ctx.globalAlpha = flicker ? 0.38 : 1;
  if (glowOn) drawGlow(ctx, overdrive ? '#ffd23f' : '#38e8ff', 0, 0, (dashing ? 52 : 36) * u, 1, dashing ? 0.64 : 0.46, 0.16);
  ctx.rotate(rotation);

  // Twin engine streaks while dashing.
  if (dashing) {
    ctx.strokeStyle = overdrive ? rgba('#ffe66d', 0.8) : rgba('#9df4ff', 0.82);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.lineWidth = 2.2 * u;
      ctx.beginPath();
      ctx.moveTo(-11 * u, side * 6.4 * u);
      ctx.lineTo(-(22 + Math.random() * 9) * u, side * 8.4 * u);
      ctx.stroke();
    }
  }

  const grad = ctx.createLinearGradient(-12 * u, 0, 19 * u, 0);
  if (overdrive) {
    grad.addColorStop(0, '#ff9f1c');
    grad.addColorStop(0.55, '#ffe66d');
    grad.addColorStop(1, '#ffffff');
  } else {
    grad.addColorStop(0, '#0f86c9');
    grad.addColorStop(0.52, '#56e6ff');
    grad.addColorStop(1, '#ffffff');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(19 * u, 0);
  ctx.lineTo(-2.5 * u, 3.5 * u);
  ctx.lineTo(-11.5 * u, 11 * u);
  ctx.lineTo(-7 * u, 0);
  ctx.lineTo(-11.5 * u, -11 * u);
  ctx.lineTo(-2.5 * u, -3.5 * u);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = rgba('#ffffff', 0.86);
  ctx.stroke();

  // Cockpit jewel.
  ctx.fillStyle = overdrive ? '#3b2300' : '#05223c';
  ctx.beginPath();
  ctx.ellipse(3.2 * u, 0, 3.8 * u, 2.1 * u, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba('#ffffff', 0.85);
  ctx.beginPath();
  ctx.arc(4.2 * u, -0.4 * u, 0.9 * u, 0, TAU);
  ctx.fill();

  // Wing accent lines.
  ctx.strokeStyle = rgba('#ffffff', 0.72);
  ctx.lineWidth = 1.15 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.4 * u, 6.4 * u);
  ctx.lineTo(1.2 * u, 2.6 * u);
  ctx.moveTo(-4.4 * u, -6.4 * u);
  ctx.lineTo(1.2 * u, -2.6 * u);
  ctx.stroke();
  ctx.restore();

  // Temporary shield ring after taking a hit.
  if (!ambient && p.invuln > 0 && game.mode === 'playing') {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(t * 2.4);
    ctx.strokeStyle = rgba(overdrive ? '#ffe66d' : '#67e8f9', 0.42);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([9 * u, 7 * u]);
    ctx.beginPath();
    ctx.arc(0, 0, 24 * u, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawEnemy(ctx, game, e, alpha = 1) {
  const glowOn = game.settings.glow !== false;
  const s = e.size;
  const fadeIn = clamp(e.age / 0.22, 0, 1);
  const a = alpha * (0.2 + fadeIn * 0.8);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.globalAlpha = a;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glowOn) drawGlow(ctx, e.color, 0, 0, s * 3.5, 0.9, 0.56, 0.16);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = e.color;
  ctx.fillStyle = rgba(e.color, 0.2);

  if (e.type === 'dart') {
    ctx.rotate(e.dir);
    ctx.beginPath();
    ctx.moveTo(1.45 * s, 0);
    ctx.lineTo(-0.85 * s, 0.86 * s);
    ctx.lineTo(-0.3 * s, 0);
    ctx.lineTo(-0.85 * s, -0.86 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba('#ffffff', 0.85);
    ctx.beginPath();
    ctx.arc(0.22 * s, 0, 0.22 * s, 0, TAU);
    ctx.fill();
  } else if (e.type === 'seeker') {
    ctx.rotate(e.dir);
    ctx.beginPath();
    ctx.moveTo(1.5 * s, 0);
    ctx.quadraticCurveTo(0.2 * s, 1.05 * s, -0.95 * s, 0.78 * s);
    ctx.lineTo(-0.35 * s, 0);
    ctx.lineTo(-0.95 * s, -0.78 * s);
    ctx.quadraticCurveTo(0.2 * s, -1.05 * s, 1.5 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba('#fff7e2', 0.95);
    ctx.beginPath();
    ctx.arc(0.3 * s, 0, 0.3 * s, 0, TAU);
    ctx.fill();
    if (e.homing) {
      ctx.strokeStyle = rgba('#ff9f43', 0.4);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 1.7 * s + Math.sin(e.age * 9 + e.seed) * 0.16 * s, 0, TAU);
      ctx.stroke();
    }
  } else if (e.type === 'splitter') {
    ctx.rotate(e.rot);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU;
      const x = Math.cos(ang) * s;
      const y = Math.sin(ang) * s;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.55);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-0.62 * s, 0);
    ctx.lineTo(0.62 * s, 0);
    ctx.stroke();
    ctx.fillStyle = rgba(e.color, 0.8);
    ctx.beginPath();
    ctx.arc(0, 0, 0.22 * s, 0, TAU);
    ctx.fill();
  } else {
    // spiral — a rotating four-point saw
    ctx.rotate(e.rot);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      const rr = i % 2 === 0 ? 1.36 * s : 0.44 * s;
      const x = Math.cos(ang) * rr;
      const y = Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba('#ffffff', 0.72);
    ctx.beginPath();
    ctx.arc(0, 0, 0.26 * s, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Soft entry ping for freshly teleported enemies.
  if (e.age < 0.34) {
    const k = 1 - e.age / 0.34;
    ctx.save();
    ctx.strokeStyle = rgba(e.color, k * 0.45 * alpha);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(e.x, e.y, s * (1.3 + (1 - k) * 1.4), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawPickup(ctx, game, o, alpha = 1) {
  const glowOn = game.settings.glow !== false;
  const s = o.size;
  const t = game.mode === 'menu' ? game.ambientTime : game.time;
  const pulse = 1 + Math.sin(o.age * 5.5 + o.seed) * 0.08;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.globalAlpha = alpha;

  // Halo + orb body are cached sprites; the diamond stays vector for crispness.
  drawGlow(ctx, '#ffd84a', 0, 0, s * 3.7, 1, 0.4, 0.1);

  // Counter-rotating targeting diamond.
  ctx.save();
  ctx.rotate(o.age * 1.6 + o.seed);
  ctx.strokeStyle = rgba('#ffe66d', 0.78);
  ctx.lineWidth = 1.6;
  const q = s * 1.45;
  ctx.beginPath();
  ctx.moveTo(q, 0);
  ctx.lineTo(0, q);
  ctx.lineTo(-q, 0);
  ctx.lineTo(0, -q);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.scale(pulse, pulse);
  if (glowOn) drawGlow(ctx, '#ffd23f', 0, 0, s * 2.5, 0.85, 0.85, 0.3);
  const q2 = s * ORB_SPRITE_SCALE;
  ctx.drawImage(orbSprite(), -q2, -q2, q2 * 2, q2 * 2);
  ctx.restore();
  ctx.restore();
}

export function drawRings(ctx, game) {
  if (!game.rings.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const r of game.rings) {
    const k = clamp(r.life / r.max, 0, 1);
    ctx.strokeStyle = rgba(r.color, k * 0.8);
    ctx.lineWidth = Math.max(0.6, r.width * (0.35 + k * 0.65));
    ctx.beginPath();
    ctx.arc(r.x, r.y, Math.max(0.1, r.r), 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawParticles(ctx, game) {
  if (!game.particles.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const p of game.particles) {
    const k = clamp(p.life / p.max, 0, 1);
    if (k <= 0) continue;
    if (p.spark) {
      ctx.strokeStyle = rgba(p.color, k);
      ctx.lineWidth = p.size * (0.45 + k * 0.55);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
      ctx.stroke();
    } else {
      ctx.fillStyle = rgba(p.color, k * 0.92);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.4, p.size * (0.4 + k * 0.6)), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawPopups(ctx, game) {
  if (!game.popups.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of game.popups) {
    const k = clamp(p.life / p.max, 0, 1);
    const alpha = clamp(k * 1.9, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${p.size}px "Chakra Petch", "Arial Black", sans-serif`;
    ctx.lineWidth = Math.max(2, p.size * 0.2);
    ctx.strokeStyle = rgba('#030812', 0.72 * alpha);
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.restore();
}
