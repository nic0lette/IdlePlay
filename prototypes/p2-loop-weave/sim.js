// Pure ES module simulation engine for Prototype 2: Loop Weave
// ZERO DOM dependencies — runs identically in Node.js and modern browsers.

export const SHAPE_COUNT = 4;
export const SHAPE_NAMES = ['Circle', 'Square', 'Diamond', 'Triangle'];
export const RESONANCE_MIN = 1.0;
export const RESONANCE_MAX = 2.5;
export const RESONANCE_HALF_LIFE_SEC = 6 * 3600; // ~6 hours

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
      if (lvl === 0) return 'Expand grid 6×6 → 7×7';
      const bonus = Math.round(lvl * 22);
      return `7×7 grid · +${bonus}% loop wave`;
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
  const anchor = Math.pow(2.4, 8); // 1100.753...
  // Smooth, strictly increasing continuation above Tier 9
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
    this.prismProgress = 0.25; // slight starter condensation progress
    this.harmonicWeave = 0; // preserves absorbed tier energy so merges never lower Flow/hr
    this.gridSize = 6;
    this.upgrades = {};
    for (const def of UPGRADE_DEFS) {
      this.upgrades[def.id] = 0;
    }

    this.grid = this._buildStarterBoard();
    this._recomputeMaxTier();
    return this;
  }

  _hydrate(s) {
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

    const expectedSize = this.upgrades.grid_expansion >= 1 ? 7 : 6;
    this.gridSize = expectedSize;

    if (Array.isArray(s.grid) && s.grid.length === expectedSize) {
      let valid = true;
      const maxR = this.getMaxRipeness();
      const restored = [];
      for (let r = 0; r < expectedSize; r++) {
        if (!Array.isArray(s.grid[r]) || s.grid[r].length !== expectedSize) {
          valid = false;
          break;
        }
        const row = [];
        for (let c = 0; c < expectedSize; c++) {
          const t = s.grid[r][c];
          if (!t || typeof t !== 'object') {
            valid = false;
            break;
          }
          const id = typeof t.id === 'number' && t.id > 0 ? Math.floor(t.id) : this.nextTileId++;
          if (id >= this.nextTileId) this.nextTileId = id + 1;
          row.push({
            id,
            shape: clamp(Math.floor(finiteOr(t.shape, 0)), 0, SHAPE_COUNT - 1),
            tier: Math.max(1, Math.floor(finiteOr(t.tier, 1))),
            ripeness: clamp(finiteOr(t.ripeness, 0), 0, maxR),
            prism: Boolean(t.prism),
            pulsePhase: finiteOr(t.pulsePhase, nextRand(this) * Math.PI * 2),
          });
        }
        if (!valid) break;
        restored.push(row);
      }
      if (valid) {
        this.grid = restored;
      }
    }

    this._ensureValidMoves();
    this._recomputeMaxTier();
  }

  serialize() {
    return {
      version: 1,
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
      gridSize: this.gridSize,
      upgrades: { ...this.upgrades },
      grid: this.grid.map((row) =>
        row.map((t) => ({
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
    const N = this.gridSize;
    // Curated balanced pattern ensuring immediate lush chains, one easy 2x2 Sage loop,
    // and one nearby Prism Wildcard so the very first 30 seconds feel awesome.
    const layout = [
      [1, 1, 2, 3, 3, 0],
      [2, 1, 2, 2, 0, 0],
      [2, 3, 0, 0, 1, 2],
      [3, 3, 0, 0, 1, 1],
      [0, 2, 3, 1, 2, 3],
      [0, 0, 3, 2, 2, 3],
    ];
    const grid = [];
    for (let r = 0; r < N; r++) {
      const row = [];
      for (let c = 0; c < N; c++) {
        const shape = layout[r] && layout[r][c] !== undefined ? layout[r][c] : Math.floor(nextRand(this) * SHAPE_COUNT);
        const isLoopTile = r >= 2 && r <= 3 && c >= 2 && c <= 3;
        const starterRipe = isLoopTile ? 2.35 + nextRand(this) * 0.45 : 1.05 + nextRand(this) * 1.45;
        const starterTier = (r === 2 && c === 2) || (r === 1 && c === 1) ? 2 : 1;
        row.push(this._makeTile(shape, starterTier, starterRipe, false));
      }
      grid.push(row);
    }
    // Place one friendly Prism Wildcard adjacent to both the loop and upper clusters
    grid[1][3].prism = true;
    grid[1][3].ripeness = 2.4;
    return grid;
  }

  _recomputeMaxTier() {
    let m = this.maxTierSeen || 1;
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        if (this.grid[r][c].tier > m) m = this.grid[r][c].tier;
      }
    }
    this.maxTierSeen = m;
  }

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
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        if (this.grid[r][c].prism) count++;
      }
    }
    return count;
  }

  getTileFlow(tile) {
    if (!tile) return 0;
    const prismMult = tile.prism ? 1.35 : 1.0;
    return BASE_TILE_FLOW_PER_HR * getTierUnitFlow(tile.tier) * prismMult;
  }

  getRawBoardFlow() {
    let sum = this.harmonicWeave || 0;
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        sum += this.getTileFlow(this.grid[r][c]);
      }
    }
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
    const totalCells = this.gridSize * this.gridSize;
    if (totalCells === 0 || maxR <= 0) return 0;
    let sum = 0;
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        sum += clamp(this.grid[r][c].ripeness / maxR, 0, 1);
      }
    }
    return clamp(sum / totalCells, 0, 1);
  }

  getAverageRipeness() {
    const totalCells = this.gridSize * this.gridSize;
    if (totalCells === 0) return 0;
    let sum = 0;
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        sum += this.grid[r][c].ripeness;
      }
    }
    return sum / totalCells;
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
    if (id === 'grid_expansion' && level === 0 && this.gridSize === 6) {
      this._expandGridToSeven();
      expanded = true;
    }

    const updated = this.getUpgrades().find((u) => u.id === id);
    return { ok: true, upgrade: updated, cost, expanded };
  }

  _expandGridToSeven() {
    const oldN = this.gridSize;
    const newN = 7;
    const newGrid = [];
    for (let r = 0; r < newN; r++) {
      const row = [];
      for (let c = 0; c < newN; c++) {
        if (r < oldN && c < oldN) {
          row.push(this.grid[r][c]);
        } else {
          const shape = this._pickWeightedSpawnShape(newGrid, r, c);
          row.push(this._makeTile(shape, this.getSpawnTier(), 0.75 + nextRand(this) * 0.65, false));
        }
      }
      newGrid.push(row);
    }
    this.grid = newGrid;
    this.gridSize = newN;
    this._ensureValidMoves();
    this._recomputeMaxTier();
  }

  _pickWeightedSpawnShape(partialGrid, r, c) {
    // Lightly bias toward an adjacent shape (~28%) so chains & loops appear organically
    const neighbors = [];
    if (r > 0 && partialGrid[r - 1] && partialGrid[r - 1][c]) neighbors.push(partialGrid[r - 1][c].shape);
    if (c > 0 && partialGrid[r] && partialGrid[r][c - 1]) neighbors.push(partialGrid[r][c - 1].shape);
    if (neighbors.length > 0 && nextRand(this) < 0.28) {
      return neighbors[Math.floor(nextRand(this) * neighbors.length)];
    }
    return Math.floor(nextRand(this) * SHAPE_COUNT);
  }

  _pickReplacementShape(r, c) {
    const N = this.gridSize;
    const neighbors = [];
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < N && nc >= 0 && nc < N && this.grid[nr] && this.grid[nr][nc]) {
        neighbors.push(this.grid[nr][nc].shape);
      }
    }
    if (neighbors.length > 0 && nextRand(this) < 0.26) {
      return neighbors[Math.floor(nextRand(this) * neighbors.length)];
    }
    return Math.floor(nextRand(this) * SHAPE_COUNT);
  }

  _ripenAll(seconds) {
    if (seconds <= 0) return;
    const maxR = this.getMaxRipeness();
    const rateMult = this.getRipeningRateMult();
    const baseTau = BASE_RIPEN_TAU_SEC / rateMult;
    const N = this.gridSize;

    // Gentle neighbor warmth: higher-tier neighbors ripen adjacent tiles slightly faster
    const warmthBonus = [];
    for (let r = 0; r < N; r++) {
      const wRow = [];
      for (let c = 0; c < N; c++) {
        let bonus = 0;
        if (r > 0) bonus += Math.max(0, this.grid[r - 1][c].tier - 1);
        if (r < N - 1) bonus += Math.max(0, this.grid[r + 1][c].tier - 1);
        if (c > 0) bonus += Math.max(0, this.grid[r][c - 1].tier - 1);
        if (c < N - 1) bonus += Math.max(0, this.grid[r][c + 1].tier - 1);
        // Bounded boost up to +45% from high-tier neighbors
        wRow.push(1 + Math.min(0.45, bonus * 0.035));
      }
      warmthBonus.push(wRow);
    }

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const tile = this.grid[r][c];
        const tau = baseTau / warmthBonus[r][c];
        const factor = 1 - Math.exp(-seconds / tau);
        const target = maxR;
        if (tile.ripeness < target) {
          tile.ripeness = clamp(tile.ripeness + (target - tile.ripeness) * factor, 0, target);
        }
      }
    }
  }

  _condensePrisms(seconds) {
    if (seconds <= 0) return [];
    const condensed = [];
    const interval = this.getPrismIntervalSeconds();
    const maxPrisms = this.getMaxPrismsOnBoard();
    let currentPrisms = this.getPrismCount();

    if (currentPrisms >= maxPrisms) {
      // Hold near ready so when the player uses a prism, the next condenses swiftly
      this.prismProgress = Math.min(0.95, this.prismProgress + seconds / (interval * 2));
      return condensed;
    }

    this.prismProgress += seconds / interval;
    while (this.prismProgress >= 1.0 && currentPrisms < maxPrisms) {
      this.prismProgress -= 1.0;
      const candidates = [];
      for (let r = 0; r < this.gridSize; r++) {
        for (let c = 0; c < this.gridSize; c++) {
          if (!this.grid[r][c].prism) {
            candidates.push({ r, c, ripe: this.grid[r][c].ripeness });
          }
        }
      }
      if (candidates.length === 0) break;
      // Favor riper tiles slightly so condensed prisms feel organically matured
      candidates.sort((a, b) => b.ripe - a.ripe + (nextRand(this) - 0.5) * 0.8);
      const pick = candidates[Math.floor(nextRand(this) * Math.min(candidates.length, 6))];
      const tile = this.grid[pick.r][pick.c];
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

    // Real-time idle progression matches analytical offline math identically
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

    // Exact analytical Resonance decay & average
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

    // Smooth multi-hour ripening up to deep overripe ceiling
    this._ripenAll(sec);

    // Prism condensation over the offline stretch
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

  // ---- Chain / Loop Validation ----

  getTile(r, c) {
    if (r < 0 || c < 0 || r >= this.gridSize || c >= this.gridSize) return null;
    return this.grid[r][c];
  }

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

    // Orthogonal adjacency check
    const dist = Math.abs(last.r - r) + Math.abs(last.c - c);
    if (dist !== 1) {
      return { ok: false, action: 'reject' };
    }

    // Check if closing a Loop (revisiting index <= chain.length - 4)
    const existingIdx = chain.findIndex((p) => p.r === r && p.c === c);
    if (existingIdx !== -1) {
      if (existingIdx <= chain.length - 4) {
        return { ok: true, action: 'loop', loopStartIndex: existingIdx };
      }
      return { ok: false, action: 'reject' };
    }

    // Matching shape or Prism wildcard
    const chainShape = this.getChainShape(chain);
    if (chainShape === null || target.prism || target.shape === chainShape) {
      return { ok: true, action: 'append' };
    }

    return { ok: false, action: 'reject' };
  }

  _harvestValueForTile(tile, ripenessTaken) {
    // Base flow unit per tile harvest scales gently with the board's current flowPerHour.
    // Fresh/unripe chains stay snappy and rewarding, while multi-hour ripeness unlocks
    // dramatically richer bursts (so 4h -> 8h -> 12h rises smoothly and chill play shines).
    const tileShare = this.getBaseFlowPerHour() / Math.max(24, this.gridSize * this.gridSize);
    const baseBurstSeconds = 3.6;
    const basePerTile = tileShare * (baseBurstSeconds / 3600) * 14;

    const r = Math.max(0, ripenessTaken);
    const ripeMult = 1 + Math.pow(r, 1.42) * 7.2 + (r > 3.0 ? (r - 3.0) * 4.8 : 0);

    // Subtle tier sparkle without destabilizing the 7-day curve
    const tierSparkle = 1 + Math.min(1.6, Math.log2(tile.tier) * 0.18);

    return basePerTile * ripeMult * tierSparkle;
  }

  /**
   * Commit a chain of coordinates [{r, c}, ...].
   * If `loopClosed` is true (or last coord repeats an index <= len - 4), triggers a full-board Loop Wave!
   */
  commitChain(chainCoords, loopClosedFlag = false) {
    if (!Array.isArray(chainCoords) || chainCoords.length < 2) {
      return { ok: false, reason: 'too_short' };
    }

    // Validate path integrity
    let loopStartIndex = -1;
    let effectiveChain = [];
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
    if (!isLoop && loopClosedFlag && effectiveChain.length >= 4) {
      const last = effectiveChain[effectiveChain.length - 1];
      for (let i = 0; i <= effectiveChain.length - 4; i++) {
        const cand = effectiveChain[i];
        if (Math.abs(cand.r - last.r) + Math.abs(cand.c - last.c) === 1) {
          isLoop = true;
          loopStartIndex = i;
          break;
        }
      }
    }

    const rawBefore = this.getRawBoardFlow();
    const N = this.gridSize;
    const len = effectiveChain.length;
    const chainTiles = effectiveChain.map((p) => this.grid[p.r][p.c]);
    let targetShape = this.getChainShape(effectiveChain);
    if (targetShape === null) {
      // All-prism chain picks the most abundant shape on the board
      const counts = [0, 0, 0, 0];
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          if (!this.grid[r][c].prism) counts[this.grid[r][c].shape]++;
        }
      }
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
      const lengthMult = 1 + Math.min(1.6, (len - 4) * 0.16);
      const loopBonusMult = 1.65 * loopWaveMult * lengthMult;

      // Harvest ripeness from ALL tiles of targetShape + all Prisms across the board!
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const tile = this.grid[r][c];
          if (tile.shape === targetShape || tile.prism) {
            const taken = tile.ripeness;
            const val = this._harvestValueForTile(tile, taken) * loopBonusMult;
            rawHarvestSum += val;
            totalRipeHarvested += taken;
            tile.ripeness = 0;
            harvestedTiles.push({ r, c, id: tile.id, shape: tile.shape, prism: tile.prism, ripeness: taken, value: val });
          } else {
            // Soft echo bonus from neighbors adjacent to any matching tile
            let adjMatch = false;
            const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
            for (const [dr, dc] of dirs) {
              const nt = this.getTile(r + dr, c + dc);
              if (nt && (nt.shape === targetShape || nt.prism)) {
                adjMatch = true;
                break;
              }
            }
            if (adjMatch && tile.ripeness > 0.1) {
              const echoVal = this._harvestValueForTile(tile, tile.ripeness) * 0.22 * loopWaveMult;
              rawHarvestSum += echoVal;
              // Don't drain neighbor halos — serene echo gift!
            }
          }
        }
      }

      // Preserve/elevate 2 tiles (anchor stays at maxTierInChain + boost; second elevates +1!)
      const anchorPt = effectiveChain[effectiveChain.length - 1];
      const anchorTile = this.grid[anchorPt.r][anchorPt.c];
      const boost = len >= 6 ? 2 : 1;
      const oldAnchorTier = anchorTile.tier;
      anchorTile.tier = Math.max(anchorTile.tier + 1, maxTierInChain + boost);
      anchorTile.prism = false;
      anchorTile.ripeness = 0.25; // tiny glowing after-ripeness
      elevatedTiles.push({ r: anchorPt.r, c: anchorPt.c, id: anchorTile.id, oldTier: oldAnchorTier, newTier: anchorTile.tier });

      // Second elevated tile: pick another tile in the loop (prefer highest remaining tier)
      let secondPt = effectiveChain[Math.max(0, loopStartIndex)];
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) {
        secondPt = effectiveChain[Math.floor(len / 2)];
      }
      if (secondPt.r === anchorPt.r && secondPt.c === anchorPt.c) {
        secondPt = effectiveChain[0];
      }
      const secondTile = this.grid[secondPt.r][secondPt.c];
      const oldSecondTier = secondTile.tier;
      secondTile.tier = Math.max(secondTile.tier + 1, Math.min(maxTierInChain, secondTile.tier + 1));
      secondTile.prism = false;
      secondTile.ripeness = 0.15;
      elevatedTiles.push({ r: secondPt.r, c: secondPt.c, id: secondTile.id, oldTier: oldSecondTier, newTier: secondTile.tier });

      // Remove remaining tiles inside the traced loop so fresh tiles cascade down
      for (const pt of effectiveChain) {
        const isKeep =
          (pt.r === anchorPt.r && pt.c === anchorPt.c) || (pt.r === secondPt.r && pt.c === secondPt.c);
        if (!isKeep) {
          removedSet.add(`${pt.r},${pt.c}`);
        }
      }

      // Warm Harmonic Tempo (Resonance) generously on a loop!
      const resBoost = 0.26 + Math.min(0.18, len * 0.02) + prismsUsed * 0.08;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
      this.loopsClosed++;
    } else {
      // ---- NORMAL CHAIN ----
      const comboMult = 1 + Math.min(1.8, (len - 2) * 0.14);
      const anchorPt = effectiveChain[len - 1];

      for (let i = 0; i < len; i++) {
        const pt = effectiveChain[i];
        const tile = this.grid[pt.r][pt.c];
        const taken = tile.ripeness;
        const val = this._harvestValueForTile(tile, taken) * comboMult;
        rawHarvestSum += val;
        totalRipeHarvested += taken;
        harvestedTiles.push({ r: pt.r, c: pt.c, id: tile.id, shape: tile.shape, prism: tile.prism, ripeness: taken, value: val });

        if (i < len - 1) {
          removedSet.add(`${pt.r},${pt.c}`);
        }
      }

      // Elevate final tile — strictly preserves & boosts highest tier in chain!
      const anchorTile = this.grid[anchorPt.r][anchorPt.c];
      const boost = len >= 6 ? 2 : 1;
      const oldTier = anchorTile.tier;
      anchorTile.tier = Math.max(anchorTile.tier + 1, maxTierInChain + boost);
      anchorTile.prism = false;
      anchorTile.ripeness = 0.1;
      elevatedTiles.push({ r: anchorPt.r, c: anchorPt.c, id: anchorTile.id, oldTier, newTier: anchorTile.tier });

      // Warm Resonance softly
      const resBoost = 0.055 + Math.min(0.14, len * 0.015) + prismsUsed * 0.06;
      this.resonance = clamp(this.resonance + resBoost, RESONANCE_MIN, RESONANCE_MAX);
    }

    const flowGained = Math.max(0.5, rawHarvestSum * prismMult * this.resonance);
    this.flow += flowGained;
    this.totalEarned += flowGained;
    this.activeActions++;
    this.prismsUsed += prismsUsed;
    if (len > this.bestChain) this.bestChain = len;

    // Also add tiny active Prism progress so active play feels organically connected
    this.prismProgress = Math.min(
      0.99,
      this.prismProgress + (isLoop ? 0.08 : 0.012) * (1 + (this.upgrades.prism_seed || 0) * 0.12)
    );

    // Apply gravity drops & spawn fresh tiles at top of affected columns
    const removedTiles = [];
    for (const key of removedSet) {
      const [rStr, cStr] = key.split(',');
      removedTiles.push({ r: Number(rStr), c: Number(cStr), id: this.grid[Number(rStr)][Number(cStr)].id });
    }
    const drops = this._applyGravityAndRefill(removedSet);

    // Strict no-angst invariant: if merging high-tier tapered tiles or consuming a Prism
    // would reduce raw board Flow, preserve the delta inside harmonicWeave.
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
    const N = this.gridSize;
    const drops = [];
    for (let c = 0; c < N; c++) {
      const surviving = [];
      for (let r = N - 1; r >= 0; r--) {
        if (!removedSet.has(`${r},${c}`)) {
          surviving.push({ tile: this.grid[r][c], fromRow: r });
        }
      }
      const missingCount = N - surviving.length;
      // Place surviving tiles from bottom up
      for (let i = 0; i < surviving.length; i++) {
        const destRow = N - 1 - i;
        const { tile, fromRow } = surviving[i];
        this.grid[destRow][c] = tile;
        if (fromRow !== destRow) {
          drops.push({ id: tile.id, fromRow, toRow: destRow, col: c, isNew: false });
        }
      }
      // Spawn new tiles at the top
      for (let i = 0; i < missingCount; i++) {
        const destRow = missingCount - 1 - i;
        const shape = this._pickReplacementShape(destRow, c);
        // Tiny baseline ripeness so freshly dropped tiles glow gently immediately
        const tile = this._makeTile(shape, this.getSpawnTier(), 0.04 + nextRand(this) * 0.08, false);
        this.grid[destRow][c] = tile;
        drops.push({ id: tile.id, fromRow: -1 - i, toRow: destRow, col: c, isNew: true });
      }
    }
    return drops;
  }

  _ensureValidMoves() {
    if (this.findValidChain(2)) return false;
    // Gently nudge one random tile to match an orthogonal neighbor
    const N = this.gridSize;
    const r = Math.floor(nextRand(this) * N);
    const c = Math.floor(nextRand(this) * N);
    const nr = r > 0 ? r - 1 : r + 1;
    this.grid[r][c].shape = this.grid[nr][c].shape;
    return true;
  }

  // ---- Chain / Loop Discovery Helpers (for UI hints, tests & simulateActiveSeconds) ----

  findLoopOpportunity() {
    const N = this.gridSize;
    // Search for any clean 2x2 matching (or prism-assisted) square loop
    for (let r = 0; r < N - 1; r++) {
      for (let c = 0; c < N - 1; c++) {
        const corners = [
          { r, c },
          { r, c: c + 1 },
          { r: r + 1, c: c + 1 },
          { r: r + 1, c },
        ];
        const tiles = corners.map((p) => this.grid[p.r][p.c]);
        let shape = null;
        let ok = true;
        let ripeSum = 0;
        let prisms = 0;
        for (const t of tiles) {
          ripeSum += t.ripeness;
          if (t.prism) {
            prisms++;
            continue;
          }
          if (shape === null) shape = t.shape;
          else if (t.shape !== shape) {
            ok = false;
            break;
          }
        }
        if (ok) {
          return { coords: corners, isLoop: true, shape: shape === null ? 0 : shape, ripeSum, prisms };
        }
      }
    }
    return null;
  }

  findValidChain(minLen = 2, maxLen = 8) {
    const N = this.gridSize;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    let best = null;
    let bestScore = -1;

    // Sample a good set of starts (full scan is tiny for 6x6/7x7!)
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const startTile = this.grid[r][c];
        const chain = [{ r, c }];
        let curR = r;
        let curC = c;
        const visited = new Set([`${r},${c}`]);
        let shape = startTile.prism ? null : startTile.shape;
        let score = startTile.ripeness + (startTile.prism ? 2.5 : 0);

        while (chain.length < maxLen) {
          let nextCandidates = [];
          for (const [dr, dc] of dirs) {
            const nr = curR + dr;
            const nc = curC + dc;
            if (nr < 0 || nc < 0 || nr >= N || nc >= N) continue;
            if (visited.has(`${nr},${nc}`)) continue;
            const nt = this.grid[nr][nc];
            if (shape === null || nt.prism || nt.shape === shape) {
              const candScore = nt.ripeness + (nt.prism ? 2.5 : 0) + nextRand(this) * 0.25;
              nextCandidates.push({ r: nr, c: nc, tile: nt, candScore });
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
      }
    }
    return best;
  }

  /**
   * Simulates a relaxed human playing actively for `seconds`
   * (casual pace: ~1 action every 1.3–1.9s) using the engine's real chain/loop actions.
   */
  simulateActiveSeconds(seconds) {
    const totalSec = Math.max(0, finiteOr(seconds, 0));
    let remaining = totalSec;
    let actions = 0;
    let loops = 0;
    let flowFromActions = 0;
    let flowFromTicks = 0;

    while (remaining > 0) {
      const pace = 1.3 + nextRand(this) * 0.6; // 1.3s - 1.9s relaxed human cadence
      const step = Math.min(remaining, pace);
      const tRes = this.tick(step);
      flowFromTicks += tRes.flowGained;
      remaining -= step;

      if (remaining < 0.05 && totalSec >= 1.2 && actions > 0) break;

      const loopOpp = this.findLoopOpportunity();
      if (loopOpp && nextRand(this) < 0.65) {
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
