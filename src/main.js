import { GameEngine, CONSTELLATION_PATTERNS, formatNumber } from './sim.js';
import { DriftAudio } from './audio.js';
import { DriftRenderer } from './renderer.js';

const SAVE_KEY = 'drift_save_v1';

function loadSaved() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeSaved(engine) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(engine.serialize()));
  } catch {
    // ignore storage quota errors
  }
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function formatDuration(sec) {
  if (sec >= 3600) {
    const h = sec / 3600;
    return h >= 1 ? `+${Number.isInteger(h) ? h : h.toFixed(1)}h` : `+${Math.round(sec / 60)}m`;
  }
  return `+${Math.max(1, Math.round(sec / 60))}m`;
}

// --- Boot ---
const saved = loadSaved();
const engine = new GameEngine(saved);
const audio = new DriftAudio();
const canvas = document.getElementById('game-canvas');
const renderer = new DriftRenderer(canvas, engine);

// DOM refs
const elFlow = document.getElementById('m-flow');
const elRate = document.getElementById('m-rate');
const elRes = document.getElementById('m-res');
const elRibbon = document.getElementById('m-ribbon');
const elField = document.getElementById('m-field');
const elStatus = document.getElementById('status-line');
const elHarmony = document.getElementById('harmony-badge');
const elWhisper = document.getElementById('whisper');
const elToast = document.getElementById('toast');
const elDock = document.getElementById('upgrade-dock');
const elShiftBtn = document.getElementById('shift-btn');
const elMuteBtn = document.getElementById('mute-btn');
const elMuteIcon = document.getElementById('mute-icon');
const elSaveBtn = document.getElementById('save-btn');
const elWarpGroup = document.getElementById('warp-group');
const elWarpToggle = document.getElementById('warp-toggle');

// Modals
const shiftModal = document.getElementById('shift-modal');
const shiftDesc = document.getElementById('shift-desc');
const saveModal = document.getElementById('save-modal');
const saveText = document.getElementById('save-text');

// Toast / whisper coordination (never overlap!)
let toastTimer = null;
let toastVisible = false;

function syncWhisper() {
  if (!elWhisper) return;
  const shouldHide = toastVisible || engine.hasBankedOnce;
  elWhisper.classList.toggle('hidden', shouldHide);
}

function showToast(msg, durationMs = 3400) {
  if (!elToast) return;
  elToast.textContent = msg;
  elToast.classList.add('visible');
  toastVisible = true;
  syncWhisper();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elToast.classList.remove('visible');
    toastVisible = false;
    syncWhisper();
  }, durationMs);
}

function describeReturn(summary) {
  const parts = [`Returned (${formatDuration(summary.seconds)})`, `+${formatNumber(summary.flowEarned)} Flow`];
  if (summary.geodesAdded > 0) parts.push(`+${plural(summary.geodesAdded, 'geode')}`);
  if (summary.geodesUpgraded > 0) parts.push(`${plural(summary.geodesUpgraded, 'geode')} upgraded`);
  if (summary.chainsAdded > 0) parts.push(`+${plural(summary.chainsAdded, 'chain')}`);
  if (summary.dawnReady) parts.push('Dawn ready');
  return parts.join(' · ');
}

function triggerOffline(seconds) {
  const summary = engine.simulateOffline(seconds);
  engine.drainEvents(); // handled cleanly via toast
  writeSaved(engine);
  showToast(describeReturn(summary), 4200);
  renderUpgrades();
  updateHud();
  return summary;
}

// Compute real offline elapsed time on load
if (saved && Number.isFinite(saved.savedAt)) {
  const elapsedSec = Math.max(0, (Date.now() - saved.savedAt) / 1000);
  if (elapsedSec >= 60) {
    const summary = engine.simulateOffline(elapsedSec);
    engine.drainEvents();
    showToast(describeReturn(summary), 4600);
  }
}

// Mute icon rendering
function syncMuteButton() {
  elMuteBtn.classList.toggle('muted', audio.muted);
  if (audio.muted) {
    elMuteIcon.innerHTML = `
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
      <line x1="23" y1="9" x2="17" y2="15"></line>
      <line x1="17" y1="9" x2="23" y2="15"></line>
    `;
  } else {
    elMuteIcon.innerHTML = `
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
    `;
  }
}
syncMuteButton();

