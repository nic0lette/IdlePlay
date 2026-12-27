import { GameEngine, formatNumber } from '../src/sim.js';

function pad(str, len) {
  return String(str).padEnd(len);
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function assertFiniteMetrics(label, m) {
  const keys = [
    'flow', 'flowPerHour', 'baseFlowPerHour', 'resonanceMult',
    'activeFuelRatio', 'ripeRatio', 'upgradesBought', 'totalEarned', 'activeActions',
  ];
  for (const k of keys) {
    assert(typeof m[k] === 'number' && Number.isFinite(m[k]), `${label}: non-finite ${k}=${m[k]}`);
  }
}

function buyAffordable(engine) {
  let bought = 0;
  for (let i = 0; i < 300; i++) {
    const list = engine.getUpgrades().filter((u) => u.canAfford && !u.maxed);
    if (!list.length) break;
    list.sort((a, b) => a.cost - b.cost);
    if (!engine.buyUpgrade(list[0].id)) break;
    bought++;
  }
  return bought;
}

function runReturnCurve() {
  const horizons = [
    { label: '15m', sec: 15 * 60 },
    { label: '1h', sec: 3600 },
    { label: '4h', sec: 4 * 3600 },
    { label: '8h', sec: 8 * 3600 },
    { label: '12h', sec: 12 * 3600 },
    { label: '24h', sec: 24 * 3600 },
  ];

  // Clear starter field so we measure pure offline return blooming cleanly
  const rows = [];
  for (const h of horizons) {
    const engine = new GameEngine();
    engine.motes = [];
    engine.filaments = [];
    engine.geodes = [];
    engine.ripeProgress = 0;
    const before = engine.getMetrics();
    const summary = engine.simulateOffline(h.sec);
    const after = engine.getMetrics();
    assertFiniteMetrics(`Return ${h.label}`, after);
    rows.push({
      label: h.label,
      sec: h.sec,
      offEarned: after.totalEarned - before.totalEarned,
      fuel: after.activeFuelRatio,
      ripe: after.ripeRatio,
      geodes: after.geodeCount,
      avgTier: after.avgGeodeTier,
      upgraded: summary.geodesUpgraded,
      dawnReady: summary.dawnReady,
    });
  }

  console.log('Return Richness Curve (from cleared field):');
  console.log(`  ${pad('Horizon', 8)} ${pad('OffEarned', 10)} ${pad('Fuel', 7)} ${pad('Ripe', 7)} ${pad('Geodes', 8)} ${pad('AvgTier', 8)} ${pad('Upg', 5)} Dawn`);
  for (const r of rows) {
    console.log(
      `  ${pad(r.label, 8)} ${pad(formatNumber(r.offEarned), 10)} ${pad(Math.round(r.fuel * 100) + '%', 7)} ${pad(Math.round(r.ripe * 100) + '%', 7)} ${pad(r.geodes, 8)} ${pad(r.avgTier.toFixed(2), 8)} ${pad(r.upgraded, 5)} ${r.dawnReady ? 'READY' : '-'}`
    );
  }

  for (let i = 1; i < rows.length; i++) {
    assert(rows[i].offEarned > rows[i - 1].offEarned, `offlineEarned not monotonic at ${rows[i].label}`);
    assert(rows[i].fuel + 1e-6 >= rows[i - 1].fuel, `fuel not monotonic at ${rows[i].label}`);
    assert(rows[i].ripe + 1e-6 >= rows[i - 1].ripe, `ripe not monotonic at ${rows[i].label}`);
  }
  assert(rows[2].dawnReady === true, 'Dawn Cascade should be armed at 4h');
  assert(rows[4].avgTier > rows[1].avgTier, 'Geode average tier should rise from 1h to 12h');
  assert(rows[4].upgraded > 0 || rows[5].upgraded > 0, 'Surplus geodes should upgrade existing geodes by 12h-24h');
  return rows;
}

function runSchedule(mode, days = 30) {
  const engine = new GameEngine();
  const snaps = {};
  for (let day = 1; day <= days; day++) {
    let sessions;
    if (mode === 'chill') {
      sessions = [
        { active: 180, gap: 5 * 3600 - 180 },
        { active: 180, gap: 7 * 3600 - 180 },
        { active: 180, gap: 12 * 3600 - 180 },
      ];
    } else if (mode === 'idle') {
      sessions = [
        { active: 0, gap: 5 * 3600 },
        { active: 0, gap: 7 * 3600 },
        { active: 0, gap: 12 * 3600 },
      ];
    } else {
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
      if (s.active > 0) engine.simulateActiveSeconds(s.active);
      buyAffordable(engine);
      engine.simulateOffline(s.gap);
      assertFiniteMetrics(`${mode} D${day}`, engine.getMetrics());
    }

    if (day === 1 || day === 3 || day === 7 || day === 14 || day === 30) {
      snaps[day] = { ...engine.getMetrics(), canShift: engine.canShift() };
    }
  }
  return { snaps, engine };
}

function main() {
  console.log('=== Drift (Phase B) — 30-Day Cadence, Balance & Mechanics Verification ===\n');

  runReturnCurve();
  console.log('  [PASS] Monotonic return curve, 3-tier geode upgrades, and Dawn Cascade verified.\n');

  const chill = runSchedule('chill', 30);
  const idle = runSchedule('idle', 30);
  const heavy = runSchedule('heavy', 30);

  console.log('30-Day Cadence Snapshots (Total Earned / Flow/hr / Upgrades / Avg Ring):');
  for (const [label, res] of [['Chill (3x3m)', chill.snaps], ['PureIdle (3x0m)', idle.snaps], ['Heavy (6x8m)', heavy.snaps]]) {
    console.log(`\n  ${label}:`);
    for (const day of [1, 3, 7, 14, 30]) {
      const m = res[day];
      console.log(
        `    D${pad(day, 2)}: ${pad(formatNumber(m.totalEarned), 10)} | ${pad(formatNumber(m.flowPerHour) + '/h', 11)} | ` +
        `${pad(m.upgradesBought + ' upg', 7)} | R${m.avgAnchorRing.toFixed(1)} | Res ${m.resonanceMult.toFixed(2)}x`
      );
    }
  }

  const synD7 = chill.snaps[7].totalEarned / Math.max(1e-9, idle.snaps[7].totalEarned);
  const agD7 = heavy.snaps[7].totalEarned / Math.max(1e-9, chill.snaps[7].totalEarned);
  const synD14 = chill.snaps[14].totalEarned / Math.max(1e-9, idle.snaps[14].totalEarned);
  const agD14 = heavy.snaps[14].totalEarned / Math.max(1e-9, chill.snaps[14].totalEarned);

  console.log('\nKey Ratios:');
  console.log(`  Active Synergy (Chill/Idle): D7 = ${synD7.toFixed(2)}x | D14 = ${synD14.toFixed(2)}x  (target 2.5x–6.0x)`);
  console.log(`  Anti-Grind (Heavy/Chill):    D7 = ${agD7.toFixed(2)}x | D14 = ${agD14.toFixed(2)}x  (target 1.3x–2.6x)`);
  console.log(`  Chill Upgrade Depth:         D1=${chill.snaps[1].upgradesBought}, D3=${chill.snaps[3].upgradesBought}, D7=${chill.snaps[7].upgradesBought}, D14=${chill.snaps[14].upgradesBought}, D30=${chill.snaps[30].upgradesBought}`);

  // Serialize round-trip check
  const raw = JSON.stringify(chill.engine.serialize());
  const rehydrated = new GameEngine(JSON.parse(raw));
  const diff = Math.abs(chill.engine.getMetrics().flowPerHour - rehydrated.getMetrics().flowPerHour);
  assert(diff < 1e-3, `Serialize round-trip flowPerHour mismatch: ${diff}`);
  console.log(`  [PASS] Serialize round-trip exact (diff=${diff.toExponential(2)}).`);

  // Harmonic Shift test
  const shiftEngine = chill.engine;
  assert(shiftEngine.canShift(), 'Chill D30 engine should be eligible for Harmonic Shift');
  const prevPattern = shiftEngine.patternIndex;
  const prevHarmony = shiftEngine.harmonyMult;
  assert(shiftEngine.performShift(), 'performShift() should succeed');
  assert(shiftEngine.patternIndex !== prevPattern, 'Pattern should cycle on Harmonic Shift');
  assert(Math.abs(shiftEngine.harmonyMult - prevHarmony * 1.40) < 1e-6, 'Harmony multiplier should compound by 1.40x');
  console.log(`  [PASS] Harmonic Shift verified (pattern ${prevPattern}->${shiftEngine.patternIndex}, harmony ${prevHarmony.toFixed(2)}x->${shiftEngine.harmonyMult.toFixed(2)}x).`);

  // Target band assertions
  assert(synD7 >= 2.5 && synD7 <= 6.0, `D7 Active Synergy out of target band [2.5, 6.0]: ${synD7.toFixed(2)}x`);
  assert(agD7 >= 1.3 && agD7 <= 2.6, `D7 Anti-Grind out of target band [1.3, 2.6]: ${agD7.toFixed(2)}x`);
  assert(chill.snaps[7].upgradesBought > chill.snaps[3].upgradesBought, 'Upgrades should keep growing past D3 to D7');
  assert(chill.snaps[14].upgradesBought > chill.snaps[7].upgradesBought, 'Upgrades should keep growing past D7 to D14');
  console.log('\nALL EVALUATION ASSERTIONS PASSED!');
}

main();
