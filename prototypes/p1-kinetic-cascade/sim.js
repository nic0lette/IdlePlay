/**
 * Kinetic Cascade — Pure headless simulation engine (zero DOM dependencies).
 * Shared between browser canvas rendering and Node.js balance testing.
 */

export const WORLD_W = 560;
export const WORLD_H = 680;
export const RAIL_Y = 50;
export const MIN_DROP_X = 46;
export const MAX_DROP_X = WORLD_W - 46;
export const WALL_LEFT = 22;
export const WALL_RIGHT = WORLD_W - 22;
export const BASIN_TOP_Y = 594;
export const BASIN_BOTTOM_Y = 662;
export const BASIN_COUNT = 5;
export const TRAY_Y = 576;

export const RESONANCE_HALF_LIFE_S = 6 * 3600; // ~6h half-life
export const MAX_OFFLINE_CAP_S = 24 * 3600; // 24h soft horizon
export const OFFLINE_SOFT_FULL_S = 12 * 3600; // 12h primary richness horizon

const GRAVITY = 560; // px/s^2
const AIR_DRAG = 0.996;
const PEG_RESTITUTION = 0.62;
const WALL_RESTITUTION = 0.58;
const MAX_ACTIVE_ORBS = 42;
const MAX_RIPPLES = 36;
const MAX_PARTICLES = 180;
const MAX_FLOATS = 32;

export const BASIN_BASE_MULTS = [1.0, 1.35, 1.85, 1.35, 1.0];

export const MASTERY_THRESHOLDS = [0, 8, 28, 70]; // Circle, Ring, Diamond, Star

export const UPGRADE_DEFS = [
  {
    id: 'condenser',
    name: 'Condenser',
    accent: '#5B7C99',
    baseCost: 34,
    costMult: 1.66,
    describe: (lvl) => {
      const rate = (11 + lvl * 3.5).toFixed(1).replace(/\.0$/, '');
      const cap = 110 + lvl * 28;
      return `${rate}/hr · cap ${cap}`;
    },
  },
  {
    id: 'peg_rings',
    name: 'Peg Rings',
    accent: '#6B9080',
    baseCost: 52,
    costMult: 1.72,
    describe: (lvl) => {
      const count = getUnlockedPegCountForLevel(lvl);
      const bloom = Math.round((1 + lvl * 0.22) * 100);
      return `${count} pegs · ${bloom}% bloom`;
    },
  },
  {
    id: 'ambient_drip',
    name: 'Ambient Drip',
    accent: '#7D9288',
    baseCost: 26,
    costMult: 1.58,
    describe: (lvl) => {
      const mult = (1 + lvl * 0.55).toFixed(2).replace(/\.00$/, '');
      const interval = Math.max(2.0, 7.2 / (1 + lvl * 0.22)).toFixed(1);
      return `${mult}x idle · ${interval}s drip`;
    },
  },
  {
    id: 'harmonic_wave',
    name: 'Harmonic Wave',
    accent: '#C97B63',
    baseCost: 68,
    costMult: 1.74,
    describe: (lvl) => {
      const cap = (1 + getMaxResonanceForLevel(lvl)).toFixed(2);
      const rad = Math.round(98 + Math.min(lvl, 10) * 14 + Math.max(0, lvl - 10) * 4);
      return `max ${cap}x · ${rad}px wave`;
    },
  },
  {
    id: 'basin_conduit',
    name: 'Basin Conduit',
    accent: '#D4A359',
    baseCost: 42,
    costMult: 1.64,
    describe: (lvl) => {
      const mult = (1 + lvl * 0.25).toFixed(2).replace(/\.00$/, '');
      const width = Math.round((44 + Math.min(lvl, 12) * 4.5) * 2);
      return `${mult}x catch · ${width}px tray`;
    },
  },
];

export function getMaxResonanceForLevel(lvl) {
  // Smooth diminishing curve: 2.50x at lvl 0 -> ~3.30x at lvl 8 -> ~3.75x late game
  const linear = Math.min(lvl, 8) * 0.1;
  const tail = Math.max(0, lvl - 8);
  return 1.5 + linear + 0.18 * Math.log1p(tail * 0.4);
}

// Build deterministic geometric lattice of up to 54 pegs.
// First 38 are active at level 0; higher `peg_rings` levels unlock outer flank & lower ring pegs.
function buildPegBlueprint() {
  const pegs = [];
  let id = 0;

  // Core 7 staggered rows: [5, 6, 5, 6, 5, 6, 5] = 38 pegs
  const coreCounts = [5, 6, 5, 6, 5, 6, 5];
  const rowSpacing = 56;
  const startY = 138;
  const dx = 76;
  const cx = WORLD_W / 2;

  for (let r = 0; r < coreCounts.length; r++) {
    const count = coreCounts[r];
    const y = startY + r * rowSpacing;
    const rowWidth = (count - 1) * dx;
    const x0 = cx - rowWidth / 2;
    for (let c = 0; c < count; c++) {
      pegs.push({
        id: id++,
        row: r,
        col: c,
        x: x0 + c * dx,
        y,
        unlockLevel: 0,
        radius: 10.5,
      });
    }
  }

  // Level 1 unlocks: 4 upper-side flank pegs (rows 0 and 2)
  const flankOffsets1 = [
    { row: 0, x: cx - 3 * dx, y: startY },
    { row: 0, x: cx + 3 * dx, y: startY },
    { row: 2, x: cx - 3 * dx, y: startY + 2 * rowSpacing },
    { row: 2, x: cx + 3 * dx, y: startY + 2 * rowSpacing },
  ];
  for (const p of flankOffsets1) {
    pegs.push({ id: id++, row: p.row, col: -1, x: p.x, y: p.y, unlockLevel: 1, radius: 10.5 });
  }

  // Level 2 unlocks: 4 mid/lower flank pegs (rows 4 and 6)
  const flankOffsets2 = [
    { row: 4, x: cx - 3 * dx, y: startY + 4 * rowSpacing },
    { row: 4, x: cx + 3 * dx, y: startY + 4 * rowSpacing },
    { row: 6, x: cx - 3 * dx, y: startY + 6 * rowSpacing },
    { row: 6, x: cx + 3 * dx, y: startY + 6 * rowSpacing },
  ];
  for (const p of flankOffsets2) {
    pegs.push({ id: id++, row: p.row, col: -1, x: p.x, y: p.y, unlockLevel: 2, radius: 10.5 });
  }

  // Level 3 unlocks: 6 lower geometric arch pegs (row 7)
  const y7 = startY + 7 * rowSpacing - 4;
  for (let c = 0; c < 6; c++) {
    const x = cx - 2.5 * dx + c * dx;
    const archDrop = Math.abs(c - 2.5) * 3.5;
    pegs.push({ id: id++, row: 7, col: c, x, y: y7 + archDrop, unlockLevel: 3, radius: 10.5 });
  }

  // Level 4 unlocks: 2 crown anchor pegs slightly above row 0 flanks
  pegs.push({ id: id++, row: -1, col: 0, x: cx - 1.5 * dx, y: startY - 40, unlockLevel: 4, radius: 10 });
  pegs.push({ id: id++, row: -1, col: 1, x: cx + 1.5 * dx, y: startY - 40, unlockLevel: 4, radius: 10 });

  return pegs;
}