// Upgrade Dock (built once, updated cleanly in place so clicks never drop mid-hover)
const upgradeButtons = new Map();

function buildUpgrades() {
  elDock.innerHTML = '';
  upgradeButtons.clear();
  for (const u of engine.getUpgrades()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upg-card';
    btn.id = `upg-${u.id}`;
    btn.innerHTML = `
      <div class="upg-top">
        <div class="upg-title-wrap">
          <span class="upg-dot ${u.accent}" aria-hidden="true"></span>
          <span class="upg-name">${u.name}</span>
        </div>
        <span class="upg-level" data-role="level"></span>
      </div>
      <div class="upg-effect" data-role="effect"></div>
      <div class="upg-bottom">
        <div class="upg-track"><div class="upg-fill ${u.accent}" data-role="fill"></div></div>
        <span class="upg-cost" data-role="cost"></span>
      </div>
    `;
    btn.addEventListener('click', () => {
      audio.unlock();
      if (engine.buyUpgrade(u.id)) {
        writeSaved(engine);
        renderUpgrades();
        updateHud();
      }
    });
    elDock.appendChild(btn);
    upgradeButtons.set(u.id, {
      btn,
      level: btn.querySelector('[data-role="level"]'),
      effect: btn.querySelector('[data-role="effect"]'),
      fill: btn.querySelector('[data-role="fill"]'),
      cost: btn.querySelector('[data-role="cost"]'),
    });
  }
  renderUpgrades();
}

function renderUpgrades() {
  for (const u of engine.getUpgrades()) {
    const refs = upgradeButtons.get(u.id);
    if (!refs) continue;
    refs.btn.disabled = u.maxed || !u.canAfford;
    refs.btn.classList.toggle('affordable', u.canAfford);
    refs.level.textContent = u.maxed ? `Max` : `Lv ${u.level}/${u.maxLevel}`;
    refs.effect.textContent = u.effect;
    refs.fill.style.width = `${Math.round((u.level / Math.max(1, u.maxLevel)) * 100)}%`;
    refs.cost.textContent = u.maxed ? 'Done' : formatNumber(u.cost);
  }
}

function updateHud() {
  const m = engine.getMetrics();
  elFlow.textContent = formatNumber(m.flow);
  elRate.textContent = formatNumber(m.flowPerHour);
  elRes.textContent = `${m.resonanceMult.toFixed(2)}×`;
  elRibbon.textContent = m.ribbonCount > 0 ? `${m.ribbonMult.toFixed(1)}× (${m.ribbonCount})` : '1.0×';
  elField.textContent = `${Math.round(m.activeFuelRatio * 100)}%`;

  const pattern = CONSTELLATION_PATTERNS[engine.patternIndex % CONSTELLATION_PATTERNS.length];
  elStatus.textContent = `${plural(m.anchorCount, 'Node')} · ${plural(m.geodeCount, 'Geode')} · ${pattern.name}`;

  if (m.harmonyMult > 1.001) {
    elHarmony.style.display = 'inline';
    elHarmony.textContent = `Harmony ${m.harmonyMult.toFixed(2)}×`;
  } else {
    elHarmony.style.display = 'none';
  }

  const shift = engine.getShiftPreview();
  elShiftBtn.classList.toggle('visible', shift.available);
  syncWhisper();
}

// --- Pointer Input (zero-click hover glide + touch drag!) ---
function pointerCoords(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / Math.max(1, rect.width),
    y: (ev.clientY - rect.top) / Math.max(1, rect.height),
  };
}

canvas.addEventListener('pointerenter', (ev) => {
  const { x, y } = pointerCoords(ev);
  engine.setPointer(x, y, { active: true });
});

canvas.addEventListener('pointermove', (ev) => {
  const { x, y } = pointerCoords(ev);
  engine.setPointer(x, y, { active: true });
});

canvas.addEventListener('pointerdown', (ev) => {
  audio.unlock();
  const { x, y } = pointerCoords(ev);
  engine.setPointer(x, y, { active: true, down: true });
});

canvas.addEventListener('pointerup', () => {
  engine.pointer.down = false;
});

canvas.addEventListener('pointerleave', () => {
  engine.clearPointer();
});

