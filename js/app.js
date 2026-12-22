/* BLITZ — interface controller: menus, HUD, radio, settings, input and saves. */

import { PulseAudio, TRACKS } from './audio.js';
import { BlitzGame } from './engine.js';
import { DIFFICULTIES, clamp, formatNumber, formatTime } from './config.js';

const STORAGE_KEY = 'blitz-orbit-protocol-v1';
const DEFAULT_SAVE = {
  version: 1,
  difficulty: 'pilot',
  best: { cadet: 0, pilot: 0, ace: 0 },
  bestWave: 1,
  bestChain: 1,
  runs: 0,
  settings: { music: true, sfx: true, shake: true, glow: true, musicVol: 0.6, sfxVol: 0.7 },
};

const $ = (id) => document.getElementById(id);
const clone = (obj) => JSON.parse(JSON.stringify(obj));
const pad2 = (n) => String(n).padStart(2, '0');
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
const ico = (name) => `<svg><use href="#i-${name}"/></svg>`;

const els = {
  app: $('app'), canvas: $('game'), hud: $('hud'), fxHit: $('hitVignette'),
  hudWave: $('hudWave'), hudMult: $('hudMult'), chainBox: $('chainBox'), chainBar: $('chainBar'),
  hudTime: $('hudTime'), shieldPips: $('shieldPips'), hudScore: $('hudScore'), hudBest: $('hudBest'),
  pauseBtn: $('pauseBtn'), banner: $('banner'), bannerKicker: $('bannerKicker'), bannerTitle: $('bannerTitle'),
  bannerSub: $('bannerSub'), tip: $('tip'), odFlag: $('odFlag'), odFlagTimer: $('odFlagTimer'),
  dock: $('dock'), dockTrack: $('dockTrack'), dockViz: $('dockViz'), dockDisc: $('dockDisc'),
  dockPrev: $('dockPrev'), dockPlay: $('dockPlay'), dockNext: $('dockNext'),
  overdriveBtn: $('overdriveBtn'), dashBtn: $('dashBtn'), odHint: $('odHint'), dashHint: $('dashHint'),
  touchLeft: $('touchLeft'), touchRight: $('touchRight'), touchOd: $('touchOd'), touchDash: $('touchDash'),
  menu: $('menu'), menuBest: $('menuBest'), menuBestMeta: $('menuBestMeta'), menuRuns: $('menuRuns'),
  archBest: $('archBest'), archWave: $('archWave'), archChain: $('archChain'),
  cadetBest: $('cadetBest'), pilotBest: $('pilotBest'), aceBest: $('aceBest'),
  playBtn: $('playBtn'), menuHowBtn: $('menuHowBtn'), menuSettingsBtn: $('menuSettingsBtn'),
  menuTrack: $('menuTrack'), menuTrackMeta: $('menuTrackMeta'), menuViz: $('menuViz'), menuDisc: $('menuDisc'),
  menuPrev: $('menuPrev'), menuPlay: $('menuPlay'), menuNext: $('menuNext'),
  pause: $('pause'), pauseWave: $('pauseWave'), pauseScore: $('pauseScore'), pauseMode: $('pauseMode'),
  resumeBtn: $('resumeBtn'), restartBtn: $('restartBtn'), pauseSettingsBtn: $('pauseSettingsBtn'), quitBtn: $('quitBtn'),
  gameover: $('gameover'), goScore: $('goScore'), goNewBest: $('goNewBest'), goWave: $('goWave'), goChain: $('goChain'),
  goKills: $('goKills'), goOrbs: $('goOrbs'), goTime: $('goTime'), goMode: $('goMode'), goModeKicker: $('goModeKicker'),
  goQuip: $('goQuip'), againBtn: $('againBtn'), goMenuBtn: $('goMenuBtn'), shareBtn: $('shareBtn'),
  howto: $('howto'), howtoCloseIcon: $('howtoCloseIcon'), howtoCloseBtn: $('howtoCloseBtn'),
  settings: $('settings'), settingsCloseIcon: $('settingsCloseIcon'), settingsCloseBtn: $('settingsCloseBtn'),
  setMusic: $('setMusic'), setSfx: $('setSfx'), setShake: $('setShake'), setGlow: $('setGlow'),
  setMusicVol: $('setMusicVol'), setSfxVol: $('setSfxVol'), outMusicVol: $('outMusicVol'), outSfxVol: $('outSfxVol'),
  resetScoresBtn: $('resetScoresBtn'), toast: $('toast'),
};