export const PEG_BLUEPRINT = buildPegBlueprint();

export function getUnlockedPegCountForLevel(level) {
  let count = 0;
  for (let i = 0; i < PEG_BLUEPRINT.length; i++) {
    if (PEG_BLUEPRINT[i].unlockLevel <= level) count++;
  }
  return count;
}

export function masteryTierFromXp(xp) {
  if (xp >= MASTERY_THRESHOLDS[3]) return 3;
  if (xp >= MASTERY_THRESHOLDS[2]) return 2;
  if (xp >= MASTERY_THRESHOLDS[1]) return 1;
  return 0;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Fast deterministic PRNG (Mulberry32) so offline/headless tests are repeatable
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatNumber(n) {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs < 1000) {
    return abs < 10 && abs !== Math.floor(abs) ? n.toFixed(1) : Math.floor(n).toLocaleString('en-US');
  }
  const units = ['K', 'M', 'B', 'T', 'Qa'];
  let idx = -1;
  let val = abs;
  while (val >= 1000 && idx < units.length - 1) {
    val /= 1000;
    idx++;
  }
  const sign = n < 0 ? '-' : '';
  return `${sign}${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)}${units[idx]}`;
}

export class GameEngine {
  constructor(savedState = null, options = {}) {
    this._rng = createRng(options.seed ?? 0x51a7c3);
    this._listeners = {
      hit: null,
      bloom: null,
      split: null,
      basin: null,
      upgrade: null,
      ripple: null,
    };

    this.reset();
    if (savedState && typeof savedState === 'object') {
      this._hydrate(savedState);
    }
  }

  on(eventName, cb) {
    if (eventName in this._listeners) {
      this._listeners[eventName] = cb;
    }
  }

  _emit(eventName, payload) {
    const fn = this._listeners[eventName];
    if (typeof fn === 'function') fn(payload);
  }

  reset() {
    this.flow = 0;
    this.totalEarned = 0;
    this.activeActions = 0;
    this.resonance = 0.25; // Warm welcoming start (1.25x)
    this.elapsedTime = 0;

    // Starter reservoir so the first 30 seconds feel immediately abundant
    this.reservoir = 20;
    this.heavyStock = 2;
    this.prismStock = 1;

    this.upgrades = {
      condenser: 0,
      peg_rings: 0,
      ambient_drip: 0,
      harmonic_wave: 0,
      basin_conduit: 0,
    };

    // Initialize pegs with a gentle ripe starter distribution
    this.pegs = PEG_BLUEPRINT.map((bp, idx) => {
      // Deterministic pleasant pattern: ~65% Warm/Full Bloom, a couple near Overripe
      const wave = 0.5 + 0.5 * Math.sin(idx * 1.7 + bp.row * 0.9);
      const isUnlocked = bp.unlockLevel === 0;
      const startRipeness = isUnlocked ? clamp(0.45 + wave * 0.95, 0.2, 1.48) : 0.7;
      return {
        id: bp.id,
        row: bp.row,
        col: bp.col,
        x: bp.x,
        y: bp.y,
        radius: bp.radius,
        unlockLevel: bp.unlockLevel,
        ripeness: startRipeness, // 0..2.0
        xp: 0,
        tier: 0,
        pulse: 0, // visual spring pop (0..1)
        hitCooldown: 0,
      };
    });

    // Ephemeral physical simulation state (not saved)
    this.orbs = [];
    this.ripples = [];
    this.particles = [];
    this.floats = [];
    this._orbId = 1;
    this._ambientTimer = 1.8; // Drop an ambient orb soon after start
    this._combo = 0;
    this._comboTimer = 0;
    this.trayPhase = 0;
    this.trayBounce = 0;
    this.basinFlash = [0, 0, 0, 0, 0];
    this.aimX = WORLD_W / 2;
    this.activeDropType = 'auto'; // 'auto' | 'standard' | 'heavy' | 'prism'
    this._aiPhase = 0;
    this._aiCooldown = 0.6;
  }

