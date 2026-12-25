/**
 * Mains hum: steady spectral lines at 50 or 60 Hz and their harmonics.
 *
 * What makes hum hum is that its lines are NARROW, sit at EXACTLY k × 50/60 Hz and never
 * stop. The first version tested "something 10 dB above its surroundings within ±8 Hz of the
 * line in 70 % of 0.19 s frames", which an acoustic guitar's body passes: its air and top-plate
 * modes ring near 100 and 200 Hz, ~10 Hz wide. It called 18 of 20 clean GuitarSet microphone
 * takes "50 Hz hum" [M, 2026-12-25] and the plan then notched 100, 150 and 200 Hz out of them.
 *
 * So: low-pass and decimate to ~4 kHz (hum lives there and long FFTs become cheap), take 2–4 s
 * windows (bins of 0.25–0.5 Hz, so a line and a body mode look nothing alike and 60 Hz is well
 * clear of B1 at 61.7), and read the **20th percentile over time** of every bin. A line that
 * never stops keeps its level there; notes, which start and stop, fall out of it.
 */
import { FFT } from '../dsp/fft.js';
import { percentile } from '../dsp/loudness.js';


export const HUM = {
  /** A harmonic counts when its line stands this far above its ±2–8 Hz surroundings (20th-percentile spectrum). */
  lineDb: 10,
  /** How far the strongest line may sag in its quietest fifth of 0.25 s blocks. Hum doesn't sag; notes stop. */
  sagDb: 10,
  /** Share of windows in which the strongest line must stand out on its own. */
  persistence: 0.7,
  /** Harmonics looked for AND notched: the plan, its bounds and the notches all read this one. */
  maxHarmonic: 6,
  /** Hum quieter than this against the loud passages (p95 frame level) is not a finding. */
  audibleDb: -50,
  /** At or above this it is a major fault. */
  majorDb: -25,
}         ;

/** How far off k × 50/60 Hz a line may sit: what the Q 30 notch still lowers by ~15 dB. */
const TOLERANCE = 0.003;
const TARGET_RATE = 4000;
const MAX_WINDOWS = 120;

/** Low-pass and keep every `d`-th sample. A Blackman-windowed sinc, 16·d + 1 taps, cut at 0.4 of the new rate. */
function decimate(x              , d        )               {
  if (d <= 1) return x;
  const half = 8 * d;
  const taps = new Float64Array(2 * half + 1);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const t = (0.8 * i) / d;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const u = (i + half) / (2 * half);
    const v = sinc * (0.42 - 0.5 * Math.cos(2 * Math.PI * u) + 0.08 * Math.cos(4 * Math.PI * u));
    taps[i + half] = v;
    sum += v;
  }
  for (let i = 0; i < taps.length; i++) taps[i]  /= sum;
  const out = new Float32Array(Math.floor(x.length / d));
  for (let j = 0; j < out.length; j++) {
    const c = j * d;
    const from = Math.max(-half, -c);
    const to = Math.min(half, x.length - 1 - c);
    let acc = 0;
    for (let i = from; i <= to; i++) acc += x[c + i]  * taps[i + half] ;
    out[j] = acc;
  }
  return out;
}

/** Median of the bins 2–8 Hz away from `k` on both sides. */
function surroundings(p              , k        , near        , far        )         {
  const xs           = [];
  for (let j = near; j <= far; j++) {
    if (k - j > 0) xs.push(p[k - j] );
    if (k + j < p.length) xs.push(p[k + j] );
  }
  return percentile(xs.sort((a, b) => a - b), 0.5);
}

const ratioDb = (peak        , around        )         => (peak <= 0 ? 0 : around <= 0 ? 60 : Math.min(60, 10 * Math.log10(peak / around)));

/**
 * Level of the line at `freq` in the quietest fifth of short (0.25 s) blocks, as power per
 * sample. The long windows cannot see a kick drum tuned to 60 Hz stop between beats; this can.
 */
function quietLinePower(x              , rate        , freq        )         {
  const n = Math.max(8, Math.round(rate * 0.25));
  const powers           = [];
  let sum = 0;
  const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  for (const v of win) sum += v;
  for (let s = 0; s + n <= x.length; s += n >> 1) {
    let re = 0;
    let im = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const v = x[s + i] ;
      const a = (2 * Math.PI * freq * (s + i)) / rate;
      energy += v * v;
      re += v * win[i]  * Math.cos(a);
      im += v * win[i]  * Math.sin(a);
    }
    if (energy / n >= 1e-12) powers.push((2 * (re * re + im * im)) / (sum * sum));
  }
  return powers.length === 0 ? 0 : percentile(powers.sort((a, b) => a - b), 0.2);
}

