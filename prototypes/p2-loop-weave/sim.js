// Pure ES module simulation engine for Prototype 2: Loop Weave (Hex Board)
// ZERO DOM dependencies — runs identically in Node.js and modern browsers.

export const SHAPE_COUNT = 4;
export const SHAPE_NAMES = ['Circle', 'Square', 'Diamond', 'Triangle'];
export const RESONANCE_MIN = 1.0;
export const RESONANCE_MAX = 2.5;
export const RESONANCE_HALF_LIFE_SEC = 6 * 3600; // ~6 hours

export const BASE_COL_HEIGHTS = [4, 5, 6, 7, 6, 5, 4];     // 37-tile flat-top hex flower
export const EXPANDED_COL_HEIGHTS = [5, 6, 7, 8, 7, 6, 5]; // 44-tile flat-top hex flower

const BASE_PULSE_INTERVAL = 4.2; // seconds between visual idle pulses at level 0
const BASE_RIPEN_TAU_SEC = 7.4 * 3600; // smooth multi-hour ripening curve (rich at 4h, richer at 8–12h)
const BASE_PRISM_INTERVAL_SEC = 2.6 * 3600; // ~1 prism every 2.6h base
const BASE_TILE_FLOW_PER_HR = 1.25; // raw base flow/hr for a T1 tile
const BOARD_POWER_EXPONENT = 0.068; // gentle harmonic compression so high tiers feel great without blowing up
const BOARD_FLOW_SCALE = 28.0; // maps compressed board power into cozy Flow/hr numbers