  _hydrate(state) {
    if (Number.isFinite(state.flow) && state.flow >= 0) this.flow = state.flow;
    if (Number.isFinite(state.totalEarned) && state.totalEarned >= 0) {
      this.totalEarned = Math.max(state.totalEarned, this.flow);
    }
    if (Number.isFinite(state.activeActions) && state.activeActions >= 0) {
      this.activeActions = Math.floor(state.activeActions);
    }
    if (Number.isFinite(state.elapsedTime) && state.elapsedTime >= 0) {
      this.elapsedTime = state.elapsedTime;
    }

    if (state.upgrades && typeof state.upgrades === 'object') {
      for (const def of UPGRADE_DEFS) {
        const val = Number(state.upgrades[def.id]);
        if (Number.isFinite(val) && val >= 0) {
          this.upgrades[def.id] = Math.floor(val);
        }
      }
    }

    const maxRes = this.getMaxResonance();
    if (Number.isFinite(state.resonance) && state.resonance >= 0) {
      this.resonance = clamp(state.resonance, 0, maxRes);
    }
    if (Number.isFinite(state.reservoir) && state.reservoir >= 0) {
      this.reservoir = clamp(state.reservoir, 0, this.getReservoirCap());
    }
    if (Number.isFinite(state.heavyStock) && state.heavyStock >= 0) {
      this.heavyStock = clamp(state.heavyStock, 0, this.getHeavyCap());
    }
    if (Number.isFinite(state.prismStock) && state.prismStock >= 0) {
      this.prismStock = clamp(state.prismStock, 0, this.getPrismCap());
    }

    if (Array.isArray(state.pegs)) {
      for (let i = 0; i < this.pegs.length && i < state.pegs.length; i++) {
        const sp = state.pegs[i];
        if (!sp || typeof sp !== 'object') continue;
        if (Number.isFinite(sp.ripeness)) {
          this.pegs[i].ripeness = clamp(sp.ripeness, 0, 2.0);
        }
        if (Number.isFinite(sp.xp) && sp.xp >= 0) {
          this.pegs[i].xp = sp.xp;
          this.pegs[i].tier = masteryTierFromXp(sp.xp);
        }
      }
    }
  }

  serialize() {
    return {
      v: 1,
      flow: this.flow,
      totalEarned: this.totalEarned,
      activeActions: this.activeActions,
      resonance: this.resonance,
      elapsedTime: this.elapsedTime,
      reservoir: this.reservoir,
      heavyStock: this.heavyStock,
      prismStock: this.prismStock,
      upgrades: { ...this.upgrades },
      pegs: this.pegs.map((p) => ({
        ripeness: Number(p.ripeness.toFixed(4)),
        xp: Number(p.xp.toFixed(2)),
      })),
    };
  }

  // ---------- Derived stats & capacities ----------

  getUnlockedPegs() {
    const lvl = this.upgrades.peg_rings;
    const list = [];
    for (let i = 0; i < this.pegs.length; i++) {
      if (this.pegs[i].unlockLevel <= lvl) list.push(this.pegs[i]);
    }
    return list;
  }

  getMaxResonance() {
    return getMaxResonanceForLevel(this.upgrades.harmonic_wave);
  }

  getResonanceMult() {
    return 1 + clamp(this.resonance, 0, this.getMaxResonance());
  }

  getReservoirCap() {
    return 110 + this.upgrades.condenser * 28;
  }

  getHeavyCap() {
    return 7 + this.upgrades.condenser * 3;
  }

  getPrismCap() {
    return 4 + this.upgrades.condenser * 2;
  }

  getCondenseRatePerHour() {
    return 11 + this.upgrades.condenser * 3.5;
  }

  getHeavyRatePerHour() {
    // ~1 per 46 min at lvl 0
    return (1 / 0.77) * (1 + this.upgrades.condenser * 0.24);
  }

  getPrismRatePerHour() {
    // ~1 per 86 min at lvl 0
    return (1 / 1.44) * (1 + this.upgrades.condenser * 0.22);
  }

  getRippleRadius() {
    const lvl = this.upgrades.harmonic_wave;
    return 98 + Math.min(lvl, 10) * 14 + Math.max(0, lvl - 10) * 4;
  }

  getRipenRatePerHour() {
    // Base reaches Full Bloom (1.0) in ~3.5h, Overripe (1.5) in ~5.6h, capped at 2.0 (~8.5h–12h with curve)
    return 0.275 + this.upgrades.peg_rings * 0.032;
  }

  getAmbientInterval() {
    return Math.max(2.0, 7.2 / (1 + this.upgrades.ambient_drip * 0.22));
  }

  getTrayX() {
    const swingSpan = WORLD_W * 0.34;
    return WORLD_W / 2 + Math.sin(this.trayPhase) * swingSpan;
  }

  getTrayHalfWidth() {
    return 44 + Math.min(this.upgrades.basin_conduit, 12) * 4.5;
  }

  getBasinMult(index) {
    const base = BASIN_BASE_MULTS[clamp(index, 0, BASIN_COUNT - 1)];
    return base * (1 + this.upgrades.basin_conduit * 0.25);
  }

  getTrayBonusMult() {
    return 0.65 + this.upgrades.basin_conduit * 0.2;
  }

  getPegMasteryMult(peg) {
    const extra = Math.max(0, peg.xp - MASTERY_THRESHOLDS[3]);
    return 1 + peg.tier * 0.11 + 0.045 * Math.log1p(extra * 0.1);
  }

  getBaseFlowPerHour() {
    const pegs = this.getUnlockedPegs();
    let pegPower = 0;
    for (let i = 0; i < pegs.length; i++) {
      pegPower += 4.6 * this.getPegMasteryMult(pegs[i]);
    }
    const dripMult = 1 + this.upgrades.ambient_drip * 0.55;
    const ringBonus = 1 + this.upgrades.peg_rings * 0.22;
    const conduitBonus = 1 + this.upgrades.basin_conduit * 0.1;
    return Math.max(25, pegPower * dripMult * ringBonus * conduitBonus);
  }

  getFlowPerHour() {
    return this.getBaseFlowPerHour() * this.getResonanceMult();
  }

  getActiveHitBase() {
    // Anchored harmoniously to passive growth so early active play is super rewarding
    // while multi-hour passive compounding stays central over a full week.
    const pegScale = 1 + this.upgrades.peg_rings * 0.14;
    const dripBridge = Math.pow(1 + this.upgrades.ambient_drip * 0.22, 0.65);
    return 0.072 * pegScale * dripBridge;
  }

  // ---------- Upgrades ----------

  getUpgradeCost(id) {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return Infinity;
    const lvl = this.upgrades[id] ?? 0;
    return Math.ceil(def.baseCost * Math.pow(def.costMult, lvl));
  }

  getUpgrades() {
    return UPGRADE_DEFS.map((def) => {
      const level = this.upgrades[def.id] ?? 0;
      const cost = Math.ceil(def.baseCost * Math.pow(def.costMult, level));
      return {
        id: def.id,
        name: def.name,
        accent: def.accent,
        level,
        cost,
        effect: def.describe(level),
        affordable: this.flow >= cost,
      };
    });
  }

