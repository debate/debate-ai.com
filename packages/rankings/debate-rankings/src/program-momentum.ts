/**
 * @fileoverview Debate program momentum (−9 to +9): treat each program's
 * yearly strength like a stock price, compare a fast 3-year EMA to all-time,
 * 30-year and 10-year baselines, and map each gap to ±3 points.
 *
 * Yearly strength is the program's **share** of that year's total points
 * across every program (comparable across eras when raw points inflate).
 * Programs with fewer than {@link PROGRAM_MOMENTUM_MIN_YEARS} scored seasons
 * get no score (short histories make the three baselines nearly identical).
 * @module @debate-ai/rankings/program-momentum
 */

/** Seasons of scored history required before a program gets a momentum score. */
export const PROGRAM_MOMENTUM_MIN_YEARS = 10;

/** EMA span for the fast line ("last 3 years" signal). */
export const PROGRAM_MOMENTUM_FAST_SPAN = 3;

/** SMA windows for the slower baselines (all-time expanding mean is separate). */
export const PROGRAM_MOMENTUM_BASELINE_WINDOWS = [30, 10] as const;

/** Fractional gap that maps to one momentum point (10% → 1). */
export const PROGRAM_MOMENTUM_GAP_STEP = 0.1;

/** Absolute cap on each baseline's contribution. */
export const PROGRAM_MOMENTUM_GAP_CAP = 3;

/** One program's momentum at a given year. */
export interface ProgramMomentum {
  /** Sum of the three baseline points, −9..+9. */
  total: number;
  /** Points vs the all-time expanding mean (−3..+3). */
  vsAll: number;
  /** Points vs the 30-year SMA (−3..+3). */
  vs30: number;
  /** Points vs the 10-year SMA (−3..+3). */
  vs10: number;
  /** 3-year EMA of yearly strength at this year. */
  ema3: number;
  /** Seasons with positive points used in the series. */
  seasons: number;
  /** Year the score is computed for. */
  through: number;
}

/**
 * Convert a fractional gap (e.g. 0.25 = 25% above baseline) to −3..+3.
 * Matches the reference `to_points` helper.
 */
export function momentumGapToPoints(
  gap: number | null | undefined,
  step = PROGRAM_MOMENTUM_GAP_STEP,
  cap = PROGRAM_MOMENTUM_GAP_CAP,
): number {
  if (gap == null || !Number.isFinite(gap)) return 0;
  return Math.max(-cap, Math.min(cap, Math.round(gap / step)));
}

/** EMA with `adjust=False` (pandas `ewm(span, adjust=False).mean()`). */
export function emaSeries(values: readonly number[], span = PROGRAM_MOMENTUM_FAST_SPAN): number[] {
  if (!values.length) return [];
  const alpha = 2 / (span + 1);
  const out = [values[0]!];
  for (let i = 1; i < values.length; i++) {
    out.push(alpha * values[i]! + (1 - alpha) * out[i - 1]!);
  }
  return out;
}

/** Expanding mean with `min_periods=1`. */
export function expandingMean(values: readonly number[]): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    out.push(sum / (i + 1));
  }
  return out;
}

/** Simple moving average with `min_periods=1` (uses available history when younger). */
export function rollingMean(values: readonly number[], window: number): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= window) sum -= values[i - window]!;
    const n = Math.min(i + 1, window);
    out.push(sum / n);
  }
  return out;
}

/**
 * Normalize raw yearly points to share-of-year totals.
 *
 * @param table - Program key → year → raw points.
 * @returns The same shape with each year's points ÷ that year's field total.
 */
export function yearlyStrengthShares(table: ReadonlyMap<string, ReadonlyMap<number, number>>): Map<string, Map<number, number>> {
  const yearTotals = new Map<number, number>();
  for (const seasons of table.values()) {
    for (const [year, points] of seasons) {
      if (points > 0) yearTotals.set(year, (yearTotals.get(year) ?? 0) + points);
    }
  }
  const shares = new Map<string, Map<number, number>>();
  for (const [key, seasons] of table) {
    const own = new Map<number, number>();
    for (const [year, points] of seasons) {
      const total = yearTotals.get(year) ?? 0;
      if (points > 0 && total > 0) own.set(year, points / total);
    }
    if (own.size) shares.set(key, own);
  }
  return shares;
}

/**
 * Momentum for one program's chronological strength series.
 * Returns `null` when history is shorter than {@link PROGRAM_MOMENTUM_MIN_YEARS}.
 */
export function programMomentumFromSeries(
  years: readonly number[],
  strengths: readonly number[],
  {
    minYears = PROGRAM_MOMENTUM_MIN_YEARS,
    fastSpan = PROGRAM_MOMENTUM_FAST_SPAN,
    windows = PROGRAM_MOMENTUM_BASELINE_WINDOWS,
    step = PROGRAM_MOMENTUM_GAP_STEP,
    cap = PROGRAM_MOMENTUM_GAP_CAP,
  }: {
    minYears?: number;
    fastSpan?: number;
    windows?: readonly number[];
    step?: number;
    cap?: number;
  } = {},
): ProgramMomentum | null {
  if (years.length !== strengths.length || years.length < minYears) return null;
  const ema = emaSeries(strengths, fastSpan);
  const baseAll = expandingMean(strengths);
  const bases = windows.map((w) => rollingMean(strengths, w));
  const i = years.length - 1;
  const fast = ema[i]!;
  const pts = [baseAll[i]!, ...bases.map((series) => series[i]!)].map((base) => {
    if (!base) return 0;
    return momentumGapToPoints(fast / base - 1, step, cap);
  });
  return {
    total: pts.reduce((sum, value) => sum + value, 0),
    vsAll: pts[0]!,
    vs30: pts[1] ?? 0,
    vs10: pts[2] ?? 0,
    ema3: fast,
    seasons: years.length,
    through: years[i]!,
  };
}

/**
 * Latest momentum for every program in a raw points table (share-normalized).
 * Keys with too little history are omitted. When the whole field has fewer
 * than {@link PROGRAM_MOMENTUM_MIN_YEARS} seasons (e.g. Parli), the bar drops
 * to the field's length so a program that scored every year can still get a
 * score; shorter individual histories stay unscored.
 */
export function latestProgramMomentum(
  table: ReadonlyMap<string, ReadonlyMap<number, number>>,
  options?: Parameters<typeof programMomentumFromSeries>[2],
): Map<string, ProgramMomentum> {
  const shares = yearlyStrengthShares(table);
  const fieldYears = new Set<number>();
  for (const seasons of shares.values()) for (const year of seasons.keys()) fieldYears.add(year);
  const minYears = Math.min(options?.minYears ?? PROGRAM_MOMENTUM_MIN_YEARS, Math.max(fieldYears.size, 1));
  const out = new Map<string, ProgramMomentum>();
  for (const [key, seasons] of shares) {
    const years = [...seasons.keys()].sort((a, b) => a - b);
    const strengths = years.map((year) => seasons.get(year)!);
    const score = programMomentumFromSeries(years, strengths, { ...options, minYears });
    if (score) out.set(key, score);
  }
  return out;
}

/** Compact signed label for lists: `+3`, `0`, `−4`. */
export function formatProgramMomentum(total: number): string {
  if (total > 0) return `+${total}`;
  if (total < 0) return `−${Math.abs(total)}`;
  return "0";
}
