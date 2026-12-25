/**
 * True-peak metering, and the gain plan for a loudness-targeted export.
 *
 * ## Why sample peak is not enough
 *
 * The largest sample in a buffer is not the largest value the signal reaches. The
 * samples are points on a band-limited waveform, and the waveform between them can
 * go higher — by up to 3 dB for content near Nyquist. A mix whose sample peak sits
 * at −0.1 dBFS can still clip a converter, or an encoder that resamples it.
 *
 * The worst case is exact and makes a good test: a full-scale sine at a quarter of
 * the sample rate, phased so every sample lands at ±1/√2, has a sample peak of
 * −3.01 dBFS and a true peak of 0.0 dBFS. Any meter that reports −3 there is
 * measuring the wrong thing.
 *
 * ## How this measures it
 *
 * BS.1770-4 calls for 4× oversampling before the peak is taken. It specifies a
 * particular filter; rather than transcribe coefficients that cannot be checked
 * here, this builds an equivalent one from its definition — a Blackman-windowed
 * sinc, decomposed into 4 polyphase arms and each arm normalised to unit sum so a
 * constant passes at unity.
 *
 * The prototype length is odd (4×24+1 = 97 taps, 25 per arm), and the odd length is
 * load-bearing: it puts the centre tap exactly on a sample, so arm 0 reduces to the
 * input itself and the four arms land on offsets 0, ¼, ½ and ¾ — the grid the
 * standard specifies. An even prototype has no centre sample, so its arms sit at ⅛,
 * ⅜, ⅝, ⅞ and the worst case above reads −0.173 dB instead of −0.005 dB [M]. Both
 * were built and measured; the 0.17 dB is not rounding, it is the grid missing the
 * peak.
 *
 * ## Two different errors, and only one of them is ours
 *
 * Arm magnitude at the offsets, measured [M]:
 *
 * ```
 *   f        arm 0   arm ¼   arm ½   arm ¾      25/arm (shipped)
 *   0.25 fs  1.0000  1.0000  1.0000  1.0000
 *   0.38 fs  1.0000  0.9998  0.9997  0.9998
 *   0.44 fs  1.0000  0.9445  0.8854  0.9445
 *   0.48 fs  1.0000  0.7585  0.3881  0.7585
 * ```
 *
 * The roll-off below 0.44 fs is the filter's own, and 25 taps per arm is what buys
 * it: at 13 per arm, 0.38 fs already reads 0.885 on the half-sample arm, and 0.38 fs
 * is where cymbals sit at 44.1 kHz. Doubling the length doubles a cost that is
 * ~30 ms for a four-minute song, so it is bought.
 *
 * What does NOT go away with more taps is the collapse approaching fs/2 — and it is
 * not attenuation, it is correct. A sinusoid at Nyquist sampled at ±A has its exact
 * midpoints on the zero crossings, so the band-limited value at offset ½ genuinely
 * IS zero, and 0.7071 at the quarter offsets is exactly cos(π/4). Measured against
 * an analytic continuous-peak oracle, a signal packed into 0.38-0.48 fs reads 1.20 dB
 * low and a 193-tap prototype only recovers 0.3 dB of that [M]. That residue is the
 * 4× grid, which is what BS.1770 specifies and the reason some meters use 8× or 16×.
 * Do not lengthen the filter again expecting it to help: measure the arm responses
 * first, and if the grid is the limit, raise TRUE_PEAK_OVERSAMPLE instead.
 *
 * ## The warm-up, and why it is discarded
 *
 * An interpolating FIR fed from an all-zero history rings on the file's first
 * sample: its negative side lobes are still outside the data, so the partial sum
 * overshoots. Measured here, a file that steps straight to DC 0.5 read 0.559 —
 * a phantom +0.97 dB that would make a loudness-targeted export a whole dB quieter
 * than it needs to be [M]. ffmpeg reports exactly 0.5 for that file, and +0.6 dBFS
 * for a stepped quarter-rate sine whose true peak is 0.0, so libebur128 is not
 * immune either; it is simply inconsistent about it.
 *
 * So an arm's output counts only once the history holds a full window of real
 * samples. What is given up is the inter-sample estimate for the first window, which
 * cannot be computed without inventing audio from before the file started — and
 * inventing it is what produced the phantom dB.
 *
 * Validated against the analytic case and against ffmpeg's `ebur128=peak=true` on
 * real music; both agreements are recorded in the tests.
 *
 * Streaming, like `LoudnessMeter`: one window of history per channel, so a whole
 * song is measured off disk in bounded memory.
 *
 * ## Why there is no limiter here
 *
 * The obvious next step — compress, then limit into a ceiling — is deliberately not
 * taken. A limiter rewrites the waveform, so the stems would stop summing to the
 * mixture, and it brings attack, release and knee, none of which this codebase has
 * any business choosing for someone's practice mix.
 *
 * `planLoudnessExport` does the same job with a pure scalar instead: work out the
 * gain that hits the loudness target, and if that would push the true peak past the
 * ceiling, use the smaller gain that just fits. The export is then exactly the mix
 * the user built, one multiplication away — the sum identity survives — and when the
 * ceiling binds first the caller is told the achieved loudness rather than being
 * quietly given something else. Going louder than that needs a limiter, which is a
 * decision for the owner, not a default.
 */

