/**
 * Clipping detection and repair (declipping).
 *
 * Detection (shared with the analyser, so the report and the repair cannot disagree):
 * per channel and per polarity, a run of ≥ `CLIP_RUN` consecutive samples within 1e-6 of
 * that polarity's extreme value, when the extreme is at least `CLIP_MIN_PEAK`. Per
 * polarity because real clipping is often lopsided (a DC offset, an asymmetric input
 * stage): the positive side flattens at +0.97 while the negative one reaches −1.0.
 *
 * Repair: least-squares autoregressive (AR) interpolation, after Janssen, Veldhuis &
 * Vries (1986). Runs closer together than the context are repaired jointly as one cluster
 * over a segment that adds `context` samples on each side. Per segment, three times:
 * estimate an AR(p) model from the segment as currently filled (autocorrelation over a
 * Hann window, Levinson–Durbin), then choose the unknown samples that minimise the AR
 * prediction error over the whole segment. The normal equations are banded (two unknowns
 * further apart than p never meet in one prediction), so a banded Cholesky solves them in
 * O(m·p²) rather than O(m³).
 *
 * Constraint: a clipped sample's true value was at least the clip level, with the same
 * sign. A solution sample on the wrong side is pinned to the level and the system solved
 * again (an active-set step, at most `MAX_ACTIVE_SET_PASSES` times). Finally every
 * restored sample is held within `MAX_OVERSHOOT` × level (+6 dB), so a poorly
 * conditioned segment cannot produce a spike.
 *
 * Limits, stated rather than hidden: runs longer than `maxRunSamples` are left as they are
 * (no method recovers a waveform flattened for many milliseconds); the detector needs
 * exact plateaus, so clipping that went through a lossy codec afterwards (MP3/AAC ringing)
 * is not detected; and the restored peaks are an estimate consistent with the
 * surrounding waveform, not the original signal.
 */

export const CLIP_RUN = 3;
export const CLIP_MIN_PEAK = 0.5;
/** Plateau tolerance: decoded integer PCM repeats the extreme value exactly. */
const PLATEAU_TOL = 1e-6;
const MAX_ORDER = 64;
const JANSSEN_ITERATIONS = 3;
const MAX_ACTIVE_SET_PASSES = 8;
/** Restored samples stay within this multiple of the clip level (+6 dB). */
export const MAX_OVERSHOOT = 2;
/** Longest run the UI may ask to rebuild, ms; the planner uses `default`. Past ~4 ms the estimate is a guess. */
export const DECLIP_BOUNDS_MS = { min: 0.5, max: 4, step: 0.5, default: 2 }         ;
/** A cluster's runs span at most this long, so one AR model describes it. */
const MAX_CLUSTER_MS = 40;
const CONTEXT_MS = 10;



                          






/** Clipped runs of one channel, sorted by start. Non-finite samples never count. */
export function findClipRuns(ch              )            {
  let max = Number.NEGATIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ch.length; i++) {
    const v = ch[i] ;
    if (!Number.isFinite(v)) continue;
    if (v > max) max = v;
    if (v < min) min = v;
  }
  const runs            = [];
  const scan = (sign        , level        )       => {
    const edge = level - PLATEAU_TOL;
    let start = -1;
    for (let i = 0; i <= ch.length; i++) {
      const v = i < ch.length ? ch[i]  : Number.NaN;
      const on = Number.isFinite(v) && sign * v >= edge;
      if (on && start < 0) start = i;
      else if (!on && start >= 0) {
        if (i - start >= CLIP_RUN) runs.push({ start, length: i - start, sign, level });
        start = -1;
      }
    }
  };
  if (max >= CLIP_MIN_PEAK) scan(1, max);
  if (-min >= CLIP_MIN_PEAK) scan(-1, -min);
  return runs.sort((a, b) => a.start - b.start);
}










