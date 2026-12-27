/**
 * Drift — HiDPI 60fps Canvas Renderer
 * Warm stone-paper geometric aesthetic, collision-free floating popups,
 * magnetic silk banking tether, 3-tier Crystal Geodes, and physical Echo Orbs.
 */

import { formatNumber, getGeometryTier } from './sim.js';

export const PALETTE = {
  bg: '#F5F3EE',
  ink: '#2A2927',
  muted: '#8C887F',
  sage: '#6B9080',
  terracotta: '#C97B63',
  ochre: '#D4A359',
  slate: '#5B7C99',
};

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function colorFor(key) {
  return PALETTE[key] || PALETTE.slate;
}

export class DriftRenderer {
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.width = 800;
    this.height = 500;
    this.dpr = 1;

    this.ripples = [];
    this.shards = [];
    this.pulses = [];
    this.popups = [];
    this._anchorPopupTimes = new Map();
    this._anchorLevelTimes = new Map();

    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, rect.width || window.innerWidth);
    const h = Math.max(220, rect.height || 460);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.width !== w || this.height !== h || this.dpr !== dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  _px(nx) {
    return nx * this.width;
  }

  _py(ny) {
    return ny * this.height;
  }

  _scale() {
    return Math.min(this.width, this.height);
  }

  clearEffects() {
    this.ripples.length = 0;
    this.shards.length = 0;
    this.pulses.length = 0;
    this.popups.length = 0;
    this._anchorPopupTimes.clear();
    this._anchorLevelTimes.clear();
  }

  handleEvent(ev) {
    const now = this.engine.time;
    const minDim = this._scale();

    switch (ev.type) {
      case 'mote_pickup': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 4,
          maxR: ev.source === 'orb' ? 18 : 26,
          color: colorFor(ev.colorKey),
          alpha: 0.42,
          life: 0,
          maxLife: 0.42,
          lineWidth: 1.4,
        });
        break;
      }
      case 'filament_snap': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 5,
          maxR: 34,
          color: colorFor(ev.colorKey),
          alpha: 0.55,
          life: 0,
          maxLife: 0.48,
          lineWidth: 1.8,
        });
        break;
      }
      case 'filament_complete': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 8,
          maxR: Math.max(54, minDim * 0.14),
          color: colorFor(ev.colorKey),
          alpha: 0.58,
          life: 0,
          maxLife: 0.72,
          lineWidth: 2,
        });
        this.popups.push({
          x: ev.x,
          y: ev.y,
          oy: -18,
          text: `+${formatNumber(ev.flow)}`,
          sub: 'Chain',
          color: colorFor(ev.colorKey),
          life: 0,
          maxLife: 1.15,
          size: 13,
        });
        break;
      }
      case 'geode_crack': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 10,
          maxR: Math.max(46, minDim * 0.11),
          color: colorFor(ev.colorKey),
          alpha: 0.65,
          life: 0,
          maxLife: 0.48,
          lineWidth: 2.2,
        });
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
          const spd = 65 + Math.random() * 70;
          this.shards.push({
            x: this._px(ev.x),
            y: this._py(ev.y),
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 8,
            size: 4 + Math.random() * 4,
            color: i % 2 === 0 ? PALETTE.ink : colorFor(ev.colorKey),
            alpha: 0.75,
            life: 0,
            maxLife: 0.55,
          });
        }
        break;
      }
      case 'geode_shatter': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 12,
          maxR: Math.max(82, minDim * 0.22),
          color: colorFor(ev.colorKey),
          alpha: 0.68,
          life: 0,
          maxLife: 0.85,
          lineWidth: 2.4,
        });
        const count = 12 + ev.tier * 4;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
          const spd = 75 + Math.random() * 140;
          this.shards.push({
            x: this._px(ev.x),
            y: this._py(ev.y),
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 10,
            size: 5 + Math.random() * (4 + ev.tier * 1.5),
            color: i % 3 === 0 ? PALETTE.ochre : i % 3 === 1 ? colorFor(ev.colorKey) : PALETTE.ink,
            alpha: 0.85,
            life: 0,
            maxLife: 0.78 + Math.random() * 0.28,
          });
        }
        this.popups.push({
          x: ev.x,
          y: ev.y,
          oy: -36,
          text: `+${formatNumber(ev.flow)}`,
          sub: `T${ev.tier} · ${ev.shardCount} motes`,
          color: PALETTE.ink,
          life: 0,
          maxLife: 1.45,
          size: 14,
        });
        break;
      }
      case 'anchor_bank': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 14,
          maxR: Math.max(78, minDim * 0.19),
          color: colorFor(ev.colorKey),
          alpha: 0.65,
          life: 0,
          maxLife: 0.78,
          lineWidth: 2.2,
        });
        // Per-anchor vertical stagger prevents stacking collisions!
        const prev = this._anchorPopupTimes.get(ev.anchorId) || [];
        const active = prev.filter((t) => now - t < 1.15);
        const slot = Math.min(3, active.length);
        active.push(now);
        this._anchorPopupTimes.set(ev.anchorId, active);

        const label = ev.multiplier > 1.05
          ? `+${formatNumber(ev.flow)} · ${ev.multiplier.toFixed(1)}×`
          : `+${formatNumber(ev.flow)}`;
        this.popups.push({
          x: ev.x,
          y: ev.y,
          oy: -42 - slot * 22,
          text: label,
          sub: null,
          color: PALETTE.ink,
          life: 0,
          maxLife: 1.38,
          size: 13.5,
          badge: true,
        });
        break;
      }
      case 'anchor_levelup': {
        // Place Ring level-up cleanly BELOW the Anchor so it never collides with bank popups above!
        const prev = this._anchorLevelTimes.get(ev.anchorId) || [];
        const active = prev.filter((t) => now - t < 1.4);
        const slot = Math.min(2, active.length);
        active.push(now);
        this._anchorLevelTimes.set(ev.anchorId, active);

        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 16,
          maxR: Math.max(92, minDim * 0.23),
          color: PALETTE.ochre,
          alpha: 0.7,
          life: 0,
          maxLife: 0.95,
          lineWidth: 2.2,
        });
        this.popups.push({
          x: ev.x,
          y: ev.y,
          oy: 38 + slot * 20,
          vy: 14,
          text: `Ring ${ev.ring}`,
          sub: null,
          color: PALETTE.ochre,
          life: 0,
          maxLife: 1.55,
          size: 12.5,
          badge: true,
        });
        break;
      }
      case 'harmonic_pulse': {
        this.pulses.push({
          fromX: ev.fromX,
          fromY: ev.fromY,
          toX: ev.toX,
          toY: ev.toY,
          color: colorFor(ev.colorKey),
          t: 0,
          dur: 0.52,
        });
        break;
      }
      case 'orb_bounce': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 10,
          maxR: Math.max(46, minDim * 0.105),
          color: colorFor(ev.colorKey),
          alpha: 0.55,
          life: 0,
          maxLife: 0.5,
          lineWidth: 1.8,
        });
        break;
      }
      case 'prism_split': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 8,
          maxR: Math.max(66, minDim * 0.16),
          color: PALETTE.ochre,
          alpha: 0.78,
          life: 0,
          maxLife: 0.65,
          lineWidth: 2.4,
        });
        break;
      }
      case 'dawn_cascade': {
        this.ripples.push({
          x: ev.x,
          y: ev.y,
          r: 14,
          maxR: Math.max(180, minDim * 0.58),
          color: PALETTE.ochre,
          alpha: 0.65,
          life: 0,
          maxLife: 1.35,
          lineWidth: 2.6,
        });
        break;
      }
      case 'shift_complete': {
        this.ripples.push({
          x: 0.5,
          y: 0.5,
          r: 20,
          maxR: Math.max(this.width, this.height) * 0.65,
          color: PALETTE.ochre,
          alpha: 0.55,
          life: 0,
          maxLife: 1.5,
          lineWidth: 3,
        });
        break;
      }
      default:
        break;
    }
  }

  stepEffects(dt) {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life += dt;
      if (r.life >= r.maxLife) this.ripples.splice(i, 1);
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.shards.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const damp = Math.exp(-dt * 3.1);
      s.vx *= damp;
      s.vy *= damp;
      s.rot += s.vr * dt;
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.t += dt / p.dur;
      if (p.t >= 1) this.pulses.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life += dt;
      if (p.life >= p.maxLife) this.popups.splice(i, 1);
    }
  }

  render(dt) {
    this.resize();
    this.stepEffects(dt);

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const time = this.engine.time;
    const minDim = this._scale();

    // 1. Warm stone-paper surface + subtle concentric compass rings
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(42, 41, 39, 0.032)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * (0.17 * i), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Constellation harmonic edges
    const edges = this.engine.getEdges();
    ctx.save();
    ctx.lineWidth = 1.2;
    for (const [aIdx, bIdx] of edges) {
      const a = this.engine.anchors[aIdx];
      const b = this.engine.anchors[bIdx];
      if (!a || !b) continue;
      const glow = Math.min(1, (a.polish + b.polish) * 0.35);
      ctx.strokeStyle = `rgba(42, 41, 39, ${(0.08 + glow * 0.14).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(this._px(a.x), this._py(a.y));
      ctx.lineTo(this._px(b.x), this._py(b.y));
      ctx.stroke();
    }
    ctx.restore();

    // 3. Traveling Harmonic Pulses along constellation edges
    for (const p of this.pulses) {
      const px = this._px(p.fromX + (p.toX - p.fromX) * p.t);
      const py = this._py(p.fromY + (p.toY - p.fromY) * p.t);
      const fade = Math.sin(p.t * Math.PI);
      ctx.save();
      ctx.fillStyle = hexToRgba(p.color, 0.85 * fade);
      ctx.beginPath();
      ctx.arc(px, py, 4.5 + fade * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(p.color, 0.35 * fade);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 9 + fade * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Ripples behind entities
    for (const r of this.ripples) {
      const p = r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - p, 2.6);
      const rad = r.r + (r.maxR - r.r) * ease;
      const alpha = r.alpha * (1 - p);
      ctx.save();
      ctx.strokeStyle = hexToRgba(r.color, Math.max(0, alpha));
      ctx.lineWidth = r.lineWidth * (1 - p * 0.45);
      ctx.beginPath();
      ctx.arc(this._px(r.x), this._py(r.y), rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Magnetic Silk Tether (zero-text banking affordance!)
    const ribbonCount = this.engine.ribbon.motes.length;
    if (ribbonCount > 0 && this.engine.ribbon.nearestAnchorId != null) {
      const anchor = this.engine.anchors[this.engine.ribbon.nearestAnchorId];
      const tetherR = this.engine.getMagneticTetherRadius();
      if (anchor && this.engine.ribbon.nearestAnchorDist <= tetherR) {
        const strength = 1 - this.engine.ribbon.nearestAnchorDist / tetherR;
        const ax = this._px(anchor.x);
        const ay = this._py(anchor.y);
        const px = this._px(this.engine.pointer.x);
        const py = this._py(this.engine.pointer.y);
        const midX = (ax + px) * 0.5 + (py - ay) * 0.08;
        const midY = (ay + py) * 0.5 - (px - ax) * 0.08;
        ctx.save();
        ctx.strokeStyle = hexToRgba(colorFor(anchor.colorKey), 0.16 + strength * 0.42);
        ctx.lineWidth = 1.4 + strength * 1.8;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -time * 28;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(midX, midY, ax, ay);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Filament Chains (elastic curved beads)
    for (const chain of this.engine.filaments) {
      const cHex = colorFor(chain.colorKey);
      const remaining = chain.beads.filter((b) => !b.snapped);
      if (remaining.length >= 2) {
        ctx.save();
        ctx.strokeStyle = hexToRgba(cHex, 0.34);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        remaining.forEach((b, idx) => {
          const bx = this._px(b.x) + Math.cos(time * 1.8 + b.phase) * 1.6;
          const by = this._py(b.y) + Math.sin(time * 1.5 + b.phase) * 1.6;
          if (idx === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        });
        ctx.stroke();
        ctx.restore();
      }
      for (const b of remaining) {
        const bx = this._px(b.x) + Math.cos(time * 1.8 + b.phase) * 1.6;
        const by = this._py(b.y) + Math.sin(time * 1.5 + b.phase) * 1.6;
        ctx.save();
        ctx.fillStyle = PALETTE.bg;
        ctx.beginPath();
        ctx.arc(bx, by, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = cHex;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 6.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = cHex;
        ctx.beginPath();
        ctx.arc(bx, by, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 7. Drift Motes
    for (const m of this.engine.motes) {
      const mx = this._px(m.x);
      const my = this._py(m.y);
      const cHex = colorFor(m.colorKey);
      const bob = Math.sin(time * 2.2 + m.phase) * 0.7;
      const r = Math.max(3.6, m.radius * minDim * 0.92) + bob * 0.35;
      ctx.save();
      ctx.fillStyle = hexToRgba(cHex, m.source === 'geode' ? 0.24 : 0.14);
      ctx.beginPath();
      ctx.arc(mx, my, r * 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cHex;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(mx - r * 0.25, my - r * 0.25, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Crystal Geodes (3 clearly distinct geometric tiers!)
    for (const g of this.engine.geodes) {
      this._drawGeode(ctx, g, time, minDim);
    }

    // 9. Autonomous Echo Wisps
    for (const wisp of this.engine.wisps) {
      const cHex = colorFor(wisp.colorKey);
      if (wisp.trail.length >= 2) {
        ctx.save();
        ctx.strokeStyle = hexToRgba(cHex, 0.22);
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        wisp.trail.forEach((p, idx) => {
          const px = this._px(p.x);
          const py = this._py(p.y);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }
      const wx = this._px(wisp.x);
      const wy = this._py(wisp.y);
      ctx.save();
      ctx.fillStyle = hexToRgba(cHex, 0.22);
      ctx.beginPath();
      ctx.arc(wx, wy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FAF9F6';
      ctx.strokeStyle = cHex;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(wx, wy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 10. Permanent Evolving Anchor Nodes
    for (const a of this.engine.anchors) {
      this._drawAnchor(ctx, a, time, ribbonCount > 0, this.engine.dawnCascadeReady);
    }

    // 11. Physical Kinetic Echo Orbs & Prism Splitters
    for (const orb of this.engine.echoOrbs) {
      this._drawEchoOrb(ctx, orb, time);
    }

    // 12. Geode fracture shards
    for (const s of this.shards) {
      const p = s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = hexToRgba(s.color, Math.max(0, s.alpha * (1 - p)));
      ctx.beginPath();
      ctx.moveTo(0, -s.size);
      ctx.lineTo(s.size * 0.78, s.size * 0.68);
      ctx.lineTo(-s.size * 0.72, s.size * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 13. Player Cursor Halo & Swirling Spring Ribbon Wake
    this._drawPointerAndRibbon(ctx, time, minDim);

    // 14. Collision-Free Floating Popups
    for (const pop of this.popups) {
      const p = pop.life / pop.maxLife;
      const alpha = p < 0.14 ? p / 0.14 : Math.max(0, 1 - (p - 0.14) / 0.86);
      const driftY = (pop.vy != null ? pop.vy : -18) * Math.pow(p, 0.72);
      const x = this._px(pop.x);
      const y = this._py(pop.y) + pop.oy + driftY;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${pop.size || 13}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

      if (pop.badge) {
        const metrics = ctx.measureText(pop.text);
        const bw = metrics.width + 14;
        const bh = (pop.size || 13) + 8;
        ctx.fillStyle = `rgba(250, 249, 246, ${(0.88 * alpha).toFixed(3)})`;
        ctx.strokeStyle = `rgba(42, 41, 39, ${(0.08 * alpha).toFixed(3)})`;
        ctx.lineWidth = 1;
        this._roundRect(ctx, x - bw / 2, y - bh / 2, bw, bh, bh / 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = hexToRgba(pop.color || PALETTE.ink, alpha);
      ctx.fillText(pop.text, x, y);

      if (pop.sub) {
        ctx.font = `500 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillStyle = hexToRgba(PALETTE.muted, alpha * 0.92);
        ctx.fillText(pop.sub, x, y + 19);
      }
      ctx.restore();
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  _drawPolygon(ctx, radius, sides) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  _drawStar(ctx, outerR, innerR, points) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (Math.PI * i) / points - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  _drawGeode(ctx, g, time, minDim) {
    const x = this._px(g.x);
    const y = this._py(g.y);
    const r = Math.max(16, g.radius * minDim * 0.92) * (1 + g.shatterPulse * 0.14);
    const cHex = colorFor(g.colorKey);
    const breath = 1 + Math.sin(time * 2.1 + g.rot) * 0.04;

    ctx.save();
    ctx.translate(x, y);

    // Outer ambient bloom
    ctx.fillStyle = hexToRgba(cHex, g.tier === 3 ? 0.16 : 0.10);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.48 * breath, 0, Math.PI * 2);
    ctx.fill();

    // Tier 2+: subtle twin ring halo
    if (g.tier >= 2) {
      ctx.strokeStyle = hexToRgba(cHex, 0.34);
      ctx.lineWidth = 1.3;
      ctx.setLineDash(g.tier === 3 ? [5, 5] : []);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, time * 0.25, time * 0.25 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.rotate(g.rot);

    // Crystal shell
    this._drawPolygon(ctx, r, g.sides);
    ctx.fillStyle = hexToRgba(cHex, g.tier === 3 ? 0.28 : 0.22);
    ctx.fill();
    ctx.strokeStyle = g.tier === 3 ? PALETTE.ink : cHex;
    ctx.lineWidth = g.tier === 3 ? 2.2 : 1.9;
    ctx.stroke();

    // Inner facet polygon
    ctx.rotate(-g.rot * (g.tier === 3 ? 1.8 : 0.4));
    if (g.tier === 3) {
      this._drawStar(ctx, r * 0.62, r * 0.32, 6);
      ctx.fillStyle = hexToRgba(PALETTE.ochre, 0.42);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      this._drawPolygon(ctx, r * 0.56, g.sides);
      ctx.strokeStyle = hexToRgba(PALETTE.bg, 0.72);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Crisp white fracture fissures after first pass!
    if (g.cracks > 0) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, -r * 0.22);
      ctx.lineTo(-r * 0.08, r * 0.05);
      ctx.lineTo(r * 0.72, -r * 0.40);
      ctx.moveTo(-r * 0.08, r * 0.05);
      ctx.lineTo(r * 0.28, r * 0.80);
      ctx.stroke();
    }

    ctx.restore();

    // Subtle tier pip badge below higher-tier geodes (T2 / T3)
    if (g.tier >= 2) {
      ctx.save();
      ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hexToRgba(PALETTE.ink, 0.58);
      ctx.fillText(`T${g.tier}`, x, y + r + 11);
      ctx.restore();
    }
  }

  _drawAnchor(ctx, a, time, hasRibbon, dawnReady) {
    const x = this._px(a.x);
    const y = this._py(a.y);
    const cHex = colorFor(a.colorKey);
    const tier = getGeometryTier(a.ring);
    const baseR = 14 + Math.min(8, tier * 1.4);
    const pulse = a.pulse || 0;

    ctx.save();
    ctx.translate(x, y);

    // Inviting breathing bank ring whenever player holds motes or Dawn Cascade is ready
    if (hasRibbon || dawnReady) {
      const wave = 0.5 + 0.5 * Math.sin(time * (dawnReady ? 4.2 : 3.2) + a.phase);
      const inviteColor = dawnReady ? PALETTE.ochre : cHex;
      ctx.strokeStyle = hexToRgba(inviteColor, (dawnReady ? 0.24 : 0.16) + wave * 0.26);
      ctx.lineWidth = dawnReady ? 2.0 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 10 + wave * 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Soft local polish halo
    ctx.fillStyle = hexToRgba(cHex, 0.08 + a.polish * 0.14 + pulse * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 1.78 + pulse * 10, 0, Math.PI * 2);
    ctx.fill();

    // Subtle outer XP ring arc (shows distance to next Ring!)
    const xpTarget = Math.round(28 + (a.ring - 1) * 34 + Math.pow(a.ring - 1, 1.85) * 18);
    const xpRatio = Math.min(1, a.xp / Math.max(1, xpTarget));
    ctx.strokeStyle = 'rgba(42, 41, 39, 0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, baseR + 6, 0, Math.PI * 2);
    ctx.stroke();
    if (xpRatio > 0.01) {
      ctx.strokeStyle = hexToRgba(cHex, 0.72);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 6, -Math.PI / 2, -Math.PI / 2 + xpRatio * Math.PI * 2);
      ctx.stroke();
    }

    // Anchor crisp surface disc
    ctx.fillStyle = '#FAF9F6';
    ctx.beginPath();
    ctx.arc(0, 0, baseR + pulse * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Evolving permanent geometry tier (Circle → Double Ring → Diamond → Hex → 8-Star → Orbit Star)
    ctx.strokeStyle = cHex;
    ctx.lineWidth = 2;
    if (tier === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tier === 1) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.66, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tier === 2) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.rotate(time * 0.14);
      this._drawPolygon(ctx, baseR * 0.72, 4);
      ctx.stroke();
      ctx.restore();
    } else if (tier === 3) {
      this._drawPolygon(ctx, baseR, 6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.56, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tier === 4) {
      this._drawStar(ctx, baseR * 1.05, baseR * 0.68, 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.48, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.rotate(time * 0.18);
      this._drawStar(ctx, baseR * 1.08, baseR * 0.68, 8);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.64, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center seed dot
    ctx.fillStyle = cHex;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 + pulse * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Subtle Ring numeral cleanly tucked below outer arc
    if (a.ring > 1) {
      ctx.save();
      ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(42, 41, 39, 0.48)';
      ctx.fillText(`R${a.ring}`, x, y + baseR + 15);
      ctx.restore();
    }
  }

  _drawEchoOrb(ctx, orb, time) {
    const cHex = colorFor(orb.colorKey);
    if (orb.trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < orb.trail.length - 1; i++) {
        const p1 = orb.trail[i];
        const p2 = orb.trail[i + 1];
        const frac = 1 - i / orb.trail.length;
        ctx.strokeStyle = hexToRgba(cHex, frac * (orb.isPrism ? 0.56 : 0.42));
        ctx.lineWidth = frac * (orb.mini ? 3.5 : 5.5);
        ctx.beginPath();
        ctx.moveTo(this._px(p1.x), this._py(p1.y));
        ctx.lineTo(this._px(p2.x), this._py(p2.y));
        ctx.stroke();
      }
      ctx.restore();
    }

    const x = this._px(orb.x);
    const y = this._py(orb.y);
    const r = orb.mini ? 4.8 : orb.isPrism ? 8.2 : 6.6;

    ctx.save();
    ctx.translate(x, y);
    if (orb.isPrism) {
      ctx.rotate(time * 2.6);
      this._drawStar(ctx, r * 1.45, r * 0.72, 4);
      ctx.fillStyle = hexToRgba(PALETTE.ochre, 0.34);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = hexToRgba(cHex, 0.24);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FAF9F6';
      ctx.strokeStyle = cHex;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = orb.isPrism ? PALETTE.ochre : cHex;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPointerAndRibbon(ctx, time, minDim) {
    const ptr = this.engine.pointer;
    const ribbon = this.engine.ribbon;

    // Silky tapered wake curve
    if (ribbon.points.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      const hasMotes = ribbon.motes.length > 0;
      const strokeHex = hasMotes ? PALETTE.ochre : PALETTE.ink;
      for (let i = 0; i < ribbon.points.length - 1; i++) {
        const a = ribbon.points[i];
        const b = ribbon.points[i + 1];
        const frac = 1 - i / ribbon.points.length;
        const ageFade = Math.max(0, 1 - a.age / 0.75);
        ctx.strokeStyle = hexToRgba(strokeHex, frac * ageFade * (hasMotes ? 0.45 : 0.14));
        ctx.lineWidth = frac * (hasMotes ? Math.min(8, 2.5 + ribbon.motes.length * 0.25) : 2.2);
        ctx.beginPath();
        ctx.moveTo(this._px(a.x), this._py(a.y));
        ctx.lineTo(this._px(b.x), this._py(b.y));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Orbiting collected motes trailing along the ribbon
    if (ribbon.motes.length > 0) {
      const px = this._px(ptr.x);
      const py = this._py(ptr.y);
      const show = Math.min(20, ribbon.motes.length);
      for (let i = 0; i < show; i++) {
        const rm = ribbon.motes[ribbon.motes.length - 1 - i];
        const spineIdx = Math.min(ribbon.points.length - 1, Math.floor((i / show) * Math.max(1, ribbon.points.length - 1)));
        const anchorPt = ribbon.points[spineIdx] || ptr;
        const ox = this._px(anchorPt.x) + Math.cos(time * 4.5 + rm.orbitPhase + i * 0.9) * (6 + i * 0.7);
        const oy = this._py(anchorPt.y) + Math.sin(time * 4.1 + rm.orbitPhase + i * 0.9) * (6 + i * 0.7);
        ctx.save();
        ctx.fillStyle = colorFor(rm.colorKey);
        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(2.6, 4.2 - i * 0.08), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Live Ribbon multiplier whisper beside cursor
      if (ptr.active) {
        const mult = this.engine.getRibbonMultiplier();
        ctx.save();
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(42, 41, 39, 0.72)';
        ctx.fillText(`${mult.toFixed(1)}×`, px + 18, py - 14);
        ctx.restore();
      }
    }

    // Soft translucent sweep halo around pointer
    if (ptr.active) {
      const sweepPx = this.engine.getSweepRadius() * minDim;
      ctx.save();
      ctx.fillStyle = ribbon.motes.length > 0
        ? 'rgba(212, 163, 89, 0.08)'
        : 'rgba(42, 41, 39, 0.035)';
      ctx.strokeStyle = ribbon.motes.length > 0
        ? 'rgba(212, 163, 89, 0.34)'
        : 'rgba(42, 41, 39, 0.14)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(this._px(ptr.x), this._py(ptr.y), Math.max(18, sweepPx), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
