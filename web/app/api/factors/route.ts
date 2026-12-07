import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

/**
 * GET /api/factors: per-state averages + Pearson r (vs. math) for the
 * "Beyond income" factors, aggregated from school-level rows.
 *
 * Why this exists: the live state_stats table predates the factor fields
 * (avg_walkability, pearson_r_reading, …), so the national view had nothing
 * to plot. A single Convex query can't scan all ~24K schools (per-query read
 * limit), so we fan out one query per state here and cache the result.
 * Once a fresh export populates state_stats, the page prefers those fields.
 */

export const dynamic = "force-static";
export const revalidate = 86400; // rebuild at most once a day

type Row = Record<string, unknown>;

interface FactorStat {
  avg: number | null;
  r: number | null;
  n: number;
}

export interface StateFactors {
  state: string;
  student_teacher_ratio: FactorStat;
  walkability: FactorStat;
  reading: FactorStat;
}

const FACTORS: { key: keyof Omit<StateFactors, "state">; x: (r: Row) => number | null }[] = [
  {
    key: "student_teacher_ratio",
    x: r => {
      const v = num(r.student_teacher_ratio);
      if (v != null) return v;
      const e = num(r.enrollment);
      const t = num(r.teachers_fte);
      return e != null && t != null && t > 0 ? e / t : null;
    },
  },
  { key: "walkability", x: r => num(r.avg_natwalkind) },
  { key: "reading", x: r => num(r.read_high_pct) },
];

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function stat(pts: { x: number; y: number }[]): FactorStat {
  const n = pts.length;
  if (n === 0) return { avg: null, r: null, n };
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  const r = n >= 3 && sxx > 0 && syy > 0 ? +(sxy / Math.sqrt(sxx * syy)).toFixed(4) : null;
  return { avg: +mx.toFixed(2), r, n };
}

/** Run async tasks with bounded concurrency. */
async function mapLimit<T, U>(items: T[], limit: number, fn: (t: T) => Promise<U>): Promise<U[]> {
  const out: U[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    })
  );
  return out;
}

export async function GET() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return Response.json({ states: [] }, { status: 503 });
  const convex = new ConvexHttpClient(url);

  const states = (await convex.query(anyApi.queries.listStates, {})) as { state: string }[];

  const result = await mapLimit(states, 8, async ({ state }) => {
    const rows = (await convex.query(anyApi.queries.listDistrictsByState, { state })) as Row[];
    const entry: StateFactors = { state } as StateFactors;
    for (const f of FACTORS) {
      const pts = rows.flatMap(r => {
        const x = f.x(r);
        const y = num(r.math_pct_prof);
        return x != null && y != null ? [{ x, y }] : [];
      });
      entry[f.key] = stat(pts);
    }
    return entry;
  });

  return Response.json({ states: result });
}