const state = {
  save: null,
  audio: null,
  game: null,
  audioUnlocked: false,
  settingsFrom: 'menu',
  tipStage: null,
  pipsKey: '',
  touchDashText: '',
  touchOdLabel: '',
  hudBestText: '',
  bannerTimer: null,
  hitTimer: null,
  chainTimer: null,
  toastTimer: null,
  shareTimer: null,
  resetTimer: null,
  resetArmed: false,
  touchPointerId: null,
  steer: { leftKey: false, rightKey: false, leftTouch: false, rightTouch: false },
  lastSummary: null,
  lastIsBest: false,
  modalReturnFocus: null,
};

// ------------------------------------------------------------------ storage

function loadSave() {
  const base = clone(DEFAULT_SAVE);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    if (DIFFICULTIES[parsed.difficulty]) base.difficulty = parsed.difficulty;
    if (parsed.best && typeof parsed.best === 'object') {
      for (const key of Object.keys(base.best)) {
        const value = Number(parsed.best[key]);
        if (Number.isFinite(value) && value >= 0) base.best[key] = Math.floor(value);
      }
    }
    const wave = Number(parsed.bestWave);
    if (Number.isFinite(wave) && wave >= 1) base.bestWave = Math.min(9999, Math.floor(wave));
    const chain = Number(parsed.bestChain);
    if (Number.isFinite(chain) && chain >= 0) base.bestChain = clamp(Math.floor(chain), 1, 9);
    const runs = Number(parsed.runs);
    if (Number.isFinite(runs) && runs >= 0) base.runs = Math.floor(runs);
    if (parsed.settings && typeof parsed.settings === 'object') {
      for (const key of ['music', 'sfx', 'shake', 'glow']) {
        if (typeof parsed.settings[key] === 'boolean') base.settings[key] = parsed.settings[key];
      }
      for (const key of ['musicVol', 'sfxVol']) {
        const value = Number(parsed.settings[key]);
        if (Number.isFinite(value)) base.settings[key] = clamp(value, 0, 1);
      }
    }
  } catch {
    /* corrupt or unavailable storage falls back to defaults */
  }
  return base;
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.save)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ helpers

function unlockAudio() {
  if (!state.audio) return;
  if (!state.audioUnlocked) {
    state.audio.unlock();
    state.audio.syncSettings(state.save.settings);
    state.audioUnlocked = true;
  } else if (state.audio.ctx && state.audio.ctx.state === 'suspended') {
    state.audio.ctx.resume().catch(() => {});
  }
}

function touchLayout() {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;
}

function showToast(message, ms = 1700) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), ms);
}

function flashHit(ms = 140) {
  els.fxHit.classList.add('is-on');
  clearTimeout(state.hitTimer);
  state.hitTimer = setTimeout(() => els.fxHit.classList.remove('is-on'), ms);
}

function hideBanner() {
  clearTimeout(state.bannerTimer);
  els.banner.classList.remove('is-visible');
}

function showBanner(intro, seconds = 2.4, kicker = 'INCOMING') {
  hideBanner();
  els.bannerKicker.textContent = kicker;
  els.bannerTitle.textContent = intro.title;
  els.bannerSub.textContent = intro.sub;
  void els.banner.offsetWidth;
  els.banner.classList.add('is-visible');
  state.bannerTimer = setTimeout(() => els.banner.classList.remove('is-visible'), seconds * 1000);
}

function hideTip() {
  els.tip.classList.remove('is-visible');
}

function showTip(stage) {
  const touch = touchLayout();
  const tips = touch
    ? [
        'Hold <b>◀ ▶</b> or drag the arena to orbit the core',
        'Tap <b>DASH</b> to shatter shards on contact',
        'Grab gold orbs — they feed <b>OVERDRIVE</b>',
        '<b>OVERDRIVE</b> at 100% clears the storm — tap it!',
      ]
    : [
        'STEER with <b>A</b> / <b>D</b>, arrow keys, or your mouse',
        '<b>DASH</b> through shards — press <b>SPACE</b> or click',
        'Grab gold orbs — they feed <b>OVERDRIVE</b>',
        '<b>OVERDRIVE</b> at 100% clears the storm — press <b>E</b>',
      ];
  els.tip.innerHTML = tips[stage];
  els.tip.classList.toggle('gold', stage === 3);
  els.tip.classList.add('is-visible');
}

// ------------------------------------------------------------------ audio / radio

function isRadioPlaying() {
  return !!(state.audio.musicPlaying && state.save.settings.music);
}

