/**
 * Drift Sweep — Pure Simulation Engine (ZERO DOM dependencies)
 * Works identically in Node.js (headless balance testing) and browsers (ES module).
 */

const HALF_LIFE_SECONDS = 6 * 3600; // ~6h Resonance half-life
const DECAY_LAMBDA = Math.LN2 / HALF_LIFE_SECONDS;

const COLOR_KEYS = ['sage', 'terracotta', 'slate', 'ochre'];

// Balanced geometric constellation coordinates normalized to [0..1]
// Designed so every prefix [0..N-1] (N=3..9) looks intentional and harmonious.
export const ANCHOR_LAYOUT = [
  { x: 0.32, y: 0.62, colorKey: 'sage' },       // 0: starter bottom-left
  { x: 0.50, y: 0.28, colorKey: 'slate' },      // 1: starter top-center
  { x: 0.68, y: 0.62, colorKey: 'terracotta' }, // 2: starter bottom-right
  { x: 0.50, y: 0.54, colorKey: 'ochre' },      // 3: inner nexus
  { x: 0.19, y: 0.42, colorKey: 'slate' },      // 4: left wing
  { x: 0.81, y: 0.42, colorKey: 'sage' },       // 5: right wing
  { x: 0.30, y: 0.23, colorKey: 'terracotta' }, // 6: upper-left
  { x: 0.70, y: 0.23, colorKey: 'ochre' },      // 7: upper-right
  { x: 0.50, y: 0.81, colorKey: 'sage' },       // 8: lower crown
];

// Curated harmonic constellation edges (pairs of indices into ANCHOR_LAYOUT)
export const CONSTELLATION_EDGES = [
  [0, 1], [1, 2], [0, 2],          // Starter triangle (3)
  [0, 3], [1, 3], [2, 3],          // Inner nexus spokes (4)
  [0, 4], [1, 4], [3, 4],          // Left wing (5)
  [2, 5], [1, 5], [3, 5],          // Right wing (6)
  [4, 6], [1, 6], [0, 6],          // Upper-left (7)
  [5, 7], [1, 7], [2, 7],          // Upper-right (8)
  [0, 8], [2, 8], [3, 8],          // Lower crown (9)
];

