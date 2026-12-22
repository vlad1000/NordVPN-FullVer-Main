/* BLITZ — shared configuration and math helpers. */

export const DIFFICULTIES = {
  cadet: {
    name: 'CADET',
    integrity: 4,
    speed: 0.82,
    spawn: 1.22,
    score: 0.8,
    blurb: '4 shields · gentler storm',
  },
  pilot: {
    name: 'PILOT',
    integrity: 3,
    speed: 1.0,
    spawn: 1.0,
    score: 1.0,
    blurb: '3 shields · intended run',
  },
  ace: {
    name: 'ACE',
    integrity: 2,
    speed: 1.2,
    spawn: 0.8,
    score: 1.4,
    blurb: '2 shields · +40% score',
  },
};

export const TAU = Math.PI * 2;
export const WAVE_DURATION = 18;
export const GAME_DURATION = 6.5;
export const DASH_TIME = 0.2;
export const DASH_COOLDOWN = 0.62;
export const OVERDRIVE_TIME = 6.5;
export const COMBO_WINDOW = 3.25;
export const BASE_INTERVAL = 1.2;

export const ENEMY_COLORS = {
  dart: '#ff416c',
  seeker: '#ff9f43',
  splitter: '#c06bff',
  spiral: '#b8ff3c',
};

export const ENEMY_NAMES = {
  dart: 'DART',
  seeker: 'SEEKER',
  splitter: 'SPLITTER',
  spiral: 'SPIRAL',
};

export const ENEMY_SCORE = { dart: 100, seeker: 120, splitter: 130, spiral: 140 };

export const WAVE_TAGLINES = [
  'HOLD THE CORE',
  'KEEP DASHING',
  'READ THE ANGLE',
  'CHAIN THE STORM',
  'ORBS FEED OVERDRIVE',
  'STAY LETHAL',
];

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function normAngle(a) {
  a %= TAU;
  if (a < 0) a += TAU;
  return a;
}

export function angleDiff(target, current) {
  let d = (target - current + Math.PI) % TAU;
  if (d < 0) d += TAU;
  return d - Math.PI;
}

export function turnToward(current, target, maxStep) {
  const d = angleDiff(target, current);
  if (Math.abs(d) <= maxStep) return target;
  return current + Math.sign(d) * maxStep;
}

export function distPointSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 0.00001) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

const rgbaCache = new Map();

/** '#rrggbb' + alpha -> cached rgba() string. */
export function rgba(hex, alpha = 1) {
  const key = hex + ':' + alpha.toFixed(3);
  const cached = rgbaCache.get(key);
  if (cached) return cached;
  let r = 255;
  let g = 255;
  let b = 255;
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  }
  const out = `rgba(${r},${g},${b},${alpha})`;
  if (rgbaCache.size < 800) rgbaCache.set(key, out);
  return out;
}

export function formatNumber(n) {
  return Math.round(n).toLocaleString('en-US');
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/** Shortest signed difference a -> b. Wrapped so ticks stay continuous. */
export function waveSubtitle(wave) {
  if (wave === 2) return 'NEW THREAT // SEEKERS ONLINE';
  if (wave === 4) return 'NEW THREAT // SPLITTERS UNLOCKED';
  if (wave === 6) return 'NEW THREAT // SPIRALS INBOUND';
  if (wave % 5 === 0) return 'THE STORM DEEPENS';
  return WAVE_TAGLINES[wave % WAVE_TAGLINES.length];
}

export function waveIntro(wave) {
  const sub = wave === 1 ? 'HOLD THE CORE' : waveSubtitle(wave);
  return { wave, title: `WAVE ${String(wave).padStart(2, '0')}`, sub };
}