function updateRadioUI() {
  const audio = state.audio;
  const track = audio.track;
  const playing = isRadioPlaying();
  setText(els.menuTrack, track.title);
  setText(els.dockTrack, track.title);
  setText(els.menuTrackMeta, `PULSE RADIO · ${pad2(audio.trackIndex + 1)} / ${pad2(TRACKS.length)} · ${track.bpm} BPM`);
  els.menuViz.classList.toggle('is-playing', playing);
  els.dockViz.classList.toggle('is-playing', playing);
  els.menuDisc.classList.toggle('is-spinning', playing);
  els.dockDisc.classList.toggle('is-spinning', playing);
  const icon = ico(playing ? 'pause' : 'play');
  els.menuPlay.innerHTML = icon;
  els.dockPlay.innerHTML = icon;
  const label = playing ? 'Pause music' : 'Play music';
  els.menuPlay.setAttribute('aria-label', label);
  els.dockPlay.setAttribute('aria-label', label);
  els.dockDisc.setAttribute('aria-label', label);
}

function radioPlayPause() {
  unlockAudio();
  const audio = state.audio;
  if (isRadioPlaying()) {
    audio.setMusicPlaying(false);
  } else {
    if (!state.save.settings.music) {
      state.save.settings.music = true;
      persist();
      applySettingsToUI();
    }
    audio.unlock();
    audio.syncSettings(state.save.settings);
    audio.setMusicPlaying(true);
  }
  updateRadioUI();
  audio.ui();
}

function radioStep(dir) {
  unlockAudio();
  const audio = state.audio;
  if (!state.save.settings.music) {
    state.save.settings.music = true;
    persist();
    applySettingsToUI();
  }
  audio.unlock();
  const track = audio.nextTrack(dir);
  audio.syncSettings(state.save.settings);
  audio.setMusicPlaying(true);
  updateRadioUI();
  audio.ui();
  showToast(`PULSE RADIO // ${track.title} · ${track.bpm} BPM`, 1500);
}

// ------------------------------------------------------------------ settings

function setRangeFill(input, percent) {
  input.style.setProperty('--fill', `${percent}%`);
}

function applySettingsToUI() {
  const s = state.save.settings;
  els.setMusic.checked = s.music;
  els.setSfx.checked = s.sfx;
  els.setShake.checked = s.shake;
  els.setGlow.checked = s.glow;
  const mv = Math.round(s.musicVol * 100);
  const sv = Math.round(s.sfxVol * 100);
  els.setMusicVol.value = String(mv);
  els.setSfxVol.value = String(sv);
  els.outMusicVol.textContent = `${mv}%`;
  els.outSfxVol.textContent = `${sv}%`;
  setRangeFill(els.setMusicVol, mv);
  setRangeFill(els.setSfxVol, sv);
}

function pushAudioSettings() {
  state.audio.syncSettings(state.save.settings);
  persist();
}

function onSettingsInput() {
  const s = state.save.settings;
  s.music = els.setMusic.checked;
  s.sfx = els.setSfx.checked;
  s.shake = els.setShake.checked;
  s.glow = els.setGlow.checked;
  s.musicVol = clamp(Number(els.setMusicVol.value) / 100, 0, 1);
  s.sfxVol = clamp(Number(els.setSfxVol.value) / 100, 0, 1);
  if (s.music && !state.audio.musicPlaying) state.audio.setMusicPlaying(true);
  pushAudioSettings();
  applySettingsToUI();
  updateRadioUI();
}

function openSettings(from) {
  unlockAudio();
  state.audio.ui();
  state.settingsFrom = from;
  state.modalReturnFocus = document.activeElement;
  els.settings.hidden = false;
  els.settingsCloseBtn.focus({ preventScroll: true });
}

function closeSettings() {
  if (els.settings.hidden) return;
  els.settings.hidden = true;
  state.audio.ui();
  updateRadioUI();
  const target = state.settingsFrom === 'pause' ? els.pauseSettingsBtn : els.menuSettingsBtn;
  target?.focus({ preventScroll: true });
}

function openHowto() {
  unlockAudio();
  state.audio.ui();
  state.modalReturnFocus = document.activeElement;
  els.howto.hidden = false;
  els.howtoCloseBtn.focus({ preventScroll: true });
}

function closeHowto() {
  if (els.howto.hidden) return;
  els.howto.hidden = true;
  state.audio.ui();
  els.menuHowBtn?.focus({ preventScroll: true });
}

