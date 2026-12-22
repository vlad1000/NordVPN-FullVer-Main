/* BLITZ — scene composition and backdrop renderer. */

import { TAU, clamp, rgba } from './config.js';
import {
  corePalette,
  drawCore,
  drawPlayer,
  drawEnemy,
  drawPickup,
  drawRings,
  drawParticles,
  drawPopups,
} from './actors.js';

function sceneTime(game) {
  return game.mode === 'menu' ? game.ambientTime : game.time;
}

// The full-screen base gradient and core wash never change while the scene
// state is the same, so they are rasterised once and blitted per frame.
const backdropCache = { key: '', canvas: null };
const edgeCache = { key: '', canvas: null };

function buildBackdrop(game, pal, dead) {
  const { W, H, cx, cy, R, dpr } = game;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Deep-space base gradient.
  const bg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.78);
  if (dead) {
    bg.addColorStop(0, 'rgba(42,10,26,1)');
    bg.addColorStop(0.42, 'rgba(16,8,22,1)');
    bg.addColorStop(1, 'rgba(4,4,10,1)');
  } else if (game.overdriveActive) {
    bg.addColorStop(0, 'rgba(34,27,12,1)');
    bg.addColorStop(0.42, 'rgba(11,15,27,1)');
    bg.addColorStop(1, 'rgba(3,5,12,1)');
  } else {
    bg.addColorStop(0, 'rgba(13,31,58,1)');
    bg.addColorStop(0.42, 'rgba(6,13,29,1)');
    bg.addColorStop(1, 'rgba(2,4,11,1)');
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Core halo wash.
  const wash = g.createRadialGradient(cx, cy, 0, cx, cy, R * 3.6);
  wash.addColorStop(0, rgba(pal.glow, dead ? 0.16 : 0.13));
  wash.addColorStop(0.55, rgba(pal.glow, 0.04));
  wash.addColorStop(1, rgba(pal.glow, 0));
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
  return canvas;
}

function buildEdgeGlow(game) {
  const { W, H, cx, cy, dpr } = game;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const edge = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.34, cx, cy, Math.max(W, H) * 0.72);
  edge.addColorStop(0, 'rgba(255,210,63,0)');
  edge.addColorStop(0.72, 'rgba(255,210,63,0.05)');
  edge.addColorStop(1, 'rgba(255,180,40,0.16)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  return canvas;
}

function drawBackdrop(ctx, game) {
  const { W, H, cx, cy, R, spawnR, dpr } = game;
  const t = sceneTime(game);
  const pal = corePalette(game);
  const dead = game.mode === 'dying' || game.mode === 'gameover';

  const state = dead ? 'd' : game.overdriveActive ? 'o' : 'n';
  const key = `${W}x${H}@${dpr}:${pal.glow}:${state}`;
  if (backdropCache.key !== key) {
    backdropCache.key = key;
    backdropCache.canvas = buildBackdrop(game, pal, dead);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdropCache.canvas, 0, 0);
  ctx.restore();

  // Drifting star field.
  for (const s of game.stars) {
    const a = s.alpha * (0.62 + 0.38 * Math.sin(t * s.tw + s.ph));
    ctx.fillStyle = rgba(dead ? '#ffb3c1' : '#9ddcff', a);
    ctx.fillRect(s.nx * W, s.ny * H, s.size, s.size);
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.022);

  // Radar spokes.
  const spokes = W < 620 ? 16 : 24;
  ctx.strokeStyle = rgba(dead ? '#ff6b88' : '#5ab7e8', 0.06);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    ctx.moveTo(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42);
    ctx.lineTo(Math.cos(a) * spawnR * 1.02, Math.sin(a) * spawnR * 1.02);
  }
  ctx.stroke();

  // Concentric range rings.
  for (let i = 1; i <= 4; i++) {
    const rr = R * (1.85 + (i - 1) * 0.92);
    if (rr > spawnR * 1.08) break;
    ctx.save();
    ctx.rotate((i % 2 === 0 ? 1 : -1) * t * 0.035);
    ctx.strokeStyle = rgba(dead ? '#ff6b88' : '#6ac8f2', 0.085 - i * 0.012);
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 16 + i * 3]);
    ctx.lineDashOffset = -t * (10 + i * 4);
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Orbit track.
  const track = dead ? '#ff5c7c' : game.overdriveActive ? '#ffd23f' : '#67e8f9';
  ctx.save();
  ctx.strokeStyle = rgba(track, 0.24);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = rgba(track, 0.11);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 10]);
  ctx.lineDashOffset = -t * 8;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 9, 0, TAU);
  ctx.stroke();
  ctx.lineDashOffset = t * 8;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 9, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Energy arcs chasing around the orbit.
  if (!dead) {
    for (let k = 0; k < 3; k++) {
      const a = t * 0.23 + (k * TAU) / 3;
      ctx.strokeStyle = rgba(track, 0.34);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, R, a, a + 0.44);
      ctx.stroke();
    }
    // Direction pips on the track.
    ctx.fillStyle = rgba(track, 0.42);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU - t * 0.08;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (R + 20), cy + Math.sin(a) * (R + 20), 1.6, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawAmbient(ctx, game) {
  drawCore(ctx, game, corePalette(game));

  for (const g of game.ghosts) {
    if (g.type === 'pickup') drawPickup(ctx, game, g, 0.62);
    else drawEnemy(ctx, game, g, 0.62);
  }
  drawPlayer(ctx, game, { ambient: true });
}

function drawWorld(ctx, game) {
  const mode = game.mode;
  const dying = mode === 'dying';
  const over = mode === 'gameover';
  const pal = corePalette(game);

  if (!over) {
    drawCore(ctx, game, pal, { alpha: dying ? clamp(game.dyingTimer / 0.95, 0, 1) : 1 });
  }
  drawRings(ctx, game);

  if (!dying && !over) {
    for (const o of game.pickups) drawPickup(ctx, game, o);
    for (const e of game.enemies) drawEnemy(ctx, game, e);
    drawPlayer(ctx, game);
  }
  drawParticles(ctx, game);
  if (!over) drawPopups(ctx, game);
}

export function renderScene(game) {
  const ctx = game.ctx;
  const { W, H, dpr } = game;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 0;

  drawBackdrop(ctx, game);

  ctx.save();
  const canShake = game.settings.shake !== false && (game.mode === 'playing' || game.mode === 'dying');
  if (canShake && game.shake > 0.1) {
    ctx.translate((Math.random() * 2 - 1) * game.shake, (Math.random() * 2 - 1) * game.shake);
  }
  if (game.mode === 'menu') drawAmbient(ctx, game);
  else drawWorld(ctx, game);
  ctx.restore();

  // Impact flash.
  if (game.flash > 0.01 && game.mode !== 'menu' && game.mode !== 'gameover') {
    ctx.fillStyle = game.flashColor === 'gold' ? rgba('#ffd23f', game.flash * 0.26) : rgba('#ff2d55', game.flash * 0.32);
    ctx.fillRect(0, 0, W, H);
  }

  // Golden screen-edge bloom while overdrive is live (cached overlay).
  if (game.overdriveActive && game.mode === 'playing') {
    const key = `${W}x${H}@${dpr}`;
    if (edgeCache.key !== key) {
      edgeCache.key = key;
      edgeCache.canvas = buildEdgeGlow(game);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(edgeCache.canvas, 0, 0);
    ctx.restore();
  }
}
