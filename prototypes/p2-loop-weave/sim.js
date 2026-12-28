// Pure ES module simulation engine for Prototype 2: Loop Weave (Hex + Gravity + Crowns + Prestige)
// ZERO DOM dependencies — runs identically in Node.js and modern browsers.

export const SHAPE_COUNT = 4;
export const SHAPE_NAMES = ['Circle', 'Square', 'Diamond', 'Triangle'];
export const MAX_TILE_TIER = 10;
export const RESONANCE_MIN = 1.0;
export const RESONANCE_MAX = 2.5;
export const RESONANCE_HALF_LIFE_SEC = 6 * 3600; // ~6 hours

export const BASE_COL_HEIGHTS = [4, 5, 6, 7, 6, 5, 4];     // 37-tile flat-top hex flower
export const EXPANDED_COL_HEIGHTS = [5, 6, 7, 8, 7, 6, 5]; // 44-tile flat-top hex flower

const SQRT3 = Math.sqrt(3);
const BASE_PULSE_INTERVAL = 4.2;
const BASE_RIPEN_TAU_SEC = 7.4 * 3600;
const BASE_PRISM_INTERVAL_SEC = 2.6 * 3600;
const BASE_GRAVITY_SWAPS_PER_HR = 5.5;
const BASE_TILE_FLOW_PER_HR = 1.08;
const BOARD_POWER_EXPONENT = 0.058; // gentle harmonic compression for single-run board tiers
const BOARD_FLOW_SCALE = 30.0; // maps compressed board power into cozy Flow/hr
const PRESTIGE_THRESHOLD = 6000;
const SHAPE_LEVEL_BASE_COSTS = [14, 24, 38, 56];
const SHAPE_LEVEL_GROWTH = 1.155;
const FIXED_MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 600, 750, 1000];

const UPGRADE_DEFS = [
  {
    id: 'spawn_tier',
    name: 'Spawn Tier',
    baseCost: 38,
    costMult: 3.45,
    maxLevel: 10,
    describe: (lvl) => {
      const base = Math.min(MAX_TILE_TIER - 1, 1 + Math.floor(lvl / 2));
      const bonusPct = (lvl % 2) * 50;
      return bonusPct > 0 && base < MAX_TILE_TIER
        ? `New hexes enter at T${base} (${bonusPct}% T${base + 1})`
        : `New hexes enter at T${base}`;
    },
  },
  {
    id: 'gravity_pull',
    name: 'Gravity Pull',
    baseCost: 58,
    costMult: 3.4,
    maxLevel: 8,
    describe: (lvl) => {
      const rate = (BASE_GRAVITY_SWAPS_PER_HR * (1 + lvl * 0.25)).toFixed(1);
      const bonus = lvl * 12;
      return bonus > 0 ? `~${rate} swaps/h · +${bonus}% 5+ loop` : `~${rate} swaps/h while idle`;
    },
  },
  {
    id: 'deep_ripening',
    name: 'Deep Ripening',
    baseCost: 48,
    costMult: 3.55,
    maxLevel: 8,
    describe: (lvl) => {
      const maxR = (3 + Math.min(lvl, 4) * 0.5 + Math.max(0, lvl - 4) * 0.25).toFixed(1);
      const ratePct = Math.round((1 + lvl * 0.16) * 100);
      return `Max halo ${maxR} · ${ratePct}% ripen pace`;
    },
  },
  {
    id: 'pulse_tempo',
    name: 'Pulse Tempo',
    baseCost: 30,
    costMult: 3.15,
    maxLevel: 10,
    describe: (lvl) => {
      const interval = Math.max(1.2, BASE_PULSE_INTERVAL / (1 + lvl * 0.18)).toFixed(2);
      return `Idle pulse every ${interval}s`;
    },
  },
  {
    id: 'prism_seed',
    name: 'Prism Seed',
    baseCost: 68,
    costMult: 3.65,
    maxLevel: 8,
    describe: (lvl) => {
      const hours = (BASE_PRISM_INTERVAL_SEC / (1 + lvl * 0.35) / 3600).toFixed(1);
      const bonus = Math.round((0.45 + lvl * 0.16) * 100);
      return `Condenses ~${hours}h · +${bonus}% burst`;
    },
  },
  {
    id: 'grid_expansion',
    name: 'Grid Expansion',
    baseCost: 115,
    costMult: 4.1,
    maxLevel: 6,
    describe: (lvl) => {
      if (lvl === 0) return 'Expand hex board 37 → 44 tiles';
      const bonus = Math.round(lvl * 22);
      return `44-tile hex · +${bonus}% loop wave`;
    },
  },
];

export const PRESTIGE_UPGRADE_DEFS = [
  {
    id: 'p_flow',
    name: 'Harmonic Core',
    baseCost: 1,
    costMult: 2.35,
    maxLevel: 40,
    describe: (lvl) => `×${formatPower(Math.pow(2.25, lvl))} all Flow permanently`,
  },
  {
    id: 'p_gravity',
    name: 'Deep Gravity',
    baseCost: 2,
    costMult: 2.4,
    maxLevel: 10,
    describe: (lvl) => `+${lvl * 35}% idle gravity drift speed`,
  },
  {
    id: 'p_anchors',
    name: 'Seeded Anchors',
    baseCost: 2,
    costMult: 2.6,
    maxLevel: 8,
    describe: (lvl) => {
      if (lvl === 0) return 'Start new cycles with heavy anchors';
      const n = Math.min(4, Math.ceil(lvl / 2));
      const t = Math.min(5, 2 + Math.floor(lvl / 2));
      return `New cycles start w/ ${n} × T${t} anchors`;
    },
  },
  {
    id: 'p_shards',
    name: 'Shard Resonance',
    baseCost: 3,
    costMult: 2.8,
    maxLevel: 15,
    describe: (lvl) => `+${lvl * 25}% Shards earned per Cycle`,
  },
  {
    id: 'p_crown',
    name: 'Crown Radiance',
    baseCost: 3,
    costMult: 2.7,
    maxLevel: 10,
    describe: (lvl) => {
      if (lvl === 0) return '+1.5% Flow per peak Crown (unlocks × per Crown)';
      const per = (1.03 + lvl * 0.015).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
      return `Each peak Crown grants ×${per} Flow (up to 20)`;
    },
  },
  {
    id: 'p_loop',
    name: 'Echo Wave',
    baseCost: 4,
    costMult: 2.6,
    maxLevel: 10,
    describe: (lvl) => {
      const mult = Math.pow(1.6, lvl);
      return lvl === 0 ? 'Boost loop wave & 5+ loop extra tier' : `×${formatPower(mult)} loop wave · extra T+1`;
    },
  },
];

function formatPower(n) {
  if (!Number.isFinite(n)) return '∞';
  if (n >= 1e9) return n.toExponential(1);
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  if (n >= 100) return Math.round(n).toLocaleString('en-US');
  return n.toFixed(n >= 10 ? 1 : 2).replace(/\.00$/, '');
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function nextRand(state) {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * T1 → T10 capped tier unit flow.
 * T1..T9 step by 2.18× per tier; T10 (Crown) gets a 1.35× apex flourish.
 */
export function getTierUnitFlow(tier) {
  const k = clamp(Math.floor(finiteOr(tier, 1)), 1, MAX_TILE_TIER);
  if (k < MAX_TILE_TIER) {
    return Math.pow(2.18, k - 1);
  }
  return Math.pow(2.18, MAX_TILE_TIER - 1) * 1.35;
}

function buildTopologyCache(colHeights) {
  const cells = [];
  const idMap = new Map();
  for (let c = 0; c < colHeights.length; c++) {
    const h = colHeights[c];
    const midC = (colHeights.length - 1) / 2;
    for (let r = 0; r < h; r++) {
      const id = cells.length;
      const x = (c - midC) * 1.5;
      const y = (r - (h - 1) / 2) * SQRT3;
      cells.push({ id, r, c, x, y, nbs: [] });
      idMap.set(`${r},${c}`, id);
    }
  }
  for (const cell of cells) {
    const { r, c } = cell;
    const h = colHeights[c];
    if (r > 0) cell.nbs.push(idMap.get(`${r - 1},${c}`));
    if (r + 1 < h) cell.nbs.push(idMap.get(`${r + 1},${c}`));
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nc < 0 || nc >= colHeights.length) continue;
      const nh = colHeights[nc];
      const delta = nh - h;
      const nrs = delta === 1 ? [r, r + 1] : delta === -1 ? [r - 1, r] : [r];
      for (const nr of nrs) {
        if (nr >= 0 && nr < nh) cell.nbs.push(idMap.get(`${nr},${nc}`));
      }
    }
  }
  const edges = [];
  for (const cell of cells) {
    for (const nb of cell.nbs) {
      if (nb > cell.id) edges.push([cell.id, nb]);
    }
  }
  const N = cells.length;
  const distSq = new Float32Array(N * N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const dx = cells[i].x - cells[j].x;
      const dy = cells[i].y - cells[j].y;
      distSq[i * N + j] = dx * dx + dy * dy;
    }
  }
  return { cells, edges, distSq, N };
}