function resetRecords() {
  const btn = els.resetScoresBtn;
  if (!state.resetArmed) {
    state.resetArmed = true;
    btn.textContent = 'CLICK AGAIN TO CONFIRM';
    btn.classList.add('is-armed');
    state.audio.ui();
    clearTimeout(state.resetTimer);
    state.resetTimer = setTimeout(() => {
      state.resetArmed = false;
      btn.textContent = 'RESET RECORDS';
      btn.classList.remove('is-armed');
    }, 3200);
    return;
  }
  state.resetArmed = false;
  clearTimeout(state.resetTimer);
  btn.textContent = 'RESET RECORDS';
  btn.classList.remove('is-armed');
  state.save.best = { cadet: 0, pilot: 0, ace: 0 };
  state.save.bestWave = 1;
  state.save.bestChain = 1;
  state.save.runs = 0;
  persist();
  updateMenuStats();
  state.audio.ui();
  showToast('Records cleared — the storm forgets');
}

// ------------------------------------------------------------------ menu / HUD

function updateHudBest() {
  const key = state.game ? state.game.diffKey : state.save.difficulty;
  const text = `BEST ${formatNumber(state.save.best[key] || 0)}`;
  if (state.hudBestText !== text) {
    state.hudBestText = text;
    els.hudBest.textContent = text;
  }
}

function updateMenuStats() {
  const { save } = state;
  const best = save.best;
  els.archBest.textContent = formatNumber(Math.max(best.cadet, best.pilot, best.ace));
  els.archWave.textContent = pad2(save.bestWave || 1);
  els.archChain.textContent = `×${Math.max(1, save.bestChain || 1)}`;
  els.menuRuns.textContent = `${save.runs || 0} ${save.runs === 1 ? 'RUN' : 'RUNS'}`;
  els.cadetBest.textContent = formatNumber(best.cadet);
  els.pilotBest.textContent = formatNumber(best.pilot);
  els.aceBest.textContent = formatNumber(best.ace);
  els.menuBest.textContent = formatNumber(best[save.difficulty] || 0);
  const diff = DIFFICULTIES[save.difficulty];
  els.menuBestMeta.textContent = `${diff.name} · ${diff.integrity} SHIELDS`;
  updateHudBest();
}

function refreshDifficultyUI() {
  const current = state.save.difficulty;
  for (const btn of document.querySelectorAll('.diff')) {
    const active = btn.dataset.diff === current;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  }
}

function selectDifficulty(key, sound = true) {
  if (!DIFFICULTIES[key]) return;
  if (state.save.difficulty !== key) {
    state.save.difficulty = key;
    persist();
  }
  if (state.game) {
    state.game.diffKey = key;
    state.game.diff = DIFFICULTIES[key];
  }
  refreshDifficultyUI();
  updateMenuStats();
  if (sound) state.audio.ui();
}

function enterMenuUI() {
  els.app.dataset.mode = 'menu';
  els.menu.hidden = false;
  els.pause.hidden = true;
  els.gameover.hidden = true;
  els.howto.hidden = true;
  els.settings.hidden = true;
  els.odFlag.classList.remove('is-visible');
  els.fxHit.classList.remove('is-on');
  hideBanner();
  hideTip();
  state.tipStage = null;
  state.pipsKey = '';
  refreshDifficultyUI();
  updateMenuStats();
  updateRadioUI();
}

function startGame(difficulty) {
  unlockAudio();
  const key = DIFFICULTIES[difficulty] ? difficulty : state.save.difficulty;
  if (state.save.difficulty !== key) {
    state.save.difficulty = key;
    persist();
  }
  state.game.diffKey = key;
  state.game.diff = DIFFICULTIES[key];
  refreshDifficultyUI();
  state.game.start(key);
}

function pauseGame() {
  if (state.game.mode !== 'playing') return;
  unlockAudio();
  clearSteer();
  state.audio.ui();
  state.game.pause();
  els.app.dataset.mode = 'paused';
  els.pauseWave.textContent = pad2(state.game.wave);
  els.pauseScore.textContent = formatNumber(state.game.score);
  els.pauseMode.textContent = state.game.diff.name;
  els.pause.hidden = false;
  els.resumeBtn.focus({ preventScroll: true });
}

function resumeGame() {
  if (state.game.mode !== 'paused') return;
  els.settings.hidden = true;
  els.pause.hidden = true;
  els.app.dataset.mode = 'playing';
  state.game.resume();
  state.audio.ui();
  clearSteer();
}

function requestMenu() {
  state.audio.ui();
  els.settings.hidden = true;
  state.game.toMenu();
}

function quipFor(summary) {
  if (summary.wave >= 12) return 'A legend of the reactor. The Grid will sing of this run.';
  if (summary.wave >= 8) return 'The storm blinked first. One more run?';
  if (summary.wave >= 5) return 'The core held the line — and then some.';
  if (summary.wave >= 3) return 'A bright spark in the dark. Push deeper next time.';
  return 'Every legend starts with a single spark. Again.';
}

