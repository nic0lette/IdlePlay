import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const PROTOTYPES = [
  { id: 'p1', name: 'Kinetic Cascade', file: path.join(ROOT, 'p1-kinetic-cascade', 'sim.js') },
  { id: 'p2', name: 'Loop Weave', file: path.join(ROOT, 'p2-loop-weave', 'sim.js') },
  { id: 'p3', name: 'Drift Sweep', file: path.join(ROOT, 'p3-drift-sweep', 'sim.js') },
];

const RETURN_HORIZONS = [
  { label: '15m', seconds: 15 * 60 },
  { label: '1h', seconds: 3600 },
  { label: '4h', seconds: 4 * 3600 },
  { label: '8h', seconds: 8 * 3600 },
  { label: '12h', seconds: 12 * 3600 },
];

function fmt(n) {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return (n / 1e3).toFixed(2) + 'K';
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 10) return n.toFixed(1);
  return n.toFixed(2);
}

function assertFiniteMetrics(label, m) {
  const keys = ['flow', 'flowPerHour', 'baseFlowPerHour', 'resonanceMult', 'activeFuelRatio', 'ripeRatio', 'upgradesBought', 'totalEarned', 'activeActions'];
  const bad = [];
  for (const k of keys) {
    if (typeof m[k] !== 'number' || !Number.isFinite(m[k])) {
      bad.push(`${k}=${m[k]}`);
    }
  }
  if (bad.length) {
    throw new Error(`${label}: non-finite metrics: ${bad.join(', ')}`);
  }
}

function buyAffordableUpgrades(engine) {
  let bought = 0;
  for (let guard = 0; guard < 200; guard++) {
    const upgrades = engine.getUpgrades().filter((u) => {
      const can = u.canAfford ?? (u.affordable ?? false);
      const maxed = u.maxed ?? (u.maxLevel != null && u.level >= u.maxLevel);
      return can && !maxed;
    });
    if (!upgrades.length) break;
    // Pick cheapest affordable upgrade for a relaxed casual player
    upgrades.sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0));
    const ok = engine.buyUpgrade(upgrades[0].id);
    if (!ok) break;
    bought++;
  }
  return bought;
}

function runReturnCurve(GameEngine, name) {
  const rows = [];
  for (const h of RETURN_HORIZONS) {
    const engine = new GameEngine();
    const before = engine.getMetrics();
    engine.simulateOffline(h.seconds);
    const after = engine.getMetrics();
    assertFiniteMetrics(`${name} return ${h.label}`, after);
    rows.push({
      horizon: h.label,
      offlineEarned: after.totalEarned - before.totalEarned,
      flowPerHour: after.flowPerHour,
      resonanceMult: after.resonanceMult,
      activeFuelRatio: after.activeFuelRatio,
      ripeRatio: after.ripeRatio,
    });
  }
  // Check monotonicity of offlineEarned and richness
  const monotonicFlow = rows.every((r, i) => i === 0 || r.offlineEarned >= rows[i - 1].offlineEarned);
  const monotonicFuel = rows.every((r, i) => i === 0 || r.activeFuelRatio + 1e-6 >= rows[i - 1].activeFuelRatio);
  const monotonicRipe = rows.every((r, i) => i === 0 || r.ripeRatio + 1e-6 >= rows[i - 1].ripeRatio);
  return { rows, monotonicFlow, monotonicFuel, monotonicRipe };
}

function runSchedule(GameEngine, name, mode) {
  const engine = new GameEngine();
  const snapshots = {};

  // Day-by-day simulation for 7 days
  for (let day = 1; day <= 7; day++) {
    let sessions;
    if (mode === 'chill') {
      // 3 sessions/day x 3 min active; gaps sum to 24h minus 9m
      sessions = [
        { active: 180, gap: 5 * 3600 - 180 },
        { active: 180, gap: 7 * 3600 - 180 },
        { active: 180, gap: 12 * 3600 - 180 },
      ];
    } else if (mode === 'idle') {
      // Same 3 logins/day to buy upgrades, 0s active
      sessions = [
        { active: 0, gap: 5 * 3600 },
        { active: 0, gap: 7 * 3600 },
        { active: 0, gap: 12 * 3600 },
      ];
    } else {
      // Active-Heavy: 6 sessions/day x 8 min active; gaps sum to 24h minus 48m
      sessions = [
        { active: 480, gap: 2.5 * 3600 - 480 },
        { active: 480, gap: 2.5 * 3600 - 480 },
        { active: 480, gap: 2.5 * 3600 - 480 },
        { active: 480, gap: 2.5 * 3600 - 480 },
        { active: 480, gap: 3.0 * 3600 - 480 },
        { active: 480, gap: 11.0 * 3600 - 480 },
      ];
    }

    for (const s of sessions) {
      if (s.active > 0) {
        engine.simulateActiveSeconds(s.active);
      }
      buyAffordableUpgrades(engine);
      engine.simulateOffline(s.gap);
      const m = engine.getMetrics();
      assertFiniteMetrics(`${name} ${mode} day ${day}`, m);
    }

    if (day === 1 || day === 3 || day === 7) {
      // Check one login snapshot right after day closes
      snapshots[day] = { ...engine.getMetrics() };
    }
  }

  return snapshots;
}

function pad(str, len) {
  return String(str).padEnd(len);
}