  buyUpgrade(id) {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return false;
    const cost = this.getUpgradeCost(id);
    if (this.flow < cost) return false;

    this.flow -= cost;
    this.upgrades[id] = (this.upgrades[id] ?? 0) + 1;

    // Gentle tactile gift when upgrading peg_rings: newly unlocked pegs start softly warm
    if (id === 'peg_rings') {
      const newLvl = this.upgrades.peg_rings;
      for (const p of this.pegs) {
        if (p.unlockLevel === newLvl) {
          p.ripeness = Math.max(p.ripeness, 0.9);
          p.pulse = 1;
        }
      }
    }

    // Condenser grants a small immediate taste drop so buying feels instant
    if (id === 'condenser') {
      this.reservoir = Math.min(this.getReservoirCap(), this.reservoir + 4);
      if (this.upgrades.condenser === 1) {
        this.heavyStock = Math.min(this.getHeavyCap(), this.heavyStock + 1);
      } else if (this.upgrades.condenser === 2) {
        this.prismStock = Math.min(this.getPrismCap(), this.prismStock + 1);
      }
    }

    this._emit('upgrade', { id, level: this.upgrades[id], cost });
    return true;
  }

  // ---------- Economy helpers ----------

  _earnFlow(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.flow += amount;
    this.totalEarned += amount;
  }