function finishRun(summary) {
  state.lastSummary = summary;
  const prevBest = state.save.best[summary.difficulty] || 0;
  const isBest = summary.score > prevBest;
  state.lastIsBest = isBest;
  if (isBest) state.save.best[summary.difficulty] = summary.score;
  state.save.bestWave = Math.max(state.save.bestWave || 1, summary.wave);
  state.save.bestChain = Math.max(state.save.bestChain || 1, summary.streak);
  state.save.runs = (state.save.runs || 0) + 1;
  persist();

  els.goScore.textContent = formatNumber(summary.score);
  els.goNewBest.hidden = !isBest;
  els.goWave.textContent = pad2(summary.wave);
  els.goChain.textContent = `×${summary.streak}`;
  els.goKills.textContent = formatNumber(summary.kills);
  els.goOrbs.textContent = formatNumber(summary.orbs);
  els.goTime.textContent = formatTime(summary.time);
  els.goMode.textContent = summary.diffName;
  els.goModeKicker.textContent = summary.diffName;
  els.goQuip.textContent = quipFor(summary);
  els.shareBtn.innerHTML = `${ico('copy')} COPY RESULT`;
  els.shareBtn.classList.remove('btn--quiet-danger');

  hideBanner();
  hideTip();
  els.odFlag.classList.remove('is-visible');
  els.app.dataset.mode = 'gameover';
  els.gameover.hidden = false;
  updateMenuStats();
}

const PIPS_THRESHOLDS = [0.35, 4.6, 9.2, 13.6];
const PIPS_END = 17.8;

function updateHud(game) {
  if (game.mode === 'menu' || game.mode === 'gameover') return;

  setText(els.hudWave, pad2(game.wave));
  const mult = game.multiplier();
  setText(els.hudMult, `×${mult}`);
  els.chainBox.classList.toggle('is-hot', mult >= 5);
  const chainRatio = game.combo > 0 ? clamp(game.comboTimer / game.comboMax, 0, 1) : 0;
  els.chainBar.style.transform = `scaleX(${chainRatio.toFixed(3)})`;
  setText(els.hudTime, formatTime(game.time));
  setText(els.hudScore, formatNumber(game.score));

  // Core shield pips.
  const pipKey = `${game.maxIntegrity}-${game.integrity}-${game.overdriveActive ? 1 : 0}`;
  if (state.pipsKey !== pipKey) {
    state.pipsKey = pipKey;
    const pips = els.shieldPips;
    pips.innerHTML = '';
    for (let i = 0; i < game.maxIntegrity; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip' + (i < game.integrity ? '' : ' is-empty');
      pips.appendChild(pip);
    }
    const ratio = game.integrity / game.maxIntegrity;
    pips.classList.toggle('is-low', ratio <= 0.34 && !game.overdriveActive);
    pips.classList.toggle('is-od', game.overdriveActive);
    pips.setAttribute('aria-label', `Core integrity: ${game.integrity} of ${game.maxIntegrity} shields`);
  }

  // Dash cooldown.
  const p = game.player;
  const dashCharge = clamp(1 - p.dashCd / Math.max(0.001, p.dashCdMax), 0, 1);
  els.dashBtn.querySelector('.ability__ring').style.setProperty('--charge', dashCharge.toFixed(3));
  const dashReady = p.dashCd <= 0 && p.dashTime <= 0;
  els.dashBtn.classList.toggle('is-cooling', !dashReady);
  setText(els.dashHint, dashReady ? 'SPACE · READY' : `SPACE · ${p.dashCd.toFixed(1)}s`);
  els.touchDash.classList.toggle('is-cooling', !dashReady);
  const touchDashText = dashReady ? 'DASH' : `${Math.max(0, p.dashCd).toFixed(1)}s`;
  if (state.touchDashText !== touchDashText) {
    state.touchDashText = touchDashText;
    els.touchDash.textContent = touchDashText;
  }

  // Overdrive meter.
  const odRing = els.overdriveBtn.querySelector('.ability__ring');
  if (game.overdriveActive) {
    odRing.style.setProperty('--charge', clamp(game.overdriveTime / game.overdriveDur, 0, 1).toFixed(3));
    els.overdriveBtn.classList.remove('is-locked', 'is-ready');
    els.overdriveBtn.classList.add('is-active');
    setText(els.odHint, `ACTIVE · ${Math.max(0, game.overdriveTime).toFixed(1)}s`);
    els.touchOd.disabled = true;
    els.touchOd.classList.remove('is-ready');
    els.touchOd.classList.add('is-active');
    const label = `ACTIVE<br>${Math.max(0, game.overdriveTime).toFixed(1)}s`;
    if (state.touchOdLabel !== label) { state.touchOdLabel = label; els.touchOd.innerHTML = label; }
    els.odFlag.classList.add('is-visible');
    setText(els.odFlagTimer, Math.max(0, game.overdriveTime).toFixed(1));
  } else {
    const pct = Math.floor(game.overdrive);
    const ready = pct >= 100;
    odRing.style.setProperty('--charge', (clamp(pct, 0, 100) / 100).toFixed(3));
    els.overdriveBtn.classList.toggle('is-locked', !ready);
    els.overdriveBtn.classList.toggle('is-ready', ready);
    els.overdriveBtn.classList.remove('is-active');
    setText(els.odHint, ready ? 'E · READY' : `E · ${pct}%`);
    els.touchOd.disabled = !ready;
    els.touchOd.classList.toggle('is-ready', ready);
    els.touchOd.classList.remove('is-active');
    if (state.touchOdLabel !== 'OVERDRIVE') { state.touchOdLabel = 'OVERDRIVE'; els.touchOd.innerHTML = 'OVER<br>DRIVE'; }
    els.odFlag.classList.remove('is-visible');
  }

  // Onboarding tips follow game time so they pause with the simulation.
  if (game.mode === 'playing') {
    let stage = -1;
    if (game.time >= PIPS_THRESHOLDS[0] && game.time < PIPS_END) {
      for (let i = 0; i < PIPS_THRESHOLDS.length; i++) if (game.time >= PIPS_THRESHOLDS[i]) stage = i;
    }
    if (stage !== state.tipStage) {
      state.tipStage = stage;
      if (stage < 0) hideTip();
      else showTip(stage);
    }
  }
}