/** Levinson–Durbin on autocorrelation r[0..p]; returns c[0..p] with c[0] = 1 (prediction-error filter). */
function levinson(r              , p        )               {
  const a = new Float64Array(p + 1);
  a[0] = 1;
  let err = r[0] ;
  if (!(err > 0)) return a;
  const tmp = new Float64Array(p + 1);
  for (let i = 1; i <= p; i++) {
    let acc = r[i] ;
    for (let j = 1; j < i; j++) acc += a[j]  * r[i - j] ;
    const k = -acc / err;
    if (!Number.isFinite(k) || Math.abs(k) >= 1) break; // keep the stable model found so far
    tmp.set(a);
    for (let j = 1; j < i; j++) a[j] = tmp[j]  + k * tmp[i - j] ;
    a[i] = k;
    err *= 1 - k * k;
    if (!(err > 0)) break;
  }
  return a;
}

function arModel(seg              , p        )               {
  const L = seg.length;
  const w = new Float64Array(L);
  for (let i = 0; i < L; i++) w[i] = seg[i]  * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / L));
  const r = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) {
    let s = 0;
    for (let i = k; i < L; i++) s += w[i]  * w[i - k] ;
    r[k] = s;
  }
  r[0]  *= 1 + 1e-9; // white-noise correction: keeps the recursion well conditioned
  return levinson(r, p);
}

/**
 * Minimises Σ_r (Σ_k c_k x_{r−k})² over the unknown positions `unk` (sorted, local to
 * `seg`), rows r = p … L−1, with every other sample fixed. Writes the solution into
 * `seg`. Returns false if the system is not positive definite (left unchanged).
 */
function solveUnknowns(seg              , unk                   , c              , p        )          {
  const L = seg.length;
  const m = unk.length;
  if (m === 0) return true;
  const isUnk = new Uint8Array(L);
  for (const u of unk) isUnk[u] = 1;
  // Prediction error of the known part alone.
  const eK = new Float64Array(L);
  for (let r = p; r < L; r++) {
    let s = 0;
    for (let k = 0; k <= p; k++) if (!isUnk[r - k]) s += c[k]  * seg[r - k] ;
    eK[r] = s;
  }
  // Banded normal matrix: band[a·(W+1) + d] = M(a, a+d); unknowns more than p apart never share a row.
  const W = p;
  const band = new Float64Array(m * (W + 1));
  const rhs = new Float64Array(m);
  for (let a = 0; a < m; a++) {
    const ua = unk[a] ;
    for (let d = 0; d <= W && a + d < m; d++) {
      const ub = unk[a + d] ;
      if (ub - ua > p) break;
      let s = 0;
      const r0 = Math.max(ub, p);
      const r1 = Math.min(ua + p, L - 1);
      for (let r = r0; r <= r1; r++) s += c[r - ua]  * c[r - ub] ;
      band[a * (W + 1) + d] = s;
    }
    let b = 0;
    for (let r = Math.max(ua, p); r <= Math.min(ua + p, L - 1); r++) b -= c[r - ua]  * eK[r] ;
    rhs[a] = b;
  }
  // Tiny ridge so an unknown no prediction row reaches (segment edge) stays defined.
  let trace = 0;
  for (let a = 0; a < m; a++) trace += band[a * (W + 1)] ;
  const ridge = (trace / m) * 1e-10 + 1e-30;
  for (let a = 0; a < m; a++) band[a * (W + 1)]  += ridge;
  // Banded Cholesky, in place: band holds L^T (upper) afterwards.
  for (let a = 0; a < m; a++) {
    const ia = a * (W + 1);
    let diag = band[ia] ;
    for (let k = Math.max(0, a - W); k < a; k++) {
      const lka = band[k * (W + 1) + (a - k)] ;
      diag -= lka * lka;
    }
    if (!(diag > 0)) return false;
    const l = Math.sqrt(diag);
    band[ia] = l;
    for (let d = 1; d <= W && a + d < m; d++) {
      const j = a + d;
      let s = band[ia + d] ;
      for (let k = Math.max(0, j - W); k < a; k++) s -= band[k * (W + 1) + (a - k)]  * band[k * (W + 1) + (j - k)] ;
      band[ia + d] = s / l;
    }
  }
  // Forward (L y = b) then back (L^T x = y).
  const y = new Float64Array(m);
  for (let a = 0; a < m; a++) {
    let s = rhs[a] ;
    for (let k = Math.max(0, a - W); k < a; k++) s -= band[k * (W + 1) + (a - k)]  * y[k] ;
    y[a] = s / band[a * (W + 1)] ;
  }
  const x = new Float64Array(m);
  for (let a = m - 1; a >= 0; a--) {
    let s = y[a] ;
    for (let d = 1; d <= W && a + d < m; d++) s -= band[a * (W + 1) + d]  * x[a + d] ;
    x[a] = s / band[a * (W + 1)] ;
  }
  for (let a = 0; a < m; a++) {
    if (!Number.isFinite(x[a] )) return false;
  }
  for (let a = 0; a < m; a++) seg[unk[a] ] = x[a] ;
  return true;
}

