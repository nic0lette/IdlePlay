/**
 * Drift — Procedural Web Audio Synthesizer
 * Warm D-major pentatonic kalimba/marimba chimes with gentle stereo panning and density throttling.
 */

const PENTATONIC = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.00, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.00, // A5
  987.77, // B5
];

const MUTE_KEY = 'drift_muted';

export class DriftAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this._lastMote = 0;
    this._lastBounce = 0;
    this._lastFilament = 0;

    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.28;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(next) {
    this.muted = Boolean(next);
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.28, now, 0.03);
    }
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  _note(freq, opts = {}) {
    if (this.muted || !this.ctx || !this.master || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + (opts.delay || 0);
    const duration = opts.duration || 0.42;
    const gainPeak = opts.gain || 0.16;
    const pan = Number.isFinite(opts.x) ? Math.max(-0.55, Math.min(0.55, (opts.x - 0.5) * 1.1)) : 0;

    // Gentle low-pass warm body
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.cutoff || 2100, now);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + (opts.attack || 0.008));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const osc1 = this.ctx.createOscillator();
    osc1.type = opts.type || 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * (opts.overtone || 2), now);
    const overGain = this.ctx.createGain();
    overGain.gain.setValueAtTime(opts.overtoneGain ?? 0.09, now);

    osc1.connect(filter);
    osc2.connect(overGain);
    overGain.connect(filter);
    filter.connect(env);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, now);
      env.connect(panner);
      panner.connect(this.master);
    } else {
      env.connect(this.master);
    }

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.04);
    osc2.stop(now + duration + 0.04);
  }

  _chord(indices, opts = {}) {
    indices.forEach((idx, i) => {
      const freq = PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, idx))];
      this._note(freq, {
        ...opts,
        delay: (opts.delay || 0) + i * (opts.spread || 0.055),
        gain: (opts.gain || 0.14) * (i === 0 ? 1 : 0.86),
      });
    });
  }

  handleEvent(ev) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();

    switch (ev.type) {
      case 'mote_pickup': {
        if (nowMs - this._lastMote < 38) return;
        this._lastMote = nowMs;
        const idx = ev.source === 'orb'
          ? 5 + Math.floor(Math.random() * 4)
          : Math.min(PENTATONIC.length - 1, Math.floor((ev.ribbonCount || 1) / 3) % 7);
        this._note(PENTATONIC[idx], {
          x: ev.x,
          gain: ev.source === 'orb' ? 0.06 : 0.09,
          duration: 0.28,
          overtoneGain: 0.05,
        });
        break;
      }
      case 'filament_snap': {
        if (nowMs - this._lastFilament < 35) return;
        this._lastFilament = nowMs;
        const idx = Math.min(PENTATONIC.length - 1, 2 + (ev.step || 1) - 1);
        this._note(PENTATONIC[idx], {
          x: ev.x,
          gain: 0.13,
          duration: 0.36,
          overtoneGain: 0.12,
        });
        break;
      }
      case 'filament_complete': {
        this._chord([3, 5, 7], { x: ev.x, gain: 0.11, duration: 0.55, spread: 0.045 });
        break;
      }
      case 'geode_crack': {
        this._note(PENTATONIC[4 + Math.min(2, (ev.tier || 1) - 1)], {
          x: ev.x,
          type: 'triangle',
          gain: 0.15,
          duration: 0.32,
          cutoff: 2600,
          overtone: 2.5,
          overtoneGain: 0.14,
        });
        break;
      }
      case 'geode_shatter': {
        const chord = ev.tier === 3 ? [0, 3, 5, 7, 9] : ev.tier === 2 ? [0, 3, 5, 7] : [0, 2, 5];
        this._chord(chord, { x: ev.x, gain: 0.14, duration: 0.72, spread: 0.04, cutoff: 2800 });
        break;
      }
      case 'anchor_bank': {
        const big = (ev.count || 0) >= 12;
        const chord = big ? [0, 3, 5, 7] : (ev.count || 0) >= 6 ? [0, 2, 5] : [0, 3];
        this._chord(chord, { x: ev.x, gain: 0.15, duration: 0.68, spread: 0.05 });
        break;
      }
      case 'orb_bounce': {
        if (nowMs - this._lastBounce < 48) return;
        this._lastBounce = nowMs;
        const idx = Math.min(PENTATONIC.length - 1, 3 + ((ev.bounceIndex || 1) % 6));
        this._note(PENTATONIC[idx], {
          x: ev.x,
          gain: 0.095,
          duration: 0.38,
          overtone: 2,
          overtoneGain: 0.11,
        });
        break;
      }
      case 'prism_split': {
        this._chord([5, 7, 9], { x: ev.x, gain: 0.11, duration: 0.56, spread: 0.032, cutoff: 3200 });
        break;
      }
      case 'dawn_cascade': {
        this._chord([0, 2, 3, 5, 7, 9], { x: ev.x, gain: 0.14, duration: 1.05, spread: 0.065, cutoff: 3000 });
        break;
      }
      case 'anchor_levelup': {
        this._chord([2, 5, 8], { x: ev.x, gain: 0.12, duration: 0.62, spread: 0.05 });
        break;
      }
      case 'upgrade_bought': {
        this._chord([1, 3, 5], { x: 0.5, gain: 0.12, duration: 0.52, spread: 0.048 });
        break;
      }
      case 'shift_complete': {
        this._chord([0, 2, 3, 5, 7, 8, 9], { x: 0.5, gain: 0.15, duration: 1.25, spread: 0.07 });
        break;
      }
      default:
        break;
    }
  }
}
