/**
 * ITU-R BS.1770 gated loudness.
 *
 * Why this replaces plain RMS: `rmsDbfs` averages a stem over the whole song,
 * including every bar it is not playing. A guitar that enters at the chorus and a
 * guitar that plays throughout read 10 dB apart on RMS even when they are the same
 * instrument at the same level, because one is averaged over its own silence. Bleed
 * and room tone in the gaps make it worse. BS.1770's two gates exist precisely to
 * measure a signal *where it is playing*:
 *
 * - **Absolute gate, −70 LUFS.** Throws away blocks that are effectively silence.
 * - **Relative gate, −10 LU** below the mean of what survived. Throws away the quiet
 *   tail so the figure describes the body of the performance.
 *
 * The same weakness shows up in the parity report: per-stem SNR on a near-silent
 * stem measures how quiet the stem is, not model error (see
 * `PARITY_MAX_ERROR_DB_RE_MIX`). A gated level is the honest companion to that
 * number.
 *
 * ## Streaming, because a phone cannot hold a song
 *
 * `LoudnessMeter` is incremental: push planar blocks of any size and it keeps only
 * the filter state and one mean-square value per 100 ms per channel. A ten-minute
 * stereo song costs about 96 KB of history, so a stem can be measured straight off
 * OPFS without ever being decoded whole — the same constraint `peakEnvelope` and
 * `mixdown` are built to.
 *
 * ## The coefficients are DERIVED, not copied
 *
 * BS.1770 tabulates the two biquads at 48 kHz only. Our audio is at 44.1 kHz, and
 * reusing the 48 kHz numbers there would move both filter corners by 8.8% — the same
 * arithmetic that detunes a WAV whose header has the wrong rate. `kWeighting`
 * therefore re-runs the bilinear transform at the actual rate from the analog
 * prototype, and the tests assert that at 48 kHz it reproduces the standard's own
 * published values to 1e-12.
 *
 * ## Non-finite input
 *
 * A single NaN through a recursive filter makes every later sample NaN, so the whole
 * measurement would be destroyed by one bad frame. Non-finite samples are replaced
 * with 0 *before* the filter and counted, which makes it impossible for the state to
 * go non-finite: every coefficient is finite and every input is.
 */


/** The offset in BS.1770's loudness equation. */
const LOUDNESS_OFFSET = -0.691;

/** Blocks quieter than this are not part of the programme at all. */
export const ABSOLUTE_GATE_LUFS = -70;
/** The relative gate sits this far below the mean of the absolute-gated blocks. */
export const RELATIVE_GATE_LU = -10;
/** Integrated loudness uses 400 ms blocks overlapping 75%, i.e. a 100 ms step. */
export const BLOCK_MS = 400;
export const STEP_MS = 100;
/**
 * Loudness range uses 3 s blocks and its own −20 LU gate (EBU Tech 3342).
 *
 * The step is 100 ms, not the 1 s that "at least 66% overlap" would also allow. That
 * is what the reference implementation does — it keeps one 3 s window and advances it
 * every 100 ms — and the difference is not cosmetic: measured against ffmpeg's
 * `ebur128` on a tone-then-silence file, a 1 s step gave 2.06 LU where the reference
 * gives 4.8, because the handful of blocks straddling the transition move the
 * percentiles. On dense material the two agree to about 0.15 LU, so this only shows
 * up on exactly the sparse, gappy signals a stem tends to be.
 */
export const SHORT_TERM_MS = 3000;
export const SHORT_TERM_STEP_MS = 100;
export const LRA_GATE_LU = -20;

/**
 * BS.1770 channel weights for L, R, C, Ls, Rs. The surround channels count for
 * +1.5 dB. Stereo uses the first two, both 1.
 */
export const CHANNEL_WEIGHTS                    = [1, 1, 1, 1.41, 1.41];









/**
 * The two stages of the K-weighting filter at `sampleRate`: a +4 dB high shelf
 * ("head" filter) and a 38 Hz high-pass (RLB).
 *
 * Analog prototype values are the ones BS.1770's 48 kHz table was itself generated
 * from, so at 48 kHz this returns that table.
 */