/**
 * Repairs clipped runs of ≤ `maxRunSamples` in place. Deterministic; channels are
 * independent (a stereo pair is repaired channel by channel).
 */
/** Every channel of a recording, in place. `maxRunMs` is clamped to `DECLIP_BOUNDS_MS`. */
export function declipChannels(channels                         , sampleRate        , maxRunMs        )              {
  const ms = Number.isFinite(maxRunMs) ? Math.min(DECLIP_BOUNDS_MS.max, Math.max(DECLIP_BOUNDS_MS.min, maxRunMs)) : DECLIP_BOUNDS_MS.default;
  const maxRun = Math.max(CLIP_RUN, Math.round((ms / 1000) * sampleRate));
  let repairedRuns = 0, skippedRuns = 0, maxRestoreDb = 0;
  for (const ch of channels) {
    const s = declipChannel(ch, sampleRate, maxRun);
    repairedRuns += s.repairedRuns;
    skippedRuns += s.skippedRuns;
    maxRestoreDb = Math.max(maxRestoreDb, s.maxRestoreDb);
  }
  return { repairedRuns, skippedRuns, maxRestoreDb };
}

export function declipChannel(x              , sampleRate        , maxRunSamples        )              {
  const runs = findClipRuns(x);
  if (runs.length === 0) return { repairedRuns: 0, skippedRuns: 0, maxRestoreDb: 0 };
  const p = Math.max(4, Math.min(MAX_ORDER, Math.round((MAX_ORDER * sampleRate) / 44100)));
  const context = Math.max(4 * p, Math.round((CONTEXT_MS / 1000) * sampleRate));
  const maxSpan = Math.max(maxRunSamples, Math.round((MAX_CLUSTER_MS / 1000) * sampleRate));
  const fixable = runs.filter((r) => r.length <= maxRunSamples);
  let skippedRuns = runs.length - fixable.length;
  let repairedRuns = 0;
  let maxRatio = 1;
  const n = x.length;
  // Every clipped sample (fixable or not) by position, to know what is unknown inside a segment.
  const runAt = new Int32Array(n).fill(-1);
  runs.forEach((r, idx) => { for (let i = r.start; i < r.start + r.length; i++) runAt[i] = idx; });
  const original = Float32Array.from(x);

  let i = 0;
  while (i < fixable.length) {
    // Cluster: following runs that start within one context of the previous end, up to maxSpan.
    let j = i;
    while (
      j + 1 < fixable.length &&
      fixable[j + 1] .start - (fixable[j] .start + fixable[j] .length) < context &&
      fixable[j + 1] .start + fixable[j + 1] .length - fixable[i] .start <= maxSpan
    ) j++;
    const first = fixable[i] ;
    const last = fixable[j] ;
    const s0 = Math.max(0, first.start - context);
    const s1 = Math.min(n, last.start + last.length + context);
    const L = s1 - s0;
    const seg = new Float64Array(L);
    for (let k = 0; k < L; k++) seg[k] = original[s0 + k] ;
    // Unknowns: every sample of a fixable run inside the segment (neighbours' too, solved jointly);
    // runs too long to fix stay as recorded.
    const unkAll           = [];
    const signOf = new Int8Array(L);
    const levelOf = new Float64Array(L);
    for (let k = 0; k < L; k++) {
      const ri = runAt[s0 + k] ;
      if (ri < 0) continue;
      const r = runs[ri] ;
      if (r.length > maxRunSamples) continue;
      unkAll.push(k);
      signOf[k] = r.sign;
      levelOf[k] = r.level;
    }
    const knownLeft = first.start - s0;
    const knownRight = s1 - (last.start + last.length);
    if (Math.max(knownLeft, knownRight) < 2 * p || L <= 2 * p) {
      skippedRuns += j - i + 1;
      i = j + 1;
      continue;
    }
    let ok = true;
    for (let it = 0; it < JANSSEN_ITERATIONS && ok; it++) {
      const c = arModel(seg, p);
      let unk = unkAll.slice();
      for (let pass = 0; pass < MAX_ACTIVE_SET_PASSES; pass++) {
        if (!solveUnknowns(seg, unk, c, p)) { ok = false; break; }
        // Pin samples that came out on the wrong side of their clip level; solve again without them.
        const bad = unk.filter((k) => signOf[k]  * seg[k]  < levelOf[k] );
        if (bad.length === 0) break;
        for (const k of bad) seg[k] = signOf[k]  * levelOf[k] ;
        const pinned = new Set(bad);
        unk = unk.filter((k) => !pinned.has(k));
        if (unk.length === 0) break;
      }
    }
    if (!ok) {
      skippedRuns += j - i + 1;
      i = j + 1;
      continue;
    }
    // Write back only this cluster's own runs; neighbours outside it get their own solve.
    for (let q = i; q <= j; q++) {
      const r = fixable[q] ;
      for (let k = r.start; k < r.start + r.length; k++) {
        const local = k - s0;
        let v = seg[local] ;
        const lo = r.level;
        const hi = r.level * MAX_OVERSHOOT;
        // A non-finite solution (unreachable: the solver rejects them) must not reach the output.
        const mag = Number.isFinite(v) ? Math.min(hi, Math.max(lo, r.sign * v)) : lo;
        v = r.sign * mag;
        x[k] = v;
        if (mag / r.level > maxRatio) maxRatio = mag / r.level;
      }
      repairedRuns++;
    }
    i = j + 1;
  }
  return { repairedRuns, skippedRuns, maxRestoreDb: 20 * Math.log10(maxRatio) };
}