async function main() {
  console.log('=== IdlePlay Phase A — 7-Day Cadence & Economy Evaluation ===\n');
  let hadIssue = false;

  const summary = [];

  for (const proto of PROTOTYPES) {
    let mod;
    try {
      mod = await import(pathToFileURL(proto.file).href);
    } catch (err) {
      console.error(`[ERROR] Failed to import ${proto.name} (${proto.file}):`, err.message);
      hadIssue = true;
      continue;
    }

    const { GameEngine } = mod;
    if (typeof GameEngine !== 'function') {
      console.error(`[ERROR] ${proto.name} does not export class GameEngine`);
      hadIssue = true;
      continue;
    }

    try {
      const curve = runReturnCurve(GameEngine, proto.name);
      const chill = runSchedule(GameEngine, proto.name, 'chill');
      const idle = runSchedule(GameEngine, proto.name, 'idle');
      const heavy = runSchedule(GameEngine, proto.name, 'heavy');

      console.log(`--- ${proto.id.toUpperCase()}: ${proto.name} ---`);
      console.log('Return Richness Curve (from fresh start):');
      console.log(`  ${pad('Horizon', 8)} ${pad('OffEarned', 11)} ${pad('Flow/hr', 10)} ${pad('Resonance', 10)} ${pad('Fuel', 8)} ${pad('Ripe', 8)}`);
      for (const r of curve.rows) {
        console.log(
          `  ${pad(r.horizon, 8)} ${pad(fmt(r.offlineEarned), 11)} ${pad(fmt(r.flowPerHour), 10)} ${pad(r.resonanceMult.toFixed(2) + 'x', 10)} ${pad((r.activeFuelRatio * 100).toFixed(0) + '%', 8)} ${pad((r.ripeRatio * 100).toFixed(0) + '%', 8)}`
        );
      }
      console.log(`  Monotonicity: Flow=${curve.monotonicFlow ? 'OK' : 'FAIL'} | Fuel=${curve.monotonicFuel ? 'OK' : 'FAIL'} | Ripe=${curve.monotonicRipe ? 'OK' : 'FAIL'}`);

      console.log('\n7-Day Schedules (Total Earned / Flow/hr / Upgrades Bought):');
      for (const [label, data] of [['Chill (3x3m)', chill], ['PureIdle (3x0m)', idle], ['Heavy (6x8m)', heavy]]) {
        console.log(
          `  ${pad(label, 16)} D1: ${pad(fmt(data[1].totalEarned), 8)} (${pad(fmt(data[1].flowPerHour) + '/h', 10)}, ${pad(data[1].upgradesBought + 'u', 4)}) | ` +
          `D3: ${pad(fmt(data[3].totalEarned), 8)} (${pad(fmt(data[3].flowPerHour) + '/h', 10)}, ${pad(data[3].upgradesBought + 'u', 4)}) | ` +
          `D7: ${pad(fmt(data[7].totalEarned), 8)} (${pad(fmt(data[7].flowPerHour) + '/h', 10)}, ${pad(data[7].upgradesBought + 'u', 4)})`
        );
      }

      const synergyD7 = chill[7].totalEarned / Math.max(1e-9, idle[7].totalEarned);
      const antiGrindD7 = heavy[7].totalEarned / Math.max(1e-9, chill[7].totalEarned);
      const synergyD3 = chill[3].totalEarned / Math.max(1e-9, idle[3].totalEarned);
      const antiGrindD3 = heavy[3].totalEarned / Math.max(1e-9, chill[3].totalEarned);

      console.log(`\nKey Ratios:`);
      console.log(`  Active Synergy (Chill/Idle):   D3 = ${synergyD3.toFixed(2)}x | D7 = ${synergyD7.toFixed(2)}x   (target 2.5x–6.0x)`);
      console.log(`  Anti-Grind (Heavy/Chill):      D3 = ${antiGrindD3.toFixed(2)}x | D7 = ${antiGrindD7.toFixed(2)}x   (target 1.3x–2.8x)`);
      console.log(`  Upgrade Pacing (Chill):        D1=${chill[1].upgradesBought}, D3=${chill[3].upgradesBought}, D7=${chill[7].upgradesBought}`);
      console.log(`  Active Actions (D7):           Chill=${chill[7].activeActions}, Heavy=${heavy[7].activeActions}\n`);

      summary.push({
        id: proto.id,
        name: proto.name,
        d1Chill: chill[1].totalEarned,
        d3Chill: chill[3].totalEarned,
        d7Chill: chill[7].totalEarned,
        d7Rate: chill[7].flowPerHour,
        synergyD7,
        antiGrindD7,
        upgD1: chill[1].upgradesBought,
        upgD3: chill[3].upgradesBought,
        upgD7: chill[7].upgradesBought,
        mono: curve.monotonicFlow && curve.monotonicFuel && curve.monotonicRipe,
      });
    } catch (err) {
      console.error(`[ERROR] Simulation failed for ${proto.name}:`, err);
      hadIssue = true;
    }
  }

  console.log('=== Summary Comparison ===');
  console.log(`${pad('Prototype', 18)} ${pad('D7 Earned', 10)} ${pad('D7/hr', 10)} ${pad('Syn(C/I)', 9)} ${pad('AG(H/C)', 9)} ${pad('Upg D1/3/7', 12)} ${pad('Mono', 5)}`);
  for (const s of summary) {
    console.log(
      `${pad(s.name, 18)} ${pad(fmt(s.d7Chill), 10)} ${pad(fmt(s.d7Rate), 10)} ${pad(s.synergyD7.toFixed(2) + 'x', 9)} ${pad(s.antiGrindD7.toFixed(2) + 'x', 9)} ${pad(`${s.upgD1}/${s.upgD3}/${s.upgD7}`, 12)} ${pad(s.mono ? 'OK' : 'WARN', 5)}`
    );
  }

  if (hadIssue) {
    process.exitCode = 1;
  }
}

main();
