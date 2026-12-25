/**
 * Adaptive treatment selection: analysis report → bounded settings + plain-language reasons.
 *
 * Every parameter is derived from a measurement and then clamped by `ENHANCE_BOUNDS`,
 * which is also what the UI sliders use, so a hand-edited value can never leave the
 * safe range either. The guardrails are the bounds themselves:
 *   - EQ boosts ≤ +3 dB, cuts ≥ −6 dB; the planner itself never cuts more than 4 dB.
 *   - De-noise reduction ≤ 12 dB (planner ≤ 10 dB) — a floor, never a gate.
 *   - High-pass ≤ 90 Hz; compressor ratio ≤ 3:1.
 *   - Output gain ≤ +12 dB, and never so much that the limiter would take more than
 *     `MAX_LIMITING_DB` off the loudest peak.
 */

import { TONAL_THRESHOLDS } from './analyze.js';
import { DEFAULT_CEILING_DBTP } from '../dsp/true-peak.js';
import { DECLIP_BOUNDS_MS } from './declip.js';
import { DEESS_DEFAULTS } from './deess.js';
import { HUM } from './hum.js';


export const ENHANCE_BOUNDS = {
  declipMaxRunMs: { min: DECLIP_BOUNDS_MS.min, max: DECLIP_BOUNDS_MS.max, step: DECLIP_BOUNDS_MS.step },
  highpassHz: { min: 20, max: 90, step: 1 },
  humQ: { min: 10, max: 60, step: 1 },
  humHarmonics: { min: 1, max: HUM.maxHarmonic, step: 1 },
  denoiseDb: { min: 0, max: 12, step: 0.5 },
  eqGainDb: { min: -6, max: 3, step: 0.5 },
  eqFreqHz: { min: 40, max: 16000, step: 1 },
  eqQ: { min: 0.3, max: 4, step: 0.1 },
  deessFreqHz: { min: 4000, max: 10000, step: 100 },
  deessThresholdDb: { min: -30, max: 0, step: 0.5 },
  deessMaxReductionDb: { min: 0, max: 10, step: 0.5 },
  compThresholdDb: { min: -50, max: 0, step: 0.5 },
  compRatio: { min: 1, max: 3, step: 0.1 },
  compAttackMs: { min: 1, max: 100, step: 1 },
  compReleaseMs: { min: 20, max: 1000, step: 10 },
  width: { min: 0, max: 1.5, step: 0.05 },
  wet: { min: 0, max: 1, step: 0.05 },
  targetLufs: { min: -24, max: -10, step: 0.5 },
  ceilingDbtp: { min: -3, max: -0.5, step: 0.1 },
  maxGainDb: { min: 0, max: 12, step: 0.5 },
}         ;

/** The limiter may shave at most this much off the loudest peak; past it the gain is reduced instead. */
export const MAX_LIMITING_DB = 4;
export const DEFAULT_TARGET_LUFS = -16;

const STEREO_MODES                        = ['keep', 'left-to-both', 'right-to-both', 'mono-sum', 'invert-right'];

const clamp = (v        , b                                                )         =>
  Number.isFinite(v) ? Math.min(b.max, Math.max(b.min, v)) : b.min;
const r1 = (v        )         => Math.round(v * 10) / 10;

/** Everything off: rendering these settings returns the input unchanged (apart from the ceiling trim). */
export function neutralSettings()                  {
  return {
    declip: { enabled: false, maxRunMs: DECLIP_BOUNDS_MS.default },
    dc: { enabled: false },
    highpass: { enabled: false, freqHz: 30, order: 2 },
    hum: { enabled: false, fundamentalHz: 60, harmonics: 3, q: 30 },
    denoise: { enabled: false, reductionDb: 6 },
    eq: { enabled: false, bands: [] },
    deess: { enabled: false, freqHz: DEESS_DEFAULTS.freqHz, thresholdDb: DEESS_DEFAULTS.thresholdDb, maxReductionDb: DEESS_DEFAULTS.maxReductionDb },
    compressor: { enabled: false, thresholdDb: -24, ratio: 1.5, attackMs: 15, releaseMs: 200 },
    stereo: { enabled: false, mode: 'keep', width: 1 },
    mix: { wet: 1 },
    output: { enabled: false, targetLufs: DEFAULT_TARGET_LUFS, ceilingDbtp: DEFAULT_CEILING_DBTP, maxGainDb: 12 },
  };
}