  _addResonance(delta) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    this.resonance = clamp(this.resonance + delta, 0, this.getMaxResonance());
  }

  _decayResonance(dtSeconds) {
    if (dtSeconds <= 0 || this.resonance <= 0) return;
    this.resonance *= Math.pow(0.5, dtSeconds / RESONANCE_HALF_LIFE_S);
    if (this.resonance < 1e-6) this.resonance = 0;
  }

  _ripenPegs(dtHours) {
    if (dtHours <= 0) return;
    const baseRate = this.getRipenRatePerHour();
    const lvl = this.upgrades.peg_rings;
    for (let i = 0; i < this.pegs.length; i++) {
      const p = this.pegs[i];
      if (p.unlockLevel > lvl) continue;
      if (p.ripeness >= 2.0) continue;
      // Gentle asymptotic slowing above 1.0 so 4h -> 8h -> 12h stays monotonically richer
      // Phase 1 (0 -> 1.0): full rate
      // Phase 2 (1.0 -> 2.0): slower overripening rate so 8-12h keeps building double-blooms
      let remainingH = dtHours;
      if (p.ripeness < 1.0) {
        const needed = 1.0 - p.ripeness;
        const hForPhase1 = needed / baseRate;
        if (remainingH <= hForPhase1) {
          p.ripeness += remainingH * baseRate;
          continue;
        }
        p.ripeness = 1.0;
        remainingH -= hForPhase1;
      }
      if (remainingH > 0 && p.ripeness < 2.0) {
        const overRate = baseRate * 0.48;
        // Exponential soft approach from 1.0 toward 2.0 so it never abruptly plateaus at 8h
        const headroom = 2.0 - p.ripeness;
        p.ripeness = 2.0 - headroom * Math.exp(-overRate * remainingH);
      }
      if (p.ripeness > 2.0) p.ripeness = 2.0;
    }
  }

  _condenseFuel(dtHours) {
    if (dtHours <= 0) return;
    const stdRate = this.getCondenseRatePerHour();
    this.reservoir = Math.min(this.getReservoirCap(), this.reservoir + stdRate * dtHours);

    const heavyRate = this.getHeavyRatePerHour();
    this.heavyStock = Math.min(this.getHeavyCap(), this.heavyStock + heavyRate * dtHours);

    const prismRate = this.getPrismRatePerHour();
    this.prismStock = Math.min(this.getPrismCap(), this.prismStock + prismRate * dtHours);
  }

  /**
   * Real-time idle & resonance decay step (pure economy; safe to call with any dt).
   */
  tick(dtSeconds) {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const dt = dtSeconds;
    const dtHours = dt / 3600;

    // Exact integral of Resonance multiplier over dt with exponential half-life:
    // mult(t) = 1 + R0 * e^(-k*t), where k = ln(2) / HALF_LIFE_S
    const basePerSec = this.getBaseFlowPerHour() / 3600;
    const k = Math.LN2 / RESONANCE_HALF_LIFE_S;
    const r0 = this.resonance;
    const avgResonanceBonus =
      dt < 1e-3 ? r0 : (r0 * (1 - Math.exp(-k * dt))) / (k * dt);
    const earned = basePerSec * dt * (1 + avgResonanceBonus);

    this._earnFlow(earned);
    this._decayResonance(dt);
    this._ripenPegs(dtHours);
    this._condenseFuel(dtHours);
    this.elapsedTime += dt;
  }

  /**
   * Exact offline progression with multi-hour ripening & rare orb condensation.
   * Returns a concise summary object for the UI return pill.
   */
  simulateOffline(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return {
        seconds: 0,
        flowGained: 0,
        dropsGained: 0,
        heavyGained: 0,
        prismGained: 0,
        ripeBefore: this.getRipeRatio(),
        ripeAfter: this.getRipeRatio(),
        resBefore: this.getResonanceMult(),
        resAfter: this.getResonanceMult(),
      };
    }

    const effective = Math.min(seconds, MAX_OFFLINE_CAP_S);
    const flowBefore = this.flow;
    const stdBefore = this.reservoir;
    const heavyBefore = this.heavyStock;
    const prismBefore = this.prismStock;
    const ripeBefore = this.getRipeRatio();
    const resBefore = this.getResonanceMult();

    // Chunk gently if someone passes huge time, though our analytic formulas are already exact
    this.tick(effective);

    // If significant time passed (>5 min), refresh ambient timer so player sees a live drip right away
    if (effective >= 300) {
      this._ambientTimer = Math.min(this._ambientTimer, 0.9);
    }

    return {
      seconds: effective,
      flowGained: this.flow - flowBefore,
      dropsGained: Math.max(0, Math.floor(this.reservoir) - Math.floor(stdBefore)),
      heavyGained: Math.max(0, Math.floor(this.heavyStock) - Math.floor(heavyBefore)),
      prismGained: Math.max(0, Math.floor(this.prismStock) - Math.floor(prismBefore)),
      ripeBefore,
      ripeAfter: this.getRipeRatio(),
      resBefore,
      resAfter: this.getResonanceMult(),
    };
  }

  // ---------- Active Actions & 2D Physics ----------

  selectDropType() {
    if (this.activeDropType === 'heavy' && this.heavyStock >= 1) return 'heavy';
    if (this.activeDropType === 'prism' && this.prismStock >= 1) return 'prism';
    if (this.activeDropType === 'standard' && this.reservoir >= 1) return 'standard';

    // Smart 'auto' cadence: weave in Prism & Heavy orbs naturally without hoarding
    if (this.prismStock >= 1) {
      const prismRatio = this.prismStock / this.getPrismCap();
      if (prismRatio >= 0.45 || this.reservoir < 1 || this._rng() < 0.22) {
        return 'prism';
      }
    }
    if (this.heavyStock >= 1) {
      const heavyRatio = this.heavyStock / this.getHeavyCap();
      if (heavyRatio >= 0.4 || this.reservoir < 1 || this._rng() < 0.28) {
        return 'heavy';
      }
    }
    if (this.reservoir >= 1) return 'standard';
    return 'echo';
  }

  getNextDropType() {
    if (this.activeDropType === 'heavy' && this.heavyStock >= 1) return 'heavy';
    if (this.activeDropType === 'prism' && this.prismStock >= 1) return 'prism';
    if (this.activeDropType === 'standard' && this.reservoir >= 1) return 'standard';
    if (this.prismStock >= 1 && (this.reservoir < 1 || this.prismStock / this.getPrismCap() >= 0.6)) {
      return 'prism';
    }
    if (this.heavyStock >= 1 && (this.reservoir < 1 || this.heavyStock / this.getHeavyCap() >= 0.55)) {
      return 'heavy';
    }
    if (this.reservoir >= 1) return 'standard';
    return 'echo';
  }

  /**
   * Release a drop from the top rail at world coordinate `x`.
   * Always succeeds (falls back to low-energy Echo Drop when Reservoir is empty).
   */
  releaseDrop(x = this.aimX, forcedType = null) {
    const px = clamp(x, MIN_DROP_X, MAX_DROP_X);
    this.aimX = px;

    let type = forcedType || this.selectDropType();
    if (type === 'prism' && this.prismStock < 1) type = this.reservoir >= 1 ? 'standard' : 'echo';
    if (type === 'heavy' && this.heavyStock < 1) type = this.reservoir >= 1 ? 'standard' : 'echo';
    if (type === 'standard' && this.reservoir < 1) type = 'echo';

    if (type === 'prism') {
      this.prismStock -= 1;
    } else if (type === 'heavy') {
      this.heavyStock -= 1;
    } else if (type === 'standard') {
      this.reservoir -= 1;
    }

    this.activeActions += 1;
    this._spawnOrb(type, px, RAIL_Y + 6, (this._rng() - 0.5) * 18, 20, false);
    return type;
  }

  _spawnOrb(type, x, y, vx, vy, isAmbient = false) {
    // Keep orb list bounded cleanly
    if (this.orbs.length >= MAX_ACTIVE_ORBS) {
      const oldestIdx = this.orbs.findIndex((o) => o.isAmbient || o.type === 'echo');
      this.orbs.splice(oldestIdx >= 0 ? oldestIdx : 0, 1);
    }

    const props = {
      standard: { r: 8.5, mass: 1.0, gravScale: 1.0, yieldMult: 1.0, color: '#2A2927', trail: '#8C887F' },
      heavy: { r: 11.2, mass: 1.9, gravScale: 1.12, yieldMult: 2.35, color: '#D4A359', trail: '#D4A359' },
      prism: { r: 9.4, mass: 1.0, gravScale: 0.96, yieldMult: 1.55, color: '#5B7C99', trail: '#6B9080' },
      mini: { r: 6.0, mass: 0.7, gravScale: 0.95, yieldMult: 0.85, color: '#6B9080', trail: '#6B9080' },
      echo: { r: 6.8, mass: 0.75, gravScale: 0.92, yieldMult: 0.36, color: '#8C887F', trail: '#C4C0B6' },
      ambient: { r: 7.0, mass: 0.7, gravScale: 0.42, yieldMult: 0.0, color: '#A9A49A', trail: '#D5D1C8' },
    }[type];

    this.orbs.push({
      id: this._orbId++,
      type,
      x,
      y,
      vx,
      vy,
      r: props.r,
      mass: props.mass,
      gravScale: props.gravScale,
      yieldMult: props.yieldMult,
      color: props.color,
      trailColor: props.trail,
      isAmbient,
      hasSplit: false,
      hits: 0,
      age: 0,
      trail: [],
      stallTime: 0,
    });
  }

  _spawnRipple(x, y, maxR, color, strength = 1, canChain = false, depth = 0) {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({
      x,
      y,
      r: 8,
      maxR,
      color,
      alpha: 0.55 * Math.min(strength, 1.4),
      speed: 220 + maxR * 1.1,
    });

    if (canChain && depth < 3) {
      const lvl = this.upgrades.peg_rings;
      for (let i = 0; i < this.pegs.length; i++) {
        const p = this.pegs[i];
        if (p.unlockLevel > lvl) continue;
        if (p.ripeness < 1.0) continue; // Only chain-pop Full Blooms & Overripes
        const dx = p.x - x;
        const dy = p.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4 && dist <= maxR) {
          this._popPegBloom(p, { type: 'chain', yieldMult: 0.72 }, depth + 1);
        }
      }
    }
  }

  _spawnParticles(x, y, color, count = 6, speed = 95) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const ang = (Math.PI * 2 * i) / count + (this._rng() - 0.5) * 0.6;
      const spd = speed * (0.45 + this._rng() * 0.7);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        r: 2 + this._rng() * 2.2,
        color,
        life: 0,
        maxLife: 0.42 + this._rng() * 0.28,
      });
    }
  }

  _spawnFloat(x, y, text, color = '#2A2927', scale = 1) {
    if (this.floats.length >= MAX_FLOATS) this.floats.shift();
    this.floats.push({
      x,
      y,
      vy: -34,
      text,
      color,
      scale,
      life: 0,
      maxLife: 0.95,
    });
  }

  _popPegBloom(peg, orb, chainDepth = 0) {
    const isOverripe = peg.ripeness >= 1.5;
    const isFull = peg.ripeness >= 1.0;
    const isWarm = peg.ripeness >= 0.35;

    const baseHit = this.getActiveHitBase();
    const masteryMult = this.getPegMasteryMult(peg);
    const resMult = this.getResonanceMult();

    let bloomMult = 0.65; // Dormant peg hit still feels alive
    let xpGain = 0.75;
    let resGain = 0.004;
    let accent = '#8C887F';

    if (isOverripe) {
      bloomMult = 3.8;
      xpGain = 2.6;
      resGain = 0.024;
      accent = '#C97B63';
      peg.ripeness = 0.15; // Harvested back to sprouting
    } else if (isFull) {
      bloomMult = 2.3;
      xpGain = 1.65;
      resGain = 0.012;
      accent = '#6B9080';
      peg.ripeness = 0.08;
    } else if (isWarm) {
      bloomMult = 1.3;
      xpGain = 1.05;
      resGain = 0.007;
      accent = '#D4A359';
      peg.ripeness = Math.max(0, peg.ripeness - 0.55);
    }

    // Heavy orb shockwave bonus
    const isHeavy = orb.type === 'heavy';
    if (isHeavy) {
      xpGain *= 1.5;
      accent = '#D4A359';
    }
    if (orb.type === 'echo') {
      xpGain *= 0.4;
      resGain *= 0.45;
    }
    if (orb.type === 'chain') {
      xpGain *= 0.75;
      resGain *= 0.55;
    }

    // Gentle ascending combo warmth
    this._combo = Math.min(this._combo + 1, 24);
    this._comboTimer = 1.6;
    const comboMult = 1 + Math.min(this._combo, 14) * 0.035;

    const gain = baseHit * masteryMult * bloomMult * orb.yieldMult * resMult * comboMult;
    this._earnFlow(gain);
    this._addResonance(resGain);

    const prevTier = peg.tier;
    peg.xp += xpGain;
    peg.tier = masteryTierFromXp(peg.xp);
    peg.pulse = isOverripe ? 1.35 : isFull ? 1.1 : 0.72;

    if (peg.tier > prevTier) {
      this._spawnParticles(peg.x, peg.y, '#D4A359', 10, 115);
      this._spawnFloat(peg.x, peg.y - 20, ['Circle', 'Ring', 'Diamond', 'Star'][peg.tier], '#D4A359', 1.1);
    }

    // Sound & visual events
    if (isOverripe) {
      this._spawnParticles(peg.x, peg.y, '#C97B63', 11, 130);
      const rad = this.getRippleRadius() * 1.22;
      this._spawnRipple(peg.x, peg.y, rad, '#C97B63', 1.25, true, chainDepth);
      this._spawnRipple(peg.x, peg.y, rad * 0.68, '#D4A359', 0.9, false, chainDepth);
      this._spawnFloat(peg.x, peg.y - 12, `+${formatNumber(gain)}`, '#C97B63', 1.12);
      this._emit('bloom', { overripe: true, combo: this._combo, x: peg.x, y: peg.y });
    } else if (isFull) {
      this._spawnParticles(peg.x, peg.y, '#6B9080', 7, 100);
      this._spawnRipple(peg.x, peg.y, this.getRippleRadius(), '#6B9080', 1.0, true, chainDepth);
      this._spawnFloat(peg.x, peg.y - 10, `+${formatNumber(gain)}`, '#6B9080', 1.0);
      this._emit('bloom', { overripe: false, combo: this._combo, x: peg.x, y: peg.y });
    } else if (isHeavy) {
      this._spawnRipple(peg.x, peg.y, this.getRippleRadius() * 0.95, '#D4A359', 0.95, true, chainDepth);
      this._spawnParticles(peg.x, peg.y, '#D4A359', 6, 85);
      if (gain >= 0.4) this._spawnFloat(peg.x, peg.y - 10, `+${formatNumber(gain)}`, '#2A2927', 0.92);
      this._emit('hit', { combo: this._combo, heavy: true, x: peg.x, y: peg.y });
    } else {
      this._spawnRipple(peg.x, peg.y, 28 + peg.tier * 6, accent, 0.45, false, chainDepth);
      if (isWarm || gain >= 0.8) {
        this._spawnFloat(peg.x, peg.y - 8, `+${formatNumber(gain)}`, '#6E6A62', 0.86);
      }
      this._emit('hit', { combo: this._combo, heavy: false, x: peg.x, y: peg.y });
    }

    // Prism Splitter divides into 3 mini-orbs on its first ripe peg hit (or 3rd hit overall)
    if (orb.type === 'prism' && !orb.hasSplit && (isWarm || isFull || isOverripe || orb.hits >= 2)) {
      orb.hasSplit = true;
      this._addResonance(0.025);
      this._spawnRipple(orb.x, orb.y, this.getRippleRadius() * 0.9, '#5B7C99', 1.15, true, chainDepth);
      this._spawnParticles(orb.x, orb.y, '#5B7C99', 10, 120);
      for (const ang of [-0.72, 0, 0.72]) {
        const speed = 175 + Math.abs(ang) * 40;
        this._spawnOrb(
          'mini',
          orb.x + Math.sin(ang) * 9,
          orb.y - 3,
          Math.sin(ang) * speed + orb.vx * 0.25,
          -Math.cos(ang) * 115 - 35,
          false
        );
      }
      this._emit('split', { x: orb.x, y: orb.y, combo: this._combo });
    }
  }

  /**
   * Step real-time 2D physics, ambient visual drips, ripples, and particles.
   * Call at ~60Hz in the browser (with clamped dt <= 0.05s).
   */
  stepVisuals(dtSeconds, headless = false) {
    const dt = clamp(dtSeconds, 0, 0.05);
    if (dt <= 0) return;

    // Gently sway the Harmonic Tray
    this.trayPhase += dt * 0.82;
    this.trayBounce = Math.max(0, this.trayBounce - dt * 3.8);

    // Combo decay
    if (this._comboTimer > 0) {
      this._comboTimer -= dt;
      if (this._comboTimer <= 0) {
        this._combo = 0;
      }
    }

    // Visual peg cooldowns & spring pulses
    for (let i = 0; i < this.pegs.length; i++) {
      const p = this.pegs[i];
      if (p.hitCooldown > 0) p.hitCooldown = Math.max(0, p.hitCooldown - dt);
      if (p.pulse > 0) p.pulse = Math.max(0, p.pulse - dt * 3.4);
    }

    // Basin flashes
    for (let i = 0; i < BASIN_COUNT; i++) {
      if (this.basinFlash[i] > 0) {
        this.basinFlash[i] = Math.max(0, this.basinFlash[i] - dt * 2.6);
      }
    }

    // Spawn soft ambient dripper orbs visually (purely cosmetic, economic idle flow runs in tick())
    if (!headless) {
      this._ambientTimer -= dt;
      if (this._ambientTimer <= 0) {
        this._ambientTimer = this.getAmbientInterval();
        if (this.orbs.filter((o) => o.isAmbient).length < 4) {
          const dropX = WORLD_W * 0.25 + this._rng() * WORLD_W * 0.5;
          this._spawnOrb('ambient', dropX, RAIL_Y + 2, (this._rng() - 0.5) * 16, 10, true);
        }
      }
    }

    const unlockedLvl = this.upgrades.peg_rings;
    const trayX = this.getTrayX();
    const trayHalfW = this.getTrayHalfWidth();
    const basinW = (WALL_RIGHT - WALL_LEFT) / BASIN_COUNT;

    // Step orbs
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.age += dt;
      o.vy += GRAVITY * o.gravScale * dt;
      o.vx *= Math.pow(AIR_DRAG, dt * 60);
      o.vy *= Math.pow(AIR_DRAG, dt * 60);
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      // Trail history (for canvas ribbons)
      if (!headless) {
        o.trail.push({ x: o.x, y: o.y });
        const maxLen = o.type === 'heavy' ? 12 : o.type === 'prism' ? 14 : o.isAmbient ? 8 : 9;
        if (o.trail.length > maxLen) o.trail.shift();
      }

      // Soft wall cushions
      if (o.x - o.r < WALL_LEFT) {
        o.x = WALL_LEFT + o.r;
        o.vx = Math.abs(o.vx) * WALL_RESTITUTION + 8;
      } else if (o.x + o.r > WALL_RIGHT) {
        o.x = WALL_RIGHT - o.r;
        o.vx = -Math.abs(o.vx) * WALL_RESTITUTION - 8;
      }

      // Top ceiling guard for energetic prism splits
      if (o.y - o.r < 14) {
        o.y = 14 + o.r;
        o.vy = Math.abs(o.vy) * 0.45;
      }

      // Peg collisions
      for (let j = 0; j < this.pegs.length; j++) {
        const p = this.pegs[j];
        if (p.unlockLevel > unlockedLvl) continue;
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const minDist = o.r + p.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          o.x += nx * overlap;
          o.y += ny * overlap;

          const vn = o.vx * nx + o.vy * ny;
          if (vn < 0) {
            const rest = o.type === 'heavy' ? 0.72 : o.isAmbient ? 0.48 : PEG_RESTITUTION;
            o.vx -= (1 + rest) * vn * nx;
            o.vy -= (1 + rest) * vn * ny;
            // Subtle organic deflection so identical drop columns stay lively
            o.vx += (this._rng() - 0.5) * 28;
            // If balancing directly on top, nudge gently sideways
            if (Math.abs(nx) < 0.08 && Math.abs(o.vx) < 18) {
              o.vx += (this._rng() < 0.5 ? -1 : 1) * 42;
            }
          }

          if (o.isAmbient) {
            p.pulse = Math.max(p.pulse, 0.36);
          } else if (p.hitCooldown <= 0) {
            p.hitCooldown = 0.14;
            o.hits += 1;
            this._popPegBloom(p, o, 0);
            if (o.type === 'prism' && o.hasSplit) {
              // Remove original prism orb now that it divided into 3 mini orbs
              this.orbs.splice(i, 1);
              break;
            }
          }
        }
      }

      if (!this.orbs[i] || this.orbs[i].id !== o.id) continue;

      // Basin divider rounded caps
      if (o.y + o.r > BASIN_TOP_Y - 6 && o.y < BASIN_BOTTOM_Y) {
        for (let b = 1; b < BASIN_COUNT; b++) {
          const divX = WALL_LEFT + b * basinW;
          const dx = o.x - divX;
          const dy = o.y - BASIN_TOP_Y;
          const minD = o.r + 5;
          const dSq = dx * dx + dy * dy;
          if (dy < 4 && dSq < minD * minD) {
            const d = Math.sqrt(dSq) || 0.001;
            o.x = divX + (dx / d) * minD;
            o.y = BASIN_TOP_Y + (dy / d) * minD;
            o.vx = (dx / d) * Math.max(45, Math.abs(o.vx) * 0.7);
          } else if (dy >= 4 && Math.abs(dx) < o.r + 3.5) {
            o.x = divX + (dx >= 0 ? 1 : -1) * (o.r + 3.5);
            o.vx *= -0.4;
          }
        }
      }

      // Anti-stall safeguard
      if (Math.abs(o.vx) + Math.abs(o.vy) < 28) {
        o.stallTime += dt;
        if (o.stallTime > 0.6) {
          o.vx += (o.x < WORLD_W / 2 ? 1 : -1) * 55;
          o.vy += 45;
          o.stallTime = 0;
        }
      } else {
        o.stallTime = 0;
      }

      // Swaying Harmonic Tray catch check
      if (
        !o.isAmbient &&
        o.vy > 0 &&
        o.y >= TRAY_Y - o.r &&
        o.y <= TRAY_Y + 14 &&
        Math.abs(o.x - trayX) <= trayHalfW + o.r * 0.4
      ) {
        const basinIdx = clamp(Math.floor((o.x - WALL_LEFT) / basinW), 0, BASIN_COUNT - 1);
        this._catchInBasin(o, basinIdx, true);
        this.orbs.splice(i, 1);
        continue;
      }

      // Bottom basin settle
      if (o.y >= BASIN_TOP_Y + 26 || o.age > 16) {
        if (!o.isAmbient) {
          const basinIdx = clamp(Math.floor((o.x - WALL_LEFT) / basinW), 0, BASIN_COUNT - 1);
          this._catchInBasin(o, basinIdx, false);
        } else if (!headless) {
          this._spawnRipple(o.x, Math.min(o.y, BASIN_TOP_Y + 22), 26, '#A9A49A', 0.3, false, 0);
        }
        this.orbs.splice(i, 1);
      }
    }

    // Step visual ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += rp.speed * dt;
      if (rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
      }
    }

    // Step visual particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.vy += 190 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
      }
    }

    // Step visual floating numbers
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i];
      fl.life += dt;
      fl.y += fl.vy * dt;
      fl.vy *= Math.pow(0.92, dt * 60);
      if (fl.life >= fl.maxLife) {
        this.floats.splice(i, 1);
      }
    }
  }

  _catchInBasin(orb, basinIdx, trayCaught) {
    const basinMult = this.getBasinMult(basinIdx);
    const trayMult = trayCaught ? 1 + this.getTrayBonusMult() : 1;
    const baseCatch = this.getActiveHitBase() * 2.1;
    const gain = baseCatch * orb.yieldMult * basinMult * trayMult * this.getResonanceMult();

    this._earnFlow(gain);
    this.basinFlash[basinIdx] = trayCaught ? 1.0 : 0.75;

    if (trayCaught) {
      this._addResonance(orb.type === 'echo' ? 0.015 : 0.042);
      this.trayBounce = 1.0;
      this._spawnRipple(orb.x, TRAY_Y, 64, '#D4A359', 0.9, false, 0);
      this._spawnParticles(orb.x, TRAY_Y, '#D4A359', 8, 110);
      this._spawnFloat(orb.x, TRAY_Y - 14, `+${formatNumber(gain)}`, '#D4A359', 1.15);
    } else {
      this._addResonance(orb.type === 'echo' ? 0.005 : 0.012);
      this._spawnParticles(orb.x, BASIN_TOP_Y + 18, orb.color, 4, 65);
      this._spawnFloat(orb.x, BASIN_TOP_Y, `+${formatNumber(gain)}`, '#2A2927', 0.94);
    }

    this._emit('basin', {
      index: basinIdx,
      trayCaught,
      gain,
      combo: this._combo,
    });
  }

  /**
   * Simulates a relaxed casual human playing actively for `seconds`
   * using the engine's real releaseDrop() + physics + tick() pipeline.
   */
  simulateActiveSeconds(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return { flowGained: 0, dropsReleased: 0 };
    const startFlow = this.flow;
    const startActions = this.activeActions;

    const dt = 1 / 30;
    const steps = Math.ceil(seconds / dt);
    const unlockedLvl = this.upgrades.peg_rings;

    for (let s = 0; s < steps; s++) {
      this.tick(dt);
      this.stepVisuals(dt, true);

      this._aiPhase += dt;
      this._aiCooldown -= dt;

      if (this._aiCooldown <= 0) {
        // Aim gently toward the ripest accessible upper peg with soft human wander
        let bestX = WORLD_W / 2 + Math.sin(this._aiPhase * 0.7) * 140;
        let bestScore = -1;
        for (let i = 0; i < this.pegs.length; i++) {
          const p = this.pegs[i];
          if (p.unlockLevel > unlockedLvl || p.row > 2) continue;
          const jitter = (this._rng() - 0.5) * 0.35;
          const score = p.ripeness + jitter;
          if (score > bestScore) {
            bestScore = score;
            bestX = p.x;
          }
        }
        bestX = clamp(bestX + (this._rng() - 0.5) * 34, MIN_DROP_X, MAX_DROP_X);
        this.releaseDrop(bestX, null);

        // Relaxed casual human cadence: ~1.35–1.95s between drops
        this._aiCooldown = 1.35 + this._rng() * 0.6;
      }
    }

    // Let the last few falling orbs settle cleanly for a couple seconds
    for (let s = 0; s < 90 && this.orbs.length > 0; s++) {
      this.stepVisuals(dt, true);
    }

    return {
      flowGained: this.flow - startFlow,
      dropsReleased: this.activeActions - startActions,
    };
  }

  // ---------- Metrics Contract ----------

  getRipeRatio() {
    const pegs = this.getUnlockedPegs();
    if (pegs.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < pegs.length; i++) {
      sum += clamp(pegs[i].ripeness / 1.9, 0, 1);
    }
    return clamp(sum / pegs.length, 0, 1);
  }

  getActiveFuelRatio() {
    const stdR = clamp(this.reservoir / this.getReservoirCap(), 0, 1);
    const heavyR = clamp(this.heavyStock / this.getHeavyCap(), 0, 1);
    const prismR = clamp(this.prismStock / this.getPrismCap(), 0, 1);
    return clamp(stdR * 0.56 + heavyR * 0.24 + prismR * 0.20, 0, 1);
  }

  getMetrics() {
    let upgradesBought = 0;
    for (const def of UPGRADE_DEFS) {
      upgradesBought += this.upgrades[def.id] ?? 0;
    }
    const baseFlowPerHour = this.getBaseFlowPerHour();
    const resonanceMult = this.getResonanceMult();
    return {
      flow: this.flow,
      flowPerHour: baseFlowPerHour * resonanceMult,
      baseFlowPerHour,
      resonanceMult,
      activeFuelRatio: this.getActiveFuelRatio(),
      ripeRatio: this.getRipeRatio(),
      upgradesBought,
      totalEarned: this.totalEarned,
      activeActions: this.activeActions,
    };
  }
}