// ------------------------------------------------------------------ game events

function handleGameEvent(type, data) {
  switch (type) {
    case 'start': {
      els.app.dataset.mode = 'playing';
      els.menu.hidden = true;
      els.pause.hidden = true;
      els.gameover.hidden = true;
      els.howto.hidden = true;
      els.settings.hidden = true;
      els.fxHit.classList.remove('is-on');
      els.odFlag.classList.remove('is-visible');
      state.tipStage = null;
      state.pipsKey = '';
      state.touchDashText = '';
      state.touchOdLabel = '';
      state.hudBestText = '';
      hideTip();
      updateHudBest();
      updateHud(state.game);
      showBanner(data.intro, 2.7, 'DEFEND THE REACTOR');
      break;
    }
    case 'wave': {
      const threat = data.sub.includes('NEW THREAT') || data.sub.includes('DEEPENS');
      showBanner(data, 2.5, threat ? 'THREAT UPDATE' : 'WAVE INCOMING');
      break;
    }
    case 'hit':
      flashHit(150);
      break;
    case 'chain': {
      if (!data.reset) {
        els.chainBox.classList.remove('is-bump');
        void els.chainBox.offsetWidth;
        els.chainBox.classList.add('is-bump');
        clearTimeout(state.chainTimer);
        state.chainTimer = setTimeout(() => els.chainBox.classList.remove('is-bump'), 260);
      }
      break;
    }
    case 'ready':
      showToast(touchLayout() ? 'OVERDRIVE READY — TAP TO UNLEASH' : 'OVERDRIVE READY — PRESS E', 1800);
      break;
    case 'dying':
      hideTip();
      hideBanner();
      els.odFlag.classList.remove('is-visible');
      els.app.dataset.mode = 'dying';
      state.tipStage = null;
      clearSteer();
      touchReset();
      flashHit(230);
      break;
    case 'gameover':
      finishRun(data);
      break;
    case 'menu':
      enterMenuUI();
      break;
    default:
      break;
  }
}

// ------------------------------------------------------------------ input

function applySteer() {
  const s = state.steer;
  const left = s.leftKey || s.leftTouch;
  const right = s.rightKey || s.rightTouch;
  if (left && !right) state.game.setSteer(-1);
  else if (right && !left) state.game.setSteer(1);
  else state.game.setSteer(0);
}

function clearSteer() {
  state.steer.leftKey = false;
  state.steer.rightKey = false;
  if (state.game) state.game.setSteer(0);
}

function touchReset() {
  state.steer.leftTouch = false;
  state.steer.rightTouch = false;
  els.touchLeft.classList.remove('is-pressed');
  els.touchRight.classList.remove('is-pressed');
  state.touchPointerId = null;
  if (state.game) { state.game.setSteer(0); state.game.clearPointerAngle(); }
}

function steerForCode(code) {
  if (code === 'ArrowLeft' || code === 'KeyA') return -1;
  if (code === 'ArrowRight' || code === 'KeyD') return 1;
  return 0;
}