/** Forces every value into `ENHANCE_BOUNDS`. Idempotent. */
export function clampSettings(s                 )                  {
  const B = ENHANCE_BOUNDS;
  return {
    declip: { enabled: !!s.declip.enabled, maxRunMs: clamp(s.declip.maxRunMs, B.declipMaxRunMs) },
    dc: { enabled: !!s.dc.enabled },
    highpass: { enabled: !!s.highpass.enabled, freqHz: clamp(s.highpass.freqHz, B.highpassHz), order: s.highpass.order === 4 ? 4 : 2 },
    hum: {
      enabled: !!s.hum.enabled,
      fundamentalHz: s.hum.fundamentalHz === 50 ? 50 : 60,
      harmonics: Math.round(clamp(s.hum.harmonics, B.humHarmonics)),
      q: clamp(s.hum.q, B.humQ),
    },
    denoise: { enabled: !!s.denoise.enabled, reductionDb: clamp(s.denoise.reductionDb, B.denoiseDb) },
    eq: {
      enabled: !!s.eq.enabled,
      bands: s.eq.bands.slice(0, 6).map((b) => ({
        kind: b.kind === 'lowshelf' || b.kind === 'highshelf' ? b.kind : 'peak',
        freqHz: clamp(b.freqHz, B.eqFreqHz),
        gainDb: clamp(b.gainDb, B.eqGainDb),
        q: clamp(b.q, B.eqQ),
        purpose: String(b.purpose),
      })),
    },
    deess: {
      enabled: !!s.deess.enabled,
      freqHz: clamp(s.deess.freqHz, B.deessFreqHz),
      thresholdDb: clamp(s.deess.thresholdDb, B.deessThresholdDb),
      maxReductionDb: clamp(s.deess.maxReductionDb, B.deessMaxReductionDb),
    },
    compressor: {
      enabled: !!s.compressor.enabled,
      thresholdDb: clamp(s.compressor.thresholdDb, B.compThresholdDb),
      ratio: clamp(s.compressor.ratio, B.compRatio),
      attackMs: clamp(s.compressor.attackMs, B.compAttackMs),
      releaseMs: clamp(s.compressor.releaseMs, B.compReleaseMs),
    },
    stereo: {
      enabled: !!s.stereo.enabled,
      mode: STEREO_MODES.includes(s.stereo.mode) ? s.stereo.mode : 'keep',
      width: clamp(s.stereo.width, B.width),
    },
    mix: { wet: clamp(s.mix.wet, B.wet) },
    output: {
      enabled: !!s.output.enabled,
      targetLufs: clamp(s.output.targetLufs, B.targetLufs),
      ceilingDbtp: clamp(s.output.ceilingDbtp, B.ceilingDbtp),
      maxGainDb: clamp(s.output.maxGainDb, B.maxGainDb),
    },
  };
}

/**
 * Builds the track-specific plan. `master` may shape tone and level; `pre-separation`
 * only corrects faults that hurt a separation model (DC, rumble, hum, strong noise,
 * a dead or inverted channel) and leaves tone, dynamics and level alone so the
 * stems still sum to what was recorded, minus the faults.
 */