const UPGRADE_DEFS = [
  {
    id: 'new_anchor',
    name: 'New Anchor',
    description: 'Add a permanent constellation node & harmonic links',
    baseCost: 70,
    costScale: 3.65,
    maxLevel: 6,
    accent: 'slate',
  },
  {
    id: 'wake_silk',
    name: 'Wake Silk',
    description: 'Wider sweep halo & higher ribbon multiplier cap',
    baseCost: 55,
    costScale: 3.55,
    maxLevel: 5,
    accent: 'sage',
  },
  {
    id: 'crystallize',
    name: 'Crystallize',
    description: 'Richer filaments & higher-tier crystal geodes',
    baseCost: 90,
    costScale: 3.7,
    maxLevel: 5,
    accent: 'ochre',
  },
  {
    id: 'echo_wisps',
    name: 'Echo Wisps',
    description: 'Autonomous wisps drift & gather baseline motes',
    baseCost: 110,
    costScale: 3.6,
    maxLevel: 5,
    accent: 'terracotta',
  },
  {
    id: 'harmonic_link',
    name: 'Harmonic Link',
    description: 'Banking pulses connected anchors for bonus Flow & rings',
    baseCost: 135,
    costScale: 3.8,
    maxLevel: 5,
    accent: 'ochre',
  },
];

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
  let s = (seed >>> 0) || 133791;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class GameEngine {
  constructor(savedState = null) {
    this._rng = createPrng(Date.now() ^ 0x5f3759df);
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

  _uid(prefix = 'e') {
    const id = `${prefix}_${this._nextId++}`;
    return id;
  }

  _resetCore() {
    this.flow = 0;
    this.totalEarned = 0;
    this.activeActions = 0;
    this.time = 0;

    // Medium-term Resonance charge [0..1] -> mult [1.0 .. 2.5]
    this.resonanceCharge = 0.08;

    // Multi-hour ripening timer [0..24h], soft-capped for rich 4-12h returns
    this.ripeHours = 1.5;

    // Track fractional idle timers for smooth mote/filament/geode spawning
    this._moteAccumSec = 0;
    this._filamentAccumSec = 0;
    this._geodeAccumSec = 0;
    this._autoBankTimer = 0;
    this._chainCombo = 0;
    this._chainComboTimer = 0;
    this._activeGeodeCooldown = 0;

    // Upgrade levels
    this.upgrades = {
      new_anchor: 0,
      wake_silk: 0,
      crystallize: 0,
      echo_wisps: 0,
      harmonic_link: 0,
    };

    // Anchors: start with 3
    this.anchors = [];
    for (let i = 0; i < 3; i++) {
      this.anchors.push(this._makeAnchor(i));
    }

    // Playfield entities
    this.motes = [];
    this.filaments = [];
    this.geodes = [];
    this.wisps = [];

    // Ribbon wake (collected specks trailing pointer)
    this.ribbon = [];
    this.ribbonOverflowValue = 0;
    this.ribbonVirtualCount = 0;

    // Transient visual events emitted during actions/ticks (drained by renderer)
    this.events = [];

    // Last pointer position (normalized [0..1])
    this.pointerX = 0.5;
    this.pointerY = 0.5;
  }

  _makeAnchor(index) {
    const def = ANCHOR_LAYOUT[index] || { x: 0.5, y: 0.5, colorKey: 'sage' };
    return {
      id: index,
      x: def.x,
      y: def.y,
      colorKey: def.colorKey,
      level: 1,
      xp: 0,
      polish: 0.12,
      pulse: 0,
      bankedCount: 0,
    };
  }

  _seedStarterConstellation() {
    // Immediate lush starter field for first-30s delight:
    // ~24 drift motes, 2 filament chains, and 1 starter crystal geode
    for (let i = 0; i < 24; i++) {
      this._spawnMote('drift');
    }
    this._spawnFilament(5);
    this._spawnFilament(6);
    this._spawnGeode(1, true);
    this.ripeHours = 2.0;
    this._syncWisps();
  }

  _hydrate(s) {
    this.flow = clamp(Number(s.flow) || 0, 0, 1e15);
    this.totalEarned = clamp(Number(s.totalEarned) || 0, 0, 1e15);
    this.activeActions = Math.max(0, Math.floor(Number(s.activeActions) || 0));
    this.time = clamp(Number(s.time) || 0, 0, 1e12);
    this.resonanceCharge = clamp(Number(s.resonanceCharge) || 0, 0, 1);
    this.ripeHours = clamp(Number(s.ripeHours) || 0, 0, 24);
    this._nextId = Math.max(1, Math.floor(Number(s._nextId) || 1));

    this._moteAccumSec = clamp(Number(s._moteAccumSec) || 0, 0, 1e5);
    this._filamentAccumSec = clamp(Number(s._filamentAccumSec) || 0, 0, 1e6);
    this._geodeAccumSec = clamp(Number(s._geodeAccumSec) || 0, 0, 1e6);

    if (s.upgrades && typeof s.upgrades === 'object') {
      for (const def of UPGRADE_DEFS) {
        const lvl = Math.floor(Number(s.upgrades[def.id]) || 0);
        this.upgrades[def.id] = clamp(lvl, 0, def.maxLevel);
      }
    }

    const expectedAnchors = 3 + this.upgrades.new_anchor;
    this.anchors = [];
    for (let i = 0; i < expectedAnchors; i++) {
      const savedA = Array.isArray(s.anchors) ? s.anchors.find((a) => a && a.id === i) : null;
      const base = this._makeAnchor(i);
      if (savedA) {
        base.level = Math.max(1, Math.floor(Number(savedA.level) || 1));
        base.xp = Math.max(0, Number(savedA.xp) || 0);
        base.polish = clamp(Number(savedA.polish) || 0, 0, 1);
        base.bankedCount = Math.max(0, Math.floor(Number(savedA.bankedCount) || 0));
      }
      this.anchors.push(base);
    }

    if (Array.isArray(s.motes)) {
      this.motes = s.motes.slice(0, this.getMaxMotes()).map((m) => ({
        id: m.id || this._uid('m'),
        x: clamp(Number(m.x) || 0.5, 0.04, 0.96),
        y: clamp(Number(m.y) || 0.5, 0.08, 0.92),
        vx: Number(m.vx) || 0,
        vy: Number(m.vy) || 0,
        colorKey: COLOR_KEYS.includes(m.colorKey) ? m.colorKey : 'sage',
        value: Math.max(0.5, Number(m.value) || 1),
        size: clamp(Number(m.size) || 4.2, 2.5, 9),
        phase: Number(m.phase) || this._rand() * Math.PI * 2,
        orbitAnchor: Math.floor(Number(m.orbitAnchor) || 0) % this.anchors.length,
        orbitRadius: clamp(Number(m.orbitRadius) || 0.14, 0.05, 0.34),
        orbitSpeed: clamp(Number(m.orbitSpeed) || 0.16, -0.5, 0.5),
        source: m.source || 'drift',
        age: Math.max(0, Number(m.age) || 0),
      }));
    } else {
      this.motes = [];
    }

    if (Array.isArray(s.filaments)) {
      this.filaments = s.filaments.slice(0, this.getMaxFilaments()).map((f) => ({
        id: f.id || this._uid('f'),
        colorKey: COLOR_KEYS.includes(f.colorKey) ? f.colorKey : 'slate',
        tier: Math.max(1, Math.floor(Number(f.tier) || 1)),
        complete: Boolean(f.complete),
        beads: Array.isArray(f.beads)
          ? f.beads.map((b) => ({
              x: clamp(Number(b.x) || 0.5, 0.06, 0.94),
              y: clamp(Number(b.y) || 0.5, 0.1, 0.9),
              baseX: clamp(Number(b.baseX ?? b.x) || 0.5, 0.06, 0.94),
              baseY: clamp(Number(b.baseY ?? b.y) || 0.5, 0.1, 0.9),
              value: Math.max(1, Number(b.value) || 3),
              snapped: Boolean(b.snapped),
              phase: Number(b.phase) || this._rand() * Math.PI * 2,
            }))
          : [],
      })).filter((f) => f.beads.length > 0 && !f.complete);
    } else {
      this.filaments = [];
    }

    if (Array.isArray(s.geodes)) {
      this.geodes = s.geodes.slice(0, this.getMaxGeodes()).map((g) => ({
        id: g.id || this._uid('g'),
        x: clamp(Number(g.x) || 0.5, 0.1, 0.9),
        y: clamp(Number(g.y) || 0.5, 0.12, 0.88),
        tier: clamp(Math.floor(Number(g.tier) || 1), 1, 3),
        sides: clamp(Math.floor(Number(g.sides) || 6), 5, 8),
        rotation: Number(g.rotation) || this._rand() * Math.PI * 2,
        rotSpeed: Number(g.rotSpeed) || 0.08,
        cracks: clamp(Math.floor(Number(g.cracks) || 0), 0, 1),
        maxCracks: 2,
        value: Math.max(10, Number(g.value) || 28),
        radius: clamp(Number(g.radius) || 0.036, 0.026, 0.055),
        moteCount: clamp(Math.floor(Number(g.moteCount) || 14), 12, 18),
        colorKey: COLOR_KEYS.includes(g.colorKey) ? g.colorKey : 'ochre',
        hitFlash: 0,
        age: Math.max(0, Number(g.age) || 0),
      }));
    } else {
      this.geodes = [];
    }

    this._syncWisps();
  }

  // ---- Derived parameters & geometry helpers ----

  getActiveEdges() {
    const n = this.anchors.length;
    return CONSTELLATION_EDGES.filter(([a, b]) => a < n && b < n);
  }

  getNeighbors(anchorId) {
    const edges = this.getActiveEdges();
    const out = [];
    for (const [a, b] of edges) {
      if (a === anchorId) out.push(b);
      else if (b === anchorId) out.push(a);
    }
    return out;
  }

  getAnchorXpToNext(level) {
    // Gentle growth so concentric rings evolve steadily across a week without runaway scaling
    return Math.round(62 * Math.pow(1.55, Math.max(0, level - 1)));
  }

  getAnchorBaseFlowPerHour(anchor) {
    // Each Anchor starts producing gently (3 starters = 96 Flow/hr) and grows permanently per ring level
    const lvlBonus = 1 + (anchor.level - 1) * 0.28;
    return 32 * lvlBonus;
  }

  getBaseFlowPerHour() {
    let sum = 0;
    for (const a of this.anchors) {
      sum += this.getAnchorBaseFlowPerHour(a);
    }
    // Echo Wisps add tangible autonomous idle Flow
    const wispLvl = this.upgrades.echo_wisps;
    const wispBonus = wispLvl * 48 * (1 + (this.anchors.length - 3) * 0.14);
    // Harmonic Link adds subtle standing-wave resonance between nodes
    const linkBonus = this.upgrades.harmonic_link * 0.10;
    // Crystallize subtly enriches ambient condensation value
    const crystalBonus = this.upgrades.crystallize * 0.08;
    return (sum + wispBonus) * (1 + linkBonus + crystalBonus);
  }

  getResonanceMultiplier() {
    // Smooth 1.0x -> 2.5x multiplier (capped strictly)
    return 1.0 + 1.5 * clamp(this.resonanceCharge, 0, 1);
  }

  getSweepRadius() {
    // Normalized radius on field
    return 0.056 + this.upgrades.wake_silk * 0.011;
  }

  getAnchorCaptureRadius() {
    return 0.052 + this.upgrades.wake_silk * 0.004;
  }

  getRibbonMultiplierCap() {
    // Starts at 2.1x, grows cleanly to 3.1x with Wake Silk
    return 2.1 + this.upgrades.wake_silk * 0.20;
  }

  getRibbonCount() {
    return this.ribbon.length + this.ribbonVirtualCount;
  }

  getRibbonMultiplier() {
    const count = this.getRibbonCount();
    if (count <= 0) return 1.0;
    const cap = this.getRibbonMultiplierCap();
    const maxBonus = cap - 1.0;
    // Smoothly climbs from 1.0x -> ~1.7x around 12 specks -> cap around 28+ specks
    const k = 1 - Math.exp(-count / (12 + this.upgrades.wake_silk * 1.3));
    return 1.0 + maxBonus * k;
  }

  getRibbonPendingValue() {
    let raw = this.ribbonOverflowValue;
    for (const r of this.ribbon) raw += r.value;
    return raw;
  }

  getMaxMotes() {
    return 68 + this.upgrades.crystallize * 12 + (this.anchors.length - 3) * 4;
  }

  getMaxFilaments() {
    return 4 + Math.min(4, this.upgrades.crystallize);
  }

  getMaxGeodes() {
    return 3 + this.upgrades.crystallize;
  }

  _moteBaseValue() {
    // Gentle sublinear scaling keeps idle Flow as the bedrock while active returns always feel lush
    const baseFph = this.getBaseFlowPerHour();
    const scale = Math.pow(Math.max(96, baseFph) / 96, 0.34);
    const crystalMult = 1 + this.upgrades.crystallize * 0.12;
    return 0.48 * scale * crystalMult;
  }

  // ---- Entity Spawners ----

  _pickSafePoint(minAnchorDist = 0.085, marginX = 0.08, marginY = 0.13) {
    let best = { x: 0.5, y: 0.5 };
    for (let attempt = 0; attempt < 18; attempt++) {
      const x = marginX + this._rand() * (1 - marginX * 2);
      const y = marginY + this._rand() * (1 - marginY * 2);
      let ok = true;
      for (const a of this.anchors) {
        if (dist(x, y, a.x, a.y) < minAnchorDist) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, y };
      best = { x, y };
    }
    return best;
  }

  _spawnMote(source = 'drift', overrides = null) {
    if (this.motes.length >= this.getMaxMotes() && source === 'drift') {
      // Condense value into an existing drift mote instead of unbounded array growth
      const idx = Math.floor(this._rand() * this.motes.length);
      const target = this.motes[idx];
      if (target) {
        target.value += this._moteBaseValue() * 0.65;
        target.size = clamp(target.size + 0.16, 2.5, 8.8);
      }
      return target;
    }

    const anchorIdx = Math.floor(this._rand() * this.anchors.length);
    const anchor = this.anchors[anchorIdx];
    const angle = this._rand() * Math.PI * 2;
    const orbitRadius = 0.09 + this._rand() * 0.2;
    const x = overrides?.x ?? clamp(anchor.x + Math.cos(angle) * orbitRadius, 0.06, 0.94);
    const y = overrides?.y ?? clamp(anchor.y + Math.sin(angle) * orbitRadius * 0.85, 0.1, 0.9);
    const colorKey = overrides?.colorKey ?? COLOR_KEYS[Math.floor(this._rand() * 3)]; // sage, terracotta, slate

    const baseVal = this._moteBaseValue();
    const mote = {
      id: this._uid('m'),
      x,
      y,
      vx: overrides?.vx ?? 0,
      vy: overrides?.vy ?? 0,
      colorKey,
      value: overrides?.value ?? baseVal * (0.85 + this._rand() * 0.45),
      size: overrides?.size ?? (source === 'geode' ? 4.8 + this._rand() * 1.6 : 3.6 + this._rand() * 1.6),
      phase: angle,
      orbitAnchor: anchorIdx,
      orbitRadius,
      orbitSpeed: (0.09 + this._rand() * 0.14) * (this._rand() < 0.5 ? 1 : -1),
      source,
      age: 0,
    };
    this.motes.push(mote);
    return mote;
  }

  _spawnFilament(lengthOverride = null) {
    if (this.filaments.length >= this.getMaxFilaments()) {
      // Slightly enrich existing filament beads when capped
      const f = this.filaments[Math.floor(this._rand() * this.filaments.length)];
      if (f) {
        for (const b of f.beads) {
          if (!b.snapped) b.value += this._moteBaseValue() * 0.45;
        }
        f.tier = Math.min(4, f.tier + 1);
      }
      return f;
    }

    const beadCount = lengthOverride ?? (5 + Math.floor(this._rand() * 3)); // 5-7 beads
    const start = this._pickSafePoint(0.08, 0.14, 0.16);
    const dir = this._rand() * Math.PI * 2;
    const curveSign = this._rand() < 0.5 ? 1 : -1;
    const step = 0.044 + this._rand() * 0.014;
    const colorKey = COLOR_KEYS[Math.floor(this._rand() * 3)];
    const tier = 1 + (this.upgrades.crystallize >= 3 && this._rand() < 0.45 ? 1 : 0);
    const beadValue = this._moteBaseValue() * (1.85 + tier * 0.55);

    const beads = [];
    for (let i = 0; i < beadCount; i++) {
      const t = i / Math.max(1, beadCount - 1);
      const bend = Math.sin(t * Math.PI) * 0.065 * curveSign;
      const bx = clamp(start.x + Math.cos(dir) * (i - (beadCount - 1) / 2) * step - Math.sin(dir) * bend, 0.07, 0.93);
      const by = clamp(start.y + Math.sin(dir) * (i - (beadCount - 1) / 2) * step + Math.cos(dir) * bend, 0.12, 0.88);
      beads.push({
        x: bx,
        y: by,
        baseX: bx,
        baseY: by,
        value: beadValue * (1 + i * 0.08),
        snapped: false,
        phase: this._rand() * Math.PI * 2,
      });
    }

    const filament = {
      id: this._uid('f'),
      colorKey,
      tier,
      complete: false,
      beads,
    };
    this.filaments.push(filament);
    return filament;
  }

  _spawnGeode(tierOverride = null, isStarter = false) {
    if (this.geodes.length >= this.getMaxGeodes()) {
      // Upgrade an existing geode instead of cluttering the screen
      const target = this.geodes.find((g) => g.tier < 3);
      if (target) {
        target.tier += 1;
        target.sides = Math.min(8, target.sides + 1);
        target.value = Math.round(target.value * 1.55);
        target.moteCount = Math.min(18, target.moteCount + 2);
        target.radius = clamp(target.radius + 0.005, 0.028, 0.054);
      }
      return target || null;
    }

    let pos;
    if (isStarter) {
      // Put starter geode nicely centered between the 3 starter anchors so players see & love it immediately
      pos = { x: 0.50, y: 0.49 };
    } else {
      pos = this._pickSafePoint(0.11, 0.12, 0.15);
      // Avoid sitting directly on another geode
      for (let attempt = 0; attempt < 10; attempt++) {
        const tooClose = this.geodes.some((g) => dist(g.x, g.y, pos.x, pos.y) < 0.11);
        if (!tooClose) break;
        pos = this._pickSafePoint(0.10, 0.12, 0.15);
      }
    }

    const crystalLvl = this.upgrades.crystallize;
    const tier = clamp(
      tierOverride ?? (crystalLvl >= 4 ? 3 : crystalLvl >= 2 ? (this._rand() < 0.55 ? 2 : 1) : 1),
      1,
      3
    );
    const moteCount = 12 + tier * 2 + (crystalLvl >= 3 ? 2 : 0); // 14-18 motes
    const value = this._moteBaseValue() * (14 + tier * 8 + crystalLvl * 3.5);
    const colorKeys = ['ochre', 'terracotta', 'sage'];

    const geode = {
      id: this._uid('g'),
      x: pos.x,
      y: pos.y,
      tier,
      sides: 5 + tier, // 6, 7, 8 sides by tier
      rotation: this._rand() * Math.PI * 2,
      rotSpeed: (0.06 + this._rand() * 0.06) * (this._rand() < 0.5 ? 1 : -1),
      cracks: 0,
      maxCracks: 2,
      value,
      radius: 0.032 + tier * 0.006,
      moteCount: Math.min(18, moteCount),
      colorKey: tier === 1 ? 'ochre' : colorKeys[(tier - 1) % colorKeys.length],
      hitFlash: 0,
      age: 0,
    };
    this.geodes.push(geode);
    return geode;
  }

  _syncWisps() {
    const targetCount = this.upgrades.echo_wisps;
    while (this.wisps.length < targetCount) {
      const idx = this.wisps.length;
      this.wisps.push({
        id: this._uid('w'),
        x: 0.25 + (idx * 0.17) % 0.5,
        y: 0.35 + (idx * 0.13) % 0.3,
        angle: idx * 1.4,
        speed: 0.11 + (idx % 3) * 0.025,
        targetMoteId: null,
        carrying: 0,
        targetAnchorId: idx % this.anchors.length,
        colorKey: COLOR_KEYS[idx % COLOR_KEYS.length],
        trail: [],
      });
    }
    if (this.wisps.length > targetCount) {
      this.wisps.length = targetCount;
    }
  }

  // ---- Core Public Simulation Methods ----

  _earnFlow(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    this.flow += amount;
    this.totalEarned += amount;
    return amount;
  }

  tick(dtSeconds) {
    const dt = clamp(Number(dtSeconds) || 0, 0, 10);
    if (dt <= 0) return;

    this.time += dt;
    if (this._activeGeodeCooldown > 0) this._activeGeodeCooldown = Math.max(0, this._activeGeodeCooldown - dt);

    if (this._chainComboTimer > 0) {
      this._chainComboTimer -= dt;
      if (this._chainComboTimer <= 0) this._chainCombo = 0;
    }

    // 1. Real-time Resonance decay (~6h half-life)
    const decay = Math.exp(-DECAY_LAMBDA * dt);
    this.resonanceCharge *= decay;
    for (const a of this.anchors) {
      a.polish *= decay;
      if (a.pulse > 0) a.pulse = Math.max(0, a.pulse - dt * 1.8);
    }

    // 2. Idle Flow generation
    const fph = this.getBaseFlowPerHour() * this.getResonanceMultiplier();
    this._earnFlow((fph / 3600) * dt);

    // 3. Ripening progress (gently saturates up to 24h)
    this.ripeHours = Math.min(24, this.ripeHours + dt / 3600);

    // 4. Gentle active-time spawning so the field feels quietly alive without encouraging endless grinding
    const crystalSpeed = 1 + this.upgrades.crystallize * 0.14;
    this._moteAccumSec += dt * crystalSpeed;
    const moteInterval = Math.max(5.5, 9.5 - (this.anchors.length - 3) * 0.35);
    while (this._moteAccumSec >= moteInterval) {
      this._moteAccumSec -= moteInterval;
      if (this.motes.length < this.getMaxMotes()) {
        this._spawnMote('drift');
      }
    }

    this._filamentAccumSec += dt * crystalSpeed;
    const filamentInterval = Math.max(95, 165 - this.upgrades.crystallize * 12);
    while (this._filamentAccumSec >= filamentInterval) {
      this._filamentAccumSec -= filamentInterval;
      if (this.filaments.length < this.getMaxFilaments()) {
        this._spawnFilament();
      }
    }

    this._geodeAccumSec += dt * crystalSpeed;
    const geodeInterval = Math.max(1800, 4200 - this.upgrades.crystallize * 420); // ~70m down to ~30m live
    while (this._geodeAccumSec >= geodeInterval) {
      this._geodeAccumSec -= geodeInterval;
      if (this.geodes.length < this.getMaxGeodes()) {
        this._spawnGeode();
      }
    }

    // 5. Animate drifting motes in soft orbital currents
    for (const m of this.motes) {
      m.age += dt;
      if (m.source === 'geode' && (Math.abs(m.vx) > 0.002 || Math.abs(m.vy) > 0.002)) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const damp = Math.exp(-dt * 2.8);
        m.vx *= damp;
        m.vy *= damp;
        // Soft bounce off edges
        if (m.x < 0.06 || m.x > 0.94) { m.vx *= -0.6; m.x = clamp(m.x, 0.06, 0.94); }
        if (m.y < 0.1 || m.y > 0.9) { m.vy *= -0.6; m.y = clamp(m.y, 0.1, 0.9); }
      } else {
        m.phase += m.orbitSpeed * dt;
        const anchor = this.anchors[m.orbitAnchor % this.anchors.length];
        if (anchor) {
          const targetX = anchor.x + Math.cos(m.phase) * m.orbitRadius;
          const targetY = anchor.y + Math.sin(m.phase) * m.orbitRadius * 0.78;
          const blend = 1 - Math.exp(-dt * 0.45);
          m.x = clamp(m.x + (targetX - m.x) * blend, 0.05, 0.95);
          m.y = clamp(m.y + (targetY - m.y) * blend, 0.09, 0.91);
        }
      }
    }

    // 6. Gently sway filament beads
    for (const f of this.filaments) {
      for (const b of f.beads) {
        if (b.snapped) continue;
        b.phase += dt * 1.15;
        b.x = clamp(b.baseX + Math.sin(b.phase) * 0.006, 0.05, 0.95);
        b.y = clamp(b.baseY + Math.cos(b.phase * 0.85) * 0.006, 0.09, 0.91);
      }
    }

    // 7. Rotate crystal geodes softly
    for (const g of this.geodes) {
      g.age += dt;
      g.rotation += g.rotSpeed * dt;
      if (g.hitFlash > 0) g.hitFlash = Math.max(0, g.hitFlash - dt * 3.5);
    }

    // 8. Autonomous Echo Wisps — gather baseline motes, intentionally leaving Crystal Geodes alone
    this._tickWisps(dt);

    // 9. Gentle auto-bank if player holds motes idle without moving near an anchor
    if (this.getRibbonCount() > 0) {
      this._autoBankTimer += dt;
    } else {
      this._autoBankTimer = 0;
    }
  }

  _tickWisps(dt) {
    if (this.wisps.length === 0) return;

    for (const w of this.wisps) {
      if (w.carrying <= 0) {
        // Seek nearest drift mote (never geodes!)
        let target = this.motes.find((m) => m.id === w.targetMoteId && m.source === 'drift');
        if (!target) {
          let bestD = Infinity;
          for (const m of this.motes) {
            if (m.source !== 'drift') continue;
            const d = dist(w.x, w.y, m.x, m.y);
            if (d < bestD) {
              bestD = d;
              target = m;
            }
          }
          w.targetMoteId = target ? target.id : null;
        }

        if (target) {
          const dx = target.x - w.x;
          const dy = target.y - w.y;
          const d = Math.hypot(dx, dy) || 0.001;
          const step = Math.min(d, w.speed * dt * 1.45);
          w.x += (dx / d) * step;
          w.y += (dy / d) * step;
          w.angle = Math.atan2(dy, dx);

          if (d < 0.032) {
            const idx = this.motes.indexOf(target);
            if (idx >= 0) {
              const taken = this.motes.splice(idx, 1)[0];
              w.carrying = taken.value;
              w.colorKey = taken.colorKey;
              w.targetMoteId = null;
              w.targetAnchorId = this._nearestAnchor(w.x, w.y).id;
            }
          }
        } else {
          // Graceful idle figure-8 drift when field has no drift motes
          w.angle += dt * 0.65;
          w.x = clamp(0.5 + Math.cos(w.angle) * 0.28, 0.1, 0.9);
          w.y = clamp(0.5 + Math.sin(w.angle * 2) * 0.18, 0.15, 0.85);
        }
      } else {
        // Carry mote to nearest Anchor Node and bank it softly
        const anchor = this.anchors[w.targetAnchorId % this.anchors.length] || this.anchors[0];
        const dx = anchor.x - w.x;
        const dy = anchor.y - w.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const step = Math.min(d, w.speed * dt * 1.65);
        w.x += (dx / d) * step;
        w.y += (dy / d) * step;
        w.angle = Math.atan2(dy, dx);

        if (d < 0.034) {
          const gained = this._earnFlow(w.carrying * this.getResonanceMultiplier());
          this._grantAnchorXp(anchor, 0.9);
          anchor.pulse = Math.max(anchor.pulse, 0.45);
          this.events.push({
            type: 'wisp_bank',
            anchorId: anchor.id,
            x: anchor.x,
            y: anchor.y,
            colorKey: w.colorKey,
            flow: gained,
          });
          w.carrying = 0;
        }
      }
    }
  }

  _nearestAnchor(x, y) {
    let best = this.anchors[0];
    let bestD = Infinity;
    for (const a of this.anchors) {
      const d = dist(x, y, a.x, a.y);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  simulateOffline(seconds) {
    const rawSec = Math.max(0, Number(seconds) || 0);
    if (rawSec <= 0) {
      return {
        seconds: 0,
        flowGained: 0,
        motesAdded: 0,
        filamentsAdded: 0,
        geodesAdded: 0,
        resonanceBefore: this.getResonanceMultiplier(),
        resonanceAfter: this.getResonanceMultiplier(),
        ripeBefore: this.getMetrics().ripeRatio,
        ripeAfter: this.getMetrics().ripeRatio,
      };
    }

    const resBefore = this.getResonanceMultiplier();
    const ripeBefore = this.getMetrics().ripeRatio;
    const flowBefore = this.totalEarned;
    const motesBefore = this.motes.length;
    const filBefore = this.filaments.length;
    const geodesBefore = this.geodes.length;

    // 1. Exact closed-form integral for Resonance decay over rawSec:
    //    R(t) = 1 + 1.5 * c0 * exp(-lambda * t)
    //    Integral_0^T (1 + 1.5 * c0 * exp(-lambda * t)) dt = T + 1.5 * c0 * (1 - exp(-lambda * T)) / lambda
    const baseFph = this.getBaseFlowPerHour();
    const baseRatePerSec = baseFph / 3600;
    const c0 = this.resonanceCharge;
    const expDecay = Math.exp(-DECAY_LAMBDA * rawSec);
    const effectiveResSeconds = rawSec + 1.5 * c0 * ((1 - expDecay) / DECAY_LAMBDA);
    const idleFlowGained = baseRatePerSec * effectiveResSeconds;

    this._earnFlow(idleFlowGained);
    this.resonanceCharge *= expDecay;
    for (const a of this.anchors) {
      a.polish *= expDecay;
    }
    this.time += rawSec;

    // 2. Multi-hour ripening & condensation (soft-capped smoothly up to 24h so 4h is rich & 8-12h is richer!)
    const cappedSec = Math.min(rawSec, 24 * 3600);
    const hours = cappedSec / 3600;
    this.ripeHours = Math.min(24, this.ripeHours + hours);

    const crystalMult = 1 + this.upgrades.crystallize * 0.22;

    // Spawn Drift Motes proportional to away time (soft-capped visually, excess condenses into richer mote value)
    const moteTargetAdd = Math.floor(hours * 11 * crystalMult);
    for (let i = 0; i < Math.min(moteTargetAdd, 120); i++) {
      this._spawnMote('drift');
    }
    if (hours > 0.15) {
      // Condense multi-hour richness onto existing motes gently so 8h & 12h feel unmistakably richer than 4h
      const richnessBoost = 1 + 0.045 * Math.min(hours, 16) * (0.7 + this.upgrades.crystallize * 0.12);
      for (const m of this.motes) {
        m.value = Math.min(this._moteBaseValue() * 3.0, m.value * (1 + (richnessBoost - 1) * 0.25));
        m.size = clamp(m.size + hours * 0.10, 3.0, 8.8);
      }
    }

    // Spawn Filament Chains (every ~1.0–1.5h away, more with Crystallize)
    this._filamentAccumSec += cappedSec * (1 + this.upgrades.crystallize * 0.2);
    const filInterval = 3400; // ~56m per filament offline
    let filAdded = 0;
    while (this._filamentAccumSec >= filInterval && filAdded < 8) {
      this._filamentAccumSec -= filInterval;
      this._spawnFilament(Math.min(7, 5 + (hours >= 4 ? 1 : 0) + (hours >= 8 ? 1 : 0)));
      filAdded++;
    }

    // Spawn Crystal Geodes (coalesce over 1.5h–12h away!)
    this._geodeAccumSec += cappedSec * (1 + this.upgrades.crystallize * 0.24);
    const geodeInterval = 5200; // ~1.44h per geode offline
    let geoAdded = 0;
    while (this._geodeAccumSec >= geodeInterval && geoAdded < 8) {
      this._geodeAccumSec -= geodeInterval;
      const tier = hours >= 9 ? 3 : hours >= 3.5 ? 2 : 1;
      this._spawnGeode(Math.max(1, Math.min(3, tier + (this.upgrades.crystallize >= 4 ? 1 : 0))));
      geoAdded++;
    }
    // Over long returns (8–12h+), elevate existing geodes gently so richness curve is strictly monotonic
    if (hours >= 4) {
      const valueScale = 1 + 0.032 * Math.min(hours, 18);
      for (const g of this.geodes) {
        g.value = Math.min(this._moteBaseValue() * 68, g.value * valueScale);
        if (hours >= 8 && g.tier < 3) {
          g.tier += 1;
          g.sides = Math.min(8, g.sides + 1);
          g.radius = clamp(g.radius + 0.004, 0.03, 0.055);
          g.moteCount = Math.min(18, g.moteCount + 1);
        }
      }
    }

    // Echo Wisps quietly deposit a bit of XP on anchors while you were away
    if (this.upgrades.echo_wisps > 0 && rawSec > 60) {
      const wispXp = (this.upgrades.echo_wisps * 2.8) * Math.min(hours, 24);
      const perAnchor = wispXp / this.anchors.length;
      for (const a of this.anchors) {
        this._grantAnchorXp(a, perAnchor);
      }
    }

    return {
      seconds: rawSec,
      flowGained: this.totalEarned - flowBefore,
      motesAdded: Math.max(0, this.motes.length - motesBefore),
      filamentsAdded: Math.max(filAdded, this.filaments.length - filBefore),
      geodesAdded: Math.max(geoAdded, this.geodes.length - geodesBefore),
      resonanceBefore: resBefore,
      resonanceAfter: this.getResonanceMultiplier(),
      ripeBefore,
      ripeAfter: this.getMetrics().ripeRatio,
    };
  }

  // ---- Active Interaction Methods ----

  _pushRibbon(value, colorKey, x, y, source = 'drift') {
    const cleanVal = Math.max(0.1, Number(value) || 0.1);
    if (this.ribbon.length < 56) {
      this.ribbon.push({ value: cleanVal, colorKey, x, y, source });
    } else {
      this.ribbonOverflowValue += cleanVal;
      this.ribbonVirtualCount += 1;
    }
    this._autoBankTimer = 0;
  }

  _grantAnchorXp(anchor, rawXp) {
    if (!anchor || rawXp <= 0) return false;
    anchor.xp += rawXp;
    let leveled = false;
    let needed = this.getAnchorXpToNext(anchor.level);
    while (anchor.xp >= needed) {
      anchor.xp -= needed;
      anchor.level += 1;
      leveled = true;
      needed = this.getAnchorXpToNext(anchor.level);
      this.events.push({
        type: 'anchor_level_up',
        anchorId: anchor.id,
        x: anchor.x,
        y: anchor.y,
        level: anchor.level,
        colorKey: anchor.colorKey,
      });
    }
    return leveled;
  }

  sweepAt(x, y, dt = 0.016, allowBank = true) {
    const nx = clamp(Number(x) || 0.5, 0, 1);
    const ny = clamp(Number(y) || 0.5, 0, 1);
    this.pointerX = nx;
    this.pointerY = ny;

    const sweepR = this.getSweepRadius();
    const collected = { motes: 0, beads: 0, geodeHits: 0, geodeCracks: 0, banked: null };

    // 1. Sweep Drift Motes into Ribbon Wake
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      const d = dist(nx, ny, m.x, m.y);
      if (d <= sweepR) {
        this.motes.splice(i, 1);
        this._pushRibbon(m.value, m.colorKey, m.x, m.y, m.source);
        this.activeActions += 1;
        collected.motes += 1;
        this.events.push({
          type: 'mote_collect',
          x: m.x,
          y: m.y,
          colorKey: m.colorKey,
          value: m.value,
          ribbonCount: this.getRibbonCount(),
        });
      }
    }

    // 2. Sweep Filament Chain Beads sequentially with arpeggio combo!
    for (let fi = this.filaments.length - 1; fi >= 0; fi--) {
      const f = this.filaments[fi];
      let anySnappedNow = false;
      for (let bi = 0; bi < f.beads.length; bi++) {
        const b = f.beads[bi];
        if (b.snapped) continue;
        if (dist(nx, ny, b.x, b.y) <= sweepR * 0.92) {
          b.snapped = true;
          anySnappedNow = true;
          this._chainCombo = Math.min(12, this._chainCombo + 1);
          this._chainComboTimer = 1.65;
          const comboMult = 1 + (this._chainCombo - 1) * 0.08;
          const val = b.value * comboMult;
          this._pushRibbon(val, f.colorKey, b.x, b.y, 'filament');
          this.activeActions += 1;
          collected.beads += 1;
          this.events.push({
            type: 'filament_snap',
            filamentId: f.id,
            beadIndex: bi,
            totalBeads: f.beads.length,
            x: b.x,
            y: b.y,
            colorKey: f.colorKey,
            combo: this._chainCombo,
            value: val,
          });
        }
      }

      if (anySnappedNow && f.beads.every((b) => b.snapped)) {
        f.complete = true;
        const completionBonus = f.beads.length * this._moteBaseValue() * 0.95;
        const last = f.beads[f.beads.length - 1];
        this._pushRibbon(completionBonus, 'ochre', last.x, last.y, 'filament_bonus');
        this.events.push({
          type: 'filament_complete',
          x: last.x,
          y: last.y,
          colorKey: f.colorKey,
          bonus: completionBonus,
        });
        this.filaments.splice(fi, 1);
      }
    }

    // 3. Sweep Crystal Geodes (2 passes crack them into 12-18 glittering motes!)
    if (this._activeGeodeCooldown <= 0) {
      for (let gi = this.geodes.length - 1; gi >= 0; gi--) {
        const g = this.geodes[gi];
        if (dist(nx, ny, g.x, g.y) <= sweepR * 0.85 + g.radius * 0.65) {
          g.cracks += 1;
          g.hitFlash = 1.0;
          this._activeGeodeCooldown = 0.24; // clean tactile pause between fracture & shatter
          this.activeActions += 1;

          if (g.cracks < g.maxCracks) {
            collected.geodeHits += 1;
            this.events.push({
              type: 'geode_fracture',
              x: g.x,
              y: g.y,
              tier: g.tier,
              colorKey: g.colorKey,
              radius: g.radius,
            });
          } else {
            // Shatter into 12–18 glittering motes!
            this.geodes.splice(gi, 1);
            collected.geodeCracks += 1;
            const moteCount = clamp(g.moteCount, 12, 18);
            const perMoteVal = g.value / moteCount;
            const ribbonInstant = Math.min(4, Math.floor(moteCount * 0.25));

            for (let k = 0; k < moteCount; k++) {
              const ang = (k / moteCount) * Math.PI * 2 + (this._rand() - 0.5) * 0.35;
              const spd = 0.16 + this._rand() * 0.18;
              const colorKey = k % 3 === 0 ? 'ochre' : g.colorKey;
              if (k < ribbonInstant) {
                this._pushRibbon(perMoteVal, colorKey, g.x, g.y, 'geode');
              } else {
                this._spawnMote('geode', {
                  x: g.x,
                  y: g.y,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  value: perMoteVal,
                  colorKey,
                  size: 4.5 + this._rand() * 1.8,
                });
              }
            }

            // Cracking a geode also nudges Resonance softly
            this.resonanceCharge = Math.min(1, this.resonanceCharge + 0.055 * g.tier);

            this.events.push({
              type: 'geode_crack',
              x: g.x,
              y: g.y,
              tier: g.tier,
              sides: g.sides,
              colorKey: g.colorKey,
              radius: g.radius,
              moteCount,
            });
          }
          break;
        }
      }
    }

    // 4. Glide across an Anchor Node to bank the entire swirling ribbon!
    if (allowBank && this.getRibbonCount() > 0) {
      const capR = this.getAnchorCaptureRadius();
      for (const a of this.anchors) {
        if (dist(nx, ny, a.x, a.y) <= capR) {
          collected.banked = this.bankAtAnchor(a.id);
          break;
        }
      }
    }

    return collected;
  }

  bankAtAnchor(anchorId = null) {
    const count = this.getRibbonCount();
    if (count <= 0) return null;

    const anchor = anchorId !== null
      ? (this.anchors.find((a) => a.id === anchorId) || this.anchors[0])
      : this._nearestAnchor(this.pointerX, this.pointerY);

    const rawValue = this.getRibbonPendingValue();
    const ribbonMult = this.getRibbonMultiplier();
    const resMult = this.getResonanceMultiplier();
    const totalFlow = rawValue * ribbonMult * resMult;

    // Drain ribbon
    const ribbonColors = this.ribbon.slice(0, 18).map((r) => r.colorKey);
    this.ribbon = [];
    this.ribbonOverflowValue = 0;
    this.ribbonVirtualCount = 0;
    this._autoBankTimer = 0;

    // Grant Flow & Resonance polish
    this._earnFlow(totalFlow);
    anchor.bankedCount += count;
    anchor.pulse = 1.0;
    anchor.polish = Math.min(1, anchor.polish + Math.min(0.45, 0.05 + count * 0.018));
    // Gentle resonance boost with diminishing returns near cap (1.0 -> 2.5x)
    const boostRoom = 1 - this.resonanceCharge;
    this.resonanceCharge = Math.min(1, this.resonanceCharge + (0.04 + Math.min(0.16, count * 0.012)) * (0.45 + 0.55 * boostRoom));

    // Permanent structural Anchor leveling (count-based so growth stays steady & fair across levels!)
    const xpGain = count * (0.85 + (ribbonMult - 1) * 0.25);
    const leveledUp = this._grantAnchorXp(anchor, xpGain);

    // Harmonic Link neighbor pulses
    const pulses = [];
    let harmonicFlow = 0;
    const linkLvl = this.upgrades.harmonic_link;
    if (linkLvl > 0) {
      const neighbors = this.getNeighbors(anchor.id);
      const pulseRatio = 0.09 * linkLvl; // 9%..45% distributed smoothly
      const perNeighborFlow = (totalFlow * pulseRatio) / Math.max(1, Math.sqrt(neighbors.length));
      const perNeighborXp = xpGain * (0.20 + linkLvl * 0.06);

      for (const nid of neighbors) {
        const nb = this.anchors.find((a) => a.id === nid);
        if (!nb) continue;
        this._earnFlow(perNeighborFlow);
        harmonicFlow += perNeighborFlow;
        nb.pulse = Math.max(nb.pulse, 0.78);
        nb.polish = Math.min(1, nb.polish + 0.08 * linkLvl);
        this._grantAnchorXp(nb, perNeighborXp);
        pulses.push({ fromId: anchor.id, toId: nb.id, flow: perNeighborFlow });
      }
    }

    this.activeActions += 1;

    // Gentle ripening consumption reflects that field energy was harvested
    this.ripeHours = Math.max(0, this.ripeHours - Math.min(0.35, count * 0.008));

    const summary = {
      anchorId: anchor.id,
      x: anchor.x,
      y: anchor.y,
      colorKey: anchor.colorKey,
      count,
      ribbonMult,
      resMult,
      flow: totalFlow,
      harmonicFlow,
      leveledUp,
      pulses,
      ribbonColors,
    };

    this.events.push({ type: 'ribbon_bank', ...summary });
    return summary;
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---- Upgrades ----

  getUpgradeCost(id) {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return Infinity;
    const lvl = this.upgrades[id] || 0;
    if (lvl >= def.maxLevel) return Infinity;
    return Math.round(def.baseCost * Math.pow(def.costScale, lvl));
  }

  getUpgrades() {
    return UPGRADE_DEFS.map((def) => {
      const level = this.upgrades[def.id] || 0;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? null : this.getUpgradeCost(def.id);
      return {
        id: def.id,
        name: def.name,
        description: def.description,
        level,
        maxLevel: def.maxLevel,
        cost,
        maxed,
        affordable: !maxed && this.flow >= cost,
        accent: def.accent,
      };
    });
  }

  buyUpgrade(id) {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return false;
    const level = this.upgrades[id] || 0;
    if (level >= def.maxLevel) return false;
    const cost = this.getUpgradeCost(id);
    if (this.flow < cost) return false;

    this.flow -= cost;
    this.upgrades[id] = level + 1;

    if (id === 'new_anchor') {
      const newIdx = this.anchors.length;
      if (newIdx < ANCHOR_LAYOUT.length) {
        const na = this._makeAnchor(newIdx);
        na.pulse = 1.0;
        this.anchors.push(na);
        // Celebrate new anchor with a fresh cluster of motes around it
        for (let i = 0; i < 6; i++) {
          this._spawnMote('drift', {
            x: clamp(na.x + (this._rand() - 0.5) * 0.14, 0.08, 0.92),
            y: clamp(na.y + (this._rand() - 0.5) * 0.14, 0.12, 0.88),
            colorKey: na.colorKey,
          });
        }
        this.events.push({ type: 'anchor_added', anchorId: na.id, x: na.x, y: na.y, colorKey: na.colorKey });
      }
    } else if (id === 'crystallize') {
      // Immediately reward purchase with a crisp new filament & crystal spark
      this._spawnFilament();
      if (this.geodes.length < this.getMaxGeodes()) {
        this._spawnGeode();
      }
    } else if (id === 'echo_wisps') {
      this._syncWisps();
    }

    this.events.push({ type: 'upgrade_bought', id, level: this.upgrades[id] });
    return true;
  }

  // ---- Headless Casual Human Active Session Simulator ----

  simulateActiveSeconds(seconds) {
    const totalSec = Math.max(0, Number(seconds) || 0);
    if (totalSec <= 0) return { actions: 0, flowGained: 0 };

    const flowBefore = this.totalEarned;
    const actionsBefore = this.activeActions;

    let elapsed = 0;
    let actionCooldown = 0.6;
    const step = 0.25; // crisp 4Hz simulation tick

    while (elapsed < totalSec) {
      const dt = Math.min(step, totalSec - elapsed);
      this.tick(dt);
      elapsed += dt;
      actionCooldown -= dt;

      if (actionCooldown <= 0) {
        // Relaxed human casual pace: 1 purposeful sweep/bank every 1.2–2.0s
        actionCooldown = 1.2 + this._rand() * 0.8;

        // Priority 1: If ribbon is richly loaded (10+ motes), glide across nearest Anchor to bank!
        if (this.getRibbonCount() >= 10) {
          const anchor = this._nearestAnchor(this.pointerX, this.pointerY);
          this.sweepAt(anchor.x, anchor.y, dt, true);
        } else if (this.geodes.length > 0) {
          // Priority 2: Crack a glowing Crystal Geode (takes 2 passes)
          const g = this.geodes[0];
          this._activeGeodeCooldown = 0;
          this.sweepAt(g.x, g.y, dt, false);
        } else if (this.filaments.length > 0) {
          // Priority 3: Snap 2–3 beads along a filament chain in a relaxed sweep
          const f = this.filaments[0];
          let snapped = 0;
          for (const b of f.beads) {
            if (!b.snapped && snapped < 3) {
              this.sweepAt(b.x, b.y, dt, false);
              snapped++;
            }
          }
        } else if (this.motes.length > 0) {
          // Priority 4: Glide through a couple of drifting motes
          const m = this.motes[Math.floor(this._rand() * this.motes.length)];
          this.sweepAt(m.x, m.y, dt, false);
        } else if (this.getRibbonCount() > 0) {
          this.bankAtAnchor();
        }
      }
    }

    // Bank any remaining ribbon gently at session end
    if (this.getRibbonCount() > 0) {
      this.bankAtAnchor();
    }

    // Drain headless events so memory stays flat during 7-day tests
    this.drainEvents();

    return {
      actions: this.activeActions - actionsBefore,
      flowGained: this.totalEarned - flowBefore,
    };
  }

  // ---- Metrics / Serialization / Reset ----

  getFieldSummary() {
    const moteCount = this.motes.length;
    const filamentCount = this.filaments.length;
    const filamentBeads = this.filaments.reduce((s, f) => s + f.beads.filter((b) => !b.snapped).length, 0);
    const geodeCount = this.geodes.length;
    const totalPendingValue =
      this.motes.reduce((s, m) => s + m.value, 0) +
      this.filaments.reduce((s, f) => s + f.beads.reduce((bs, b) => bs + (b.snapped ? 0 : b.value), 0), 0) +
      this.geodes.reduce((s, g) => s + g.value, 0);

    return { moteCount, filamentCount, filamentBeads, geodeCount, totalPendingValue };
  }

  getMetrics() {
    const baseFlowPerHour = this.getBaseFlowPerHour();
    const resonanceMult = this.getResonanceMultiplier();
    const flowPerHour = baseFlowPerHour * resonanceMult;

    const field = this.getFieldSummary();
    const targetRichness = this.getMaxMotes() * this._moteBaseValue() * 2.15 + this.getMaxGeodes() * this._moteBaseValue() * 42;
    const activeFuelRatio = clamp(field.totalPendingValue / Math.max(1, targetRichness), 0, 1);

    // Smooth asymptotic ripening curve (4h -> ~0.52, 8h -> ~0.77, 12h -> ~0.89, 24h -> ~0.99)
    const ripeRatio = clamp(1 - Math.exp(-this.ripeHours / 5.5), 0, 1);

    const upgradesBought = Object.values(this.upgrades).reduce((s, v) => s + v, 0);

    return {
      flow: this.flow,
      flowPerHour,
      baseFlowPerHour,
      resonanceMult,
      activeFuelRatio,
      ripeRatio,
      upgradesBought,
      totalEarned: this.totalEarned,
      activeActions: this.activeActions,
    };
  }

  serialize() {
    return {
      version: 1,
      flow: this.flow,
      totalEarned: this.totalEarned,
      activeActions: this.activeActions,
      time: this.time,
      resonanceCharge: this.resonanceCharge,
      ripeHours: this.ripeHours,
      _nextId: this._nextId,
      _moteAccumSec: this._moteAccumSec,
      _filamentAccumSec: this._filamentAccumSec,
      _geodeAccumSec: this._geodeAccumSec,
      upgrades: { ...this.upgrades },
      anchors: this.anchors.map((a) => ({
        id: a.id,
        level: a.level,
        xp: a.xp,
        polish: a.polish,
        bankedCount: a.bankedCount,
      })),
      motes: this.motes.map((m) => ({ ...m })),
      filaments: this.filaments.map((f) => ({
        id: f.id,
        colorKey: f.colorKey,
        tier: f.tier,
        complete: f.complete,
        beads: f.beads.map((b) => ({ ...b })),
      })),
      geodes: this.geodes.map((g) => ({ ...g })),
      savedAt: Date.now(),
    };
  }

  reset() {
    this._resetCore();
    this._seedStarterConstellation();
    return this.getMetrics();
  }
}