export function kWeighting(sampleRate        )                            {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }
  // Stage 1 — high shelf. These three are the analog prototype BS.1770's 48 kHz
  // table was generated from, which is why re-deriving reproduces it exactly.
  const shelfF0 = 1681.974450955533;
  const shelfGainDb = 3.999843853973347;
  const Q = 0.7071752369554196;
  const K1 = Math.tan((Math.PI * shelfF0) / sampleRate);
  const Vh = Math.pow(10, shelfGainDb / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const d1 = 1 + K1 / Q + K1 * K1;
  const shelf         = {
    b0: (Vh + (Vb * K1) / Q + K1 * K1) / d1,
    b1: (2 * (K1 * K1 - Vh)) / d1,
    b2: (Vh - (Vb * K1) / Q + K1 * K1) / d1,
    a1: (2 * (K1 * K1 - 1)) / d1,
    a2: (1 - K1 / Q + K1 * K1) / d1,
  };

  // Stage 2 — RLB high-pass. Its numerator is exactly 1, −2, 1 by construction.
  const f2 = 38.13547087602444;
  const Q2 = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f2) / sampleRate);
  const d2 = 1 + K2 / Q2 + K2 * K2;
  const highpass         = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (K2 * K2 - 1)) / d2,
    a2: (1 - K2 / Q2 + K2 * K2) / d2,
  };

  return [shelf, highpass];
}

/** Direct-form-I biquad state. One per channel per stage. */







const newState = ()              => ({ x1: 0, x2: 0, y1: 0, y2: 0 });





                           







                                                







const loudnessOf = (weightedPower        )         =>
  weightedPower > 0 ? LOUDNESS_OFFSET + 10 * Math.log10(weightedPower) : Number.NEGATIVE_INFINITY;

/**
 * Incremental BS.1770 meter.
 *
 * Feed planar blocks in order with `push`, then read `result()`. Channel count is
 * fixed at construction because the weights depend on it.
 */
export class LoudnessMeter {
           sampleRate        ;
           channels        ;
  /** Frames in one 100 ms step; a 400 ms block is four of these. */
           stepFrames        ;
                   filters                           ;
                   state                 ;
                   weights          ;
  /** Mean square per channel per completed 100 ms step. */
                   steps            ;
                   partial              ;
          partialFrames = 0;
          nonFinite = false;

  constructor(sampleRate        , channels        ) {
    if (!Number.isSafeInteger(channels) || channels < 1 || channels > CHANNEL_WEIGHTS.length) {
      throw new RangeError(`channels must be 1..${CHANNEL_WEIGHTS.length}, got ${channels}`);
    }
    this.filters = kWeighting(sampleRate);
    this.sampleRate = sampleRate;
    this.channels = channels;
    this.stepFrames = Math.round((sampleRate * STEP_MS) / 1000);
    if (this.stepFrames < 1) throw new RangeError(`sampleRate ${sampleRate} is too low to form a 100 ms step`);
    this.state = Array.from({ length: channels }, () => [newState(), newState()]);
    this.weights = Array.from({ length: channels }, (_, c) => CHANNEL_WEIGHTS[c] );
    this.steps = Array.from({ length: channels }, () => []);
    this.partial = new Float64Array(channels);
  }

  /**
   * Adds `frames` from each plane. `planar` must have at least `channels` planes,
   * each at least `frames` long; extra planes are ignored, so a caller holding a
   * wider scratch buffer need not slice it.
   */
  push(planar                         , frames        )       {
    if (frames < 0) throw new RangeError(`frames must be non-negative, got ${frames}`);
    if (frames === 0) return;
    if (planar.length < this.channels) {
      throw new RangeError(`expected ${this.channels} planes, got ${planar.length}`);
    }

    let offset = 0;
    while (offset < frames) {
      const take = Math.min(frames - offset, this.stepFrames - this.partialFrames);
      for (let c = 0; c < this.channels; c++) {
        const src = planar[c] ;
        const [s1, s2] = this.state[c]                               ;
        const [f1, f2] = this.filters;
        let sum = this.partial[c] ;
        for (let i = offset; i < offset + take; i++) {
          const raw = src[i] ;
          // Sanitised BEFORE the filter: one NaN in the recursion would poison every
          // later sample, so the state is kept provably finite instead.
          const x = Number.isFinite(raw) ? raw : ((this.nonFinite = true), 0);
          const y1 = f1.b0 * x + f1.b1 * s1.x1 + f1.b2 * s1.x2 - f1.a1 * s1.y1 - f1.a2 * s1.y2;
          s1.x2 = s1.x1;
          s1.x1 = x;
          s1.y2 = s1.y1;
          s1.y1 = y1;
          const y2 = f2.b0 * y1 + f2.b1 * s2.x1 + f2.b2 * s2.x2 - f2.a1 * s2.y1 - f2.a2 * s2.y2;
          s2.x2 = s2.x1;
          s2.x1 = y1;
          s2.y2 = s2.y1;
          s2.y1 = y2;
          sum += y2 * y2;
        }
        this.partial[c] = sum;
      }
      this.partialFrames += take;
      offset += take;
      if (this.partialFrames === this.stepFrames) {
        for (let c = 0; c < this.channels; c++) {
          this.steps[c] .push(this.partial[c]  / this.stepFrames);
          this.partial[c] = 0;
        }
        this.partialFrames = 0;
      }
    }
  }

