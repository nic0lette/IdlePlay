/**
 * Drift — Pure Simulation Engine (ZERO DOM dependencies)
 * Hybrid of open-field Ribbon Sweeping + physical Kinetic Echo Orbs & Prism Splitters.
 * Works identically in Node.js (headless balance testing) and browsers (ES module).
 */

const HALF_LIFE_SECONDS = 6.5 * 3600; // 6.5h Resonance half-life
const DECAY_LAMBDA = Math.LN2 / HALF_LIFE_SECONDS;
const DAWN_CASCADE_THRESHOLD = 3 * 3600; // 3h away arms Dawn Cascade
const MAX_GEODES_ON_FIELD = 4;
const MAX_FILAMENTS_ON_FIELD = 6;
const MAX_MOTES_ON_FIELD = 76;
const MAX_ECHO_ORBS = 14;
const RIBBON_TRACK_LENGTH = 26;

const COLOR_KEYS = ['sage', 'terracotta', 'slate', 'ochre'];

export const CONSTELLATION_PATTERNS = [
  {
    id: 'triad',
    name: 'Triad',
    anchors: [
      { x: 0.31, y: 0.63, colorKey: 'sage' },
      { x: 0.50, y: 0.26, colorKey: 'slate' },
      { x: 0.69, y: 0.63, colorKey: 'terracotta' },
      { x: 0.50, y: 0.53, colorKey: 'ochre' },
      { x: 0.18, y: 0.42, colorKey: 'slate' },
      { x: 0.82, y: 0.42, colorKey: 'sage' },
      { x: 0.29, y: 0.21, colorKey: 'terracotta' },
      { x: 0.71, y: 0.21, colorKey: 'ochre' },
      { x: 0.50, y: 0.82, colorKey: 'sage' },
    ],
    edges: [
      [0, 1], [1, 2], [0, 2],
      [0, 3], [1, 3], [2, 3],
      [0, 4], [1, 4], [3, 4],
      [2, 5], [1, 5], [3, 5],
      [4, 6], [1, 6], [0, 6],
      [5, 7], [1, 7], [2, 7],
      [0, 8], [2, 8], [3, 8],
    ],
  },
  {
    id: 'orbit',
    name: 'Orbit',
    anchors: [
      { x: 0.50, y: 0.50, colorKey: 'ochre' },
      { x: 0.32, y: 0.34, colorKey: 'sage' },
      { x: 0.68, y: 0.34, colorKey: 'slate' },
      { x: 0.50, y: 0.76, colorKey: 'terracotta' },
      { x: 0.20, y: 0.50, colorKey: 'slate' },
      { x: 0.80, y: 0.50, colorKey: 'sage' },
      { x: 0.50, y: 0.19, colorKey: 'terracotta' },
      { x: 0.30, y: 0.72, colorKey: 'ochre' },
      { x: 0.70, y: 0.72, colorKey: 'slate' },
    ],
    edges: [
      [0, 1], [0, 2], [0, 3], [1, 2],
      [1, 4], [3, 4], [0, 4],
      [2, 5], [3, 5], [0, 5],
      [1, 6], [2, 6], [0, 6],
      [4, 7], [3, 7],
      [5, 8], [3, 8],
    ],
  },
  {
    id: 'spiral',
    name: 'Spiral',
    anchors: [
      { x: 0.44, y: 0.48, colorKey: 'sage' },
      { x: 0.59, y: 0.37, colorKey: 'ochre' },
      { x: 0.55, y: 0.63, colorKey: 'terracotta' },
      { x: 0.30, y: 0.36, colorKey: 'slate' },
      { x: 0.31, y: 0.69, colorKey: 'sage' },
      { x: 0.74, y: 0.48, colorKey: 'terracotta' },
      { x: 0.48, y: 0.20, colorKey: 'slate' },
      { x: 0.74, y: 0.24, colorKey: 'sage' },
      { x: 0.74, y: 0.77, colorKey: 'ochre' },
    ],
    edges: [
      [0, 1], [1, 2], [2, 0],
      [0, 3], [3, 1],
      [0, 4], [4, 2],
      [1, 5], [5, 2],
      [3, 6], [6, 1],
      [6, 7], [7, 1], [7, 5],
      [2, 8], [8, 5],
    ],
  },
  {
    id: 'lotus',
    name: 'Lotus',
    anchors: [
      { x: 0.50, y: 0.50, colorKey: 'ochre' },
      { x: 0.34, y: 0.50, colorKey: 'sage' },
      { x: 0.66, y: 0.50, colorKey: 'terracotta' },
      { x: 0.50, y: 0.24, colorKey: 'slate' },
      { x: 0.50, y: 0.76, colorKey: 'sage' },
      { x: 0.19, y: 0.34, colorKey: 'slate' },
      { x: 0.81, y: 0.34, colorKey: 'ochre' },
      { x: 0.22, y: 0.70, colorKey: 'terracotta' },
      { x: 0.78, y: 0.70, colorKey: 'slate' },
    ],
    edges: [
      [0, 1], [0, 2],
      [0, 3], [1, 3], [2, 3],
      [0, 4], [1, 4], [2, 4],
      [1, 5], [3, 5],
      [2, 6], [3, 6],
      [1, 7], [4, 7],
      [2, 8], [4, 8],
    ],
  },
  {
    id: 'lattice',
    name: 'Lattice',
    anchors: [
      { x: 0.34, y: 0.42, colorKey: 'sage' },
      { x: 0.50, y: 0.58, colorKey: 'ochre' },
      { x: 0.66, y: 0.42, colorKey: 'slate' },
      { x: 0.50, y: 0.24, colorKey: 'terracotta' },
      { x: 0.20, y: 0.62, colorKey: 'slate' },
      { x: 0.80, y: 0.62, colorKey: 'sage' },
      { x: 0.22, y: 0.25, colorKey: 'ochre' },
      { x: 0.78, y: 0.25, colorKey: 'terracotta' },
      { x: 0.50, y: 0.81, colorKey: 'sage' },
    ],
    edges: [
      [0, 1], [1, 2], [0, 2],
      [0, 3], [2, 3],
      [0, 4], [1, 4],
      [2, 5], [1, 5],
      [0, 6], [3, 6], [4, 6],
      [2, 7], [3, 7], [5, 7],
      [4, 8], [1, 8], [5, 8],
    ],
  },
];

export const UPGRADE_DEFS = [
  {
    id: 'anchors',
    name: 'Anchors',
    description: 'Place constellation nodes, then weave harmonic bridges',
    baseCost: 70,
    costScale: 2.85,
    maxLevel: 15,
    accent: 'slate',
  },
  {
    id: 'wake_silk',
    name: 'Wake Silk',
    description: 'Wider sweep halo, stronger pull & higher ribbon multiplier',
    baseCost: 50,
    costScale: 2.45,
    maxLevel: 20,
    accent: 'sage',
  },
  {
    id: 'kinetic_echo',
    name: 'Kinetic Echo',
    description: 'Banking launches ricocheting orbs & Prism splitters',
    baseCost: 85,
    costScale: 2.55,
    maxLevel: 20,
    accent: 'ochre',
  },
  {
    id: 'crystallize',
    name: 'Crystallize',
    description: 'Richer filaments & Tier 2–3 crystal geodes over hours',
    baseCost: 80,
    costScale: 2.50,
    maxLevel: 20,
    accent: 'terracotta',
  },
  {
    id: 'ambient_drift',
    name: 'Ambient Drift',
    description: 'Autonomous wisps gather motes & lift idle flow',
    baseCost: 95,
    costScale: 2.48,
    maxLevel: 20,
    accent: 'sage',
  },
];