canvas.addEventListener('pointercancel', () => {
  engine.clearPointer();
});

// --- Controls ---
elMuteBtn.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  syncMuteButton();
});

elWarpToggle.addEventListener('click', () => {
  elWarpGroup.classList.toggle('collapsed');
});

document.querySelectorAll('[data-warp]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const secs = Number(btn.getAttribute('data-warp'));
    if (secs > 0) triggerOffline(secs);
  });
});

document.getElementById('reset-btn').addEventListener('click', () => {
  engine.reset();
  renderer.clearEffects();
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  showToast('Reset to fresh constellation', 2400);
  renderUpgrades();
  updateHud();
});

// Shift modal
elShiftBtn.addEventListener('click', () => {
  audio.unlock();
  const p = engine.getShiftPreview();
  shiftDesc.textContent = `Re-tune from ${p.currentPatternName} to ${p.nextPatternName} for a permanent +${p.gainPercent}% Harmony multiplier (${p.currentHarmonyMult.toFixed(2)}× → ${p.nextHarmonyMult.toFixed(2)}×). Your constellation starts fresh and blooms faster.`;
  shiftModal.classList.add('open');
});
document.getElementById('shift-cancel').addEventListener('click', () => shiftModal.classList.remove('open'));
document.getElementById('shift-confirm').addEventListener('click', () => {
  if (engine.performShift()) {
    renderer.clearEffects();
    writeSaved(engine);
    renderUpgrades();
    updateHud();
    showToast(`Shifted to ${engine.getShiftPreview().currentPatternName} · Harmony ${engine.harmonyMult.toFixed(2)}×`, 3800);
  }
  shiftModal.classList.remove('open');
});

// Save export / import modal
elSaveBtn.addEventListener('click', () => {
  saveText.value = JSON.stringify(engine.serialize());
  saveModal.classList.add('open');
});
document.getElementById('save-close').addEventListener('click', () => saveModal.classList.remove('open'));
document.getElementById('save-copy').addEventListener('click', async () => {
  saveText.select();
  try {
    await navigator.clipboard.writeText(saveText.value);
    showToast('Save copied to clipboard', 2200);
  } catch {
    showToast('Selected — press Ctrl/Cmd+C', 2200);
  }
});
document.getElementById('save-import').addEventListener('click', () => {
  try {
    const parsed = JSON.parse(saveText.value.trim());
    const next = new GameEngine(parsed);
    Object.assign(engine, next);
    renderer.clearEffects();
    writeSaved(engine);
    renderUpgrades();
    updateHud();
    saveModal.classList.remove('open');
    showToast('Save restored', 2400);
  } catch {
    showToast('Could not parse save text', 2600);
  }
});

// Keyboard mute shortcut (M)
window.addEventListener('keydown', (ev) => {
  if (ev.target && (ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'INPUT')) return;
  if (ev.key === 'm' || ev.key === 'M') {
    audio.unlock();
    audio.toggleMute();
    syncMuteButton();
  }
});

// Resize observer
const ro = new ResizeObserver(() => renderer.resize());
ro.observe(document.getElementById('stage'));

// Save on unload / hide
window.addEventListener('beforeunload', () => writeSaved(engine));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) writeSaved(engine);
});

// Public inspection API
window.__DRIFT__ = {
  engine,
  getMetrics: () => engine.getMetrics(),
  simulateOffline: (seconds) => triggerOffline(seconds),
};

// Initial render
buildUpgrades();
updateHud();

// Main 60fps loop
let lastFrame = performance.now();
let hudAccum = 0;
let saveAccum = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;

  engine.tick(dt);
  const events = engine.drainEvents();
  for (const ev of events) {
    renderer.handleEvent(ev);
    audio.handleEvent(ev);
    if (ev.type === 'dawn_cascade') {
      showToast(`Dawn Cascade · +${formatNumber(ev.flow)} Flow`, 3600);
    }
  }

  renderer.render(dt);

  hudAccum += dt;
  if (hudAccum >= 0.12) {
    hudAccum = 0;
    updateHud();
    renderUpgrades();
  }

  saveAccum += dt;
  if (saveAccum >= 10) {
    saveAccum = 0;
    writeSaved(engine);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