  /** Weighted power of the block spanning `count` steps from `from`. */
          blockPower(from        , count        )         {
    let total = 0;
    for (let c = 0; c < this.channels; c++) {
      const steps = this.steps[c] ;
      let ms = 0;
      for (let i = from; i < from + count; i++) ms += steps[i] ;
      total += this.weights[c]  * (ms / count);
    }
    return total;
  }

  /** Weighted powers of every complete block of `count` steps, stepping by `step`. */
          blockPowers(count        , step        )           {
    const available = this.steps[0]?.length ?? 0;
    const out           = [];
    for (let from = 0; from + count <= available; from += step) out.push(this.blockPower(from, count));
    return out;
  }

  result()                 {
    const stepsDone = this.steps[0]?.length ?? 0;
    const perBlock = Math.round(BLOCK_MS / STEP_MS);
    const powers = this.blockPowers(perBlock, 1);

    const momentaryMaxLufs = powers.length === 0 ? null : finiteOrNull(loudnessOf(Math.max(...powers)));

    // Gate 1: absolute. Gate 2: relative to the mean of what gate 1 left.
    const aboveAbsolute = powers.filter((p) => loudnessOf(p) > ABSOLUTE_GATE_LUFS);
    let integratedLufs                = null;
    let gatedBlocks = 0;
    if (aboveAbsolute.length > 0) {
      const threshold = loudnessOf(mean(aboveAbsolute)) + RELATIVE_GATE_LU;
      const kept = aboveAbsolute.filter((p) => loudnessOf(p) > threshold);
      if (kept.length > 0) {
        gatedBlocks = kept.length;
        integratedLufs = finiteOrNull(loudnessOf(mean(kept)));
      }
    }

    return {
      integratedLufs,
      rangeLu: this.loudnessRange(),
      momentaryMaxLufs,
      gatedBlocks,
      measuredSeconds: (stepsDone * this.stepFrames) / this.sampleRate,
      hadNonFiniteInput: this.nonFinite,
    };
  }

  /**
   * EBU Tech 3342 loudness range: the spread between the 10th and 95th percentile of
   * the 3 s short-term loudness, after an absolute gate and a −20 LU relative one.
   *
   * It says whether a stem is dynamic or squashed, which is what decides whether a
   * loudness-targeted export needs compression at all.
   */
          loudnessRange()                {
    const count = Math.round(SHORT_TERM_MS / STEP_MS);
    const step = Math.round(SHORT_TERM_STEP_MS / STEP_MS);
    const powers = this.blockPowers(count, step);
    const aboveAbsolute = powers.filter((p) => loudnessOf(p) > ABSOLUTE_GATE_LUFS);
    if (aboveAbsolute.length < 2) return null;
    const threshold = loudnessOf(mean(aboveAbsolute)) + LRA_GATE_LU;
    const kept = aboveAbsolute.filter((p) => loudnessOf(p) > threshold).map(loudnessOf).sort((a, b) => a - b);
    if (kept.length < 2) return null;
    return percentile(kept, 0.95) - percentile(kept, 0.1);
  }
}

/**
 * Measures a whole `FrameSource` one block at a time.
 *
 * The source may be an OPFS file: peak memory is one block per channel, so a stem is
 * measured without being decoded. `blockFrames` only trades I/O calls against
 * scratch memory; the result does not depend on it, which the tests pin.
 */
export async function measureLoudness(
  source             ,
  opts                                                                = {},
)                          {
  const channels = opts.channels ?? 2;
  const blockFrames = opts.blockFrames ?? 1 << 15;
  if (!Number.isSafeInteger(blockFrames) || blockFrames < 1) {
    throw new RangeError(`blockFrames must be a positive integer, got ${blockFrames}`);
  }
  const meter = new LoudnessMeter(source.sampleRate, channels);
  const scratch = Array.from({ length: channels }, () => new Float32Array(blockFrames));
  for (let start = 0; start < source.totalFrames; start += blockFrames) {
    const take = Math.min(blockFrames, source.totalFrames - start);
    await source.read(start, take, scratch);
    meter.push(scratch, take);
  }
  return meter.result();
}

const mean = (xs                   )         => xs.reduce((a, b) => a + b, 0) / xs.length;

const finiteOrNull = (v        )                => (Number.isFinite(v) ? v : null);

/**
 * Linearly interpolated percentile of an ascending array, as EBU Tech 3342's
 * reference implementation computes it.
 */
export function percentile(sorted                   , fraction        )         {
  if (sorted.length === 0) throw new RangeError('percentile of an empty set');
  if (sorted.length === 1) return sorted[0] ;
  const pos = fraction * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]  + (sorted[hi]  - sorted[lo] ) * (pos - lo);
}