const UPGRADE_DEFS = [
  {
    id: 'spawn_tier',
    name: 'Spawn Tier',
    baseCost: 34,
    costMult: 3.45,
    maxLevel: 10,
    describe: (lvl) => {
      const base = 1 + Math.floor(lvl / 2);
      const bonusPct = (lvl % 2) * 50;
      return bonusPct > 0
        ? `New tiles enter at Tier ${base} (${bonusPct}% Tier ${base + 1})`
        : `New tiles enter at Tier ${base}`;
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
    baseCost: 28,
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
    baseCost: 110,
    costMult: 4.1,
    maxLevel: 6,
    describe: (lvl) => {
      if (lvl === 0) return 'Expand hex board 37 → 44 tiles';
      const bonus = Math.round(lvl * 22);
      return `44-tile hex · +${bonus}% loop wave`;
    },
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

// Deterministic seeded PRNG (Mulberry32)
function nextRand(state) {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Exact 2.4x step per tier for Tiers 1..9 (strictly > 2x summing two of Tier k).
 * Beyond Tier 9, applies a smooth strictly-increasing harmonic taper so extreme
 * 7-day / 30-day play never explodes to Infinity while keeping every merge strictly upward.
 */
export function getTierUnitFlow(tier) {
  const k = Math.max(1, Math.floor(finiteOr(tier, 1)));
  if (k <= 9) {
    return Math.pow(2.4, k - 1);
  }
  const anchor = Math.pow(2.4, 8);
  const extra = k - 9;
  return anchor * (1 + 0.14 * Math.log1p(extra) + 0.015 * Math.min(extra, 40));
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
    this.flow = 0;
    this.totalEarned = 0;
    this.resonance = 1.05;
    this.activeActions = 0;
    this.loopsClosed = 0;
    this.prismsUsed = 0;
    this.maxTierSeen = 1;
    this.bestChain = 0;
    this.elapsedSeconds = 0;
    this.pulseAccumulator = 0;
    this.prismProgress = 0.25;
    this.harmonicWeave = 0;

    this.upgrades = {};
    for (const def of UPGRADE_DEFS) {
      this.upgrades[def.id] = 0;
    }

    this.colHeights = BASE_COL_HEIGHTS.slice();
    this.gridSize = this.colHeights.length; // 7 columns
    this.totalCells = this.colHeights.reduce((a, b) => a + b, 0);
    this.cols = this._buildStarterBoard();
    this._recomputeMaxTier();
    return this;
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

  // ---- Serialization ----

  _hydrate(s) {
    // Reject legacy square saves (version < 2) cleanly so returning users get the hex board
    if (!s || s.version !== 2) return;

    this.rngState = typeof s.rngState === 'number' ? s.rngState >>> 0 : this.rngState;
    this.nextTileId = typeof s.nextTileId === 'number' && s.nextTileId > 0 ? Math.floor(s.nextTileId) : 1;
    this.flow = Math.max(0, finiteOr(s.flow, 0));
    this.totalEarned = Math.max(this.flow, finiteOr(s.totalEarned, 0));
    this.resonance = clamp(finiteOr(s.resonance, 1.0), RESONANCE_MIN, RESONANCE_MAX);
    this.activeActions = Math.max(0, Math.floor(finiteOr(s.activeActions, 0)));
    this.loopsClosed = Math.max(0, Math.floor(finiteOr(s.loopsClosed, 0)));
    this.prismsUsed = Math.max(0, Math.floor(finiteOr(s.prismsUsed, 0)));
    this.bestChain = Math.max(0, Math.floor(finiteOr(s.bestChain, 0)));
    this.elapsedSeconds = Math.max(0, finiteOr(s.elapsedSeconds, 0));
    this.pulseAccumulator = Math.max(0, finiteOr(s.pulseAccumulator, 0));
    this.prismProgress = clamp(finiteOr(s.prismProgress, 0), 0, 1);
    this.harmonicWeave = Math.max(0, finiteOr(s.harmonicWeave, 0));

    this.upgrades = {};
    for (const def of UPGRADE_DEFS) {
      const raw = s.upgrades && typeof s.upgrades[def.id] === 'number' ? s.upgrades[def.id] : 0;
      this.upgrades[def.id] = clamp(Math.floor(raw), 0, def.maxLevel);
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
            tier: Math.max(1, Math.floor(finiteOr(t.tier, 1))),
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
      version: 2,
      rngState: this.rngState,
      nextTileId: this.nextTileId,
      flow: this.flow,
      totalEarned: this.totalEarned,
      resonance: this.resonance,
      activeActions: this.activeActions,
      loopsClosed: this.loopsClosed,
      prismsUsed: this.prismsUsed,
      maxTierSeen: this.maxTierSeen,
      bestChain: this.bestChain,
      elapsedSeconds: this.elapsedSeconds,
      pulseAccumulator: this.pulseAccumulator,
      prismProgress: this.prismProgress,
      harmonicWeave: this.harmonicWeave,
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
      tier: Math.max(1, Math.floor(tier)),
      ripeness: clamp(ripeness, 0, this.getMaxRipeness()),
      prism: Boolean(prism),
      pulsePhase: nextRand(this) * Math.PI * 2,
    };
  }

  _buildStarterBoard() {
    // Column-major curated 37-tile layout ([4, 5, 6, 7, 6, 5, 4])
    // Central 3-tile Sage Circle triangle: (2,2), (3,2), (3,3)
    // Starter Prism Wildcard: (2,3) adjacent to the triangle and upper/right clusters!
    const colShapes = [
      [1, 1, 2, 3],          // col 0 (4)
      [2, 1, 3, 3, 2],       // col 1 (5)
      [3, 2, 0, 0, 1, 2],    // col 2 (6) -> (2,2)=0, (3,2)=0
      [3, 1, 1, 0, 1, 1, 3], // col 3 (7) -> (2,3)=Prism, (3,3)=0
      [2, 2, 1, 3, 3, 0],    // col 4 (6)
      [0, 2, 2, 3, 0],       // col 5 (5)
      [0, 3, 1, 2],          // col 6 (4)
    ];

    const cols = [];
    for (let c = 0; c < this.colHeights.length; c++) {
      const h = this.colHeights[c];
      const col = [];
      for (let r = 0; r < h; r++) {
        const shape = colShapes[c][r];
        const isLoopTile = (c === 2 && (r === 2 || r === 3)) || (c === 3 && r === 3);
        const starterRipe = isLoopTile ? 2.35 + nextRand(this) * 0.45 : 1.05 + nextRand(this) * 1.45;
        const starterTier = (c === 2 && r === 2) || (c === 1 && r === 1) ? 2 : 1;
        col.push(this._makeTile(shape, starterTier, starterRipe, false));
      }
      cols.push(col);
    }
    cols[3][2].prism = true;
    cols[3][2].ripeness = 2.4;
    return cols;
  }

  _recomputeMaxTier() {
    let m = this.maxTierSeen || 1;
    this.forEachCell((t) => {
      if (t.tier > m) m = t.tier;
    });
    this.maxTierSeen = m;
  }

  // ---- Computed Parameters ----

  getMaxRipeness() {
    const lvl = this.upgrades.deep_ripening || 0;
    return 3.0 + Math.min(lvl, 4) * 0.5 + Math.max(0, lvl - 4) * 0.25;
  }

  getRipeningRateMult() {
    return 1 + (this.upgrades.deep_ripening || 0) * 0.16;
  }

  getPulseInterval() {
    return Math.max(1.2, BASE_PULSE_INTERVAL / (1 + (this.upgrades.pulse_tempo || 0) * 0.18));
  }

  getPulseTempoMult() {
    return 1 + (this.upgrades.pulse_tempo || 0) * 0.16;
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
    return 1 + lvl * 0.22;
  }

  getSpawnTier() {
    const lvl = this.upgrades.spawn_tier || 0;
    const base = 1 + Math.floor(lvl / 2);
    if (lvl % 2 === 1 && nextRand(this) < 0.5) {
      return base + 1;
    }
    return base;
  }

  getPrismCount() {
    let count = 0;
    this.forEachCell((t) => {
      if (t.prism) count++;
    });
    return count;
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

  getBaseFlowPerHour() {
    const raw = this.getRawBoardFlow();
    const compressed = Math.pow(Math.max(1, raw), BOARD_POWER_EXPONENT);
    const pulseMult = this.getPulseTempoMult();
    const boardMult = 1 + (this.upgrades.grid_expansion || 0) * 0.08;
    const rippleMult = 1 + (this.upgrades.deep_ripening || 0) * 0.05;
    const value = BOARD_FLOW_SCALE * compressed * pulseMult * boardMult * rippleMult;
    return finiteOr(value, 0);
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

  getAverageRipeness() {
    if (this.totalCells === 0) return 0;
    let sum = 0;
    this.forEachCell((t) => {
      sum += t.ripeness;
    });
    return sum / this.totalCells;
  }

  getMetrics() {
    const baseFlowPerHour = this.getBaseFlowPerHour();
    const resonanceMult = this.resonance;
    const flowPerHour = baseFlowPerHour * resonanceMult;
    const ripeRatio = this.getRipeRatio();
    const prismRatio = clamp(this.getPrismCount() / Math.max(1, this.getMaxPrismsOnBoard()), 0, 1);
    const activeFuelRatio = clamp(0.78 * ripeRatio + 0.22 * prismRatio, 0, 1);
    let upgradesBought = 0;
    for (const def of UPGRADE_DEFS) {
      upgradesBought += this.upgrades[def.id] || 0;
    }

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

  // ---- Upgrades ----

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
    // Grow [4,5,6,7,6,5,4] (37) -> [5,6,7,8,7,6,5] (44) by appending 1 ripe tile per column
    this.colHeights = EXPANDED_COL_HEIGHTS.slice();
    for (let c = 0; c < this.colHeights.length; c++) {
      const r = this.colHeights[c] - 1;
      const shape = this._pickReplacementShape(r, c);
      this.cols[c].push(this._makeTile(shape, this.getSpawnTier(), 0.9 + nextRand(this) * 0.65, false));
    }
    this.totalCells = this.colHeights.reduce((a, b) => a + b, 0);
    this._ensureValidMoves();
    this._recomputeMaxTier();
  }

  _pickReplacementShape(r, c) {
    const nbs = this.getNeighbors(r, c);
    const shapes = [];
    for (const nb of nbs) {
      const t = this.getTile(nb.r, nb.c);
      if (t && !t.prism) shapes.push(t.shape);
    }
    // Gentle 22% neighbor bias keeps hex boards lush with zero dead-ends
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

  tick(dtSeconds) {
    const dt = Math.max(0, finiteOr(dtSeconds, 0));
    if (dt === 0) return { flowGained: 0, pulsed: false, condensed: [] };

    const res0 = this.resonance;
    const decayFactor = Math.pow(0.5, dt / RESONANCE_HALF_LIFE_SEC);
    const res1 = RESONANCE_MIN + (res0 - RESONANCE_MIN) * decayFactor;
    const avgRes =
      dt < 1
        ? (res0 + res1) * 0.5
        : RESONANCE_MIN + (res0 - RESONANCE_MIN) * (RESONANCE_HALF_LIFE_SEC / (dt * Math.LN2)) * (1 - decayFactor);

    const flowGained = this.getBaseFlowPerHour() * avgRes * (dt / 3600);
    this.resonance = clamp(res1, RESONANCE_MIN, RESONANCE_MAX);
    this.flow += flowGained;
    this.totalEarned += flowGained;
    this.elapsedSeconds += dt;

    this._ripenAll(dt);
    const condensed = this._condensePrisms(dt);

    const pulseInterval = this.getPulseInterval();
    this.pulseAccumulator += dt;
    let pulsed = false;
    if (this.pulseAccumulator >= pulseInterval) {
      this.pulseAccumulator %= pulseInterval;
      pulsed = true;
    }

    return { flowGained, pulsed, condensed };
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
        resonanceBefore: this.resonance,
        resonanceAfter: this.resonance,
      };
    }

    const ripeBefore = this.getRipeRatio();
    const resBefore = this.resonance;

    const decayFactor = Math.pow(0.5, sec / RESONANCE_HALF_LIFE_SEC);
    const resAfter = RESONANCE_MIN + (resBefore - RESONANCE_MIN) * decayFactor;
    const avgRes =
      RESONANCE_MIN +
      (resBefore - RESONANCE_MIN) * (RESONANCE_HALF_LIFE_SEC / (sec * Math.LN2)) * (1 - decayFactor);

    const flowGained = this.getBaseFlowPerHour() * avgRes * (sec / 3600);
    this.flow += flowGained;
    this.totalEarned += flowGained;
    this.resonance = clamp(resAfter, RESONANCE_MIN, RESONANCE_MAX);
    this.elapsedSeconds += sec;

    this._ripenAll(sec);
    const condensedTiles = this._condensePrisms(sec);

    return {
      seconds: sec,
      flowGained,
      ripeBefore,
      ripeAfter: this.getRipeRatio(),
      prismsCondensed: condensedTiles.length,
      condensedTiles,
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

    if (!chain || chain.length === 0) {
      return { ok: true, action: 'append' };
    }

    const last = chain[chain.length - 1];
    if (last.r === r && last.c === c) {
      return { ok: false, action: 'reject' };
    }

    // Backtrack cleanly onto previous tile
    if (chain.length >= 2) {
      const prev = chain[chain.length - 2];
      if (prev.r === r && prev.c === c) {
        return { ok: true, action: 'backtrack' };
      }
    }

    // 6-way hex adjacency
    if (!this.isAdjacent(last.r, last.c, r, c)) {
      return { ok: false, action: 'reject' };
    }

    // Close a Loop (3+ tile triangle, diamond, ring, or larger cycle!)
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
    const baseBurstSeconds = 2.6;
    const basePerTile = tileShare * (baseBurstSeconds / 3600) * 14;

    const r = Math.max(0, ripenessTaken);
    const ripeMult = 1 + Math.pow(r, 1.42) * 6.4 + (r > 3.0 ? (r - 3.0) * 4.4 : 0);
    const tierSparkle = 1 + Math.min(1.6, Math.log2(tile.tier) * 0.18);

    return basePerTile * ripeMult * tierSparkle;
  }

  /**
   * Commit a chain of coordinates [{r, c}, ...].
   * On a hex grid, loops can be closed with 3+ mutually adjacent tiles (triangle, diamond, ring, ...).
   */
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
      if (res.action === 'append') {
        effectiveChain.push({ r: pt.r, c: pt.c });
      } else if (res.action === 'loop') {
        loopStartIndex = res.loopStartIndex;
        break;
      } else {
        return { ok: false, reason: 'invalid_path' };
      }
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
    for (const t of chainTiles) {
      if (t.tier > maxTierInChain) maxTierInChain = t.tier;
      if (t.prism) prismsUsed++;
    }

    const prismMult = 1 + prismsUsed * this.getPrismBonusPerTile();
    const harvestedTiles = [];
    const elevatedTiles = [];
    const removedSet = new Set();
    let rawHarvestSum = 0;
    let totalRipeHarvested = 0;

    if (isLoop) {
      // ---- LOOP WAVE ----
      const loopWaveMult = this.getLoopWaveMult();
      const lengthMult = 1 + Math.min(1.6, Math.max(0, len - 3) * 0.20);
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
            if (nt && (nt.shape === targetShape || nt.prism)) {
              adjMatch = true;
              break;
            }
          }
          if (adjMatch && tile.ripeness > 0.1) {
            rawHarvestSum += this._harvestValueForTile(tile, tile.ripeness) * 0.18 * loopWaveMult;
          }
        }
      });

      // Elevate 2 tiles in the loop (anchor + second tile) and clear the rest so new hexes drop in!
      const anchorPt = effectiveChain[effectiveChain.length - 1];
      const anchorTile = this.getTile(anchorPt.r, anchorPt.c);
      const boost = len >= 6 ? 2 : 1;
      const oldAnchorTier = anchorTile.tier;
      anchorTile.tier = Math.max(anchorTile.tier + 1, maxTierInChain + boost);
      anchorTile.prism = false;
      anchorTile.ripeness = 0.25;
      elevatedTiles.push({ r: anchorPt.r, c: anchorPt.c, id: anchorTile.id, oldTier: oldAnchorTier, newTier: anchorTile.tier });

      let secondPt = effectiveChain[Math.max(0, loopStartIndex)];
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) {
        secondPt = effectiveChain[Math.floor(len / 2)];
      }
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) {
        secondPt = effectiveChain[0];
      }
      const secondTile = this.getTile(secondPt.r, secondPt.c);
      const oldSecondTier = secondTile.tier;
      secondTile.tier = Math.max(secondTile.tier + 1, Math.min(maxTierInChain, secondTile.tier + 1));
      secondTile.prism = false;
      secondTile.ripeness = 0.15;
      elevatedTiles.push({ r: secondPt.r, c: secondPt.c, id: secondTile.id, oldTier: oldSecondTier, newTier: secondTile.tier });

      for (const pt of effectiveChain) {
        const isKeep =
          (pt.r === anchorPt.r && pt.c === anchorPt.c) || (pt.r === secondPt.r && pt.c === secondPt.c);
        if (!isKeep) removedSet.add(`${pt.r},${pt.c}`);
      }

      const resBoost = 0.16 + Math.min(0.18, len * 0.025) + prismsUsed * 0.07;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
      this.loopsClosed++;
    } else {
      // ---- NORMAL CHAIN ----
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
      const boost = len >= 6 ? 2 : 1;
      const oldTier = anchorTile.tier;
      anchorTile.tier = Math.max(anchorTile.tier + 1, maxTierInChain + boost);
      anchorTile.prism = false;
      anchorTile.ripeness = 0.1;
      elevatedTiles.push({ r: anchorPt.r, c: anchorPt.c, id: anchorTile.id, oldTier, newTier: anchorTile.tier });

      const resBoost = 0.045 + Math.min(0.12, len * 0.012) + prismsUsed * 0.05;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
    }

    const flowGained = Math.max(0.5, rawHarvestSum * prismMult * this.resonance);
    this.flow += flowGained;
    this.totalEarned += flowGained;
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

    // Strict no-angst invariant: never reduce raw board Flow on any merge/loop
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
    // Search for any clean 3-tile hex triangle loop (A-B-C all mutually adjacent)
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
          found = {
            coords: [{ r: ra, c: ca }, b, c],
            isLoop: true,
            shape: finalShape,
            ripeSum,
            prisms,
          };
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
      const tRes = this.tick(step);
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
