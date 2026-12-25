/**
 * RBJ "Audio EQ Cookbook" biquads and a planar, in-place cascade runner.
 *
 * Offline only: state is float64 per channel per section, so denormals are not a
 * CPU concern in JS (doubles reach subnormals around 1e-308; an audio tail decays
 * to that long after it is inaudible, and V8 handles them without a trap). Every
 * design clamps its frequency inside (0, Nyquist) so a 96 kHz notch table built for
 * 22.05 kHz audio cannot produce an unstable section.
 */



const clampFreq = (f        , sampleRate        )         => Math.min(Math.max(f, 1), sampleRate * 0.49);

function normalise(b0        , b1        , b2        , a0        , a1        , a2        )         {
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

export function highpass(freq        , q        , sampleRate        )         {
  const w = (2 * Math.PI * clampFreq(freq, sampleRate)) / sampleRate;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  return normalise((1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + alpha, -2 * cw, 1 - alpha);
}

export function peaking(freq        , q        , gainDb        , sampleRate        )         {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * clampFreq(freq, sampleRate)) / sampleRate;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  return normalise(1 + alpha * A, -2 * cw, 1 - alpha * A, 1 + alpha / A, -2 * cw, 1 - alpha / A);
}

/** RBJ band-pass, constant 0 dB peak gain. With the same f and Q, `bandpass + notch = 1` exactly. */
export function bandpass(freq        , q        , sampleRate        )         {
  const w = (2 * Math.PI * clampFreq(freq, sampleRate)) / sampleRate;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  return normalise(alpha, 0, -alpha, 1 + alpha, -2 * cw, 1 - alpha);
}

export function notch(freq        , q        , sampleRate        )         {
  const w = (2 * Math.PI * clampFreq(freq, sampleRate)) / sampleRate;
  const cw = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  return normalise(1, -2 * cw, 1, 1 + alpha, -2 * cw, 1 - alpha);
}

/** Shelf with slope S = 1 (the cookbook's steepest monotonic shelf). */
function shelf(kind                , freq        , gainDb        , sampleRate        )         {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * clampFreq(freq, sampleRate)) / sampleRate;
  const cw = Math.cos(w);
  const alpha = (Math.sin(w) / 2) * Math.SQRT2; // S = 1
  const sq = 2 * Math.sqrt(A) * alpha;
  if (kind === 'low') {
    return normalise(
      A * (A + 1 - (A - 1) * cw + sq),
      2 * A * (A - 1 - (A + 1) * cw),
      A * (A + 1 - (A - 1) * cw - sq),
      A + 1 + (A - 1) * cw + sq,
      -2 * (A - 1 + (A + 1) * cw),
      A + 1 + (A - 1) * cw - sq,
    );
  }
  return normalise(
    A * (A + 1 + (A - 1) * cw + sq),
    -2 * A * (A - 1 + (A + 1) * cw),
    A * (A + 1 + (A - 1) * cw - sq),
    A + 1 - (A - 1) * cw + sq,
    2 * (A - 1 - (A + 1) * cw),
    A + 1 - (A - 1) * cw - sq,
  );
}

export const lowShelf = (freq        , gainDb        , sampleRate        )         => shelf('low', freq, gainDb, sampleRate);
export const highShelf = (freq        , gainDb        , sampleRate        )         => shelf('high', freq, gainDb, sampleRate);

/** Magnitude response of a section at `freq`, linear. Used by tests and by the UI's explanation copy. */
export function magnitudeAt(bq        , freq        , sampleRate        )         {
  const w = (2 * Math.PI * freq) / sampleRate;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = bq.b0 + bq.b1 * c1 + bq.b2 * c2, ni = -(bq.b1 * s1 + bq.b2 * s2);
  const dr = 1 + bq.a1 * c1 + bq.a2 * c2, di = -(bq.a1 * s1 + bq.a2 * s2);
  return Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
}

/**
 * Runs `sections` in series over each plane, in place (transposed direct form II,
 * float64 state). Non-finite input samples are treated as 0 so one bad sample
 * cannot poison the recursive state for the rest of the file.
 */
export function applyCascade(planar                         , sections                   )       {
  if (sections.length === 0) return;
  for (const x of planar) {
    for (const s of sections) {
      let z1 = 0, z2 = 0;
      const { b0, b1, b2, a1, a2 } = s;
      for (let i = 0; i < x.length; i++) {
        const raw = x[i] ;
        const v = Number.isFinite(raw) ? raw : 0;
        const y = b0 * v + z1;
        z1 = b1 * v - a1 * y + z2;
        z2 = b2 * v - a2 * y;
        x[i] = y;
      }
    }
  }
}