// ── clipping that went through a lossy codec afterwards ─────────────────────

/** Thresholds of `detectLossyClipping`, measured on MP3 128/320 and AAC 128 round trips (see the PR #45 table). */
export const LOSSY_CLIP = { minProminence: 1.3, minShare: 0.002 }         ;


                                                                             

                                                 

                                  



/**
 * Clipping that was then encoded (MP3, AAC) no longer has an exact plateau: the codec's
 * low-pass turns each flat top into a ripple around the clip level, with Gibbs overshoot
 * above it, so `findClipRuns` sees nothing. What survives is the amplitude histogram: the
 * flattened samples pile up near one level, a BUMP on top of a distribution that otherwise
 * thins out with amplitude. Three conditions, all measured (heuristic, report-only):
 *   1. a local density maximum between 0.6 and 1.1 of the near-peak level, at least
 *      `minProminence` × the density 12–25 % below it (clean audio and limited masters,
 *      with or without a codec: ≤ 1.0; clipping ×1.5 → 1.01–1.55, ×3 → 3.2–8.4);
 *   2. the density below the bump is lower than at mid levels (0.45–0.6 of it): a pure
 *      tone's arcsine density rises all the way to its peak, which is not clipping;
 *   3. at least `minShare` of all samples in the bump.
 * Samples inside exact plateaus (`findClipRuns`) are left out of the histogram: exact
 * clipping is the other finding's, and a decoder that clamps a codec's overshoot at full
 * scale (browsers do) adds exact plateaus ON TOP of smeared ones — both can be true.
 * Mild clipping (×1.2) is not found. Returns the strongest channel's estimate, or null.
 */