function onKeyDown(e) {
  const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
  const control = typing || tag === 'button' || tag === 'a';

  if (e.code === 'Escape') {
    if (!els.settings.hidden) { e.preventDefault(); closeSettings(); return; }
    if (!els.howto.hidden) { e.preventDefault(); closeHowto(); return; }
    const mode = state.game.mode;
    if (mode === 'playing') { e.preventDefault(); pauseGame(); return; }
    if (mode === 'paused') { e.preventDefault(); resumeGame(); return; }
    if (mode === 'gameover') { e.preventDefault(); requestMenu(); return; }
    return;
  }

  if (!els.settings.hidden || !els.howto.hidden) return;
  unlockAudio();
  const mode = state.game.mode;

  if (mode === 'playing') {
    const dir = steerForCode(e.code);
    if (dir) {
      e.preventDefault();
      if (dir < 0) state.steer.leftKey = true;
      else state.steer.rightKey = true;
      applySteer();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) state.game.dash();
      return;
    }
    if (e.code === 'KeyE' || e.code === 'KeyF') {
      if (!e.repeat) state.game.tryOverdrive();
      return;
    }
    if (e.code === 'KeyP') {
      if (!e.repeat) pauseGame();
      return;
    }
    return;
  }

  if (e.code === 'KeyP') {
    if (mode === 'paused' && !e.repeat) resumeGame();
    return;
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (control) return;
    if (mode === 'menu') { e.preventDefault(); startGame(state.save.difficulty); }
    else if (mode === 'paused') { e.preventDefault(); resumeGame(); }
    else if (mode === 'gameover') { e.preventDefault(); startGame(state.lastSummary ? state.lastSummary.difficulty : state.save.difficulty); }
  }
}

function onKeyUp(e) {
  const dir = steerForCode(e.code);
  if (!dir) return;
  if (dir < 0) state.steer.leftKey = false;
  else state.steer.rightKey = false;
  applySteer();
}

function canvasAngleFromEvent(e) {
  const rect = els.canvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const dx = x - state.game.cx;
  const dy = y - state.game.cy;
  if (Math.hypot(dx, dy) < 10) return null;
  return Math.atan2(dy, dx);
}