const TOPO_37 = buildTopologyCache(BASE_COL_HEIGHTS);
const TOPO_44 = buildTopologyCache(EXPANDED_COL_HEIGHTS);

function milestoneBounds(lv) {
  let prev = 1;
  for (const m of FIXED_MILESTONES) {
    if (lv < m) return { prev, next: m };
    prev = m;
  }
  const extra = Math.floor((lv - 1000) / 250) + 1;
  return { prev: 1000 + (extra - 1) * 250, next: 1000 + extra * 250 };
}

function milestonesReached(lv) {
  let count = 0;
  for (const m of FIXED_MILESTONES) {
    if (lv >= m) count++;
    else return count;
  }
  if (lv > 1000) count += Math.floor((lv - 1000) / 250);
  return count;
}

export class GameEngine {
  constructor(savedState = null) {
    this.reset();
    if (savedState && typeof savedState === 'object') {
      this._hydrate(savedState);
    }
  }

  reset() {
    this.rngState = 0x4c4f4f50; // "LOOP"
    this.nextTileId = 1;
    this.cycleCount = 1;
    this.shards = 0;
    this.totalShardsEarned = 0;
    this.lifetimeEarned = 0;
    this.lifetimeCrownsBanked = 0;
    this.prestigeUpgrades = {};
    for (const def of PRESTIGE_UPGRADE_DEFS) {
      this.prestigeUpgrades[def.id] = 0;
    }

    this._initRunState(false);
    return this;
  }

  _initRunState(isPrestige = false) {
    this.flow = 0;
    this.runEarned = 0;
    this.totalEarned = isPrestige ? this.lifetimeEarned : 0;
    this.resonance = isPrestige ? 1.18 : 1.05;
    this.activeActions = isPrestige ? this.activeActions : 0;
    this.loopsClosed = isPrestige ? this.loopsClosed : 0;
    this.prismsUsed = isPrestige ? this.prismsUsed : 0;
    this.crownsTriggered = isPrestige ? this.crownsTriggered : 0;
    this.peakCrownsThisCycle = 0;
    this.maxTierSeen = 1;
    this.bestChain = isPrestige ? this.bestChain : 0;
    this.elapsedSeconds = isPrestige ? this.elapsedSeconds : 0;
    this.pulseAccumulator = 0;
    this.prismProgress = 0.25;
    this.gravityAccum = 0;
    this.harmonicWeave = 0;

    this.shapeLevels = [1, 1, 1, 1];
    this.upgrades = {};
    for (const def of UPGRADE_DEFS) {
      this.upgrades[def.id] = 0;
    }

    this.colHeights = BASE_COL_HEIGHTS.slice();
    this.gridSize = this.colHeights.length;
    this.totalCells = 37;
    this.cols = this._buildStarterBoard(isPrestige);
    this._recomputeMaxTier();
  }

  _topo() {
    return this.totalCells === 44 ? TOPO_44 : TOPO_37;
  }

  // ---- Hex Topology Helpers ----

  inBounds(r, c) {
    return c >= 0 && c < this.colHeights.length && r >= 0 && r < this.colHeights[c];
  }

  getTile(r, c) {
    if (!this.inBounds(r, c)) return null;
    return this.cols[c][r];
  }

  setTile(r, c, tile) {
    if (!this.inBounds(r, c)) return;
    this.cols[c][r] = tile;
  }

  forEachCell(fn) {
    for (let c = 0; c < this.colHeights.length; c++) {
      const h = this.colHeights[c];
      for (let r = 0; r < h; r++) {
        fn(this.cols[c][r], r, c);
      }
    }
  }