/** The mains hum in a mono signal, or null. Finite input expected (the analyser sanitises). */
export function detectHum(mono              , sampleRate        )                     {
  const d = Math.max(1, Math.floor(sampleRate / TARGET_RATE));
  const x = decimate(mono, d);
  const rate = sampleRate / d;
  let size = 2 ** Math.ceil(Math.log2(rate * 2));
  if (x.length >= 6 * size) size *= 2;
  if (x.length < 1.5 * size) return null;
  const count = Math.min(MAX_WINDOWS, Math.floor((x.length - size) / (size / 4)) + 1);
  const binHz = rate / size;
  const fft = new FFT(size);
  const win = new Float64Array(size);
  let winPower = 0;
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    winPower += win[i]  * win[i] ;
  }
  const top = Math.min(size / 2, Math.ceil((60 * HUM.maxHarmonic + 10) / binHz));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const frames                 = [];
  for (let w = 0; w < count; w++) {
    const start = Math.round((w * (x.length - size)) / Math.max(1, count - 1));
    let energy = 0;
    for (let i = 0; i < size; i++) {
      const v = x[start + i] ;
      energy += v * v;
      re[i] = v * win[i] ;
      im[i] = 0;
    }
    if (!(energy / size >= 1e-12)) continue; // digital silence says nothing about the hum; nor does a corrupt window
    fft.forward(re, im);
    const p = new Float64Array(top + 1);
    for (let k = 0; k <= top; k++) p[k] = re[k]  * re[k]  + im[k]  * im[k] ;
    frames.push(p);
  }
  if (frames.length < 3) return null;

  const steady = new Float64Array(top + 1);
  const column = new Array        (frames.length);
  for (let k = 0; k <= top; k++) {
    for (let i = 0; i < frames.length; i++) column[i] = frames[i] [k] ;
    steady[k] = percentile([...column].sort((a, b) => a - b), 0.2);
  }

  const near = Math.max(4, Math.round(2 / binHz));
  const far = Math.max(near + 4, Math.round(8 / binHz));
  let best                     = null;
  for (const f0 of [50, 60]         ) {
    const harmonics           = [];
    let prominenceDb = 0;
    let strongest = 0;
    let power = 0;
    for (let h = 1; h <= HUM.maxHarmonic && (f0 * h) / binHz + 2 < top; h++) {
      const centre = (f0 * h) / binHz;
      const reach = Math.max(1, (TOLERANCE * f0 * h) / binHz);
      let k = Math.round(centre);
      for (let j = Math.ceil(centre - reach); j <= centre + reach; j++) if (steady[j]  > steady[k] ) k = j;
      // The top of a line, not the skirt of a note next door.
      if (steady[k - 1]  > steady[k]  || steady[k + 1]  > steady[k] ) continue;
      const db = ratioDb(steady[k] , surroundings(steady, k, near, far));
      if (!(db >= HUM.lineDb)) continue; // (also drops NaN)
      harmonics.push(h);
      for (let j = k - 2; j <= k + 2; j++) power += (2 * steady[j] ) / (size * winPower);
      if (db > prominenceDb) {
        prominenceDb = db;
        strongest = k;
      }
    }
    // The fundamental or its octave, or at least two of the harmonics above them.
    if (!(harmonics.includes(1) || harmonics.includes(2) || harmonics.length >= 2)) continue;
    const persistence = frames.filter((p) => ratioDb(Math.max(p[strongest - 1] , p[strongest] , p[strongest + 1] ), surroundings(p, strongest, near, far)) >= 6).length / frames.length;
    if (persistence < HUM.persistence) continue;
    let line = 0;
    for (let j = strongest - 2; j <= strongest + 2; j++) line += (2 * steady[j] ) / (size * winPower);
    if (10 * Math.log10(quietLinePower(x, rate, strongest * binHz) / line) < -HUM.sagDb) continue;
    if (best === null || power > 10 ** (best.levelDb / 10)) {
      best = { fundamentalHz: f0, harmonics, prominenceDb: Math.round(prominenceDb * 10) / 10, persistence, levelDb: 10 * Math.log10(power) };
    }
  }
  return best;
}