/** BS.1770-4 oversampling factor for true peak. */
export const TRUE_PEAK_OVERSAMPLE = 4;
/**
 * Taps in each polyphase arm. 25 per arm is a 4×24+1 = 97-tap prototype, so the
 * centre tap falls on a sample and arm 0 is the input. Arms 1-3 use 24 and carry a
 * trailing zero, which keeps one uniform inner loop. See the module note for why 25
 * and not 13.
 */
export const TRUE_PEAK_TAPS_PER_PHASE = 25;

/**
 * The four polyphase arms of the interpolation filter, built once.
 *
 * Arm `p` produces the output sample at offset `p/4` between input samples, so arm 0
 * is the input itself up to filter delay. Each arm sums to exactly 1: that is what
 * guarantees a DC or slowly varying signal is never reported above its own level,
 * which a naively normalised prototype gets wrong by a fraction of a dB.
 */
function buildPolyphase()                          {
  const total = TRUE_PEAK_OVERSAMPLE * (TRUE_PEAK_TAPS_PER_PHASE - 1) + 1;
  const centre = (total - 1) / 2;
  const proto = new Float64Array(total);
  for (let n = 0; n < total; n++) {
    const t = (n - centre) / TRUE_PEAK_OVERSAMPLE;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    // Blackman window over the whole prototype.
    const w = n / (total - 1);
    const window = 0.42 - 0.5 * Math.cos(2 * Math.PI * w) + 0.08 * Math.cos(4 * Math.PI * w);
    proto[n] = sinc * window;
  }
  const arms                 = [];
  for (let p = 0; p < TRUE_PEAK_OVERSAMPLE; p++) {
    const arm = new Float64Array(TRUE_PEAK_TAPS_PER_PHASE);
    for (let k = 0; k < TRUE_PEAK_TAPS_PER_PHASE; k++) {
      const tap = k * TRUE_PEAK_OVERSAMPLE + p;
      // Arms 1-3 run one tap past the prototype; that tap is zero, not wrapped.
      arm[k] = tap < total ? proto[tap]  : 0;
    }
    let sum = 0;
    for (const v of arm) sum += v;
    // Unit sum per arm. sum is never 0: the centre tap of a windowed sinc dominates.
    for (let k = 0; k < arm.length; k++) arm[k]  /= sum;
    arms.push(arm);
  }
  return arms;
}

const POLYPHASE = buildPolyphase();









/** Linear amplitude to dB, with 0 mapping to -Infinity rather than NaN. */
export function toDb(linear        )         {
  return linear > 0 ? 20 * Math.log10(linear) : Number.NEGATIVE_INFINITY;
}

export function fromDb(db        )         {
  return Math.pow(10, db / 20);
}

/**
 * Incremental true-peak meter. Push planar blocks in order, then read `result()`.
 *
 * Non-finite samples are replaced with 0 and flagged, for the same reason as in
 * `LoudnessMeter`: the FIR history must stay finite or every later output is NaN.
 */
export class TruePeakMeter {
           channels        ;
  /** Rolling input history per channel, newest last. */
                   history                ;
          truePeakValue = 0;
          samplePeakValue = 0;
          nonFinite = false;
  /** Frames pushed before the current call, to gate the filter's warm-up. */
          framesSeen = 0;

  constructor(channels        ) {
    if (!Number.isSafeInteger(channels) || channels < 1) {
      throw new RangeError(`channels must be a positive integer, got ${channels}`);
    }
    this.channels = channels;
    this.history = Array.from({ length: channels }, () => new Float64Array(TRUE_PEAK_TAPS_PER_PHASE));
  }