export function detectLossyClipping(channels                         )                           {
  let best                           = null;
  for (const ch of channels) {
    const e = lossyClipChannel(ch);
    if (e && (!best || e.prominence > best.prominence)) best = e;
  }
  return best;
}

function lossyClipChannel(ch              )                           {
  const n = ch.length;
  let max = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.abs(ch[i] );
    if (Number.isFinite(v) && v > max) max = v;
  }
  if (!(max >= CLIP_MIN_PEAK) || n < 4096) return null;
  // Every sample AT an exact plateau's level, not only those in runs ≥ CLIP_RUN: the one- and
  // two-sample stubs of the same clipper would otherwise pile up at that level by themselves.
  let posLevel = Infinity, negLevel = Infinity;
  for (const r of findClipRuns(ch)) {
    if (r.sign > 0) posLevel = Math.min(posLevel, r.level);
    else negLevel = Math.min(negLevel, r.level);
  }
  const exact = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = ch[i] ;
    if (v >= posLevel - 1e-6 || -v >= negLevel - 1e-6) exact[i] = 1;
  }
  // Near-peak level: the 99.995th percentile of |x|, from a fine histogram (no sort).
  const FINE = 8192;
  const fine = new Uint32Array(FINE + 1);
  let finite = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.abs(ch[i] );
    if (!Number.isFinite(v) || exact[i]) continue;
    fine[Math.min(FINE, Math.floor((v / max) * FINE))] ++;
    finite++;
  }
  let above = 0;
  let k = FINE;
  const tail = finite * 5e-5;
  while (k > 0 && above + fine[k]  <= tail) above += fine[k--] ;
  const top = ((k + 1) / FINE) * max;
  // Coarse histogram over [0, 1.2·top], smoothed over ±3 bins.
  const B = 240;
  const h = new Float64Array(B + 1);
  for (let i = 0; i < n; i++) {
    const v = Math.abs(ch[i] );
    if (!Number.isFinite(v) || exact[i]) continue;
    const b = Math.round((v / top) * (B / 1.2));
    if (b <= B) h[b] ++;
  }
  const sm = new Float64Array(B + 1);
  for (let b = 0; b <= B; b++) {
    let s = 0, c = 0;
    for (let j = b - 3; j <= b + 3; j++) if (j >= 0 && j <= B) { s += h[j] ; c++; }
    sm[b] = s / c;
  }
  const at = (x        ) => Math.min(B, Math.max(0, Math.round((x * B) / 1.2)));
  const mean = (lo        , hi        ) => {
    let s = 0;
    for (let b = at(lo); b <= at(hi); b++) s += sm[b] ;
    return s / (at(hi) - at(lo) + 1);
  };
  let found                           = null;
  for (let b = at(0.6); b <= at(1.1); b++) {
    const L = (b * 1.2) / B;
    const below = mean(0.75 * L, 0.88 * L);
    const prominence = sm[b]  / Math.max(below, 1e-9);
    if (prominence < LOSSY_CLIP.minProminence || (found && prominence <= found.prominence)) continue;
    if (!(below < mean(0.45 * L, 0.6 * L))) continue; // condition 2: a decaying distribution under the bump
    const share = (mean(0.96 * L, 1.04 * L) * (at(1.04 * L) - at(0.96 * L) + 1)) / finite;
    if (share < LOSSY_CLIP.minShare) continue;
    found = { levelRatio: L, prominence, share };
  }
  return found;
}