  getNeighbors(r, c) {
    if (!this.inBounds(r, c)) return [];
    const out = [];
    const h = this.colHeights[c];
    if (r > 0) out.push({ r: r - 1, c });
    if (r + 1 < h) out.push({ r: r + 1, c });

    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nc < 0 || nc >= this.colHeights.length) continue;
      const nh = this.colHeights[nc];
      const delta = nh - h;
      const nrList = delta === 1 ? [r, r + 1] : delta === -1 ? [r - 1, r] : [r];
      for (const nr of nrList) {
        if (nr >= 0 && nr < nh) out.push({ r: nr, c: nc });
      }
    }
    return out;
  }

  isAdjacent(r1, c1, r2, c2) {
    const nbs = this.getNeighbors(r1, c1);
    for (const nb of nbs) {
      if (nb.r === r2 && nb.c === c2) return true;
    }
    return false;
  }

  getTotalCells() {
    return this.totalCells;
  }

  // ---- Serialization (supports version 2 -> 3 migration) ----

  _hydrate(s) {
    if (!s || (s.version !== 2 && s.version !== 3)) return;

    this.rngState = typeof s.rngState === 'number' ? s.rngState >>> 0 : this.rngState;
    this.nextTileId = typeof s.nextTileId === 'number' && s.nextTileId > 0 ? Math.floor(s.nextTileId) : 1;
    this.flow = Math.max(0, finiteOr(s.flow, 0));
    this.totalEarned = Math.max(this.flow, finiteOr(s.totalEarned, 0));
    this.runEarned = Math.max(this.flow, finiteOr(s.runEarned, this.totalEarned));
    this.lifetimeEarned = Math.max(this.totalEarned, finiteOr(s.lifetimeEarned, this.totalEarned));
    this.resonance = clamp(finiteOr(s.resonance, 1.0), RESONANCE_MIN, RESONANCE_MAX);
    this.activeActions = Math.max(0, Math.floor(finiteOr(s.activeActions, 0)));
    this.loopsClosed = Math.max(0, Math.floor(finiteOr(s.loopsClosed, 0)));
    this.prismsUsed = Math.max(0, Math.floor(finiteOr(s.prismsUsed, 0)));
    this.crownsTriggered = Math.max(0, Math.floor(finiteOr(s.crownsTriggered, 0)));
    this.bestChain = Math.max(0, Math.floor(finiteOr(s.bestChain, 0)));
    this.elapsedSeconds = Math.max(0, finiteOr(s.elapsedSeconds, 0));
    this.pulseAccumulator = Math.max(0, finiteOr(s.pulseAccumulator, 0));
    this.prismProgress = clamp(finiteOr(s.prismProgress, 0), 0, 1);
    this.gravityAccum = Math.max(0, finiteOr(s.gravityAccum, 0));
    this.harmonicWeave = Math.max(0, finiteOr(s.harmonicWeave, 0));

    this.cycleCount = Math.max(1, Math.floor(finiteOr(s.cycleCount, 1)));
    this.shards = Math.max(0, finiteOr(s.shards, 0));
    this.totalShardsEarned = Math.max(this.shards, finiteOr(s.totalShardsEarned, this.shards));
    this.lifetimeCrownsBanked = Math.max(0, Math.floor(finiteOr(s.lifetimeCrownsBanked, 0)));
    this.peakCrownsThisCycle = Math.max(0, Math.floor(finiteOr(s.peakCrownsThisCycle, 0)));

    this.shapeLevels = [1, 1, 1, 1];
    if (Array.isArray(s.shapeLevels) && s.shapeLevels.length === SHAPE_COUNT) {
      for (let i = 0; i < SHAPE_COUNT; i++) {
        this.shapeLevels[i] = Math.max(1, Math.floor(finiteOr(s.shapeLevels[i], 1)));
      }
    }

    this.upgrades = {};
    for (const def of UPGRADE_DEFS) {
      const raw = s.upgrades && typeof s.upgrades[def.id] === 'number' ? s.upgrades[def.id] : 0;
      this.upgrades[def.id] = clamp(Math.floor(raw), 0, def.maxLevel);
    }

    this.prestigeUpgrades = {};
    for (const def of PRESTIGE_UPGRADE_DEFS) {
      const raw = s.prestigeUpgrades && typeof s.prestigeUpgrades[def.id] === 'number' ? s.prestigeUpgrades[def.id] : 0;
      this.prestigeUpgrades[def.id] = clamp(Math.floor(raw), 0, def.maxLevel);
    }

    const expectedHeights = this.upgrades.grid_expansion >= 1 ? EXPANDED_COL_HEIGHTS : BASE_COL_HEIGHTS;
    this.colHeights = expectedHeights.slice();
    this.gridSize = this.colHeights.length;
    this.totalCells = this.colHeights.reduce((a, b) => a + b, 0);

    if (Array.isArray(s.cols) && s.cols.length === expectedHeights.length) {
      let valid = true;
      const maxR = this.getMaxRipeness();
      const restored = [];
      for (let c = 0; c < expectedHeights.length; c++) {
        if (!Array.isArray(s.cols[c]) || s.cols[c].length !== expectedHeights[c]) {
          valid = false;
          break;
        }
        const col = [];
        for (let r = 0; r < expectedHeights[c]; r++) {
          const t = s.cols[c][r];
          if (!t || typeof t !== 'object') {
            valid = false;
            break;
          }
          const id = typeof t.id === 'number' && t.id > 0 ? Math.floor(t.id) : this.nextTileId++;
          if (id >= this.nextTileId) this.nextTileId = id + 1;
          col.push({
            id,
            shape: clamp(Math.floor(finiteOr(t.shape, 0)), 0, SHAPE_COUNT - 1),
            tier: clamp(Math.floor(finiteOr(t.tier, 1)), 1, MAX_TILE_TIER),
            ripeness: clamp(finiteOr(t.ripeness, 0), 0, maxR),
            prism: Boolean(t.prism),
            pulsePhase: finiteOr(t.pulsePhase, nextRand(this) * Math.PI * 2),
          });
        }
        if (!valid) break;
        restored.push(col);
      }
      if (valid) {
        this.cols = restored;
      }
    }

    this._ensureValidMoves();
    this._recomputeMaxTier();
  }

  serialize() {
    return {
      version: 3,
      rngState: this.rngState,
      nextTileId: this.nextTileId,
      flow: this.flow,
      totalEarned: this.totalEarned,
      runEarned: this.runEarned,
      lifetimeEarned: this.lifetimeEarned,
      resonance: this.resonance,
      activeActions: this.activeActions,
      loopsClosed: this.loopsClosed,
      prismsUsed: this.prismsUsed,
      crownsTriggered: this.crownsTriggered,
      maxTierSeen: this.maxTierSeen,
      bestChain: this.bestChain,
      elapsedSeconds: this.elapsedSeconds,
      pulseAccumulator: this.pulseAccumulator,
      prismProgress: this.prismProgress,
      gravityAccum: this.gravityAccum,
      harmonicWeave: this.harmonicWeave,
      cycleCount: this.cycleCount,
      shards: this.shards,
      totalShardsEarned: this.totalShardsEarned,
      lifetimeCrownsBanked: this.lifetimeCrownsBanked,
      peakCrownsThisCycle: this.peakCrownsThisCycle,
      shapeLevels: this.shapeLevels.slice(),
      prestigeUpgrades: { ...this.prestigeUpgrades },
      colHeights: this.colHeights.slice(),
      upgrades: { ...this.upgrades },
      cols: this.cols.map((col) =>
        col.map((t) => ({
          id: t.id,
          shape: t.shape,
          tier: t.tier,
          ripeness: t.ripeness,
          prism: t.prism,
          pulsePhase: t.pulsePhase,
        }))
      ),
    };
  }

  _makeTile(shape, tier = 1, ripeness = 0, prism = false) {
    return {
      id: this.nextTileId++,
      shape: clamp(Math.floor(shape), 0, SHAPE_COUNT - 1),
      tier: clamp(Math.floor(tier), 1, MAX_TILE_TIER),
      ripeness: clamp(ripeness, 0, this.getMaxRipeness()),
      prism: Boolean(prism),
      pulsePhase: nextRand(this) * Math.PI * 2,
    };
  }

  _buildStarterBoard(isPrestige = false) {
    const colShapes = [
      [1, 1, 2, 3],
      [2, 1, 3, 3, 2],
      [3, 2, 0, 0, 1, 2],
      [3, 1, 1, 0, 1, 1, 3],
      [2, 2, 1, 3, 3, 0],
      [0, 2, 2, 3, 0],
      [0, 3, 1, 2],
    ];

    const cols = [];
    for (let c = 0; c < this.colHeights.length; c++) {
      const h = this.colHeights[c];
      const col = [];
      for (let r = 0; r < h; r++) {
        const shape = isPrestige ? Math.floor(nextRand(this) * SHAPE_COUNT) : colShapes[c][r];
        const isLoopTile = !isPrestige && ((c === 2 && (r === 2 || r === 3)) || (c === 3 && r === 3));
        const starterRipe = isLoopTile ? 2.35 + nextRand(this) * 0.45 : 1.05 + nextRand(this) * 1.45;
        const starterTier = !isPrestige && ((c === 2 && r === 2) || (c === 1 && r === 1)) ? 2 : 1;
        col.push(this._makeTile(shape, starterTier, starterRipe, false));
      }
      cols.push(col);
    }

    // Place a friendly Prism Wildcard near center
    cols[3][2].prism = true;
    cols[3][2].ripeness = 2.4;

    // Prestige perk: Seeded Anchors start new cycles with heavy matching-attracting tiles!
    const anchorLvl = this.prestigeUpgrades.p_anchors || 0;
    if (isPrestige && anchorLvl > 0) {
      const count = Math.min(4, Math.ceil(anchorLvl / 2));
      const tier = Math.min(5, 2 + Math.floor(anchorLvl / 2));
      const spots = [
        [2, 2],
        [2, 4],
        [4, 3],
        [1, 3],
      ];
      for (let i = 0; i < count && i < spots.length; i++) {
        const [r, c] = spots[i];
        if (cols[c] && cols[c][r]) {
          cols[c][r].tier = Math.max(cols[c][r].tier, tier);
          cols[c][r].shape = i % SHAPE_COUNT;
          cols[c][r].prism = false;
        }
      }
    }

    return cols;
  }

  _recomputeMaxTier() {
    let m = 1;
    let crowns = 0;
    this.forEachCell((t) => {
      if (t.tier > m) m = t.tier;
      if (t.tier >= MAX_TILE_TIER) crowns++;
    });
    this.maxTierSeen = m;
    this.peakCrownsThisCycle = Math.max(this.peakCrownsThisCycle || 0, crowns);
  }

  getCrownCount() {
    let count = 0;
    this.forEachCell((t) => {
      if (t.tier >= MAX_TILE_TIER) count++;
    });
    return count;
  }

  // ---- Computed Parameters & Multipliers ----

  getMaxRipeness() {
    const lvl = this.upgrades.deep_ripening || 0;
    return 3.0 + Math.min(lvl, 4) * 0.5 + Math.max(0, lvl - 4) * 0.25;
  }

  getRipeningRateMult() {
    return 1 + (this.upgrades.deep_ripening || 0) * 0.16;
  }

  getGravitySwapsPerHour() {
    const boardMult = 1 + (this.upgrades.gravity_pull || 0) * 0.25;
    const prestigeMult = 1 + (this.prestigeUpgrades.p_gravity || 0) * 0.35;
    return BASE_GRAVITY_SWAPS_PER_HR * boardMult * prestigeMult;
  }

  getPulseInterval() {
    return Math.max(1.2, BASE_PULSE_INTERVAL / (1 + (this.upgrades.pulse_tempo || 0) * 0.18));
  }

  getPulseTempoMult() {
    return 1 + (this.upgrades.pulse_tempo || 0) * 0.22;
  }

  getPrismIntervalSeconds() {
    return BASE_PRISM_INTERVAL_SEC / (1 + (this.upgrades.prism_seed || 0) * 0.35);
  }

  getPrismBonusPerTile() {
    return 0.45 + (this.upgrades.prism_seed || 0) * 0.16;
  }

  getMaxPrismsOnBoard() {
    return Math.min(6, 3 + Math.floor((this.upgrades.prism_seed || 0) / 2));
  }

  getLoopWaveMult() {
    const lvl = this.upgrades.grid_expansion || 0;
    const pLoop = this.prestigeUpgrades.p_loop || 0;
    return (1 + lvl * 0.22) * Math.pow(1.6, pLoop);
  }

  getSpawnTier() {
    const lvl = this.upgrades.spawn_tier || 0;
    const base = 1 + Math.floor(lvl / 2);
    if (lvl % 2 === 1 && nextRand(this) < 0.5) {
      return Math.min(MAX_TILE_TIER, base + 1);
    }
    return Math.min(MAX_TILE_TIER, base);
  }

  getPrismCount() {
    let count = 0;
    this.forEachCell((t) => {
      if (t.prism) count++;
    });
    return count;
  }

  // ---- Unlimited Shape Levels (AdCap-style Octillion growth!) ----

  getShapeLevelMult(shapeIdx) {
    const lv = Math.max(1, this.shapeLevels[shapeIdx] || 1);
    const ms = milestonesReached(lv);
    return (1 + (lv - 1) * 0.08) * Math.pow(2, ms);
  }

  _shapeLevelCost(shapeIdx, lv) {
    const base = SHAPE_LEVEL_BASE_COSTS[shapeIdx] || 18;
    return Math.max(1, Math.round(base * Math.pow(SHAPE_LEVEL_GROWTH, Math.max(0, lv - 1))));
  }

  _shapeBulkCost(shapeIdx, startLv, count) {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += this._shapeLevelCost(shapeIdx, startLv + i);
      if (!Number.isFinite(sum)) return Infinity;
    }
    return sum;
  }

  _shapeMaxAffordable(shapeIdx, startLv, budget) {
    let count = 0;
    let total = 0;
    while (count < 250) {
      const c = this._shapeLevelCost(shapeIdx, startLv + count);
      if (!Number.isFinite(c) || total + c > budget + 1e-9) break;
      total += c;
      count++;
    }
    return { count, cost: total };
  }

  getShapeLevels() {
    const out = [];
    for (let i = 0; i < SHAPE_COUNT; i++) {
      const lv = Math.max(1, this.shapeLevels[i] || 1);
      const bounds = milestoneBounds(lv);
      const cost1 = this._shapeLevelCost(i, lv);
      const cost10 = this._shapeBulkCost(i, lv, 10);
      const maxInfo = this._shapeMaxAffordable(i, lv, this.flow);
      out.push({
        shape: i,
        name: SHAPE_NAMES[i],
        level: lv,
        mult: this.getShapeLevelMult(i),
        prevMilestone: bounds.prev,
        nextMilestone: bounds.next,
        cost1,
        cost10,
        maxBuyCount: maxInfo.count,
        maxBuyCost: maxInfo.cost,
        canAfford1: this.flow + 1e-9 >= cost1,
        canAfford10: this.flow + 1e-9 >= cost10,
        canAffordMax: maxInfo.count > 0,
      });
    }
    return out;
  }

  buyShapeLevel(shapeIdx, mode = 1) {
    if (shapeIdx < 0 || shapeIdx >= SHAPE_COUNT) return { ok: false };
    const startLv = Math.max(1, this.shapeLevels[shapeIdx] || 1);
    let count = 1;
    let cost = 0;
    if (mode === 'max') {
      const info = this._shapeMaxAffordable(shapeIdx, startLv, this.flow);
      if (info.count <= 0) return { ok: false, reason: 'insufficient' };
      count = info.count;
      cost = info.cost;
    } else {
      count = Math.max(1, Math.floor(Number(mode) || 1));
      cost = this._shapeBulkCost(shapeIdx, startLv, count);
      if (this.flow + 1e-9 < cost) return { ok: false, reason: 'insufficient' };
    }
    const prevMs = milestonesReached(startLv);
    this.flow = Math.max(0, this.flow - cost);
    this.shapeLevels[shapeIdx] = startLv + count;
    const hitMilestone = milestonesReached(this.shapeLevels[shapeIdx]) > prevMs;
    return { ok: true, shape: shapeIdx, levelsGained: count, newLevel: this.shapeLevels[shapeIdx], cost, hitMilestone };
  }

  // ---- Flow Economy ----

  getShapeGlobalMult() {
    let sum = 0;
    for (let i = 0; i < SHAPE_COUNT; i++) {
      sum += this.getShapeLevelMult(i);
    }
    return sum / SHAPE_COUNT;
  }

  getTileFlow(tile) {
    if (!tile) return 0;
    const prismMult = tile.prism ? 1.35 : 1.0;
    return BASE_TILE_FLOW_PER_HR * getTierUnitFlow(tile.tier) * prismMult;
  }

  getRawBoardFlow() {
    let sum = this.harmonicWeave || 0;
    this.forEachCell((t) => {
      sum += this.getTileFlow(t);
    });
    return sum;
  }

  getCrownRadianceMult() {
    const crowns = Math.max(this.getCrownCount(), this.peakCrownsThisCycle || 0);
    if (crowns <= 0) return 1;
    const pCrown = this.prestigeUpgrades.p_crown || 0;
    if (pCrown === 0) return 1 + crowns * 0.015;
    const perCrown = 1.03 + pCrown * 0.015;
    return Math.pow(perCrown, Math.min(20, crowns));
  }

  getPrestigeGlobalMult() {
    const shardMult = 1 + this.shards * 0.25;
    const pFlowMult = Math.pow(2.25, this.prestigeUpgrades.p_flow || 0);
    const recordMult = 1 + Math.min(200, this.lifetimeCrownsBanked) * 0.10;
    return shardMult * pFlowMult * recordMult;
  }

  getBaseFlowPerHour() {
    const raw = this.getRawBoardFlow();
    const compressed = Math.pow(Math.max(1, raw), BOARD_POWER_EXPONENT);
    const shapeMult = this.getShapeGlobalMult();
    const pulseMult = this.getPulseTempoMult();
    const boardMult = 1 + (this.upgrades.grid_expansion || 0) * 0.08;
    const ripenMult = 1 + (this.upgrades.deep_ripening || 0) * 0.05;
    const crownMult = this.getCrownRadianceMult();
    const prestigeMult = this.getPrestigeGlobalMult();
    const val = BOARD_FLOW_SCALE * compressed * shapeMult * pulseMult * boardMult * ripenMult * crownMult * prestigeMult;
    return finiteOr(val, 0);
  }

  getFlowPerHour() {
    return this.getBaseFlowPerHour() * this.resonance;
  }

  getRipeRatio() {
    const maxR = this.getMaxRipeness();
    if (this.totalCells === 0 || maxR <= 0) return 0;
    let sum = 0;
    this.forEachCell((t) => {
      sum += clamp(t.ripeness / maxR, 0, 1);
    });
    return clamp(sum / this.totalCells, 0, 1);
  }

  getCohesionRatio() {
    const topo = this._topo();
    const flat = this._flattenTiles();
    let same = 0;
    for (const [a, b] of topo.edges) {
      const ta = flat[a];
      const tb = flat[b];
      if (ta.prism || tb.prism || ta.shape === tb.shape) same++;
    }
    return topo.edges.length > 0 ? same / topo.edges.length : 0;
  }

  getMetrics() {
    const baseFlowPerHour = this.getBaseFlowPerHour();
    const resonanceMult = this.resonance;
    const flowPerHour = baseFlowPerHour * resonanceMult;
    const ripeRatio = this.getRipeRatio();
    const prismRatio = clamp(this.getPrismCount() / Math.max(1, this.getMaxPrismsOnBoard()), 0, 1);
    const activeFuelRatio = clamp(0.78 * ripeRatio + 0.22 * prismRatio, 0, 1);
    let upgradesBought = 0;
    for (const def of UPGRADE_DEFS) upgradesBought += this.upgrades[def.id] || 0;
    for (const lv of this.shapeLevels) upgradesBought += Math.max(0, lv - 1);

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

  // ---- Board Upgrades ----

  getUpgrades() {
    return UPGRADE_DEFS.map((def) => {
      const level = this.upgrades[def.id] || 0;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? Infinity : Math.round(def.baseCost * Math.pow(def.costMult, level));
      return {
        id: def.id,
        name: def.name,
        level,
        maxLevel: def.maxLevel,
        cost,
        affordable: !maxed && this.flow >= cost,
        effectText: def.describe(level),
        nextEffectText: maxed ? 'Maxed' : def.describe(level + 1),
      };
    });
  }

  buyUpgrade(id) {
    const def = UPGRADE_DEFS.find((d) => d.id === id);
    if (!def) return { ok: false, reason: 'unknown' };
    const level = this.upgrades[id] || 0;
    if (level >= def.maxLevel) return { ok: false, reason: 'maxed' };
    const cost = Math.round(def.baseCost * Math.pow(def.costMult, level));
    if (this.flow + 1e-9 < cost) return { ok: false, reason: 'insufficient' };

    this.flow = Math.max(0, this.flow - cost);
    this.upgrades[id] = level + 1;

    let expanded = false;
    if (id === 'grid_expansion' && level === 0 && this.totalCells === 37) {
      this._expandBoard();
      expanded = true;
    }

    const updated = this.getUpgrades().find((u) => u.id === id);
    return { ok: true, upgrade: updated, cost, expanded };
  }

  _expandBoard() {
    this.colHeights = EXPANDED_COL_HEIGHTS.slice();
    for (let c = 0; c < this.colHeights.length; c++) {
      const r = this.colHeights[c] - 1;
      const shape = this._pickReplacementShape(r, c);
      this.cols[c].push(this._makeTile(shape, this.getSpawnTier(), 0.9 + nextRand(this) * 0.65, false));
    }
    this.totalCells = 44;
    this._ensureValidMoves();
    this._recomputeMaxTier();
  }

  // ---- Prestige / Cycles ----

  getClaimableShards() {
    if (this.runEarned < PRESTIGE_THRESHOLD) return 0;
    const shardMult = 1 + (this.prestigeUpgrades.p_shards || 0) * 0.25;
    return Math.floor(Math.pow(this.runEarned / PRESTIGE_THRESHOLD, 0.33) * shardMult);
  }

  getNextShardThreshold() {
    const claimable = this.getClaimableShards();
    const shardMult = 1 + (this.prestigeUpgrades.p_shards || 0) * 0.25;
    const targetRaw = (claimable + 1) / shardMult;
    return Math.ceil(PRESTIGE_THRESHOLD * Math.pow(Math.max(1e-6, targetRaw), 1 / 0.33));
  }

  getPrestigeInfo() {
    const claimable = this.getClaimableShards();
    const crownsOnBoard = this.getCrownCount();
    const peakCrowns = Math.max(crownsOnBoard, this.peakCrownsThisCycle || 0);
    const curMult = this.getPrestigeGlobalMult();
    const nextShardMult = 1 + (this.shards + claimable) * 0.25;
    const nextRecordMult = 1 + Math.min(200, this.lifetimeCrownsBanked + peakCrowns) * 0.10;
    const nextMult = nextShardMult * Math.pow(2.25, this.prestigeUpgrades.p_flow || 0) * nextRecordMult;
    return {
      cycleCount: this.cycleCount,
      shards: this.shards,
      claimable,
      nextShardAt: this.getNextShardThreshold(),
      runEarned: this.runEarned,
      lifetimeEarned: this.lifetimeEarned,
      currentMult: curMult,
      nextMult,
      crownsOnBoard,
      peakCrowns,
      lifetimeCrownsBanked: this.lifetimeCrownsBanked,
      threshold: PRESTIGE_THRESHOLD,
    };
  }

  getPrestigeUpgrades() {
    return PRESTIGE_UPGRADE_DEFS.map((def) => {
      const level = this.prestigeUpgrades[def.id] || 0;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? Infinity : Math.round(def.baseCost * Math.pow(def.costMult, level));
      return {
        id: def.id,
        name: def.name,
        level,
        maxLevel: def.maxLevel,
        cost,
        affordable: !maxed && this.shards >= cost,
        effectText: def.describe(level),
      };
    });
  }

  buyPrestigeUpgrade(id) {
    const def = PRESTIGE_UPGRADE_DEFS.find((d) => d.id === id);
    if (!def) return { ok: false };
    const level = this.prestigeUpgrades[id] || 0;
    if (level >= def.maxLevel) return { ok: false, reason: 'maxed' };
    const cost = Math.round(def.baseCost * Math.pow(def.costMult, level));
    if (this.shards < cost) return { ok: false, reason: 'insufficient' };
    this.shards -= cost;
    this.prestigeUpgrades[id] = level + 1;
    return { ok: true, id, level: this.prestigeUpgrades[id], cost };
  }

  performPrestige() {
    const claimable = this.getClaimableShards();
    if (claimable < 1) return { ok: false, reason: 'not_ready' };
    const crownsBanked = Math.max(this.getCrownCount(), this.peakCrownsThisCycle || 0);
    this.shards += claimable;
    this.totalShardsEarned += claimable;
    this.lifetimeCrownsBanked += crownsBanked;
    this.cycleCount += 1;
    this._initRunState(true);
    return { ok: true, shardsGained: claimable, crownsBanked, cycleCount: this.cycleCount };
  }

  // ---- Gravitational Idle Drift (tier^1.45 soft-range swaps!) ----

  _flattenTiles() {
    const flat = [];
    for (let c = 0; c < this.colHeights.length; c++) {
      for (let r = 0; r < this.colHeights[c]; r++) {
        flat.push(this.cols[c][r]);
      }
    }
    return flat;
  }

  _writeFlatTiles(flat) {
    let idx = 0;
    for (let c = 0; c < this.colHeights.length; c++) {
      for (let r = 0; r < this.colHeights[c]; r++) {
        this.cols[c][r] = flat[idx++];
      }
    }
  }

  _tileMass(t) {
    if (!t) return 1;
    return t.prism ? 3.5 : Math.pow(t.tier, 1.45);
  }

  _gravityPotential(topo, flat, posIdx, shape, ignoreA, ignoreB) {
    let pot = 0;
    const base = posIdx * topo.N;
    for (let j = 0; j < topo.N; j++) {
      if (j === ignoreA || j === ignoreB) continue;
      const tj = flat[j];
      if (tj.prism) continue;
      const m = Math.pow(tj.tier, 1.45);
      const invD = 1 / (topo.distSq[base + j] + 0.7);
      pot += tj.shape === shape ? m * invD : -m * 0.25 * invD;
    }
    return pot;
  }

  _runGravityDrift(seconds, maxSwapsCap = null) {
    if (seconds <= 0) return { swapsDone: 0, driftedTiles: [] };
    this.gravityAccum += (seconds / 3600) * this.getGravitySwapsPerHour();
    const available = Math.floor(this.gravityAccum);
    if (available <= 0) return { swapsDone: 0, driftedTiles: [] };

    const budget = maxSwapsCap != null ? Math.min(available, maxSwapsCap) : Math.min(available, 90);
    const topo = this._topo();
    const flat = this._flattenTiles();
    const beforePos = new Map();
    for (let i = 0; i < topo.N; i++) {
      beforePos.set(flat[i].id, { r: topo.cells[i].r, c: topo.cells[i].c });
    }

    let swapsDone = 0;
    let tries = 0;
    const maxTries = budget * 16;
    const rangeSq = 3.8 * 3.8;

    while (swapsDone < budget && tries < maxTries) {
      tries++;
      const a = Math.floor(nextRand(this) * topo.N);
      const b = Math.floor(nextRand(this) * topo.N);
      if (a === b) continue;
      const ta = flat[a];
      const tb = flat[b];
      if (ta.prism || tb.prism || ta.shape === tb.shape) continue;

      // Soft drift range: prefer nearby pulls (~65%), allow cross-board rescue (~35%)
      if (topo.distSq[a * topo.N + b] > rangeSq && nextRand(this) < 0.65) continue;

      const ma = this._tileMass(ta);
      const mb = this._tileMass(tb);
      const before =
        ma * this._gravityPotential(topo, flat, a, ta.shape, a, b) +
        mb * this._gravityPotential(topo, flat, b, tb.shape, a, b);
      const after =
        ma * this._gravityPotential(topo, flat, b, ta.shape, a, b) +
        mb * this._gravityPotential(topo, flat, a, tb.shape, a, b);

      if (after - before > 0.03) {
        flat[a] = tb;
        flat[b] = ta;
        swapsDone++;
      }
    }

    this.gravityAccum = Math.min(3.0, Math.max(0, this.gravityAccum - budget));

    if (swapsDone > 0) {
      this._writeFlatTiles(flat);
    }

    const driftedTiles = [];
    for (let i = 0; i < topo.N; i++) {
      const t = flat[i];
      const old = beforePos.get(t.id);
      const cur = topo.cells[i];
      if (old && (old.r !== cur.r || old.c !== cur.c)) {
        driftedTiles.push({ id: t.id, fromR: old.r, fromC: old.c, toR: cur.r, toC: cur.c });
      }
    }

    return { swapsDone, driftedTiles };
  }

  _pickReplacementShape(r, c) {
    const nbs = this.getNeighbors(r, c);
    const shapes = [];
    for (const nb of nbs) {
      const t = this.getTile(nb.r, nb.c);
      if (t && !t.prism) shapes.push(t.shape);
    }
    if (shapes.length > 0 && nextRand(this) < 0.22) {
      return shapes[Math.floor(nextRand(this) * shapes.length)];
    }
    return Math.floor(nextRand(this) * SHAPE_COUNT);
  }

  _ripenAll(seconds) {
    if (seconds <= 0) return;
    const maxR = this.getMaxRipeness();
    const rateMult = this.getRipeningRateMult();
    const baseTau = BASE_RIPEN_TAU_SEC / rateMult;

    const boosts = this.colHeights.map((h) => new Float32Array(h));
    this.forEachCell((_, r, c) => {
      let bonus = 0;
      for (const nb of this.getNeighbors(r, c)) {
        const nt = this.getTile(nb.r, nb.c);
        if (nt) bonus += Math.max(0, nt.tier - 1);
      }
      boosts[c][r] = 1 + Math.min(0.45, bonus * 0.025);
    });

    this.forEachCell((tile, r, c) => {
      const tau = baseTau / boosts[c][r];
      const factor = 1 - Math.exp(-seconds / tau);
      if (tile.ripeness < maxR) {
        tile.ripeness = clamp(tile.ripeness + (maxR - tile.ripeness) * factor, 0, maxR);
      }
    });
  }

  _condensePrisms(seconds) {
    if (seconds <= 0) return [];
    const condensed = [];
    const interval = this.getPrismIntervalSeconds();
    const maxPrisms = this.getMaxPrismsOnBoard();
    let currentPrisms = this.getPrismCount();

    if (currentPrisms >= maxPrisms) {
      this.prismProgress = Math.min(0.95, this.prismProgress + seconds / (interval * 2));
      return condensed;
    }

    this.prismProgress += seconds / interval;
    while (this.prismProgress >= 1.0 && currentPrisms < maxPrisms) {
      this.prismProgress -= 1.0;
      const candidates = [];
      this.forEachCell((t, r, c) => {
        if (!t.prism) candidates.push({ r, c, ripe: t.ripeness });
      });
      if (candidates.length === 0) break;
      candidates.sort((a, b) => b.ripe - a.ripe + (nextRand(this) - 0.5) * 0.8);
      const pick = candidates[Math.floor(nextRand(this) * Math.min(candidates.length, 6))];
      const tile = this.getTile(pick.r, pick.c);
      tile.prism = true;
      tile.ripeness = Math.max(tile.ripeness, 1.5);
      currentPrisms++;
      condensed.push({ r: pick.r, c: pick.c, id: tile.id });
    }
    if (currentPrisms >= maxPrisms) {
      this.prismProgress = Math.min(0.95, this.prismProgress);
    }
    return condensed;
  }

  _addEarned(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.flow += amount;
    this.runEarned += amount;
    this.totalEarned += amount;
    this.lifetimeEarned += amount;
  }

  tick(dtSeconds, allowGravitySwap = true) {
    const dt = Math.max(0, finiteOr(dtSeconds, 0));
    if (dt === 0) return { flowGained: 0, pulsed: false, condensed: [], driftedTiles: [] };

    const res0 = this.resonance;
    const decayFactor = Math.pow(0.5, dt / RESONANCE_HALF_LIFE_SEC);
    const res1 = RESONANCE_MIN + (res0 - RESONANCE_MIN) * decayFactor;
    const avgRes =
      dt < 1
        ? (res0 + res1) * 0.5
        : RESONANCE_MIN + (res0 - RESONANCE_MIN) * (RESONANCE_HALF_LIFE_SEC / (dt * Math.LN2)) * (1 - decayFactor);

    const flowGained = this.getBaseFlowPerHour() * avgRes * (dt / 3600);
    this.resonance = clamp(res1, RESONANCE_MIN, RESONANCE_MAX);
    this._addEarned(flowGained);
    this.elapsedSeconds += dt;

    this._ripenAll(dt);
    const condensed = this._condensePrisms(dt);
    const drift = allowGravitySwap ? this._runGravityDrift(dt, 1) : { driftedTiles: [] };

    const pulseInterval = this.getPulseInterval();
    this.pulseAccumulator += dt;
    let pulsed = false;
    if (this.pulseAccumulator >= pulseInterval) {
      this.pulseAccumulator %= pulseInterval;
      pulsed = true;
    }

    return { flowGained, pulsed, condensed, driftedTiles: drift.driftedTiles };
  }

  simulateOffline(seconds) {
    const sec = Math.max(0, finiteOr(seconds, 0));
    if (sec === 0) {
      return {
        seconds: 0,
        flowGained: 0,
        ripeBefore: this.getRipeRatio(),
        ripeAfter: this.getRipeRatio(),
        prismsCondensed: 0,
        condensedTiles: [],
        swapsDone: 0,
        driftedTiles: [],
        cohesionBefore: this.getCohesionRatio(),
        cohesionAfter: this.getCohesionRatio(),
        resonanceBefore: this.resonance,
        resonanceAfter: this.resonance,
      };
    }

    const ripeBefore = this.getRipeRatio();
    const resBefore = this.resonance;
    const cohesionBefore = this.getCohesionRatio();

    const decayFactor = Math.pow(0.5, sec / RESONANCE_HALF_LIFE_SEC);
    const resAfter = RESONANCE_MIN + (resBefore - RESONANCE_MIN) * decayFactor;
    const avgRes =
      RESONANCE_MIN +
      (resBefore - RESONANCE_MIN) * (RESONANCE_HALF_LIFE_SEC / (sec * Math.LN2)) * (1 - decayFactor);

    const flowGained = this.getBaseFlowPerHour() * avgRes * (sec / 3600);
    this._addEarned(flowGained);
    this.resonance = clamp(resAfter, RESONANCE_MIN, RESONANCE_MAX);
    this.elapsedSeconds += sec;

    this._ripenAll(sec);
    const condensedTiles = this._condensePrisms(sec);
    const drift = this._runGravityDrift(sec);

    return {
      seconds: sec,
      flowGained,
      ripeBefore,
      ripeAfter: this.getRipeRatio(),
      prismsCondensed: condensedTiles.length,
      condensedTiles,
      swapsDone: drift.swapsDone,
      driftedTiles: drift.driftedTiles,
      cohesionBefore,
      cohesionAfter: this.getCohesionRatio(),
      resonanceBefore: resBefore,
      resonanceAfter: this.resonance,
    };
  }

  // ---- Chain / Loop Validation (6-way Hex, 3+ tile loops!) ----

  getChainShape(chain) {
    for (const pt of chain) {
      const t = this.getTile(pt.r, pt.c);
      if (t && !t.prism) return t.shape;
    }
    return null;
  }

  canExtendChain(chain, r, c) {
    const target = this.getTile(r, c);
    if (!target) return { ok: false, action: 'reject' };
    if (!chain || chain.length === 0) return { ok: true, action: 'append' };

    const last = chain[chain.length - 1];
    if (last.r === r && last.c === c) return { ok: false, action: 'reject' };

    if (chain.length >= 2) {
      const prev = chain[chain.length - 2];
      if (prev.r === r && prev.c === c) return { ok: true, action: 'backtrack' };
    }

    if (!this.isAdjacent(last.r, last.c, r, c)) return { ok: false, action: 'reject' };

    const existingIdx = chain.findIndex((p) => p.r === r && p.c === c);
    if (existingIdx !== -1) {
      if (existingIdx <= chain.length - 3) {
        return { ok: true, action: 'loop', loopStartIndex: existingIdx };
      }
      return { ok: false, action: 'reject' };
    }

    const chainShape = this.getChainShape(chain);
    if (chainShape === null || target.prism || target.shape === chainShape) {
      return { ok: true, action: 'append' };
    }

    return { ok: false, action: 'reject' };
  }

  _harvestValueForTile(tile, ripenessTaken) {
    const tileShare = this.getBaseFlowPerHour() / Math.max(28, this.totalCells);
    const basePerTile = tileShare * (24 / 3600);

    const r = Math.max(0, ripenessTaken);
    const ripeMult = 0.2 + Math.pow(r, 2.2) * 1.4 + (r > 3.0 ? (r - 3.0) * 3.0 : 0);
    const tierSparkle = 1 + Math.min(1.4, Math.log2(tile.tier) * 0.16);

    return basePerTile * ripeMult * tierSparkle;
  }

  _applyElevation(tile, r, c, targetTier, elevatedTiles, removedSet, targetShape) {
    const oldTier = tile.tier;
    if (targetTier <= MAX_TILE_TIER) {
      tile.tier = Math.max(tile.tier, targetTier);
      if (tile.tier > oldTier) {
        elevatedTiles.push({ r, c, id: tile.id, oldTier, newTier: tile.tier, crown: tile.tier >= MAX_TILE_TIER });
      }
      return 0;
    }

    // Crown Overflow! Cap at T10, celebrate, overflow +1 onto another same-shape tile
    const overflowSteps = targetTier - MAX_TILE_TIER;
    tile.tier = MAX_TILE_TIER;
    this.crownsTriggered += 1;
    if (oldTier < MAX_TILE_TIER) {
      elevatedTiles.push({ r, c, id: tile.id, oldTier, newTier: MAX_TILE_TIER, crown: true });
    }

    let overflowed = false;
    this.forEachCell((other, or, oc) => {
      if (overflowed || other.id === tile.id || removedSet.has(`${or},${oc}`)) return;
      if (!other.prism && other.shape === targetShape && other.tier < MAX_TILE_TIER) {
        const prev = other.tier;
        other.tier = Math.min(MAX_TILE_TIER, other.tier + 1);
        elevatedTiles.push({ r: or, c: oc, id: other.id, oldTier: prev, newTier: other.tier, crown: other.tier >= MAX_TILE_TIER });
        overflowed = true;
      }
    });
    this.harmonicWeave += 1.6 * overflowSteps;
    return overflowSteps;
  }

  commitChain(chainCoords, loopClosedFlag = false) {
    if (!Array.isArray(chainCoords) || chainCoords.length < 2) {
      return { ok: false, reason: 'too_short' };
    }

    let loopStartIndex = -1;
    const effectiveChain = [];
    for (let i = 0; i < chainCoords.length; i++) {
      const pt = chainCoords[i];
      if (!pt || !this.getTile(pt.r, pt.c)) return { ok: false, reason: 'invalid_coord' };
      if (i === 0) {
        effectiveChain.push({ r: pt.r, c: pt.c });
        continue;
      }
      const res = this.canExtendChain(effectiveChain, pt.r, pt.c);
      if (res.action === 'append') effectiveChain.push({ r: pt.r, c: pt.c });
      else if (res.action === 'loop') {
        loopStartIndex = res.loopStartIndex;
        break;
      } else return { ok: false, reason: 'invalid_path' };
    }

    let isLoop = loopStartIndex !== -1;
    if (!isLoop && loopClosedFlag && effectiveChain.length >= 3) {
      const last = effectiveChain[effectiveChain.length - 1];
      for (let i = 0; i <= effectiveChain.length - 3; i++) {
        const cand = effectiveChain[i];
        if (this.isAdjacent(cand.r, cand.c, last.r, last.c)) {
          isLoop = true;
          loopStartIndex = i;
          break;
        }
      }
    }

    const rawBefore = this.getRawBoardFlow();
    const crownsBefore = this.getCrownCount();
    const len = effectiveChain.length;
    const chainTiles = effectiveChain.map((p) => this.getTile(p.r, p.c));
    let targetShape = this.getChainShape(effectiveChain);
    if (targetShape === null) {
      const counts = [0, 0, 0, 0];
      this.forEachCell((t) => {
        if (!t.prism) counts[t.shape]++;
      });
      targetShape = counts.indexOf(Math.max(...counts));
    }

    let maxTierInChain = 1;
    let prismsUsed = 0;
    let crownsInChain = 0;
    for (const t of chainTiles) {
      if (t.tier > maxTierInChain) maxTierInChain = t.tier;
      if (t.tier >= MAX_TILE_TIER) crownsInChain++;
      if (t.prism) prismsUsed++;
    }
    let maxTierCount = 0;
    for (const t of chainTiles) {
      if (t.tier === maxTierInChain) maxTierCount++;
    }

    const prismMult = 1 + prismsUsed * this.getPrismBonusPerTile();
    const harvestedTiles = [];
    const elevatedTiles = [];
    const removedSet = new Set();
    let rawHarvestSum = 0;
    let totalRipeHarvested = 0;
    let overflowCount = 0;

    if (isLoop) {
      const gravLoopBonus = len >= 5 ? 1 + (this.upgrades.gravity_pull || 0) * 0.12 : 1;
      const loopWaveMult = this.getLoopWaveMult() * gravLoopBonus;
      const lengthMult = 1 + Math.min(2.2, Math.max(0, len - 3) * 0.22);
      const loopBonusMult = 1.25 * loopWaveMult * lengthMult;

      this.forEachCell((tile, r, c) => {
        if (tile.shape === targetShape || tile.prism) {
          const taken = tile.ripeness;
          const val = this._harvestValueForTile(tile, taken) * loopBonusMult;
          rawHarvestSum += val;
          totalRipeHarvested += taken;
          tile.ripeness = 0;
          harvestedTiles.push({ r, c, id: tile.id, shape: tile.shape, prism: tile.prism, ripeness: taken, value: val });
        } else {
          let adjMatch = false;
          for (const nb of this.getNeighbors(r, c)) {
            const nt = this.getTile(nb.r, nb.c);
            if (nt && (nt.shape === targetShape || nt.prism)) { adjMatch = true; break; }
          }
          if (adjMatch && tile.ripeness > 0.1) {
            rawHarvestSum += this._harvestValueForTile(tile, tile.ripeness) * 0.18 * loopWaveMult;
          }
        }
      });

      const anchorPt = effectiveChain[effectiveChain.length - 1];
      let secondPt = effectiveChain[Math.max(0, loopStartIndex)];
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) secondPt = effectiveChain[Math.floor(len / 2)];
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) secondPt = effectiveChain[0];

      // Mark cleared non-kept tiles first so overflow targets won't be removed
      for (const pt of effectiveChain) {
        const keep =
          (pt.r === anchorPt.r && pt.c === anchorPt.c) ||
          (pt.r === secondPt.r && pt.c === secondPt.c);
        if (!keep) removedSet.add(`${pt.r},${pt.c}`);
      }

      const anchorTile = this.getTile(anchorPt.r, anchorPt.c);
      const boost = len >= 6 ? 2 : 1;
      anchorTile.prism = false;
      anchorTile.ripeness = 0.25;
      overflowCount += this._applyElevation(
        anchorTile, anchorPt.r, anchorPt.c, Math.max(anchorTile.tier + 1, maxTierInChain + boost),
        elevatedTiles, removedSet, targetShape
      );

      const secondTile = this.getTile(secondPt.r, secondPt.c);
      secondTile.prism = false;
      secondTile.ripeness = 0.15;
      overflowCount += this._applyElevation(
        secondTile, secondPt.r, secondPt.c, Math.max(secondTile.tier + 1, Math.min(maxTierInChain, secondTile.tier + 1)),
        elevatedTiles, removedSet, targetShape
      );

      // Prestige Echo Wave perk: 5+ loops elevate one extra tile of that shape!
      if (len >= 5 && (this.prestigeUpgrades.p_loop || 0) > 0) {
        let extra = false;
        this.forEachCell((other, or, oc) => {
          if (extra || removedSet.has(`${or},${oc}`) || other.prism || other.shape !== targetShape || other.tier >= MAX_TILE_TIER) return;
          if (other.id === anchorTile.id || other.id === secondTile.id) return;
          const prev = other.tier;
          other.tier = Math.min(MAX_TILE_TIER, other.tier + 1);
          elevatedTiles.push({ r: or, c: oc, id: other.id, oldTier: prev, newTier: other.tier, crown: other.tier >= MAX_TILE_TIER });
          extra = true;
        });
      }

      const resBoost = 0.16 + Math.min(0.18, len * 0.025) + prismsUsed * 0.07;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
      this.loopsClosed++;
    } else {
      const comboMult = 1 + Math.min(1.8, (len - 2) * 0.14);
      const anchorPt = effectiveChain[len - 1];

      for (let i = 0; i < len; i++) {
        const pt = effectiveChain[i];
        const tile = this.getTile(pt.r, pt.c);
        const taken = tile.ripeness;
        const val = this._harvestValueForTile(tile, taken) * comboMult;
        rawHarvestSum += val;
        totalRipeHarvested += taken;
        harvestedTiles.push({ r: pt.r, c: pt.c, id: tile.id, shape: tile.shape, prism: tile.prism, ripeness: taken, value: val });
        if (i < len - 1) removedSet.add(`${pt.r},${pt.c}`);
      }

      const anchorTile = this.getTile(anchorPt.r, anchorPt.c);
      const canAdvance = maxTierCount >= 2 || len >= 4;
      const boost = len >= 7 ? 2 : 1;
      const targetTier = Math.max(
        anchorTile.tier,
        canAdvance ? maxTierInChain + boost : maxTierInChain
      );
      anchorTile.prism = false;
      anchorTile.ripeness = 0.1;
      overflowCount += this._applyElevation(
        anchorTile, anchorPt.r, anchorPt.c, targetTier,
        elevatedTiles, removedSet, targetShape
      );

      const resBoost = 0.045 + Math.min(0.12, len * 0.012) + prismsUsed * 0.05;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
    }

    if (crownsInChain >= 2) {
      overflowCount += 1;
      this.harmonicWeave += 1.6;
    }

    const crownBonusMult = overflowCount > 0 ? 1 + Math.min(2, overflowCount) * 0.30 : 1;
    this.peakCrownsThisCycle = Math.max(this.peakCrownsThisCycle || 0, crownsBefore, this.getCrownCount());
    const flowGained = Math.max(0.5, rawHarvestSum * prismMult * crownBonusMult * this.resonance);
    this._addEarned(flowGained);
    this.activeActions++;
    this.prismsUsed += prismsUsed;
    if (len > this.bestChain) this.bestChain = len;

    this.prismProgress = Math.min(
      0.99,
      this.prismProgress + (isLoop ? 0.06 : 0.012) * (1 + (this.upgrades.prism_seed || 0) * 0.12)
    );

    const removedTiles = [];
    for (const key of removedSet) {
      const [rStr, cStr] = key.split(',');
      const r = Number(rStr);
      const c = Number(cStr);
      removedTiles.push({ r, c, id: this.getTile(r, c).id });
    }
    const drops = this._applyGravityAndRefill(removedSet);

    const rawAfter = this.getRawBoardFlow();
    if (rawAfter < rawBefore) {
      this.harmonicWeave += rawBefore - rawAfter;
    }

    this._ensureValidMoves();
    this._recomputeMaxTier();

    return {
      ok: true,
      isLoop,
      shape: targetShape,
      flowGained,
      harvestedTiles,
      elevatedTiles,
      removedTiles,
      drops,
      prismsUsed,
      crownOverflow: overflowCount > 0,
      totalRipeHarvested,
      resonanceAfter: this.resonance,
      chainLength: len,
      anchor: effectiveChain[len - 1],
    };
  }

  _applyGravityAndRefill(removedSet) {
    const drops = [];
    for (let c = 0; c < this.colHeights.length; c++) {
      const h = this.colHeights[c];
      const surviving = [];
      for (let r = h - 1; r >= 0; r--) {
        if (!removedSet.has(`${r},${c}`)) {
          surviving.push({ tile: this.cols[c][r], fromRow: r });
        }
      }
      const missingCount = h - surviving.length;
      for (let i = 0; i < surviving.length; i++) {
        const destRow = h - 1 - i;
        const { tile, fromRow } = surviving[i];
        this.cols[c][destRow] = tile;
        if (fromRow !== destRow) {
          drops.push({ id: tile.id, fromRow, toRow: destRow, col: c, isNew: false });
        }
      }
      for (let i = 0; i < missingCount; i++) {
        const destRow = missingCount - 1 - i;
        const shape = this._pickReplacementShape(destRow, c);
        const tile = this._makeTile(shape, this.getSpawnTier(), 0.04 + nextRand(this) * 0.08, false);
        this.cols[c][destRow] = tile;
        drops.push({ id: tile.id, fromRow: -1 - i, toRow: destRow, col: c, isNew: true });
      }
    }
    return drops;
  }

  _ensureValidMoves() {
    if (this.findValidChain(2)) return false;
    const c = Math.floor(nextRand(this) * this.colHeights.length);
    const r = Math.floor(nextRand(this) * this.colHeights[c]);
    const nbs = this.getNeighbors(r, c);
    if (nbs.length > 0) {
      const nb = nbs[0];
      this.cols[c][r].shape = this.cols[nb.c][nb.r].shape;
    }
    return true;
  }

  // ---- Chain / Loop Discovery Helpers ----

  findLoopOpportunity() {
    const match = (t, sh) => t.prism || sh === null || t.shape === sh;
    let found = null;
    this.forEachCell((ta, ra, ca) => {
      if (found) return;
      const nbsA = this.getNeighbors(ra, ca);
      for (const b of nbsA) {
        if (b.c < ca || (b.c === ca && b.r <= ra)) continue;
        const tb = this.getTile(b.r, b.c);
        if (!ta.prism && !tb.prism && ta.shape !== tb.shape) continue;
        const sh = !ta.prism ? ta.shape : !tb.prism ? tb.shape : null;
        for (const c of this.getNeighbors(b.r, b.c)) {
          if (c.c < b.c || (c.c === b.c && c.r <= b.r)) continue;
          if (!this.isAdjacent(ra, ca, c.r, c.c)) continue;
          const tc = this.getTile(c.r, c.c);
          if (!match(tc, sh)) continue;
          const finalShape = sh !== null ? sh : tc.prism ? 0 : tc.shape;
          const ripeSum = ta.ripeness + tb.ripeness + tc.ripeness;
          const prisms = (ta.prism ? 1 : 0) + (tb.prism ? 1 : 0) + (tc.prism ? 1 : 0);
          found = { coords: [{ r: ra, c: ca }, b, c], isLoop: true, shape: finalShape, ripeSum, prisms };
          return;
        }
      }
    });
    return found;
  }

  findValidChain(minLen = 2, maxLen = 8) {
    let best = null;
    let bestScore = -1;

    this.forEachCell((startTile, r, c) => {
      const chain = [{ r, c }];
      let curR = r;
      let curC = c;
      const visited = new Set([`${r},${c}`]);
      let shape = startTile.prism ? null : startTile.shape;
      let score = startTile.ripeness + (startTile.prism ? 2.5 : 0);

      while (chain.length < maxLen) {
        const nextCandidates = [];
        for (const nb of this.getNeighbors(curR, curC)) {
          const key = `${nb.r},${nb.c}`;
          if (visited.has(key)) continue;
          const nt = this.getTile(nb.r, nb.c);
          if (shape === null || nt.prism || nt.shape === shape) {
            const candScore = nt.ripeness + (nt.prism ? 2.5 : 0) + nextRand(this) * 0.25;
            nextCandidates.push({ r: nb.r, c: nb.c, tile: nt, candScore });
          }
        }
        if (nextCandidates.length === 0) break;
        nextCandidates.sort((a, b) => b.candScore - a.candScore);
        const pick = nextCandidates[0];
        if (shape === null && !pick.tile.prism) shape = pick.tile.shape;
        chain.push({ r: pick.r, c: pick.c });
        visited.add(`${pick.r},${pick.c}`);
        score += pick.tile.ripeness + 0.6 + (pick.tile.prism ? 2.2 : 0);
        curR = pick.r;
        curC = pick.c;
      }

      if (chain.length >= minLen && score > bestScore) {
        bestScore = score;
        best = { coords: chain, isLoop: false, shape: shape === null ? 0 : shape, score };
      }
    });
    return best;
  }

  simulateActiveSeconds(seconds) {
    const totalSec = Math.max(0, finiteOr(seconds, 0));
    let remaining = totalSec;
    let actions = 0;
    let loops = 0;
    let flowFromActions = 0;
    let flowFromTicks = 0;

    while (remaining > 0) {
      const pace = 1.3 + nextRand(this) * 0.6;
      const step = Math.min(remaining, pace);
      const tRes = this.tick(step, false);
      flowFromTicks += tRes.flowGained;
      remaining -= step;

      if (remaining < 0.05 && totalSec >= 1.2 && actions > 0) break;

      const loopOpp = this.findLoopOpportunity();
      if (loopOpp && nextRand(this) < 0.55) {
        const res = this.commitChain(loopOpp.coords, true);
        if (res.ok) {
          actions++;
          loops++;
          flowFromActions += res.flowGained;
          continue;
        }
      }

      const chain = this.findValidChain(2, 7);
      if (chain) {
        const res = this.commitChain(chain.coords, false);
        if (res.ok) {
          actions++;
          flowFromActions += res.flowGained;
        }
      }
    }

    return {
      seconds: totalSec,
      actions,
      loops,
      flowFromActions,
      flowFromTicks,
      totalFlowGained: flowFromActions + flowFromTicks,
    };
  }
}
