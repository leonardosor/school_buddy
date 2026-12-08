// Builds public/factors/*.json from a districts.jsonl export (see export_to_convex.py).
// Per-state files map ncessch -> [student_teacher_ratio, walkability, reading];
// national.json holds per-state averages + Pearson r vs. math for each factor.
// Usage: node scripts/build_factor_files.mjs scripts/convex_export/districts.jsonl
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2] ?? "scripts/convex_export/districts.jsonl";
const outDir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..", "public", "factors");
fs.mkdirSync(outDir, { recursive: true });

const num = v => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (v, d) => (v == null ? null : +v.toFixed(d));
const KEYS = ["student_teacher_ratio", "walkability", "reading"];

function factors(r) {
  let st = num(r.student_teacher_ratio);
  const e = num(r.enrollment), t = num(r.teachers_fte);
  if (st == null && e != null && t != null && t > 0) st = e / t;
  return [round(st, 2), round(num(r.avg_natwalkind), 2), round(num(r.read_high_pct), 1)];
}

function stat(pts) {
  const n = pts.length;
  if (n === 0) return { avg: null, r: null, n };
  const mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const r = n >= 3 && sxx > 0 && syy > 0 ? +(sxy / Math.sqrt(sxx * syy)).toFixed(4) : null;
  return { avg: +mx.toFixed(2), r, n };
}

const byState = new Map();
for (const line of fs.readFileSync(src, "utf8").split("\n")) {
  if (!line.trim()) continue;
  const r = JSON.parse(line);
  if (!r.state || !r.ncessch) continue;
  if (!byState.has(r.state)) byState.set(r.state, []);
  byState.get(r.state).push(r);
}

const national = {};
for (const [state, rows] of byState) {
  const map = {};
  const pts = KEYS.map(() => []);
  for (const r of rows) {
    const f = factors(r);
    if (f.every(v => v == null)) continue;
    map[r.ncessch] = f;
    const y = num(r.math_pct_prof);
    if (y != null) f.forEach((x, i) => { if (x != null) pts[i].push([x, y]); });
  }
  fs.writeFileSync(path.join(outDir, `${state}.json`), JSON.stringify(map));
  national[state] = Object.fromEntries(KEYS.map((k, i) => [k, stat(pts[i])]));
}
fs.writeFileSync(path.join(outDir, "national.json"), JSON.stringify(national));
console.log(`wrote ${byState.size} state files + national.json to ${outDir}`);
