"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import clsx from "clsx";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PearsonPanel from "@/components/PearsonPanel";
import InsightsPanel, { type InsightsContext } from "@/components/InsightsPanel";
import { loadCountyNames } from "@/lib/usCounties";
import { ABBR_TO_NAME } from "@/lib/usStates";
import { rStrength } from "@/lib/theme";

const ChoroplethMap = dynamic(() => import("@/components/ChoroplethMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full skeleton" />
  ),
});

const CountyMap = dynamic(() => import("@/components/CountyMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full skeleton" />
  ),
});

const ScatterPlot = dynamic(() => import("@/components/ScatterPlot"), {
  ssr: false,
  loading: () => <div className="h-64 skeleton" />,
});

const IncomeBracketChart = dynamic(() => import("@/components/IncomeBracketChart"), {
  ssr: false,
  loading: () => <div className="h-80 skeleton" />,
});

/* ── Stats helpers (for the AI insights context) ── */
function mean(v: number[]): number | null {
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
}

function median(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return +(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(2);
}

function pearsonR(pts: { x: number; y: number }[]): number | null {
  if (pts.length < 3) return null;
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  return +(sxy / Math.sqrt(sxx * syy)).toFixed(3);
}

interface ExtraMetric {
  key: string;
  label: string;
  xLabel: string;
  schoolField: string; // field on a district doc
  avgKey: string;       // field on county_stats / state_stats
  rKey: string;
  nKey: string;
}

const EXTRA_METRICS: ExtraMetric[] = [
  {
    key: 'student_teacher_ratio',
    label: 'Student:Teacher Ratio',
    xLabel: 'Students per Teacher',
    schoolField: 'student_teacher_ratio',
    avgKey: 'avg_student_teacher_ratio',
    rKey: 'pearson_r_student_teacher_ratio',
    nKey: 'n_student_teacher_ratio',
  },
  {
    key: 'walkability',
    label: 'Walkability',
    xLabel: 'Walkability Index',
    schoolField: 'avg_natwalkind',
    avgKey: 'avg_walkability',
    rKey: 'pearson_r_walkability',
    nKey: 'n_walkability',
  },
  {
    key: 'reading',
    label: 'Reading Proficiency',
    xLabel: 'Reading Prof. %',
    schoolField: 'read_high_pct',
    avgKey: 'avg_read_high_pct',
    rKey: 'pearson_r_reading',
    nKey: 'n_reading',
  },
];

/* ── Sorting helpers ── */
type SortDir = "asc" | "desc";
interface SortState {
  key: string;
  dir: SortDir;
}

function compareValues(a: unknown, b: unknown, dir: SortDir): number {
  // Nulls always sort last, regardless of direction
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  const mul = dir === "asc" ? 1 : -1;
  if (typeof a === "string" && typeof b === "string") {
    return mul * a.localeCompare(b);
  }
  return mul * ((a as number) - (b as number));
}

interface SortThProps {
  label: string;
  sortKey: string;
  sort: SortState;
  onSort: (key: string) => void;
  align?: "left" | "right";
}

function SortTh({ label, sortKey, sort, onSort, align = "left" }: SortThProps) {
  const active = sort.key === sortKey;
  return (
    <th
      onClick={() => onSort(sortKey)}
      className={clsx(
        "px-5 py-3 font-semibold cursor-pointer select-none whitespace-nowrap hover:text-[var(--text)] transition-colors",
        align === "right" ? "text-right" : "text-left",
        active && "text-[var(--text)]"
      )}
      title={`Sort by ${label}`}
    >
      {label}
      <span className="inline-block w-4 text-[var(--accent)]">
        {active ? (sort.dir === "desc" ? " ↓" : " ↑") : ""}
      </span>
    </th>
  );
}

export default function Home() {
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [selectedCounty, setSelectedCounty] = useState<string | null>(null);
  const [countyNames, setCountyNames] = useState<Map<string, string>>(new Map());
  const [highlightSchool, setHighlightSchool] = useState<string | null>(null);
  const highlightRowRef = useRef<HTMLTableRowElement | null>(null);
  const states = useQuery(api.queries.listStates);
  const counties = useQuery(
    api.queries.listCountiesByState,
    selectedState ? { state: selectedState } : 'skip'
  );
  const schools = useQuery(
    api.queries.listDistrictsByCounty,
    selectedState && selectedCounty
      ? { state: selectedState, county_fips: selectedCounty }
      : 'skip'
  );
  const statedistricts = useQuery(
    api.queries.listDistrictsByState,
    selectedState && !selectedCounty ? { state: selectedState } : 'skip'
  );
  // All districts with extra-metric fields — computed client-side, single fast query
  const allDistricts = useQuery(api.queries.listAllDistrictsForFactors);

  // Table sort state (shared slot; reset whenever drill level changes)
  const [sort, setSort] = useState<SortState>({ key: "math", dir: "desc" });
  const defaultDirs: Record<string, SortDir> = {
    name: "asc",
    schools: "desc",
    enrollment: "desc",
    math: "desc",
    income: "desc",
    pearson: "desc",
  };
  const handleSort = useCallback((key: string) => {
    setSort(prev =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: defaultDirs[key] ?? "desc" }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Patch 5: stable ref — prevents CountyMap useEffect from re-firing on every Convex tick
  const countyStatsMemo = useMemo(() => counties ?? [], [counties]);

  const scatterData = useMemo(() => {
    if (selectedState && selectedCounty) {
      return (schools ?? [])
        .filter((s): s is typeof s & { math_pct_prof: number; pct_high_income: number } =>
          s.pct_high_income != null && s.math_pct_prof != null
        )
        .map(s => ({ x: s.pct_high_income, y: s.math_pct_prof, name: s.school_name }));
    }
    if (selectedState) {
      return (statedistricts ?? [])
        .filter((s): s is typeof s & { math_pct_prof: number; pct_high_income: number } =>
          s.pct_high_income != null && s.math_pct_prof != null
        )
        .map(s => ({ x: s.pct_high_income, y: s.math_pct_prof, name: s.school_name }));
    }
    return (states ?? [])
      .filter((s): s is typeof s & { avg_pct_high_income: number; avg_math_pct_prof: number } =>
        s.avg_pct_high_income != null && s.avg_math_pct_prof != null
      )
      .map(s => ({
        x: s.avg_pct_high_income,
        y: s.avg_math_pct_prof,
        name: s.state,
      }));
  }, [selectedState, selectedCounty, schools, statedistricts, states]);

  const scatterLoading =
    (selectedState !== null && selectedCounty !== null && schools === undefined) ||
    (selectedState !== null && selectedCounty === null && statedistricts === undefined) ||
    (selectedState === null && states === undefined);

  const pearsonData = useMemo(() => {
    if (selectedState && selectedCounty) {
      const c = (counties ?? []).find(c => c.county_fips === selectedCounty);
      return {
        r: c?.pearson_r ?? null,
        count: c?.school_count,
        label: countyNames.get(selectedCounty) ?? selectedCounty,
      };
    }
    if (selectedState) {
      const s = (states ?? []).find(s => s.state === selectedState);
      return {
        r: s?.pearson_r ?? null,
        count: s?.school_count,
        label: ABBR_TO_NAME[selectedState] ?? selectedState,
      };
    }
    return null;
  }, [selectedState, selectedCounty, counties, states, countyNames]);

  const pearsonLoading =
    (selectedState !== null && selectedCounty !== null && counties === undefined) ||
    (selectedState !== null && selectedCounty === null && states === undefined);

  // Per-state (x, math) pairs for extra metrics — computed client-side in one pass.
  // Single Convex query (listAllDistrictsForFactors) — fast on Vercel cold starts.
  const statePaired = useMemo(() => {
    const rows = allDistricts ?? [];
    const buckets = new Map<string, { x: Map<string, { x: number; y: number }[]> }>();
    for (const r of rows) {
      const state = r.state;
      if (!state || r.math_pct_prof == null) continue;
      let b = buckets.get(state);
      if (!b) { b = { x: new Map() }; buckets.set(state, b); }
      for (const m of EXTRA_METRICS) {
        let x: number | null = null;
        if (m.key === 'student_teacher_ratio') {
          const e = r.enrollment as number | undefined;
          const t = r.teachers_fte as number | undefined;
          if (e != null && t != null && t > 0) x = +(e / t).toFixed(2);
        } else {
          x = (r as Record<string, unknown>)[m.schoolField] as number | null | undefined;
        }
        if (x != null) {
          let pts = b.x.get(m.key);
          if (!pts) { pts = []; b.x.set(m.key, pts); }
          pts.push({ x, y: r.math_pct_prof });
        }
      }
    }
    // Compute Pearson r for each state+metric pair
    const result = new Map<string, Record<string, { avg: number | null; r: number | null; n: number }>>();
    const avgMap = new Map<string, { sum: number; n: number }>();
    for (const r of rows) {
      const state = r.state;
      if (!state) continue;
      for (const m of EXTRA_METRICS) {
        let x: number | null = null;
        if (m.key === 'student_teacher_ratio') {
          const e = r.enrollment as number | undefined;
          const t = r.teachers_fte as number | undefined;
          if (e != null && t != null && t > 0) x = +(e / t).toFixed(2);
        } else {
          x = (r as Record<string, unknown>)[m.schoolField] as number | null | undefined;
        }
        if (x != null) {
          let a = avgMap.get(state + ':' + m.key);
          if (!a) { a = { sum: 0, n: 0 }; avgMap.set(state + ':' + m.key, a); }
          a.sum += x;
          a.n++;
        }
      }
    }
    const avgResolved = new Map<string, number>();
    for (const [k, v] of avgMap) avgResolved.set(k, +(v.sum / v.n).toFixed(2));

    for (const [state, b] of buckets) {
      const entry: Record<string, { avg: number | null; r: number | null; n: number }> = {};
      for (const m of EXTRA_METRICS) {
        const pts = b.x.get(m.key) ?? [];
        const n = pts.length;
        const key = state + ':' + m.key;
        const avg = avgResolved.get(key) ?? null;
        const r = n >= 3 ? pearsonR(pts) : null;
        entry[m.key] = { avg, r, n };
      }
      result.set(state, entry);
    }
    return result;
  }, [allDistricts]);

  // Fixed extra scatter/Pearson panels — same drill-down logic as the
  // income-vs-math chart above, generalized over EXTRA_METRICS.
  const buildMetricPanel = useCallback(
    (m: ExtraMetric) => {
      type Row = Record<string, unknown> & { school_name: string; math_pct_prof?: number | null };

      // School-level x value. student_teacher_ratio may be absent from older
      // imports, so derive it from enrollment / teachers_fte when needed.
      // Walkability and reading are raw fields; we just return them directly.
      const xOf = (s: Row): number | null => {
        const v = s[m.schoolField];
        if (typeof v === 'number' && isFinite(v)) return v;
        if (m.key === 'student_teacher_ratio') {
          const e = s.enrollment as number | null | undefined;
          const t = s.teachers_fte as number | null | undefined;
          if (e != null && t != null && t > 0) return +(e / t).toFixed(2);
        }
        return null;
      };
      const toPoints = (rows: Row[]) =>
        rows.flatMap(s => {
          const x = xOf(s);
          return x != null && s.math_pct_prof != null
            ? [{ x, y: s.math_pct_prof as number, name: s.school_name }]
            : [];
        });

      let scatter: { x: number; y: number; name: string }[] = [];
      if (selectedState && selectedCounty) {
        scatter = toPoints((schools ?? []) as unknown as Row[]);
      } else if (selectedState) {
        scatter = toPoints((statedistricts ?? []) as unknown as Row[]);
      } else {
        // National: use client-side computed state averages from raw districts
        // (single Convex query — no /api/factors fan-out needed)
        const sp = statePaired;
        if (sp && sp.size > 0) {
          scatter = ((states ?? []) as unknown as (Record<string, unknown> & { state: string; avg_math_pct_prof: number })[])
            .flatMap(s => {
              const p = sp.get(s.state);
              const x = p?.[m.key]?.avg;
              return x != null && s.avg_math_pct_prof != null
                ? [{ x, y: s.avg_math_pct_prof, name: s.state }]
                : [];
            });
        }
      }

      let pearson: { r: number | null; count?: number; label: string; unit?: string } | null = null;
      if (selectedState && selectedCounty) {
        const c = (counties ?? []).find(c => c.county_fips === selectedCounty) as unknown as Record<string, unknown> | undefined;
        pearson = {
          r: (c?.[m.rKey] as number | null | undefined) ?? null,
          count: c?.[m.nKey] as number | undefined,
          label: countyNames.get(selectedCounty) ?? selectedCounty,
        };
      } else if (selectedState) {
        const s = (states ?? []).find(s => s.state === selectedState) as unknown as Record<string, unknown> | undefined;
        pearson = {
          r: (s?.[m.rKey] as number | null | undefined) ?? null,
          count: s?.[m.nKey] as number | undefined,
          label: ABBR_TO_NAME[selectedState] ?? selectedState,
        };
      } else if (scatter.length > 0) {
        // National: correlation across state averages
        pearson = { r: pearsonR(scatter), count: scatter.length, label: 'Across states', unit: 'states' };
      }

      // Fallback: precomputed r missing (older Convex import) → compute from
      // the school points on screen, same n ≥ 3 rule as the export script.
      if (pearson && pearson.r == null) {
        pearson = { ...pearson, r: pearsonR(scatter), count: scatter.length };
      }

      const loading =
        (selectedState !== null && selectedCounty !== null && schools === undefined) ||
        (selectedState !== null && selectedCounty === null && statedistricts === undefined) ||
        (selectedState === null && (states === undefined || allDistricts === undefined));

      return { scatter, pearson, loading };
    },
    [selectedState, selectedCounty, schools, statedistricts, states, counties, countyNames, stateFactors]
  );

  const extraMetricPanels = useMemo(
    () => allDistricts !== undefined ? EXTRA_METRICS.map(m => ({ metric: m, ...buildMetricPanel(m) })) : [],
    [buildMetricPanel, allDistricts]
  );

  useEffect(() => {
    if (!selectedState) return;
    setSelectedCounty(null);
    // Patch 4: clear stale names before new fetch
    setCountyNames(new Map());
    loadCountyNames(selectedState).then(setCountyNames).catch(() => {});
  }, [selectedState]);

  // Reset sort + highlight when drill level changes
  useEffect(() => {
    setSort({ key: "math", dir: "desc" });
    setHighlightSchool(null);
  }, [selectedState, selectedCounty]);

  // Scroll the highlighted school row into view, then let the flash fade
  useEffect(() => {
    if (!highlightSchool) return;
    highlightRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setHighlightSchool(null), 3000);
    return () => clearTimeout(t);
  }, [highlightSchool]);

  // Drill-through from scatter chart:
  //  • national view → point = a state → select it
  //  • county view   → point = a school → highlight its row in the table
  const handleScatterClick = useCallback(
    (name: string) => {
      if (!selectedState) {
        setSelectedState(name);
      } else if (selectedCounty) {
        setHighlightSchool(name);
      }
    },
    [selectedState, selectedCounty]
  );

  /* ── Sorted table rows ── */
  const sortedSchools = useMemo(() => {
    const acc: Record<string, (s: NonNullable<typeof schools>[number]) => unknown> = {
      name: s => s.school_name,
      enrollment: s => s.enrollment,
      math: s => s.math_pct_prof,
      income: s => s.pct_high_income,
    };
    const get = acc[sort.key] ?? acc.math;
    return (schools ?? []).slice().sort((a, b) => compareValues(get(a), get(b), sort.dir));
  }, [schools, sort]);

  const sortedCounties = useMemo(() => {
    const acc: Record<string, (c: NonNullable<typeof counties>[number]) => unknown> = {
      name: c => countyNames.get(c.county_fips) ?? c.county_fips,
      schools: c => c.school_count,
      math: c => c.avg_math_pct_prof,
      income: c => c.avg_pct_high_income,
      pearson: c => c.pearson_r,
    };
    const get = acc[sort.key] ?? acc.math;
    return (counties ?? []).slice().sort((a, b) => compareValues(get(a), get(b), sort.dir));
  }, [counties, sort, countyNames]);

  const sortedStates = useMemo(() => {
    const acc: Record<string, (s: NonNullable<typeof states>[number]) => unknown> = {
      name: s => ABBR_TO_NAME[s.state] ?? s.state,
      schools: s => s.school_count,
      math: s => s.avg_math_pct_prof,
      income: s => s.avg_pct_high_income,
      pearson: s => s.pearson_r,
    };
    const get = acc[sort.key] ?? acc.math;
    return (states ?? []).slice().sort((a, b) => compareValues(get(a), get(b), sort.dir));
  }, [states, sort]);

  /* ── AI insights context: snapshot of the on-screen data + derived stats ── */
  const insightsLevel = selectedState && selectedCounty ? 'county' : selectedState ? 'state' : 'national';
  const insightsReady =
    insightsLevel === 'county'
      ? schools !== undefined
      : insightsLevel === 'state'
      ? counties !== undefined
      : states !== undefined;

  const insightsContext = useMemo<InsightsContext>(() => {
    const level = insightsLevel as InsightsContext['level'];
    const label =
      level === 'county'
        ? `${countyNames.get(selectedCounty!) ?? selectedCounty}, ${ABBR_TO_NAME[selectedState!] ?? selectedState}`
        : level === 'state'
        ? ABBR_TO_NAME[selectedState!] ?? selectedState!
        : 'United States';

    let rows: Record<string, unknown>[];
    if (level === 'county') {
      rows = (schools ?? []).map(s => ({
        name: s.school_name,
        enrollment: s.enrollment ?? null,
        math_pct_prof: s.math_pct_prof ?? null,
        pct_high_income: s.pct_high_income ?? null,
      }));
    } else if (level === 'state') {
      rows = (counties ?? []).map(c => ({
        name: countyNames.get(c.county_fips) ?? c.county_fips,
        school_count: c.school_count,
        avg_math_pct_prof: c.avg_math_pct_prof,
        avg_pct_high_income: c.avg_pct_high_income,
        pearson_r: c.pearson_r ?? null,
      }));
    } else {
      rows = (states ?? []).map(s => ({
        name: ABBR_TO_NAME[s.state] ?? s.state,
        school_count: s.school_count,
        avg_math_pct_prof: s.avg_math_pct_prof,
        avg_pct_high_income: s.avg_pct_high_income,
        pearson_r: s.pearson_r ?? null,
      }));
    }

    const byMath = [...scatterData].sort((a, b) => b.y - a.y);
    const stats = {
      row_count: rows.length,
      paired_income_math_points: scatterData.length,
      mean_math_pct: mean(scatterData.map(d => d.y)),
      median_math_pct: median(scatterData.map(d => d.y)),
      mean_high_income_pct: mean(scatterData.map(d => d.x)),
      median_high_income_pct: median(scatterData.map(d => d.x)),
      pearson_r_on_screen: pearsonR(scatterData),
      pearson_r_precomputed: pearsonData?.r ?? null,
      top_3_by_math: byMath.slice(0, 3).map(d => ({ name: d.name, math: d.y, income: d.x })),
      bottom_3_by_math: byMath.slice(-3).reverse().map(d => ({ name: d.name, math: d.y, income: d.x })),
    };

    return { level, label, stats, rows: rows.slice(0, 400) };
  }, [insightsLevel, selectedState, selectedCounty, schools, counties, states, countyNames, scatterData, pearsonData]);

  const loaded = states !== undefined;
  const count = states?.length ?? 0;
  const totalSchools = states?.reduce((sum, s) => sum + s.school_count, 0) ?? 0;
  const ready = loaded && count > 0;

  // Headline numbers for the hero
  const nationalMath = useMemo(() => {
    if (!states?.length) return null;
    const w = states.reduce((a, s) => a + s.school_count, 0);
    return w ? states.reduce((a, s) => a + s.avg_math_pct_prof * s.school_count, 0) / w : null;
  }, [states]);
  const nationalR = useMemo(
    () =>
      pearsonR(
        (states ?? []).map(s => ({ x: s.avg_pct_high_income, y: s.avg_math_pct_prof }))
      ),
    [states]
  );

  const stateName = selectedState ? ABBR_TO_NAME[selectedState] ?? selectedState : null;
  const countyName = selectedCounty ? countyNames.get(selectedCounty) ?? selectedCounty : null;
  const placeLabel = countyName ?? stateName ?? 'the United States';
  const unit = selectedState && selectedCounty ? 'schools' : selectedState ? 'schools' : 'states';

  const goNational = () => { setSelectedState(null); setSelectedCounty(null); };

  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-8">
      {/* ── Hero ── */}
      <section className="pt-14 sm:pt-20 pb-10 grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-end rise">
        <div>
          <div className="eyebrow">An interactive data story</div>
          <h1 className="mt-3 font-display text-[2.6rem] sm:text-6xl leading-[1.02] font-semibold tracking-tight text-balance">
            Does a wealthier ZIP code mean <em className="text-[var(--accent)] not-italic">better math</em> scores?
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-[var(--muted)] leading-relaxed text-pretty">
            We paired grade-8 math proficiency for{' '}
            {loaded ? `${totalSchools.toLocaleString()} US schools` : 'US schools'} with the share
            of high-income households around each one. Start with the map, then drill into a state
            and a county. Treat what you find as directional: correlation, not cause.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <StatTile label="Schools" value={loaded ? totalSchools.toLocaleString() : null} />
          <StatTile label="States" value={loaded ? String(count) : null} />
          <StatTile
            label="Avg. math proficient"
            value={nationalMath != null ? `${nationalMath.toFixed(0)}%` : null}
          />
          <StatTile
            label="r across states"
            value={nationalR != null ? nationalR.toFixed(2) : null}
            accent
          />
        </dl>
      </section>

      {/* ── Sticky explorer bar: breadcrumb + data status ── */}
      <div className="sticky top-14 z-20 -mx-5 sm:-mx-8 px-5 sm:px-8 py-3 bg-[var(--bg)]/90 backdrop-blur-md border-y border-[var(--border)]">
        <div className="flex items-center justify-between gap-4">
          <nav aria-label="Drill-down" className="flex items-center gap-1.5 text-sm min-w-0">
            <Crumb active={!selectedState} onClick={goNational}>United States</Crumb>
            {stateName && (
              <>
                <span className="text-[var(--border-strong)]">/</span>
                <Crumb active={!selectedCounty} onClick={() => setSelectedCounty(null)}>
                  {stateName}
                </Crumb>
              </>
            )}
            {countyName && (
              <>
                <span className="text-[var(--border-strong)]">/</span>
                <Crumb active>{countyName}</Crumb>
              </>
            )}
            {!selectedState && ready && (
              <span className="hidden md:inline ml-3 text-[var(--muted)]">Click a state to begin</span>
            )}
          </nav>
          <span className="shrink-0 inline-flex items-center gap-2 text-xs text-[var(--muted)]">
            <span
              className={clsx(
                'w-2 h-2 rounded-full',
                ready ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'
              )}
            />
            {!loaded ? 'Connecting…' : count === 0 ? 'No data loaded' : 'Live data'}
          </span>
        </div>
      </div>

      {/* ── 01 Map + headline correlation ── */}
      <section className="pt-10 space-y-5">
        <SectionHead
          n="01"
          kicker="Income & math"
          title={`Math proficiency across ${placeLabel}`}
          dek={
            selectedCounty
              ? 'Each dot is a school, shaded by its math score. Click one to find it in the table.'
              : selectedState
              ? 'Darker counties score higher. Click a county to see its schools.'
              : 'Darker states score higher. Click any state to drill in.'
          }
        />
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5">
          <div className="card p-1.5 h-[440px] sm:h-[540px]">
            {ready ? (
              selectedState ? (
                counties === undefined ? (
                  <div className="w-full h-full skeleton" />
                ) : (
                  <CountyMap
                    stateAbbr={selectedState}
                    countyStats={countyStatsMemo}
                    onBack={goNational}
                    onCountySelect={setSelectedCounty}
                    selectedCounty={selectedCounty}
                    schools={selectedCounty ? schools ?? [] : []}
                    onSchoolSelect={setHighlightSchool}
                  />
                )
              ) : (
                <ChoroplethMap stateStats={states!} onStateSelect={setSelectedState} />
              )
            ) : (
              <div className="w-full h-full rounded-[12px] border border-dashed border-[var(--border-strong)] flex items-center justify-center text-[var(--muted)] text-sm">
                {!loaded ? 'Connecting to Convex…' : 'No data — run npx convex import'}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-5">
            <PearsonPanel
              pearsonR={pearsonData ? pearsonData.r ?? null : nationalR}
              label={pearsonData ? pearsonData.label : 'Across states'}
              schoolCount={pearsonData ? pearsonData.count : states?.length}
              unit={pearsonData ? 'schools' : 'states'}
              noSelection={!pearsonData && !loaded}
              loading={pearsonLoading}
            />
            <div className="card p-4 pb-2 flex-1">
              <div className="flex items-baseline justify-between px-1">
                <span className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Income vs. math
                </span>
                <span className="text-xs text-[var(--muted)]">
                  {scatterData.length.toLocaleString()} {unit}
                </span>
              </div>
              <ScatterPlot
                data={scatterData}
                loading={scatterLoading}
                height={250}
                xLabel={selectedState ? 'High-income households %' : 'Avg high-income %'}
                yLabel={selectedState ? 'Math %' : 'Avg math %'}
                onPointClick={handleScatterClick}
              />
              <p className="px-1 pb-2 text-xs text-[var(--muted)]">
                <span className="inline-block w-4 border-t-2 border-dashed border-[var(--accent)] align-middle mr-1.5" />
                Trend line
                {!selectedState && ' · click a dot to open that state'}
                {selectedState && selectedCounty && ' · click a dot to find the school'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── 02 Income brackets ── */}
      {ready && (
        <section className="pt-20 space-y-5">
          <SectionHead
            n="02"
            kicker="By income bracket"
            title="How proficiency shifts as wealth rises"
            dek={`${unit[0].toUpperCase() + unit.slice(1)} in ${placeLabel}, split into five equal-sized income groups. Darker segments are higher-scoring.`}
          />
          <IncomeBracketChart data={scatterData} loading={scatterLoading} unitLabel={unit} />
        </section>
      )}

      {/* ── 03 Other factors ── */}
      {ready && allDistricts !== undefined && (
        <section className="pt-20 space-y-5">
          <SectionHead
            n="03"
            kicker="Beyond income"
            title="Three other things that might matter"
            dek="Same drill-down, different suspects. Each panel compares one factor with math proficiency."
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {extraMetricPanels.map(({ metric, scatter, pearson, loading }) => (
              <div key={metric.key} className="card p-4 space-y-3">
                <h3 className="font-display text-lg font-semibold tracking-tight px-1">
                  {metric.label}
                </h3>
                <PearsonPanel
                  compact
                  pearsonR={pearson?.r ?? null}
                  label={pearson?.label}
                  schoolCount={pearson?.count}
                  unit={pearson?.unit}
                  noSelection={pearson === null}
                  loading={loading}
                />
                <ScatterPlot
                  data={scatter}
                  loading={loading}
                  height={220}
                  xLabel={selectedState ? metric.xLabel : `Avg ${metric.xLabel}`}
                  yLabel={selectedState ? 'Math %' : 'Avg math %'}
                  onPointClick={handleScatterClick}
                  emptyLabel={selectedState ? undefined : 'Pick a state to plot its schools'}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── 04 AI narrative + Q&A ── */}
      {ready && (
        <section className="pt-20 space-y-5">
          <SectionHead
            n="04"
            kicker="Ask the data"
            title="What stands out here?"
            dek="A short summary of whatever is on screen, plus room for your own questions."
          />
          <InsightsPanel context={insightsContext} ready={insightsReady} />
        </section>
      )}

      {/* ── 05 Table ── */}
      {ready && (
        <section className="pt-20 space-y-5">
          <SectionHead
            n="05"
            kicker="The numbers"
            title={
              selectedCounty
                ? `Schools in ${countyName}`
                : selectedState
                ? `Counties in ${stateName}`
                : 'Every state'
            }
            dek={
              selectedCounty
                ? 'Sort any column.'
                : 'Sort any column, or click a row to drill in.'
            }
          />
          <div className="card overflow-hidden">
            <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
              <table className="w-full text-[0.95rem] tabular">
                <thead className="sticky top-0 z-[1] bg-[var(--surface)] shadow-[0_1px_0_var(--border)]">
                  <tr className="text-[0.72rem] uppercase tracking-[0.08em] text-[var(--muted)]">
                    {selectedState && selectedCounty ? (
                      <>
                        <SortTh label="School" sortKey="name" sort={sort} onSort={handleSort} />
                        <SortTh label="Enrollment" sortKey="enrollment" sort={sort} onSort={handleSort} align="right" />
                        <SortTh label="Math proficient" sortKey="math" sort={sort} onSort={handleSort} />
                        <SortTh label="High-income HH" sortKey="income" sort={sort} onSort={handleSort} />
                      </>
                    ) : (
                      <>
                        <SortTh label={selectedState ? 'County' : 'State'} sortKey="name" sort={sort} onSort={handleSort} />
                        <SortTh label="Schools" sortKey="schools" sort={sort} onSort={handleSort} align="right" />
                        <SortTh label="Math proficient" sortKey="math" sort={sort} onSort={handleSort} />
                        <SortTh label="High-income HH" sortKey="income" sort={sort} onSort={handleSort} />
                        <SortTh label="r" sortKey="pearson" sort={sort} onSort={handleSort} align="right" />
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {selectedState && selectedCounty ? (
                    schools === undefined ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-6 text-center text-[var(--muted)]">Loading…</td>
                      </tr>
                    ) : (
                      sortedSchools.map(s => {
                        const isHighlighted = highlightSchool === s.school_name;
                        return (
                          <tr
                            key={s._id}
                            ref={isHighlighted ? highlightRowRef : undefined}
                            className={clsx(
                              'border-t border-[var(--border)] hover:bg-[var(--row-hover)] transition-colors duration-500',
                              isHighlighted && 'bg-[var(--accent-soft)]'
                            )}
                          >
                            <td className="px-5 py-3 font-medium">{s.school_name}</td>
                            <td className="px-5 py-3 text-right text-[var(--muted)]">
                              {s.enrollment != null ? s.enrollment.toLocaleString() : '—'}
                            </td>
                            <BarCell value={s.math_pct_prof} />
                            <BarCell value={s.pct_high_income} muted />
                          </tr>
                        );
                      })
                    )
                  ) : selectedState ? (
                    sortedCounties.map(c => (
                      <tr
                        key={c.county_fips}
                        onClick={() => setSelectedCounty(c.county_fips)}
                        className="group border-t border-[var(--border)] hover:bg-[var(--row-hover)] transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3 font-medium group-hover:text-[var(--accent)]">
                          {countyNames.get(c.county_fips) ?? c.county_fips}
                        </td>
                        <td className="px-5 py-3 text-right text-[var(--muted)]">{c.school_count.toLocaleString()}</td>
                        <BarCell value={c.avg_math_pct_prof} />
                        <BarCell value={c.avg_pct_high_income} muted />
                        <RCell r={c.pearson_r} />
                      </tr>
                    ))
                  ) : (
                    sortedStates.map(s => (
                      <tr
                        key={s.state}
                        onClick={() => setSelectedState(s.state)}
                        className="group border-t border-[var(--border)] hover:bg-[var(--row-hover)] transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3 font-medium group-hover:text-[var(--accent)]">
                          {ABBR_TO_NAME[s.state] ?? s.state}
                        </td>
                        <td className="px-5 py-3 text-right text-[var(--muted)]">{s.school_count.toLocaleString()}</td>
                        <BarCell value={s.avg_math_pct_prof} />
                        <BarCell value={s.avg_pct_high_income} muted />
                        <RCell r={s.pearson_r} />
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/* ── Presentational helpers ── */

function StatTile({ label, value, accent }: { label: string; value: string | null; accent?: boolean }) {
  return (
    <div className="card px-4 py-3.5">
      <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{label}</dt>
      <dd
        className={clsx(
          'mt-1 font-display text-3xl font-semibold tracking-tight tabular',
          accent && 'text-[var(--accent)]'
        )}
      >
        {value ?? <span className="inline-block h-7 w-16 align-middle skeleton" />}
      </dd>
    </div>
  );
}

function SectionHead({ n, kicker, title, dek }: { n: string; kicker: string; title: string; dek?: string }) {
  return (
    <header className="grid gap-1 sm:grid-cols-[3.5rem_1fr] items-baseline">
      <span className="hidden sm:block font-display text-2xl text-[var(--border-strong)] tabular">{n}</span>
      <div>
        <div className="eyebrow">{kicker}</div>
        <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight text-balance">{title}</h2>
        {dek && <p className="mt-1.5 text-[var(--muted)] max-w-2xl">{dek}</p>}
      </div>
    </header>
  );
}

function Crumb({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  if (active || !onClick) {
    return (
      <span className="truncate rounded-full bg-[var(--text)] text-[var(--bg)] px-3 py-1 font-medium">
        {children}
      </span>
    );
  }
  return (
    <button
      onClick={onClick}
      className="truncate rounded-full px-3 py-1 text-[var(--muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
    >
      {children}
    </button>
  );
}

/** Percentage value with an inline bar (0–100 scale). */
function BarCell({ value, muted }: { value: number | null | undefined; muted?: boolean }) {
  return (
    <td className="px-5 py-3 min-w-[170px]">
      {value == null ? (
        <span className="text-[var(--muted)]">—</span>
      ) : (
        <div className="flex items-center gap-3">
          <span className="w-12 text-right">{value.toFixed(1)}%</span>
          <span className="relative h-1.5 flex-1 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <span
              className="absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${Math.max(0, Math.min(100, value))}%`,
                backgroundColor: muted ? 'var(--border-strong)' : 'var(--data)',
              }}
            />
          </span>
        </div>
      )}
    </td>
  );
}

function RCell({ r }: { r: number | null | undefined }) {
  return (
    <td
      className={clsx(
        'px-5 py-3 text-right font-mono text-sm',
        r != null && Math.abs(r) >= 0.3 ? 'text-[var(--text)] font-semibold' : 'text-[var(--muted)]'
      )}
      title={rStrength(r)}
    >
      {r != null ? r.toFixed(2) : '—'}
    </td>
  );
}