  push(planar                         , frames        )       {
    if (frames < 0) throw new RangeError(`frames must be non-negative, got ${frames}`);
    if (frames === 0) return;
    if (planar.length < this.channels) throw new RangeError(`expected ${this.channels} planes, got ${planar.length}`);

    const seen = this.framesSeen;
    for (let c = 0; c < this.channels; c++) {
      const src = planar[c] ;
      const hist = this.history[c] ;
      for (let i = 0; i < frames; i++) {
        const raw = src[i] ;
        const x = Number.isFinite(raw) ? raw : ((this.nonFinite = true), 0);
        const a = Math.abs(x);
        if (a > this.samplePeakValue) this.samplePeakValue = a;
        // Shift the history and append.
        hist.copyWithin(0, 1);
        hist[TRUE_PEAK_TAPS_PER_PHASE - 1] = x;
        // Warm-up: until the window is full of real audio the arms are convolving
        // against leading zeros, which rings. See the module note.
        if (seen + i + 1 < TRUE_PEAK_TAPS_PER_PHASE) continue;
        for (const arm of POLYPHASE) {
          let acc = 0;
          for (let k = 0; k < TRUE_PEAK_TAPS_PER_PHASE; k++) acc += arm[k]  * hist[TRUE_PEAK_TAPS_PER_PHASE - 1 - k] ;
          const m = Math.abs(acc);
          if (m > this.truePeakValue) this.truePeakValue = m;
        }
      }
    }
    this.framesSeen = seen + frames;
  }

  result()                 {
    return {
      // The interpolator cannot report below the samples it was given: arm 0 is the
      // input up to delay, but windowing costs a hair of passband gain, so take the
      // larger of the two rather than let a rounding artefact understate the peak.
      // Arm 0 is the input, so the interpolator already sees every stored sample;
      // the max is belt and braces against a rounding artefact in the arm's
      // normalisation understating a peak by an ulp.
      truePeak: Math.max(this.truePeakValue, this.samplePeakValue),
      samplePeak: this.samplePeakValue,
      hadNonFiniteInput: this.nonFinite,
    };
  }
}

/** Common targets. -14 is what most streaming services normalise to. */
export const LOUDNESS_TARGETS_LUFS                    = [-23, -18, -16, -14];
/** A ceiling of -1 dBTP leaves room for a lossy encoder to overshoot. */
export const DEFAULT_CEILING_DBTP = -1;























/**
 * Works out the single gain for a loudness-targeted export.
 *
 * Pure arithmetic on two measurements, so it is exhaustively testable and the export
 * path has no judgement in it. `targetLufs` of null means "do not change the
 * loudness", which still applies the ceiling — the common case of "just save it, but
 * do not let it clip".
 */
export function planLoudnessExport(args




 )                     {
  const { integratedLufs, truePeak } = args;
  const ceilingDbtp = args.ceilingDbtp ?? DEFAULT_CEILING_DBTP;
  const targetLufs = args.targetLufs ?? null;
  if (!Number.isFinite(truePeak) || truePeak < 0) {
    throw new RangeError(`truePeak must be a non-negative finite number, got ${truePeak}`);
  }
  if (!Number.isFinite(ceilingDbtp)) throw new RangeError(`ceilingDbtp must be finite, got ${ceilingDbtp}`);
  if (targetLufs !== null && !Number.isFinite(targetLufs)) {
    throw new RangeError(`targetLufs must be finite or null, got ${targetLufs}`);
  }

  const measurable = integratedLufs !== null && Number.isFinite(integratedLufs);

  // Silence: no gain can make it louder, and it cannot clip.
  if (truePeak === 0) {
    return {
      gain: 1,
      achievedLufs: measurable ? integratedLufs  : null,
      achievedDbtp: Number.NEGATIVE_INFINITY,
      limitedBy: 'none',
      shortfallLu: 0,
    };
  }

  const ceilingGain = fromDb(ceilingDbtp) / truePeak;

  if (targetLufs === null || !measurable) {
    // Ceiling only, and never a boost: "do not let it clip" must not make it louder.
    const gain = Math.min(1, ceilingGain);
    return {
      gain,
      achievedLufs: measurable ? integratedLufs  + toDb(gain) : null,
      achievedDbtp: toDb(truePeak * gain),
      limitedBy: gain < 1 ? 'ceiling' : 'none',
      shortfallLu: 0,
    };
  }

  const targetGain = fromDb(targetLufs - integratedLufs );
  const gain = Math.min(targetGain, ceilingGain);
  const achievedLufs = integratedLufs  + toDb(gain);
  return {
    gain,
    achievedLufs,
    achievedDbtp: toDb(truePeak * gain),
    limitedBy: gain === targetGain ? (gain === 1 ? 'none' : 'target') : 'ceiling',
    shortfallLu: Math.max(0, targetLufs - achievedLufs),
  };
}
