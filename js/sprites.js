/*
 * BLITZ — cached canvas sprites.
 * Soft glows and pickups are pre-rasterised once and blitted with drawImage,
 * which is far cheaper than per-frame shadowBlur filters or gradients.
 */

import { rgba } from './config.js';

const glowCache = new Map();
const spriteCache = new Map();

/** Soft radial glow sprite colored with `color`. */
export function glowSprite(color, peak = 0.55, mid = 0.18) {
  const key = `${color}:${peak}:${mid}`;
  let sprite = glowCache.get(key);
  if (sprite) return sprite;
  sprite = document.createElement('canvas');
  sprite.width = sprite.height = 128;
  const g = sprite.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, rgba(color, peak));
  grad.addColorStop(0.32, rgba(color, peak * 0.74));
  grad.addColorStop(0.68, rgba(color, mid));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  if (glowCache.size > 96) glowCache.clear();
  glowCache.set(key, sprite);
  return sprite;
}

/**
 * Draw a cached glow centred on (x, y) with radius r.
 * `alpha` multiplies the current globalAlpha, so callers keep their own fades.
 */
export function drawGlow(ctx, color, x, y, r, alpha = 1, peak = 0.55, mid = 0.18) {
  if (alpha <= 0 || r <= 0) return;
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * alpha;
  ctx.drawImage(glowSprite(color, peak, mid), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = prev;
}

/** Golden charge orb (body + plus mark) pre-rendered at 44px radius inside a 128px sprite. */
export function orbSprite() {
  let sprite = spriteCache.get('orb');
  if (sprite) return sprite;
  sprite = document.createElement('canvas');
  sprite.width = sprite.height = 128;
  const g = sprite.getContext('2d');
  const s = 44;
  g.translate(64, 64);
  const grad = g.createRadialGradient(-s * 0.32, -s * 0.36, s * 0.06, 0, 0, s);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.36, '#fff3a6');
  grad.addColorStop(0.74, '#ffd23f');
  grad.addColorStop(1, '#ff9f1c');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, s, 0, Math.PI * 2);
  g.fill();
  // Plus core.
  g.strokeStyle = '#5a3700';
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-s * 0.43, 0);
  g.lineTo(s * 0.43, 0);
  g.moveTo(0, -s * 0.43);
  g.lineTo(0, s * 0.43);
  g.stroke();
  spriteCache.set('orb', sprite);
  return sprite;
}