export function planTreatment(report                , purpose              = 'master')                {
  const base = neutralSettings();
  const explanations                = [];
  const untreated                = [];
  const has = (id        ) => report.findings.find((f) => f.id === id);
  const master = purpose === 'master';

  if (report.silent) {
    untreated.push({ stage: 'output', text: 'The recording is silent, so nothing is applied.' });
    return { purpose, settings: base, explanations, untreated };
  }

  // Declip — a fault fix, so it belongs to both plans. Runs first: every later stage
  // (DC, filters, de-noise) would smear the flat plateaus the detector looks for.
  let declip = base.declip;
  const clipping = has('clipping');
  if (clipping) {
    declip = { enabled: true, maxRunMs: DECLIP_BOUNDS_MS.default };
    const longer = report.longestClipMs > DECLIP_BOUNDS_MS.default;
    explanations.push({
      stage: 'declip',
      text: `Rebuild ${report.clipEvents} clipped peak${report.clipEvents === 1 ? '' : 's'} up to ${DECLIP_BOUNDS_MS.default} ms long from the waveform around them${longer ? ` (the longest is ${r1(report.longestClipMs)} ms; longer ones stay as recorded)` : ''}. The rebuilt peaks rise above the old clip level, so the output stage brings them back under the ceiling.`,
    });
  }

  // DC
  const dc = { enabled: !!has('dc-offset') };
  if (dc.enabled) explanations.push({ stage: 'dc', text: `Remove the DC offset (${Math.max(...report.dcOffset.map(Math.abs)).toFixed(3)} of full scale).` });

  // High-pass
  let highpass = base.highpass;
  const rumble = report.tonal.rumble;
  if (has('rumble') && rumble !== null) {
    const strong = rumble > -3;
    const freqHz = clamp(strong ? 60 : 40, { min: 20, max: master ? 90 : 35 });
    highpass = { enabled: true, freqHz, order: strong ? 4 : 2 };
    explanations.push({ stage: 'highpass', text: `High-pass at ${freqHz} Hz (${strong ? 24 : 12} dB/oct): energy below 40 Hz is ${r1(rumble)} dB/oct against the reference.` });
  }

  // Hum
  let hum = base.hum;
  if (report.hum) {
    const harmonics = Math.min(HUM.maxHarmonic, Math.max(2, ...report.hum.harmonics));
    hum = { enabled: true, fundamentalHz: report.hum.fundamentalHz, harmonics, q: 30 };
    explanations.push({ stage: 'hum', text: `Notch ${report.hum.fundamentalHz} Hz and ${harmonics - 1} harmonic${harmonics > 2 ? 's' : ''} (Q 30, each notch ~${Math.round(report.hum.fundamentalHz / 30)} Hz wide at its −3 dB points).` });
  }

  // De-noise
  let denoise = base.denoise;
  const noise = has('noise');
  if (noise && report.noiseProfile && report.noiseFloorDb !== null && report.signalLevelDb !== null) {
    const snr = report.signalLevelDb - report.noiseFloorDb;
    const wanted = snr < 25 ? 10 : snr < 32 ? 8 : 6;
    const reductionDb = master ? wanted : Math.min(6, wanted);
    if (master || noise.severity === 'major') {
      denoise = { enabled: true, reductionDb };
      explanations.push({ stage: 'denoise', text: `Reduce the steady background noise by up to ${reductionDb} dB (noise floor ${r1(report.noiseFloorDb)} dBFS, ${r1(snr)} dB below the signal). The reduction has a floor, so noise is lowered, never gated to silence.` });
    } else {
      untreated.push({ stage: 'denoise', text: 'Mild noise is left for the separation model; de-noising before it can blur stems.' });
    }
  } else if (has('noise-unmeasurable')) {
    untreated.push({ stage: 'denoise', text: 'No quiet passages to learn the noise from, so de-noising is not applied automatically.' });
  }

  // EQ (master only)
  const bands           = [];
  const t = report.tonal;
  if (master) {
    if (has('mud') && t.mud !== null) {
      const g = -Math.min(4, Math.max(1, (t.mud - TONAL_THRESHOLDS.mud) * 0.75 + 1.5));
      bands.push({ kind: 'peak', freqHz: 300, gainDb: r1(g), q: 1, purpose: 'Muddy low-mids' });
    }
    if (has('harsh') && t.harsh !== null) {
      const g = -Math.min(4, Math.max(1, (t.harsh - TONAL_THRESHOLDS.harsh) * 0.75 + 1.5));
      bands.push({ kind: 'peak', freqHz: 3500, gainDb: r1(g), q: 1.2, purpose: 'Harsh upper-mids' });
    }
    if (has('thin') && t.lowMid !== null) {
      bands.push({ kind: 'lowshelf', freqHz: 180, gainDb: r1(Math.min(3, (TONAL_THRESHOLDS.thin - t.lowMid) * 0.3 + 1)), q: 0.7, purpose: 'Thin low end' });
    }
    if (has('dull') && t.air !== null && report.sampleRate >= 32000) {
      bands.push({ kind: 'highshelf', freqHz: 10000, gainDb: r1(Math.min(3, (TONAL_THRESHOLDS.dull - t.air) * 0.2 + 1)), q: 0.7, purpose: 'Dull top end' });
    }
    for (const b of bands) {
      explanations.push({ stage: 'eq', text: `${b.purpose}: ${b.gainDb > 0 ? '+' : ''}${b.gainDb} dB ${b.kind === 'peak' ? `bell at ${b.freqHz} Hz` : `${b.kind === 'lowshelf' ? 'low' : 'high'} shelf from ${b.freqHz} Hz`}.` });
    }
  } else if (['mud', 'harsh', 'sibilance', 'thin', 'dull'].some((id) => has(id))) {
    untreated.push({ stage: 'eq', text: 'Tonal balance is left as recorded before separation.' });
  }
  const eq = { enabled: bands.length > 0, bands };

  // De-esser (master only): sibilance is dynamic, so it gets a dynamic cut, not an EQ bell.
  let deess = base.deess;
  if (master && has('sibilance') && report.sampleRate >= 22050) {
    // Brighter than the reference → a deeper cap; dynamic sibilance alone → the default.
    const tonalExcess = t.sibilance !== null ? t.sibilance - TONAL_THRESHOLDS.sibilance : 0;
    const maxReductionDb = r1(Math.min(DEESS_DEFAULTS.plannerMaxDb, Math.max(DEESS_DEFAULTS.maxReductionDb, tonalExcess + 3)));
    deess = { enabled: true, freqHz: DEESS_DEFAULTS.freqHz, thresholdDb: DEESS_DEFAULTS.thresholdDb, maxReductionDb };
    explanations.push({ stage: 'deess', text: `De-ess around ${DEESS_DEFAULTS.freqHz / 1000} kHz: only while that band is within ${-DEESS_DEFAULTS.thresholdDb} dB of the whole signal ("s", "t", "sh"; ${r1(report.sibilantShare * 100)} % of the time here), by at most ${maxReductionDb} dB.` });
  }

  // Compressor (master only)
  let compressor = base.compressor;
  const lra = report.loudnessRangeLu;
  const lufs = report.integratedLufs;
  if (master && lufs !== null && !has('over-compressed')) {
    const wide = lra !== null && lra > 8;
    const peaky = report.plrDb !== null && report.plrDb > 18;
    if (wide || peaky) {
      const ratio = r1(lra !== null && lra > 15 ? 2.5 : lra !== null && lra > 11 ? 2 : 1.5);
      // Threshold a few dB above the integrated loudness: only the louder passages and peaks are touched.
      const thresholdDb = r1(clamp(lufs + 6, ENHANCE_BOUNDS.compThresholdDb));
      compressor = { enabled: true, thresholdDb, ratio, attackMs: peaky ? 8 : 15, releaseMs: 200 };
      explanations.push({ stage: 'compressor', text: `Gentle compression ${ratio}:1 above ${thresholdDb} dBFS${lra !== null ? ` (loudness range ${r1(lra)} LU` : ' ('}${report.plrDb !== null ? `, peaks ${r1(report.plrDb)} dB above the average)` : ')'}.` });
    }
  } else if (master && has('over-compressed')) {
    untreated.push({ stage: 'compressor', text: 'Already compressed: no further compression.' });
  }

  // Stereo
  let stereo = base.stereo;
  if (report.channelCount === 2) {
    const oneSided = has('one-sided');
    if (oneSided && report.channelBalanceDb !== null) {
      const mode             = report.channelBalanceDb > 0 ? 'left-to-both' : 'right-to-both';
      stereo = { enabled: true, mode, width: 1 };
      explanations.push({ stage: 'stereo', text: `Copy the ${mode === 'left-to-both' ? 'left' : 'right'} channel to both sides; the other is silent.` });
    } else if (has('polarity') && report.stereoCorrelation !== null && report.stereoCorrelation < -0.7) {
      stereo = { enabled: true, mode: 'invert-right', width: 1 };
      explanations.push({ stage: 'stereo', text: `Flip the right channel's polarity (L/R correlation ${report.stereoCorrelation.toFixed(2)}).` });
    } else if (has('polarity')) {
      untreated.push({ stage: 'stereo', text: 'Channels partly cancel, but not clearly enough to call it a polarity flip. Try "Invert right" by ear.' });
    }
  }

  // Output
  let output = base.output;
  if (master) {
    // One target for everything. An already-squashed recording (PLR < 8 dB) reaches it with its
    // peaks at least 7 dB under the ceiling, so the limiter stays idle there without a special case.
    const target = DEFAULT_TARGET_LUFS;
    output = { enabled: true, targetLufs: target, ceilingDbtp: DEFAULT_CEILING_DBTP, maxGainDb: 12 };
    explanations.push({ stage: 'output', text: `Level towards ${target} LUFS (now ${lufs === null ? 'unmeasured' : `${r1(lufs)} LUFS`}), at most +12 dB, with a peak limiter taking at most ${MAX_LIMITING_DB} dB off the loudest peak and a ${DEFAULT_CEILING_DBTP} dBTP true-peak ceiling.` });
  } else {
    explanations.push({ stage: 'output', text: `Level unchanged; only a ${DEFAULT_CEILING_DBTP} dBTP safety ceiling if the cleanup raised the peaks.` });
  }

  for (const f of report.findings) {
    if (!f.treatable && ['band-limited', 'channel-imbalance'].includes(f.id)) {
      untreated.push({ stage: 'output', text: `${f.title}: reported only.` });
    }
  }

  if (clipping && report.longestClipMs > DECLIP_BOUNDS_MS.max) {
    untreated.push({ stage: 'declip', text: `Clips longer than ${DECLIP_BOUNDS_MS.max} ms cannot be rebuilt; they are left as recorded.` });
  }

  if (has('clipping-encoded')) {
    untreated.push({ stage: 'declip', text: 'Clipping that went through MP3/AAC afterwards cannot be rebuilt: its peaks are no longer flat. Reported only.' });
  }

  const settings = clampSettings({ declip, dc, highpass, hum, denoise, eq, deess, compressor, stereo, mix: { wet: 1 }, output });
  return { purpose, settings, explanations, untreated };
}