function bindTouchHold(button, key) {
  const press = (e) => {
    if (state.game.mode !== 'playing') return;
    unlockAudio();
    e.preventDefault();
    state.steer[key] = true;
    button.classList.add('is-pressed');
    try { button.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    applySteer();
  };
  const release = (e) => {
    if (!state.steer[key]) return;
    e.preventDefault();
    state.steer[key] = false;
    button.classList.remove('is-pressed');
    applySteer();
  };
  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

function bindUI() {
  // Menu actions
  els.playBtn.addEventListener('click', () => { unlockAudio(); state.audio.ui(); startGame(state.save.difficulty); });
  for (const btn of document.querySelectorAll('.diff')) {
    btn.addEventListener('click', () => selectDifficulty(btn.dataset.diff));
  }
  els.menuHowBtn.addEventListener('click', openHowto);
  els.menuSettingsBtn.addEventListener('click', () => openSettings('menu'));
  els.howtoCloseBtn.addEventListener('click', closeHowto);
  els.howtoCloseIcon.addEventListener('click', closeHowto);
  els.howto.addEventListener('click', (e) => { if (e.target === els.howto) closeHowto(); });
  els.settingsCloseBtn.addEventListener('click', closeSettings);
  els.settingsCloseIcon.addEventListener('click', closeSettings);
  els.settings.addEventListener('click', (e) => { if (e.target === els.settings) closeSettings(); });
  for (const input of [els.setMusic, els.setSfx, els.setShake, els.setGlow, els.setMusicVol, els.setSfxVol]) {
    input.addEventListener('change', onSettingsInput);
    if (input.type === 'range') input.addEventListener('input', onSettingsInput);
  }
  els.resetScoresBtn.addEventListener('click', resetRecords);

  // Radio
  els.menuPlay.addEventListener('click', radioPlayPause);
  els.dockPlay.addEventListener('click', () => { radioPlayPause(); els.dockPlay.blur(); });
  els.dockDisc.addEventListener('click', () => { radioPlayPause(); els.dockDisc.blur(); });
  els.menuPrev.addEventListener('click', () => radioStep(-1));
  els.menuNext.addEventListener('click', () => radioStep(1));
  els.dockPrev.addEventListener('click', () => { radioStep(-1); els.dockPrev.blur(); });
  els.dockNext.addEventListener('click', () => { radioStep(1); els.dockNext.blur(); });

  // Pause / game over
  els.pauseBtn.addEventListener('click', () => { pauseGame(); els.pauseBtn.blur(); });
  els.resumeBtn.addEventListener('click', resumeGame);
  els.restartBtn.addEventListener('click', () => { els.pause.hidden = true; startGame(state.game.diffKey); });
  els.pauseSettingsBtn.addEventListener('click', () => openSettings('pause'));
  els.quitBtn.addEventListener('click', requestMenu);
  els.againBtn.addEventListener('click', () => startGame(state.lastSummary ? state.lastSummary.difficulty : state.save.difficulty));
  els.goMenuBtn.addEventListener('click', requestMenu);
  els.shareBtn.addEventListener('click', copyResult);

  // Abilities
  els.dashBtn.addEventListener('click', () => { state.game.dash(); els.dashBtn.blur(); });
  els.overdriveBtn.addEventListener('click', () => { state.game.tryOverdrive(); els.overdriveBtn.blur(); });
  els.touchDash.addEventListener('pointerdown', (e) => { e.preventDefault(); state.game.dash(); });
  els.touchOd.addEventListener('click', () => { state.game.tryOverdrive(); els.touchOd.blur(); });
  bindTouchHold(els.touchLeft, 'leftTouch');
  bindTouchHold(els.touchRight, 'rightTouch');

  // Canvas steering: mouse aims, touch drags, left click dashes.
  els.canvas.addEventListener('pointermove', (e) => {
    if (state.game.mode !== 'playing') return;
    if (e.pointerType === 'mouse') {
      const angle = canvasAngleFromEvent(e);
      if (angle !== null) state.game.setPointerAngle(angle);
    } else if (state.touchPointerId === e.pointerId) {
      const angle = canvasAngleFromEvent(e);
      if (angle !== null) state.game.setPointerAngle(angle);
    }
  });
  els.canvas.addEventListener('pointerdown', (e) => {
    if (state.game.mode !== 'playing') return;
    unlockAudio();
    if (e.pointerType === 'mouse') {
      if (e.button === 0) { e.preventDefault(); state.game.dash(); }
      return;
    }
    e.preventDefault();
    state.touchPointerId = e.pointerId;
    try { els.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const angle = canvasAngleFromEvent(e);
    if (angle !== null) state.game.setPointerAngle(angle);
  });
  const endTouchDrag = (e) => {
    if (state.touchPointerId !== e.pointerId) return;
    state.touchPointerId = null;
    if (state.game.mode === 'playing') state.game.clearPointerAngle();
  };
  els.canvas.addEventListener('pointerup', endTouchDrag);
  els.canvas.addEventListener('pointercancel', endTouchDrag);
  els.canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && state.game.mode === 'playing') state.game.clearPointerAngle();
  });
  els.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  els.canvas.addEventListener('dragstart', (e) => e.preventDefault());

  // Keyboard + lifecycle
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    clearSteer();
    touchReset();
  });
  window.addEventListener('pointerdown', unlockAudio, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.game && state.game.mode === 'playing') pauseGame();
  });
}

// ------------------------------------------------------------------ share

function fallbackCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

async function copyResult() {
  const s = state.lastSummary;
  if (!s) return;
  state.audio.ui();
  const text = `BLITZ — Orbit Protocol\nScore ${formatNumber(s.score)} · Wave ${s.wave} · Best chain ×${s.streak}\n${s.kills} shards dashed, ${s.orbs} orbs collected in ${formatTime(s.time)} (${s.diffName}).\nThink you can hold the core longer?`;
  let ok = true;
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else ok = fallbackCopy(text);
  } catch {
    ok = fallbackCopy(text);
  }
  if (ok) {
    els.shareBtn.innerHTML = `${ico('copy')} COPIED!`;
    showToast('Run copied to clipboard', 1600);
    clearTimeout(state.shareTimer);
    state.shareTimer = setTimeout(() => {
      els.shareBtn.innerHTML = `${ico('copy')} COPY RESULT`;
    }, 1900);
  } else {
    showToast('Clipboard blocked — copy from the score card', 1900);
  }
}

// ------------------------------------------------------------------ boot

function init() {
  state.save = loadSave();
  state.audio = new PulseAudio();
  state.audio.syncSettings(state.save.settings);
  state.audio.setMusicPlaying(true);
  state.game = new BlitzGame(els.canvas, {
    audio: state.audio,
    settings: state.save.settings,
    difficulty: state.save.difficulty,
    onEvent: handleGameEvent,
    onFrame: updateHud,
  });
  applySettingsToUI();
  bindUI();
  enterMenuUI();
}

init();