export function formatNumber(n) {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return (n / 1e3).toFixed(abs >= 1e4 ? 1 : 2) + 'K';
  if (abs >= 100) return Math.round(n).toLocaleString('en-US');
  if (abs >= 10) return n.toFixed(1).replace(/\.0$/, '');
  if (abs === 0) return '0';
  return n.toFixed(1).replace(/\.0$/, '');
}

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function createPrng(seed) {
  let s = (seed >>> 0) || 24681357;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getGeometryTier(ring) {
  if (ring >= 16) return 5;
  if (ring >= 11) return 4;
  if (ring >= 7) return 3;
  if (ring >= 4) return 2;
  if (ring >= 2) return 1;
  return 0;
}

function xpForNextRing(ring) {
  return Math.round(28 + (ring - 1) * 34 + Math.pow(ring - 1, 1.85) * 18);
}

export class GameEngine {
  constructor(savedState = null) {
    this._rng = createPrng((Date.now() ^ 0x9e3779b9) >>> 0);
    this._nextId = 1;
    this._resetCore();

    if (savedState && typeof savedState === 'object') {
      this._hydrate(savedState);
    } else {
      this._seedStarterConstellation();
    }
  }

  _rand() {
    return this._rng();
  }

  _id(prefix = 'e') {
    return `${prefix}_${this._nextId++}`;
  }

  _emit(ev) {
    if (this._suppressEvents) return;
    this._events.push(ev);
    if (this._events.length > 180) {
      this._events.splice(0, this._events.length - 180);
    }
  }

  drainEvents() {
    if (!this._events.length) return [];
    const out = this._events;
    this._events = [];
    return out;
  }

  _getPattern(idx = this.patternIndex) {
    const len = CONSTELLATION_PATTERNS.length;
    return CONSTELLATION_PATTERNS[((idx % len) + len) % len];
  }

  _resetCore(options = {}) {
    const keepLifetime = Boolean(options.keepLifetime);
    const prevLifetimeEarned = keepLifetime ? this.lifetimeEarned : 0;
    const prevLifetimeActions = keepLifetime ? this.lifetimeActions : 0;
    const prevShiftCount = keepLifetime ? this.shiftCount : 0;
    const prevHarmonyMult = keepLifetime ? this.harmonyMult : 1;
    const prevPatternIndex = keepLifetime ? options.patternIndex ?? 0 : 0;
    const prevHasBankedOnce = keepLifetime ? this.hasBankedOnce : false;

    this.version = 1;
    this.time = 0;
    this.flow = 0;
    this.totalEarned = 0;
    this.lifetimeEarned = prevLifetimeEarned;
    this.activeActions = 0;
    this.lifetimeActions = prevLifetimeActions;
    this.totalBanks = 0;
    this.totalOrbsLaunched = 0;
    this.totalGeodesShattered = 0;
    this.hasBankedOnce = prevHasBankedOnce;

    this.patternIndex = prevPatternIndex;
    this.shiftCount = prevShiftCount;
    this.harmonyMult = prevHarmonyMult;

    this.upgrades = {
      anchors: 0,
      wake_silk: 0,
      kinetic_echo: 0,
      crystallize: 0,
      ambient_drift: 0,
    };

    // Medium-term active -> idle coupling: bonus over 1.0 decays with 6.5h half-life
    this.resonanceBonus = 0.14;
    this.ripeProgress = 0;
    this.dawnCascadeReady = false;

    // Timers for live spawning
    this._moteSpawnAccum = 0;
    this._filamentSpawnAccum = 0;
    this._geodeSpawnAccum = 0;
    this._passiveAccum = 0;
    this._simCursorPhase = 0;
    this._simLastBankTime = 0;

    // Pointer & sweeping ribbon state (normalized [0..1])
    this.pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, active: false, down: false, idleTime: 0 };
    this.ribbon = {
      motes: [],
      points: [],
      lastPickupTime: -10,
      lastBankTime: -10,
      combo: 0,
      bankCooldown: 0,
      autoBankHold: 0,
      nearestAnchorId: null,
      nearestAnchorDist: 1,
    };

    // World entities
    this.anchors = [];
    this.motes = [];
    this.filaments = [];
    this.geodes = [];
    this.echoOrbs = [];
    this.wisps = [];
    this._events = [];
    this._suppressEvents = false;

    this._syncAnchorsFromPattern(3);
    this._syncWisps();
  }

  _syncAnchorsFromPattern(targetCount) {
    const pattern = this._getPattern();
    const count = clamp(targetCount, 3, pattern.anchors.length);
    for (let i = 0; i < count; i++) {
      const layout = pattern.anchors[i];
      if (!this.anchors[i]) {
        this.anchors.push({
          id: i,
          x: layout.x,
          y: layout.y,
          colorKey: layout.colorKey,
          ring: 1,
          xp: 0,
          polish: i < 3 ? 0.32 : 0.15,
          pulse: 0,
          phase: i * 1.13,
        });
      } else {
        this.anchors[i].x = layout.x;
        this.anchors[i].y = layout.y;
        this.anchors[i].colorKey = layout.colorKey;
      }
    }
    if (this.anchors.length > count) {
      this.anchors.length = count;
    }
  }

  _seedStarterConstellation() {
    this.motes = [];
    this.filaments = [];
    this.geodes = [];
    this.echoOrbs = [];

    // Rich starter field so first 20 seconds immediately feel alive and tactile
    const starterMotes = 26 + this.shiftCount * 4;
    for (let i = 0; i < starterMotes; i++) {
      this._spawnMote(i < 16 ? 1.0 : 1.15);
    }
    this._spawnFilamentChain(6, 0.22, 0.44);
    this._spawnFilamentChain(5, 0.72, 0.44);
    this._spawnGeode(this.shiftCount > 0 ? 2 : 1, 0.50, 0.45);
    this.ripeProgress = 0.28;
    this.resonanceBonus = 0.14;
  }

  // --- Computed parameters ---

  getActiveAnchorCount() {
    return clamp(3 + Math.min(6, this.upgrades.anchors), 3, 9);
  }

  getBridgeLevel() {
    return Math.max(0, this.upgrades.anchors - 6);
  }

  getEdges() {
    const pattern = this._getPattern();
    const n = this.anchors.length;
    return pattern.edges.filter(([a, b]) => a < n && b < n);
  }

  getNeighbors(anchorId) {
    const edges = this.getEdges();
    const out = [];
    for (const [a, b] of edges) {
      if (a === anchorId) out.push(b);
      else if (b === anchorId) out.push(a);
    }
    return out;
  }

  getSweepRadius() {
    return 0.056 + this.upgrades.wake_silk * 0.0032;
  }

  getBankRadius() {
    return 0.050 + this.upgrades.wake_silk * 0.0014;
  }

  getMagneticTetherRadius() {
    return this.getBankRadius() * 2.55;
  }

  getMaxRibbonMultiplier() {
    // Smoothly grows from 2.2x up to 5.5x
    return clamp(2.2 + this.upgrades.wake_silk * 0.165, 2.2, 5.5);
  }

  getRibbonMultiplier(count = this.ribbon.motes.length) {
    if (count <= 1) return 1.0;
    const cap = this.getMaxRibbonMultiplier();
    const step = 0.085 + this.upgrades.wake_silk * 0.004;
    const raw = 1.0 + Math.sqrt(Math.max(0, count - 1)) * (step * 2.65);
    return clamp(raw, 1.0, cap);
  }

  getResonanceCapBonus() {
    // Calm Resonance cap: 2.15x base, expanding softly up to 2.45x
    return clamp(1.15 + this.upgrades.wake_silk * 0.008 + this.upgrades.kinetic_echo * 0.007, 1.15, 1.45);
  }

  getResonanceMult() {
    return 1 + clamp(this.resonanceBonus, 0, this.getResonanceCapBonus());
  }

  getAnchorBaseRatePerHour(anchor) {
    const r = Math.max(1, anchor.ring || 1);
    const ringFactor = 1 + (r - 1) * 0.09 + Math.min(1.4, Math.pow(r - 1, 0.6) * 0.03);
    const localPolish = 1 + clamp(anchor.polish || 0, 0, 1) * 0.10;
    return 30 * ringFactor * localPolish;
  }

  getGlobalIdleMultiplier() {
    const bridgeMult = Math.pow(1.24, this.getBridgeLevel());
    const driftMult = Math.pow(1.22, this.upgrades.ambient_drift);
    const crystalEchoMult = 1 + this.upgrades.crystallize * 0.05;
    return bridgeMult * driftMult * crystalEchoMult * this.harmonyMult;
  }

  getBaseFlowPerHour() {
    let sum = 0;
    for (const a of this.anchors) {
      sum += this.getAnchorBaseRatePerHour(a);
    }
    return sum * this.getGlobalIdleMultiplier();
  }

  getFlowPerHour() {
    return this.getBaseFlowPerHour() * this.getResonanceMult();
  }

  getMoteBaseValue() {
    // Express mote yield gently in seconds of idle Flow so active & idle stay coupled cleanly
    const secOfIdle = this.getBaseFlowPerHour() / 3600;
    const crysMult = 1 + this.upgrades.crystallize * 0.03;
    return Math.max(0.08, secOfIdle * 1.9) * crysMult;
  }

  getActiveFuelRatio() {
    const moteWeight = this.motes.length * 1.0;
    const filamentWeight = this.filaments.reduce((acc, f) => acc + f.beads.filter((b) => !b.snapped).length * 1.35, 0);
    const geodeWeight = this.geodes.reduce((acc, g) => acc + 8.5 * (1 + (g.tier - 1) * 0.55), 0);
    const raw = moteWeight + filamentWeight + geodeWeight;
    const fullTarget = 165 + this.upgrades.crystallize * 10;
    return clamp(raw / fullTarget, 0, 1);
  }

  getRipeRatio() {
    return clamp(this.ripeProgress, 0, 1);
  }

  getTotalUpgradesBought() {
    let total = 0;
    for (const def of UPGRADE_DEFS) {
      total += this.upgrades[def.id] || 0;
    }
    return total;
  }

  getShiftThreshold() {
    return Math.round(40000 * Math.pow(4.6, this.shiftCount));
  }

  canShift() {
    return this.upgrades.anchors >= 6 && this.totalEarned >= this.getShiftThreshold();
  }

  getShiftPreview() {
    const nextIdx = (this.patternIndex + 1) % CONSTELLATION_PATTERNS.length;
    const nextHarmony = this.harmonyMult * 1.40;
    return {
      available: this.canShift(),
      currentPatternName: this._getPattern(this.patternIndex).name,
      nextPatternName: this._getPattern(nextIdx).name,
      currentHarmonyMult: this.harmonyMult,
      nextHarmonyMult: nextHarmony,
      gainPercent: 40,
      threshold: this.getShiftThreshold(),
      progress: clamp(this.totalEarned / Math.max(1, this.getShiftThreshold()), 0, 1),
    };
  }

  performShift() {
    if (!this.canShift()) return false;
    const nextIdx = (this.patternIndex + 1) % CONSTELLATION_PATTERNS.length;
    const nextHarmony = this.harmonyMult * 1.40;
    this._resetCore({
      keepLifetime: true,
      patternIndex: nextIdx,
    });
    this.shiftCount += 1;
    this.harmonyMult = nextHarmony;
    this._seedStarterConstellation();
    this._emit({
      type: 'shift_complete',
      patternName: this._getPattern().name,
      harmonyMult: this.harmonyMult,
      shiftCount: this.shiftCount,
    });
    return true;
  }

  // --- Upgrades ---

  _getUpgradeCost(def, level = this.upgrades[def.id] || 0) {
    return Math.round(def.baseCost * Math.pow(def.costScale, level));
  }

  _getUpgradeEffectLabel(def, level) {
    switch (def.id) {
      case 'anchors': {
        if (level < 6) return `${3 + level} → ${4 + level} nodes`;
        return `Bridge Lv ${level - 6} · ×1.30 idle`;
      }
      case 'wake_silk': {
        const cap = clamp(2.2 + level * 0.165, 2.2, 5.5).toFixed(1);
        const nextCap = clamp(2.2 + (level + 1) * 0.165, 2.2, 5.5).toFixed(1);
        return `Cap ${cap}× → ${nextCap}×`;
      }
      case 'kinetic_echo': {
        const orbs = Math.min(5, 1 + Math.floor(level / 4));
        const bounces = 2 + Math.floor(level / 3);
        const prismPct = Math.min(65, level >= 2 ? 12 + level * 3 : 0);
        return `${orbs} orb · ${bounces}b · ${prismPct}% prism`;
      }
      case 'crystallize': {
        const t3Pct = Math.min(70, level * 5);
        return `Geode +15% · T3 ${t3Pct}%`;
      }
      case 'ambient_drift': {
        const wisps = Math.min(5, 1 + Math.floor(level / 4));
        return `${wisps} wisp${wisps === 1 ? '' : 's'} · ×1.26 idle`;
      }
      default:
        return '';
    }
  }

  getUpgrades() {
    return UPGRADE_DEFS.map((def) => {
      const level = this.upgrades[def.id] || 0;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? 0 : this._getUpgradeCost(def, level);
      const canAfford = !maxed && this.flow + 1e-6 >= cost;
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        effect: maxed ? 'Mastered' : this._getUpgradeEffectLabel(def, level),
        accent: def.accent,
        level,
        maxLevel: def.maxLevel,
        maxed,
        cost,
        canAfford,
        affordable: canAfford,
      };
    });
  }

  buyUpgrade(id) {
    const def = UPGRADE_DEFS.find((d) => d.id === id);
    if (!def) return false;
    const level = this.upgrades[id] || 0;
    if (level >= def.maxLevel) return false;
    const cost = this._getUpgradeCost(def, level);
    if (this.flow + 1e-6 < cost) return false;

    this.flow = Math.max(0, this.flow - cost);
    this.upgrades[id] = level + 1;

    if (id === 'anchors') {
      if (this.upgrades.anchors <= 6) {
        const prevCount = this.anchors.length;
        this._syncAnchorsFromPattern(this.getActiveAnchorCount());
        if (this.anchors.length > prevCount) {
          const added = this.anchors[this.anchors.length - 1];
          added.pulse = 1;
          this._spawnGeode(1, added.x + (this._rand() - 0.5) * 0.14, added.y + (this._rand() - 0.5) * 0.14);
        }
      }
    } else if (id === 'ambient_drift') {
      this._syncWisps();
    } else if (id === 'crystallize') {
      // Reward upgrade immediately with a fresh filament or upgraded geode feel
      if (this.filaments.length < MAX_FILAMENTS_ON_FIELD) {
        this._spawnFilamentChain(6);
      } else {
        this._addOrUpgradeGeode(1);
      }
    } else if (id === 'kinetic_echo') {
      // Launch a celebratory preview orb from a random anchor when upgrading Kinetic Echo
      if (this.anchors.length > 0) {
        const a = this.anchors[Math.floor(this._rand() * this.anchors.length)];
        this._launchEchoOrb(a, this.upgrades.kinetic_echo >= 3 && this._rand() < 0.45, 0.7);
      }
    }

    this._emit({
      type: 'upgrade_bought',
      id,
      name: def.name,
      level: this.upgrades[id],
      accent: def.accent,
    });
    return true;
  }

  _syncWisps() {
    const desired = Math.min(5, this.upgrades.ambient_drift > 0 ? 1 + Math.floor(this.upgrades.ambient_drift / 4) : 0);
    while (this.wisps.length < desired) {
      const idx = this.wisps.length;
      const start = this.anchors[idx % this.anchors.length] || { x: 0.5, y: 0.5 };
      this.wisps.push({
        id: this._id('w'),
        x: start.x,
        y: start.y,
        targetX: 0.5,
        targetY: 0.5,
        carrying: 0,
        phase: idx * 1.9,
        colorKey: COLOR_KEYS[idx % COLOR_KEYS.length],
        trail: [],
      });
    }
    if (this.wisps.length > desired) {
      this.wisps.length = desired;
    }
  }

  // --- Spawning helpers ---

  _spawnMote(valueMult = 1.0, x = null, y = null, vx = 0, vy = 0, colorKey = null) {
    if (this.motes.length >= MAX_MOTES_ON_FIELD) return null;
    let mx = x;
    let my = y;
    if (mx == null || my == null) {
      const angle = this._rand() * Math.PI * 2;
      const rx = 0.08 + Math.sqrt(this._rand()) * 0.35;
      const ry = 0.08 + Math.sqrt(this._rand()) * 0.32;
      mx = clamp(0.5 + Math.cos(angle) * rx, 0.07, 0.93);
      my = clamp(0.49 + Math.sin(angle) * ry, 0.10, 0.88);
    }
    const mote = {
      id: this._id('m'),
      x: clamp(mx, 0.05, 0.95),
      y: clamp(my, 0.08, 0.92),
      vx,
      vy,
      colorKey: colorKey || COLOR_KEYS[Math.floor(this._rand() * COLOR_KEYS.length)],
      valueMult: clamp(valueMult, 0.6, 4.0),
      phase: this._rand() * Math.PI * 2,
      radius: 0.0085 + this._rand() * 0.003,
      age: 0,
      source: vx !== 0 || vy !== 0 ? 'geode' : 'field',
    };
    this.motes.push(mote);
    return mote;
  }

  _spawnFilamentChain(length = null, cx = null, cy = null) {
    if (this.filaments.length >= MAX_FILAMENTS_ON_FIELD) return null;
    const crys = this.upgrades.crystallize;
    const beadCount = length || clamp(5 + Math.floor(this._rand() * (2 + Math.min(2, Math.floor(crys / 6)))), 5, 7);
    const centerX = cx != null ? cx : clamp(0.16 + this._rand() * 0.68, 0.14, 0.86);
    const centerY = cy != null ? cy : clamp(0.18 + this._rand() * 0.62, 0.16, 0.84);
    const angle = this._rand() * Math.PI * 2;
    const curve = (this._rand() < 0.5 ? -1 : 1) * (0.28 + this._rand() * 0.34);
    const spacing = 0.044;
    const colorKey = COLOR_KEYS[Math.floor(this._rand() * COLOR_KEYS.length)];

    const beads = [];
    const half = (beadCount - 1) / 2;
    for (let i = 0; i < beadCount; i++) {
      const t = i - half;
      const localA = angle + t * curve * 0.25;
      const bx = clamp(centerX + Math.cos(localA) * t * spacing, 0.07, 0.93);
      const by = clamp(centerY + Math.sin(localA) * t * spacing, 0.11, 0.88);
      beads.push({
        id: this._id('b'),
        x: bx,
        y: by,
        snapped: false,
        phase: i * 0.55 + this._rand() * 0.4,
      });
    }

    const chain = {
      id: this._id('f'),
      colorKey,
      beads,
      valueMult: 1.55 + crys * 0.08,
      snappedCount: 0,
      completed: false,
      age: 0,
    };
    this.filaments.push(chain);
    return chain;
  }

  _rollGeodeTier(bonusTier = 0) {
    const crys = this.upgrades.crystallize;
    const t3Chance = clamp((crys * 0.045) + bonusTier * 0.18, 0, 0.72);
    const t2Chance = clamp(0.18 + crys * 0.04 + bonusTier * 0.24, 0, 0.88);
    const r = this._rand();
    if (r < t3Chance) return 3;
    if (r < t2Chance) return 2;
    return 1;
  }

  _spawnGeode(tier = 1, gx = null, gy = null) {
    if (this.geodes.length >= MAX_GEODES_ON_FIELD) return null;
    let x = gx;
    let y = gy;
    if (x == null || y == null) {
      // Pick a clear position away from anchors & existing geodes
      let best = { x: 0.5, y: 0.5, score: -1 };
      for (let attempt = 0; attempt < 22; attempt++) {
        const cx = 0.14 + this._rand() * 0.72;
        const cy = 0.16 + this._rand() * 0.66;
        let minD = 1;
        for (const a of this.anchors) minD = Math.min(minD, dist(cx, cy, a.x, a.y));
        for (const g of this.geodes) minD = Math.min(minD, dist(cx, cy, g.x, g.y) * 1.1);
        if (minD > best.score) best = { x: cx, y: cy, score: minD };
      }
      x = best.x;
      y = best.y;
    }

    const clampedTier = clamp(Math.round(tier), 1, 3);
    const geode = {
      id: this._id('g'),
      x: clamp(x, 0.10, 0.90),
      y: clamp(y, 0.14, 0.84),
      tier: clampedTier,
      cracks: 0,
      maxCracks: 2, // Always crisp 2-pass crack (fracture -> shatter)
      sides: clampedTier === 1 ? 7 : clampedTier === 2 ? 8 : 6,
      radius: clampedTier === 1 ? 0.032 : clampedTier === 2 ? 0.036 : 0.040,
      rot: this._rand() * Math.PI * 2,
      rotSpeed: (this._rand() < 0.5 ? -1 : 1) * (0.14 + clampedTier * 0.06),
      colorKey: clampedTier === 3 ? 'slate' : clampedTier === 2 ? 'ochre' : 'terracotta',
      hitCooldown: 0,
      shatterPulse: 0,
      valueMult: clampedTier === 1 ? 1.0 : clampedTier === 2 ? 1.75 : 2.85,
    };
    this.geodes.push(geode);
    return geode;
  }

  _addOrUpgradeGeode(tier = 1) {
    if (this.geodes.length < MAX_GEODES_ON_FIELD) {
      const g = this._spawnGeode(tier);
      return g ? 'added' : 'none';
    }
    // Upgrade the lowest-tier existing geode so surplus offline crystallization is never wasted!
    let target = null;
    for (const g of this.geodes) {
      if (g.tier < 3 && (!target || g.tier < target.tier)) {
        target = g;
      }
    }
    if (target) {
      target.tier += 1;
      target.sides = target.tier === 2 ? 8 : 6;
      target.radius = target.tier === 2 ? 0.036 : 0.040;
      target.colorKey = target.tier === 3 ? 'slate' : 'ochre';
      target.valueMult = target.tier === 2 ? 1.75 : 2.85;
      target.rotSpeed *= 1.25;
      return 'upgraded';
    }
    // All 4 geodes are already Tier 3 — boost their crystal richness slightly
    const rich = this.geodes[Math.floor(this._rand() * this.geodes.length)];
    if (rich) {
      rich.valueMult = Math.min(4.2, rich.valueMult + 0.35);
      return 'upgraded';
    }
    return 'none';
  }

  // --- Pointer & Active Gameplay ---

  setPointer(x, y, opts = {}) {
    const nx = clamp(x, 0, 1);
    const ny = clamp(y, 0, 1);
    const dx = nx - this.pointer.x;
    const dy = ny - this.pointer.y;
    this.pointer.vx = dx;
    this.pointer.vy = dy;
    this.pointer.x = nx;
    this.pointer.y = ny;
    if (opts.active !== undefined) this.pointer.active = Boolean(opts.active);
    if (opts.down !== undefined) this.pointer.down = Boolean(opts.down);
    this.pointer.idleTime = 0;

    // Update trailing silk ribbon spine
    const pts = this.ribbon.points;
    if (!pts.length || dist(pts[0].x, pts[0].y, nx, ny) > 0.004) {
      pts.unshift({ x: nx, y: ny, age: 0 });
      if (pts.length > RIBBON_TRACK_LENGTH) pts.length = RIBBON_TRACK_LENGTH;
    }

    if (this.pointer.active) {
      this._sweepAt(nx, ny);
    }
  }

  clearPointer() {
    this.pointer.active = false;
    this.pointer.down = false;
  }

  _addFlow(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    this.flow += amount;
    this.totalEarned += amount;
    this.lifetimeEarned += amount;
    return amount;
  }

  _warmResonance(amount) {
    const cap = this.getResonanceCapBonus();
    this.resonanceBonus = clamp(this.resonanceBonus + amount, 0, cap);
  }

  _grantAnchorXp(anchor, xpAmount) {
    if (!anchor || xpAmount <= 0) return 0;
    anchor.xp += xpAmount;
    let gained = 0;
    while (anchor.xp >= xpForNextRing(anchor.ring)) {
      anchor.xp -= xpForNextRing(anchor.ring);
      anchor.ring += 1;
      gained += 1;
      anchor.pulse = 1;
      this._emit({
        type: 'anchor_levelup',
        anchorId: anchor.id,
        x: anchor.x,
        y: anchor.y,
        ring: anchor.ring,
        geometryTier: getGeometryTier(anchor.ring),
        colorKey: anchor.colorKey,
      });
    }
    return gained;
  }

  _sweepAt(x, y) {
    const sweepR = this.getSweepRadius();
    const bankR = this.getBankRadius();
    const pullR = sweepR * 1.9;

    // 1. Drift Motes — gentle pull + instant join into swirling Ribbon Wake
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      const d = dist(x, y, m.x, m.y);
      if (d <= sweepR) {
        this._collectMote(i, m);
      } else if (d <= pullR) {
        const pull = (1 - d / pullR) * 0.011;
        const dx = x - m.x;
        const dy = y - m.y;
        const inv = 1 / Math.max(0.001, d);
        m.x = clamp(m.x + dx * inv * pull, 0.04, 0.96);
        m.y = clamp(m.y + dy * inv * pull, 0.07, 0.93);
      }
    }

    // 2. Filament Chains — elastic beads snap sequentially in an ascending arpeggio
    for (let i = this.filaments.length - 1; i >= 0; i--) {
      const chain = this.filaments[i];
      for (const bead of chain.beads) {
        if (bead.snapped) continue;
        if (dist(x, y, bead.x, bead.y) <= sweepR * 1.08) {
          this._snapFilamentBead(chain, bead, 'player');
        }
      }
      if (chain.completed) {
        this.filaments.splice(i, 1);
      }
    }

    // 3. Crystal Geodes — 2-pass fracture -> shatter burst into glittering motes
    for (let i = this.geodes.length - 1; i >= 0; i--) {
      const g = this.geodes[i];
      if (g.hitCooldown > 0) continue;
      if (dist(x, y, g.x, g.y) <= sweepR + g.radius * 0.65) {
        this._strikeGeode(i, g, 'player');
      }
    }

    // 4. Nearest Anchor detection for magnetic silk tether & Ribbon banking
    let nearest = null;
    let nearestD = Infinity;
    for (const a of this.anchors) {
      const d = dist(x, y, a.x, a.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = a;
      }
    }
    this.ribbon.nearestAnchorId = nearest ? nearest.id : null;
    this.ribbon.nearestAnchorDist = nearestD;

    if (nearest && nearestD <= bankR && this.ribbon.motes.length > 0 && this.ribbon.bankCooldown <= 0) {
      this.bankRibbon(nearest.id);
    }
  }

  _collectMote(index, mote) {
    this.motes.splice(index, 1);
    const baseVal = this.getMoteBaseValue() * mote.valueMult;
    this.ribbon.motes.push({
      colorKey: mote.colorKey,
      value: baseVal,
      orbitPhase: this._rand() * Math.PI * 2,
      orbitRadius: 0.012 + Math.min(0.028, this.ribbon.motes.length * 0.0008),
    });
    this.ribbon.combo = Math.min(99, this.ribbon.combo + 1);
    this.ribbon.lastPickupTime = this.time;
    this.activeActions += 1;
    this.lifetimeActions += 1;
    this._warmResonance(0.010);

    // Small immediate tactile flow trickle so sweeping itself feels immediately rewarding
    const instant = baseVal * 0.14;
    this._addFlow(instant);

    this._emit({
      type: 'mote_pickup',
      x: mote.x,
      y: mote.y,
      colorKey: mote.colorKey,
      ribbonCount: this.ribbon.motes.length,
      combo: this.ribbon.combo,
    });
  }

  _snapFilamentBead(chain, bead, source = 'player') {
    if (bead.snapped) return;
    bead.snapped = true;
    chain.snappedCount += 1;
    this.activeActions += 1;
    this.lifetimeActions += 1;

    const baseVal = this.getMoteBaseValue() * chain.valueMult;
    if (source === 'player') {
      this.ribbon.motes.push({
        colorKey: chain.colorKey,
        value: baseVal,
        orbitPhase: this._rand() * Math.PI * 2,
        orbitRadius: 0.014 + Math.min(0.028, this.ribbon.motes.length * 0.0008),
      });
      this.ribbon.lastPickupTime = this.time;
    } else {
      // Echo Orb snaps directly award boosted Flow!
      this._addFlow(baseVal * 1.15);
    }
    this._warmResonance(0.016);

    this._emit({
      type: 'filament_snap',
      x: bead.x,
      y: bead.y,
      colorKey: chain.colorKey,
      step: chain.snappedCount,
      total: chain.beads.length,
      source,
    });

    if (chain.snappedCount >= chain.beads.length) {
      chain.completed = true;
      const bonus = this.getMoteBaseValue() * (2.6 + chain.beads.length * 0.45);
      this._addFlow(bonus);
      this._warmResonance(0.045);
      this._emit({
        type: 'filament_complete',
        x: bead.x,
        y: bead.y,
        colorKey: chain.colorKey,
        flow: bonus,
        source,
      });
    }
  }

  _strikeGeode(index, geode, source = 'player') {
    geode.cracks += 1;
    geode.hitCooldown = 0.28;
    geode.shatterPulse = 1;
    this.activeActions += 1;
    this.lifetimeActions += 1;
    this._warmResonance(0.028);

    if (geode.cracks < geode.maxCracks) {
      this._emit({
        type: 'geode_crack',
        x: geode.x,
        y: geode.y,
        tier: geode.tier,
        sides: geode.sides,
        colorKey: geode.colorKey,
        cracks: geode.cracks,
        maxCracks: geode.maxCracks,
        source,
      });
      return false;
    }

    // Shatter into glittering motes!
    this.geodes.splice(index, 1);
    this.totalGeodesShattered += 1;
    const shardCount = 12 + geode.tier * 4;
    const moteMult = geode.valueMult * (1.05 + this.upgrades.crystallize * 0.06);
    const instantBonus = this.getMoteBaseValue() * shardCount * (0.48 + geode.tier * 0.16);
    this._addFlow(instantBonus);
    this._warmResonance(0.08 + geode.tier * 0.03);

    for (let s = 0; s < shardCount; s++) {
      const a = (Math.PI * 2 * s) / shardCount + (this._rand() - 0.5) * 0.25;
      const spd = 0.08 + this._rand() * 0.16;
      const cKey = geode.tier === 3
        ? COLOR_KEYS[s % COLOR_KEYS.length]
        : (s % 3 === 0 ? 'ochre' : geode.colorKey);
      if (this.motes.length < MAX_MOTES_ON_FIELD + 10) {
        const mote = {
          id: this._id('m'),
          x: clamp(geode.x + Math.cos(a) * 0.02, 0.05, 0.95),
          y: clamp(geode.y + Math.sin(a) * 0.02, 0.08, 0.92),
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          colorKey: cKey,
          valueMult: moteMult,
          phase: this._rand() * Math.PI * 2,
          radius: 0.0085 + geode.tier * 0.001,
          age: 0,
          source: 'geode',
        };
        this.motes.push(mote);
      }
    }

    this._emit({
      type: 'geode_shatter',
      x: geode.x,
      y: geode.y,
      tier: geode.tier,
      sides: geode.sides,
      colorKey: geode.colorKey,
      shardCount,
      flow: instantBonus,
      source,
    });
    return true;
  }

  bankRibbon(anchorId) {
    const anchor = this.anchors.find((a) => a.id === anchorId) || this.anchors[0];
    if (!anchor || this.ribbon.motes.length === 0) return 0;

    const count = this.ribbon.motes.length;
    const rawSum = this.ribbon.motes.reduce((acc, m) => acc + m.value, 0);
    const mult = this.getRibbonMultiplier(count);
    const resMult = this.getResonanceMult();
    const earned = rawSum * mult * (0.85 + (resMult - 1) * 0.25);

    this.ribbon.motes.length = 0;
    this.ribbon.combo = 0;
    this.ribbon.bankCooldown = 0.24;
    this.ribbon.lastBankTime = this.time;
    this.ribbon.autoBankHold = 0;
    this.totalBanks += 1;
    this.hasBankedOnce = true;

    this._addFlow(earned);
    anchor.polish = clamp(anchor.polish + 0.16 + Math.min(0.4, count * 0.025), 0, 1);
    anchor.pulse = 1;
    this._warmResonance(0.055 + Math.min(0.26, count * 0.015));

    const xp = count * 1.45 + Math.max(0, count - 6) * 0.5;
    this._grantAnchorXp(anchor, xp);

    this._emit({
      type: 'anchor_bank',
      anchorId: anchor.id,
      x: anchor.x,
      y: anchor.y,
      colorKey: anchor.colorKey,
      flow: earned,
      count,
      multiplier: mult,
    });

    // Subtle Harmonic Link pulse along connected constellation edges
    const neighbors = this.getNeighbors(anchor.id);
    const linkShare = 0.08 + Math.min(0.24, this.getBridgeLevel() * 0.03 + this.upgrades.kinetic_echo * 0.01);
    for (const nId of neighbors) {
      const nb = this.anchors[nId];
      if (!nb) continue;
      const pulseFlow = earned * linkShare * 0.45;
      this._addFlow(pulseFlow);
      nb.polish = clamp(nb.polish + 0.05, 0, 1);
      this._grantAnchorXp(nb, xp * 0.18);
      this._emit({
        type: 'harmonic_pulse',
        fromId: anchor.id,
        toId: nb.id,
        fromX: anchor.x,
        fromY: anchor.y,
        toX: nb.x,
        toY: nb.y,
        colorKey: anchor.colorKey,
        flow: pulseFlow,
      });
    }

    // Celebratory Dawn Cascade after >= 3h away!
    if (this.dawnCascadeReady) {
      this.dawnCascadeReady = false;
      this._triggerDawnCascade(anchor);
    }

    // Launch Kinetic Echo Orbs (P1 kinetic physics payoff!) when banking >= 5 motes
    if (count >= 5) {
      const echoLvl = this.upgrades.kinetic_echo;
      const baseOrbs = 1 + Math.floor(echoLvl / 4) + (count >= 18 ? 1 : 0);
      const orbCount = Math.min(5, baseOrbs);
      const prismChance = echoLvl >= 2 ? clamp(0.14 + echoLvl * 0.03, 0, 0.65) : 0;
      const guaranteedPrism = count >= 16;

      for (let i = 0; i < orbCount; i++) {
        const isPrism = (i === 0 && guaranteedPrism) || this._rand() < prismChance;
        this._launchEchoOrb(anchor, isPrism, mult / 2.0 + count * 0.04, (i - (orbCount - 1) / 2) * 0.55);
      }
    }

    return earned;
  }

  _triggerDawnCascade(sourceAnchor) {
    let totalBonus = 0;
    const bonusPerAnchor = this.getMoteBaseValue() * (6 + this.upgrades.crystallize * 1.1);
    for (const a of this.anchors) {
      a.pulse = 1;
      a.polish = 1;
      totalBonus += bonusPerAnchor;
      this._grantAnchorXp(a, 6);
      this._launchEchoOrb(a, a.id === sourceAnchor.id, 1.35);
    }
    this._addFlow(totalBonus);
    this._warmResonance(0.35);
    this._emit({
      type: 'dawn_cascade',
      x: sourceAnchor.x,
      y: sourceAnchor.y,
      anchorCount: this.anchors.length,
      flow: totalBonus,
    });
  }

  _launchEchoOrb(anchor, isPrism = false, power = 1.0, angleOffset = 0, mini = false) {
    if (this.echoOrbs.length >= MAX_ECHO_ORBS) return null;
    const echoLvl = this.upgrades.kinetic_echo;
    const target = this._pickOrbTarget(anchor.x, anchor.y, anchor.id);
    let baseAngle = target
      ? Math.atan2(target.y - anchor.y, target.x - anchor.x)
      : this._rand() * Math.PI * 2;
    baseAngle += angleOffset;

    const speed = mini ? 0.34 + this._rand() * 0.06 : 0.28 + echoLvl * 0.008;
    const bounces = mini ? 1 : 2 + Math.floor(echoLvl / 3);
    const orb = {
      id: this._id('orb'),
      x: anchor.x,
      y: anchor.y,
      vx: Math.cos(baseAngle) * speed,
      vy: Math.sin(baseAngle) * speed,
      speed,
      colorKey: isPrism ? 'ochre' : anchor.colorKey,
      isPrism: Boolean(isPrism && !mini),
      mini: Boolean(mini),
      power: clamp(power, 0.5, 4.0),
      bouncesLeft: bounces,
      bouncesDone: 0,
      lastAnchorId: anchor.id,
      age: 0,
      maxAge: mini ? 4.2 : 7.5,
      hitIds: [],
      trail: [{ x: anchor.x, y: anchor.y }],
    };
    this.echoOrbs.push(orb);
    this.totalOrbsLaunched += 1;
    this._emit({
      type: 'orb_launch',
      x: anchor.x,
      y: anchor.y,
      isPrism: orb.isPrism,
      mini: orb.mini,
      colorKey: orb.colorKey,
    });
    return orb;
  }

  _pickOrbTarget(x, y, excludeAnchorId = -1) {
    // Prefer uncracked Geodes, then unsnapped Filaments, then another Anchor
    let best = null;
    let bestScore = Infinity;
    for (const g of this.geodes) {
      const d = dist(x, y, g.x, g.y);
      const score = d * 0.72;
      if (score < bestScore) { bestScore = score; best = { x: g.x, y: g.y, type: 'geode' }; }
    }
    if (best) return best;
    for (const f of this.filaments) {
      const bead = f.beads.find((b) => !b.snapped);
      if (bead) {
        const d = dist(x, y, bead.x, bead.y);
        if (d < bestScore) { bestScore = d; best = { x: bead.x, y: bead.y, type: 'filament' }; }
      }
    }
    if (best) return best;
    for (const a of this.anchors) {
      if (a.id === excludeAnchorId) continue;
      const d = dist(x, y, a.x, a.y);
      if (d < bestScore) { bestScore = d; best = { x: a.x, y: a.y, type: 'anchor', anchorId: a.id }; }
    }
    return best;
  }

  _splitPrismOrb(orb) {
    orb.isPrism = false;
    const baseAngle = Math.atan2(orb.vy, orb.vx);
    this._emit({
      type: 'prism_split',
      x: orb.x,
      y: orb.y,
      colorKey: 'ochre',
    });
    for (let k = -1; k <= 1; k++) {
      if (this.echoOrbs.length >= MAX_ECHO_ORBS + 2) break;
      const a = baseAngle + k * 0.72;
      const spd = 0.36;
      this.echoOrbs.push({
        id: this._id('orb'),
        x: orb.x,
        y: orb.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        speed: spd,
        colorKey: COLOR_KEYS[(k + 2) % COLOR_KEYS.length],
        isPrism: false,
        mini: true,
        power: orb.power * 0.72,
        bouncesLeft: 1,
        bouncesDone: 0,
        lastAnchorId: orb.lastAnchorId,
        age: 0,
        maxAge: 3.6,
        hitIds: [],
        trail: [{ x: orb.x, y: orb.y }],
      });
    }
  }

  // --- Real-time tick ---

  tick(dtSeconds) {
    const dt = clamp(dtSeconds, 0, 1.0);
    if (dt <= 0) return;

    this.time += dt;

    // 1. Passive idle Flow (scales cleanly with Resonance & permanent Anchors)
    const passiveFlow = (this.getFlowPerHour() / 3600) * dt;
    this._addFlow(passiveFlow);

    // 2. Smooth Resonance half-life decay
    if (this.resonanceBonus > 0) {
      this.resonanceBonus *= Math.exp(-DECAY_LAMBDA * dt);
      if (this.resonanceBonus < 1e-4) this.resonanceBonus = 0;
    }

    // 3. Cooldowns, Anchor glow decay, and silk trail aging
    if (this.ribbon.bankCooldown > 0) {
      this.ribbon.bankCooldown = Math.max(0, this.ribbon.bankCooldown - dt);
    }
    this.pointer.idleTime += dt;
    for (const a of this.anchors) {
      a.pulse = Math.max(0, a.pulse - dt * 1.35);
      a.polish = Math.max(0.08, a.polish * Math.exp(-dt / 140));
    }
    for (let i = this.ribbon.points.length - 1; i >= 0; i--) {
      const p = this.ribbon.points[i];
      p.age += dt;
      if (p.age > 0.75) this.ribbon.points.splice(i, 1);
    }

    // 4. Gentle idle auto-bank if player pauses with motes in hand near an Anchor
    if (this.ribbon.motes.length > 0 && this.pointer.idleTime > 1.35 && this.ribbon.nearestAnchorId != null) {
      if (this.ribbon.nearestAnchorDist <= this.getMagneticTetherRadius() * 1.1) {
        this.ribbon.autoBankHold += dt;
        if (this.ribbon.autoBankHold >= 0.45 && this.ribbon.bankCooldown <= 0) {
          this.bankRibbon(this.ribbon.nearestAnchorId);
        }
      }
    } else {
      this.ribbon.autoBankHold = 0;
    }

    // 5. Drift Motes physics (gentle orbital sway + burst deceleration)
    for (const m of this.motes) {
      m.age += dt;
      if (Math.abs(m.vx) > 0.001 || Math.abs(m.vy) > 0.001) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const damp = Math.exp(-dt * 2.8);
        m.vx *= damp;
        m.vy *= damp;
        if (m.x < 0.05 || m.x > 0.95) m.vx *= -0.7;
        if (m.y < 0.09 || m.y > 0.90) m.vy *= -0.7;
        m.x = clamp(m.x, 0.05, 0.95);
        m.y = clamp(m.y, 0.09, 0.90);
      } else {
        m.x = clamp(m.x + Math.cos(this.time * 0.42 + m.phase) * 0.0045 * dt, 0.05, 0.95);
        m.y = clamp(m.y + Math.sin(this.time * 0.36 + m.phase * 1.3) * 0.0045 * dt, 0.09, 0.90);
      }
    }

    // 6. Geode slow spin & cooldown
    for (const g of this.geodes) {
      g.rot += g.rotSpeed * dt;
      g.hitCooldown = Math.max(0, g.hitCooldown - dt);
      g.shatterPulse = Math.max(0, g.shatterPulse - dt * 2.5);
    }

    // 7. Physical Echo Orbs & Prism Splitters
    this._tickEchoOrbs(dt);

    // 8. Autonomous Echo Wisps (gather baseline motes, leave geodes intact for player!)
    this._tickWisps(dt);

    // 9. Relaxed live field blooming so canvas stays lush while watching
    this.ripeProgress = clamp(this.ripeProgress + dt / (12 * 3600), 0, 1);
    this._moteSpawnAccum += dt;
    this._filamentSpawnAccum += dt;
    this._geodeSpawnAccum += dt;

    const moteInterval = 14.0 / (1 + this.upgrades.crystallize * 0.04);
    if (this._moteSpawnAccum >= moteInterval) {
      this._moteSpawnAccum -= moteInterval;
      if (this.motes.length < 30 + this.upgrades.crystallize * 1.5) {
        this._spawnMote(0.42);
      }
    }

    const filamentInterval = 90 / (1 + this.upgrades.crystallize * 0.05);
    if (this._filamentSpawnAccum >= filamentInterval) {
      this._filamentSpawnAccum -= filamentInterval;
      if (this.filaments.length < 2) {
        this._spawnFilamentChain();
      }
    }

    const geodeInterval = 320 / (1 + this.upgrades.crystallize * 0.06);
    if (this._geodeSpawnAccum >= geodeInterval) {
      this._geodeSpawnAccum -= geodeInterval;
      if (this.geodes.length < 1) {
        this._addOrUpgradeGeode(this._rollGeodeTier());
      }
    }
  }

  _tickEchoOrbs(dt) {
    const echoMult = 1 + this.upgrades.kinetic_echo * 0.14;
    for (let i = this.echoOrbs.length - 1; i >= 0; i--) {
      const orb = this.echoOrbs[i];
      orb.age += dt;

      // Soft steering toward geodes / filaments / other anchors
      const target = this._pickOrbTarget(orb.x, orb.y, orb.bouncesLeft > 0 ? orb.lastAnchorId : -1);
      if (target) {
        const dx = target.x - orb.x;
        const dy = target.y - orb.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        const desiredVx = (dx / d) * orb.speed;
        const desiredVy = (dy / d) * orb.speed;
        const steer = orb.bouncesLeft <= 0 ? 4.5 : 2.1;
        orb.vx += (desiredVx - orb.vx) * Math.min(1, steer * dt);
        orb.vy += (desiredVy - orb.vy) * Math.min(1, steer * dt);
        // Keep calm steady speed
        const curS = Math.sqrt(orb.vx * orb.vx + orb.vy * orb.vy) || 0.001;
        orb.vx = (orb.vx / curS) * orb.speed;
        orb.vy = (orb.vy / curS) * orb.speed;
      }

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      // Soft wall cushion bounces
      if (orb.x < 0.04) { orb.x = 0.04; orb.vx = Math.abs(orb.vx); }
      if (orb.x > 0.96) { orb.x = 0.96; orb.vx = -Math.abs(orb.vx); }
      if (orb.y < 0.08) { orb.y = 0.08; orb.vy = Math.abs(orb.vy); }
      if (orb.y > 0.90) { orb.y = 0.90; orb.vy = -Math.abs(orb.vy); }

      orb.trail.unshift({ x: orb.x, y: orb.y });
      if (orb.trail.length > 14) orb.trail.length = 14;

      // Pull nearby Drift Motes directly into Flow
      for (let mIdx = this.motes.length - 1; mIdx >= 0; mIdx--) {
        const m = this.motes[mIdx];
        if (dist(orb.x, orb.y, m.x, m.y) <= (orb.mini ? 0.026 : 0.036)) {
          this.motes.splice(mIdx, 1);
          const v = this.getMoteBaseValue() * m.valueMult * orb.power * 0.85 * echoMult;
          this._addFlow(v);
          this._emit({
            type: 'mote_pickup',
            x: m.x,
            y: m.y,
            colorKey: orb.colorKey,
            ribbonCount: 1,
            source: 'orb',
          });
        }
      }

      // Snap Filament beads
      for (let fIdx = this.filaments.length - 1; fIdx >= 0; fIdx--) {
        const f = this.filaments[fIdx];
        for (const b of f.beads) {
          if (!b.snapped && dist(orb.x, orb.y, b.x, b.y) <= (orb.mini ? 0.028 : 0.038)) {
            this._snapFilamentBead(f, b, 'orb');
          }
        }
        if (f.completed) this.filaments.splice(fIdx, 1);
      }

      // Crack / shatter Crystal Geodes
      for (let gIdx = this.geodes.length - 1; gIdx >= 0; gIdx--) {
        const g = this.geodes[gIdx];
        if (g.hitCooldown > 0) continue;
        if (dist(orb.x, orb.y, g.x, g.y) <= g.radius + 0.022) {
          this._strikeGeode(gIdx, g, 'orb');
          if (orb.isPrism) {
            this._splitPrismOrb(orb);
          }
          break;
        }
      }

      // Ricochet off Anchors
      let expired = orb.age >= orb.maxAge;
      for (const a of this.anchors) {
        if (dist(orb.x, orb.y, a.x, a.y) <= 0.034) {
          if (a.id === orb.lastAnchorId && orb.age < 0.35) continue;
          if (orb.bouncesLeft > 0) {
            orb.bouncesLeft -= 1;
            orb.bouncesDone += 1;
            orb.lastAnchorId = a.id;
            a.pulse = Math.max(a.pulse, 0.85);
            a.polish = clamp(a.polish + 0.08, 0, 1);
            const bounceFlow = this.getMoteBaseValue() * (0.8 + orb.bouncesDone * 0.25) * Math.min(2.2, echoMult * 0.75);
            this._addFlow(bounceFlow);
            this._grantAnchorXp(a, 0.45);
            this._emit({
              type: 'orb_bounce',
              anchorId: a.id,
              x: a.x,
              y: a.y,
              colorKey: orb.colorKey,
              bounceIndex: orb.bouncesDone,
              flow: bounceFlow,
              isPrism: orb.isPrism,
            });
            if (orb.isPrism) {
              this._splitPrismOrb(orb);
            }
            // Deflect gently outward
            const outA = Math.atan2(orb.y - a.y, orb.x - a.x) + (this._rand() - 0.5) * 0.9;
            orb.vx = Math.cos(outA) * orb.speed;
            orb.vy = Math.sin(outA) * orb.speed;
          } else {
            // Absorbed calmly back into Anchor
            const settleFlow = this.getMoteBaseValue() * 0.65 * Math.min(2.0, echoMult * 0.7);
            this._addFlow(settleFlow);
            a.pulse = Math.max(a.pulse, 0.6);
            expired = true;
          }
          break;
        }
      }

      if (expired) {
        this.echoOrbs.splice(i, 1);
      }
    }
  }

  _tickWisps(dt) {
    for (const w of this.wisps) {
      w.phase += dt;
      const d = dist(w.x, w.y, w.targetX, w.targetY);
      if (d < 0.03) {
        if (w.carrying > 0 && this.anchors.length > 0) {
          const a = this.anchors[Math.floor(this._rand() * this.anchors.length)];
          a.pulse = Math.max(a.pulse, 0.35);
          this._addFlow(w.carrying);
          w.carrying = 0;
        }
        // Choose a baseline mote (NEVER crack Crystal Geodes — save those for the player!)
        const moteIdx = this.motes.findIndex((m) => m.source !== 'geode');
        if (moteIdx >= 0) {
          const m = this.motes[moteIdx];
          w.targetX = m.x;
          w.targetY = m.y;
        } else if (this.anchors.length > 0) {
          const a = this.anchors[Math.floor(this._rand() * this.anchors.length)];
          w.targetX = a.x;
          w.targetY = a.y;
        }
      }

      const spd = 0.085 + this.upgrades.ambient_drift * 0.005;
      const dx = w.targetX - w.x;
      const dy = w.targetY - w.y;
      const inv = 1 / Math.max(0.001, d);
      w.x = clamp(w.x + dx * inv * spd * dt, 0.05, 0.95);
      w.y = clamp(w.y + dy * inv * spd * dt, 0.09, 0.90);

      w.trail.unshift({ x: w.x, y: w.y });
      if (w.trail.length > 10) w.trail.length = 10;

      for (let mIdx = this.motes.length - 1; mIdx >= 0; mIdx--) {
        const m = this.motes[mIdx];
        if (m.source === 'geode') continue;
        if (dist(w.x, w.y, m.x, m.y) <= 0.025) {
          this.motes.splice(mIdx, 1);
          w.carrying += this.getMoteBaseValue() * m.valueMult * 0.72;
          if (w.carrying > this.getMoteBaseValue() * 2.5 && this.anchors.length > 0) {
            const a = this.anchors.reduce((b, c) => (dist(w.x, w.y, c.x, c.y) < dist(w.x, w.y, b.x, b.y) ? c : b), this.anchors[0]);
            w.targetX = a.x;
            w.targetY = a.y;
          }
          break;
        }
      }
    }
  }

  // --- Exact Analytic Offline Progression ---

  simulateOffline(seconds) {
    const dt = clamp(seconds, 0, 7 * 24 * 3600);
    if (dt <= 0) {
      return { seconds: 0, flowEarned: 0, motesAdded: 0, chainsAdded: 0, geodesAdded: 0, geodesUpgraded: 0, dawnReady: this.dawnCascadeReady };
    }

    // 1. Exact analytic integral of Resonance decay over [0, dt]
    const baseRatePerSec = this.getBaseFlowPerHour() / 3600;
    const B0 = this.resonanceBonus;
    const integratedBonus = B0 > 0
      ? (B0 / DECAY_LAMBDA) * (1 - Math.exp(-DECAY_LAMBDA * dt))
      : 0;
    const offlineFlow = baseRatePerSec * (dt + integratedBonus);

    this.resonanceBonus = B0 * Math.exp(-DECAY_LAMBDA * dt);
    if (this.resonanceBonus < 1e-4) this.resonanceBonus = 0;

    for (const a of this.anchors) {
      a.polish = Math.max(0.08, a.polish * Math.exp(-dt / (4 * 3600)));
    }

    // Absorb any unbanked motes gently during long absence so player returns clean
    if (this.ribbon.motes.length > 0 && dt >= 120) {
      const banked = this.ribbon.motes.reduce((acc, m) => acc + m.value, 0);
      this.ribbon.motes.length = 0;
      this._addFlow(banked);
    }

    this._addFlow(offlineFlow);
    this.time += dt;

    // 2. Smooth monotonic multi-hour blooming (rich at 4h, even richer at 8h–12h–24h!)
    const hours = dt / 3600;

    // Gentle passive wisp XP trickle so Ambient Drift slowly grows Anchors even while away
    if (this.upgrades.ambient_drift > 0 && hours > 0) {
      const prevSup = this._suppressEvents;
      this._suppressEvents = true;
      const wispXp = hours * 0.4 * this.upgrades.ambient_drift;
      for (const a of this.anchors) {
        this._grantAnchorXp(a, wispXp);
      }
      this._suppressEvents = prevSup;
    }

    const crys = this.upgrades.crystallize;
    const ripenAdd = 1 - Math.exp(-dt / (8.5 * 3600));
    this.ripeProgress = clamp(this.ripeProgress + ripenAdd * (1 - this.ripeProgress * 0.25), 0, 1);

    // Drift motes bloom smoothly over hours
    const targetMotes = Math.round(clamp(16 + (hours * 11) + crys * 1.4, 0, MAX_MOTES_ON_FIELD));
    let motesAdded = 0;
    const motesToAdd = Math.max(0, Math.min(targetMotes - this.motes.length, Math.round(hours * 12 + (dt >= 600 ? 2 : 0))));
    for (let i = 0; i < motesToAdd; i++) {
      const valMult = 1.0 + Math.min(0.6, hours * 0.045);
      if (this._spawnMote(valMult)) motesAdded += 1;
    }

    // Filament chains weave steadily across 1–12h
    const desiredChains = Math.min(MAX_FILAMENTS_ON_FIELD, Math.floor((hours * (0.95 + crys * 0.06))));
    let chainsAdded = 0;
    for (let i = 0; i < desiredChains && this.filaments.length < MAX_FILAMENTS_ON_FIELD; i++) {
      const len = clamp(5 + Math.floor(hours / 4) + (this._rand() < 0.45 ? 1 : 0), 5, 7);
      if (this._spawnFilamentChain(len)) chainsAdded += 1;
    }

    // Crystal Geodes coalesce after ~1.1h and upgrade existing geodes if field hits cap (4)!
    const geodeRate = 0.56 + crys * 0.06;
    const geodeRolls = Math.min(8, Math.floor(hours * geodeRate + (hours >= 1.1 && hours * geodeRate < 1 ? 1 : 0)));
    let geodesAdded = 0;
    let geodesUpgraded = 0;
    const bonusTier = hours >= 8 ? 2 : hours >= 4 ? 1 : 0;
    for (let i = 0; i < geodeRolls; i++) {
      const res = this._addOrUpgradeGeode(this._rollGeodeTier(bonusTier));
      if (res === 'added') geodesAdded += 1;
      else if (res === 'upgraded') geodesUpgraded += 1;
    }

    // Long absence (>= 3h) arms celebratory Dawn Cascade on first bank!
    if (dt >= DAWN_CASCADE_THRESHOLD) {
      this.dawnCascadeReady = true;
    }

    this._emit({
      type: 'offline_return',
      seconds: dt,
      flowEarned: offlineFlow,
      motesAdded,
      chainsAdded,
      geodesAdded,
      geodesUpgraded,
      dawnReady: this.dawnCascadeReady,
    });

    return {
      seconds: dt,
      flowEarned: offlineFlow,
      motesAdded,
      chainsAdded,
      geodesAdded,
      geodesUpgraded,
      dawnReady: this.dawnCascadeReady,
    };
  }

  // --- Headless active-player simulation for balance evaluation ---

  simulateActiveSeconds(seconds) {
    const prevSuppress = this._suppressEvents;
    this._suppressEvents = true;
    const step = 0.25;
    const steps = Math.ceil(Math.max(0, seconds) / step);
    let targetX = 0.5;
    let targetY = 0.5;
    let bankMode = false;

    for (let s = 0; s < steps; s++) {
      const dt = s === steps - 1 ? seconds - s * step : step;
      if (dt <= 0) break;
      this._simCursorPhase += dt;

      // Casual human steering: sweep geodes/filaments/motes, then bank around ~11 motes
      const shouldBank = this.ribbon.motes.length >= 11 || (this.ribbon.motes.length >= 6 && this.geodes.length === 0 && this.filaments.length === 0);
      if (shouldBank && this.anchors.length > 0) {
        if (!bankMode) {
          bankMode = true;
        }
        const a = this.anchors.reduce((best, cur) => (
          dist(this.pointer.x, this.pointer.y, cur.x, cur.y) < dist(this.pointer.x, this.pointer.y, best.x, best.y)
            ? cur
            : best
        ), this.anchors[0]);
        targetX = a.x;
        targetY = a.y;
      } else {
        bankMode = false;
        if (this.geodes.length > 0) {
          targetX = this.geodes[0].x;
          targetY = this.geodes[0].y;
        } else if (this.filaments.length > 0) {
          const b = this.filaments[0].beads.find((bd) => !bd.snapped);
          if (b) {
            targetX = b.x;
            targetY = b.y;
          }
        } else if (this.motes.length > 0) {
          const m = this.motes[0];
          targetX = m.x;
          targetY = m.y;
        } else {
          // Relaxed lazy figure-eight cruise
          targetX = 0.5 + Math.cos(this._simCursorPhase * 0.65) * 0.28;
          targetY = 0.5 + Math.sin(this._simCursorPhase * 1.3) * 0.22;
        }
      }

      // Realistic casual gliding speed
      const dx = targetX - this.pointer.x;
      const dy = targetY - this.pointer.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const maxMove = 0.34 * dt;
      let nx = targetX;
      let ny = targetY;
      if (d > maxMove && d > 0.001) {
        nx = this.pointer.x + (dx / d) * maxMove;
        ny = this.pointer.y + (dy / d) * maxMove;
      }
      this.setPointer(nx, ny, { active: true });
      this.tick(dt);
    }

    // Bank any remaining ribbon at end of session
    if (this.ribbon.motes.length >= 2 && this.anchors.length > 0) {
      this.bankRibbon(this.anchors[0].id);
    }
    this.clearPointer();
    this._suppressEvents = prevSuppress;
  }

  // --- Metrics & Persistence ---

  getMetrics() {
    const avgRing = this.anchors.length
      ? this.anchors.reduce((acc, a) => acc + a.ring, 0) / this.anchors.length
      : 1;
    const avgGeodeTier = this.geodes.length
      ? this.geodes.reduce((acc, g) => acc + g.tier, 0) / this.geodes.length
      : 0;
    return {
      flow: this.flow,
      flowPerHour: this.getFlowPerHour(),
      baseFlowPerHour: this.getBaseFlowPerHour(),
      resonanceMult: this.getResonanceMult(),
      activeFuelRatio: this.getActiveFuelRatio(),
      ripeRatio: this.getRipeRatio(),
      upgradesBought: this.getTotalUpgradesBought(),
      totalEarned: this.totalEarned,
      lifetimeEarned: this.lifetimeEarned,
      activeActions: this.activeActions,
      shiftCount: this.shiftCount,
      harmonyMult: this.harmonyMult,
      geodeCount: this.geodes.length,
      avgGeodeTier,
      anchorCount: this.anchors.length,
      avgAnchorRing: avgRing,
      ribbonCount: this.ribbon.motes.length,
      ribbonMult: this.getRibbonMultiplier(),
      dawnCascadeReady: this.dawnCascadeReady,
    };
  }

  serialize() {
    return {
      version: this.version,
      time: this.time,
      flow: this.flow,
      totalEarned: this.totalEarned,
      lifetimeEarned: this.lifetimeEarned,
      activeActions: this.activeActions,
      lifetimeActions: this.lifetimeActions,
      totalBanks: this.totalBanks,
      totalOrbsLaunched: this.totalOrbsLaunched,
      totalGeodesShattered: this.totalGeodesShattered,
      hasBankedOnce: this.hasBankedOnce,
      patternIndex: this.patternIndex,
      shiftCount: this.shiftCount,
      harmonyMult: this.harmonyMult,
      upgrades: { ...this.upgrades },
      resonanceBonus: this.resonanceBonus,
      ripeProgress: this.ripeProgress,
      dawnCascadeReady: this.dawnCascadeReady,
      anchors: this.anchors.map((a) => ({
        id: a.id,
        ring: a.ring,
        xp: a.xp,
        polish: a.polish,
      })),
      motes: this.motes.map((m) => ({
        x: m.x,
        y: m.y,
        colorKey: m.colorKey,
        valueMult: m.valueMult,
        phase: m.phase,
        radius: m.radius,
        source: m.source,
      })),
      filaments: this.filaments.map((f) => ({
        colorKey: f.colorKey,
        valueMult: f.valueMult,
        beads: f.beads.filter((b) => !b.snapped).map((b) => ({ x: b.x, y: b.y, phase: b.phase })),
      })).filter((f) => f.beads.length >= 2),
      geodes: this.geodes.map((g) => ({
        x: g.x,
        y: g.y,
        tier: g.tier,
        cracks: g.cracks,
        rot: g.rot,
        valueMult: g.valueMult,
      })),
      savedAt: Date.now(),
    };
  }

  _hydrate(s) {
    this.time = Number.isFinite(s.time) ? Math.max(0, s.time) : 0;
    this.flow = Number.isFinite(s.flow) ? Math.max(0, s.flow) : 0;
    this.totalEarned = Number.isFinite(s.totalEarned) ? Math.max(0, s.totalEarned) : this.flow;
    this.lifetimeEarned = Number.isFinite(s.lifetimeEarned) ? Math.max(this.totalEarned, s.lifetimeEarned) : this.totalEarned;
    this.activeActions = Number.isFinite(s.activeActions) ? Math.max(0, s.activeActions) : 0;
    this.lifetimeActions = Number.isFinite(s.lifetimeActions) ? Math.max(this.activeActions, s.lifetimeActions) : this.activeActions;
    this.totalBanks = Number.isFinite(s.totalBanks) ? Math.max(0, s.totalBanks) : 0;
    this.totalOrbsLaunched = Number.isFinite(s.totalOrbsLaunched) ? Math.max(0, s.totalOrbsLaunched) : 0;
    this.totalGeodesShattered = Number.isFinite(s.totalGeodesShattered) ? Math.max(0, s.totalGeodesShattered) : 0;
    this.hasBankedOnce = Boolean(s.hasBankedOnce);
    this.patternIndex = Number.isFinite(s.patternIndex) ? Math.max(0, Math.floor(s.patternIndex)) % CONSTELLATION_PATTERNS.length : 0;
    this.shiftCount = Number.isFinite(s.shiftCount) ? Math.max(0, Math.floor(s.shiftCount)) : 0;
    this.harmonyMult = Number.isFinite(s.harmonyMult) ? Math.max(1, s.harmonyMult) : 1;

    if (s.upgrades && typeof s.upgrades === 'object') {
      for (const def of UPGRADE_DEFS) {
        const val = Number(s.upgrades[def.id]);
        this.upgrades[def.id] = Number.isFinite(val) ? clamp(Math.floor(val), 0, def.maxLevel) : 0;
      }
    }

    this.resonanceBonus = Number.isFinite(s.resonanceBonus) ? clamp(s.resonanceBonus, 0, this.getResonanceCapBonus()) : 0;
    this.ripeProgress = Number.isFinite(s.ripeProgress) ? clamp(s.ripeProgress, 0, 1) : 0;
    this.dawnCascadeReady = Boolean(s.dawnCascadeReady);

    this.anchors = [];
    this._syncAnchorsFromPattern(this.getActiveAnchorCount());
    if (Array.isArray(s.anchors)) {
      for (let i = 0; i < Math.min(this.anchors.length, s.anchors.length); i++) {
        const sa = s.anchors[i];
        if (!sa) continue;
        this.anchors[i].ring = Number.isFinite(sa.ring) ? Math.max(1, Math.floor(sa.ring)) : 1;
        this.anchors[i].xp = Number.isFinite(sa.xp) ? Math.max(0, sa.xp) : 0;
        this.anchors[i].polish = Number.isFinite(sa.polish) ? clamp(sa.polish, 0.08, 1) : 0.2;
      }
    }

    this.motes = [];
    if (Array.isArray(s.motes)) {
      for (const m of s.motes.slice(0, MAX_MOTES_ON_FIELD)) {
        if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
        this._spawnMote(m.valueMult || 1, m.x, m.y, 0, 0, COLOR_KEYS.includes(m.colorKey) ? m.colorKey : null);
      }
    }

    this.filaments = [];
    if (Array.isArray(s.filaments)) {
      for (const f of s.filaments.slice(0, MAX_FILAMENTS_ON_FIELD)) {
        if (!f || !Array.isArray(f.beads) || f.beads.length < 2) continue;
        this.filaments.push({
          id: this._id('f'),
          colorKey: COLOR_KEYS.includes(f.colorKey) ? f.colorKey : 'sage',
          valueMult: Number.isFinite(f.valueMult) ? clamp(f.valueMult, 1, 5) : 1.55,
          snappedCount: 0,
          completed: false,
          age: 0,
          beads: f.beads.map((b, idx) => ({
            id: this._id('b'),
            x: clamp(b.x, 0.06, 0.94),
            y: clamp(b.y, 0.10, 0.88),
            snapped: false,
            phase: Number.isFinite(b.phase) ? b.phase : idx * 0.5,
          })),
        });
      }
    }

    this.geodes = [];
    if (Array.isArray(s.geodes)) {
      for (const g of s.geodes.slice(0, MAX_GEODES_ON_FIELD)) {
        if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y)) continue;
        const spawned = this._spawnGeode(g.tier || 1, g.x, g.y);
        if (spawned) {
          spawned.cracks = Number.isFinite(g.cracks) ? clamp(Math.floor(g.cracks), 0, 1) : 0;
          if (Number.isFinite(g.rot)) spawned.rot = g.rot;
          if (Number.isFinite(g.valueMult)) spawned.valueMult = clamp(g.valueMult, 1, 4.5);
        }
      }
    }

    this._syncWisps();
    if (this.motes.length === 0 && this.filaments.length === 0 && this.geodes.length === 0) {
      this._seedStarterConstellation();
    }
  }

  reset() {
    this._resetCore({ keepLifetime: false });
    this._seedStarterConstellation();
  }
}
