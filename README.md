# Educational Insights

**Does a wealthier ZIP code mean better math scores?** An open, interactive explorer of how household income (and a few other factors) relates to grade-8 math proficiency across US public schools.

Drill from the national map → a state → a county → individual schools. At every level you get the correlation (Pearson r), a scatter plot, income-quintile breakdowns, a sortable table, and an optional AI-written summary of what's on screen.

> ⚠️ **Directional, not definitive.** This is an experimental project. Correlation is not causation, the income measure is a ZIP-level proxy, and the data pipeline has known gaps (see [ROADMAP.md](ROADMAP.md)). Helping fix that is the point of opening it up.

## Contributing

We're actively looking for help, especially from people who know **education data, statistics, or data engineering**. Start here:

- 🗺️ **[ROADMAP.md](ROADMAP.md)**: ten scoped projects, from validating the data pulls to adding new datasets
- 🤝 **[CONTRIBUTING.md](CONTRIBUTING.md)**: setup, workflow, and the standards for data and stats changes
- 🐛 Found a number that looks wrong? [Open a data-quality issue](../../issues/new?template=data_quality.yml).

## How it works

```
 Public sources                      Precompute (Python)           Serve (Convex)           App (Next.js)
 ─────────────────                   ───────────────────           ──────────────           ─────────────
 Urban Institute EdFacts  ─┐
 NCES CCD directory       ─┼─► Postgres "golden table" ─► web/scripts/          ─► districts      ─► maps, charts,
 US Census ACS (ZIP)      ─┤                              export_to_convex.py      county_stats      tables
 EPA walkability index    ─┘                              (aggregates, r)          state_stats    ─► /api/insights
                                                                                    llm_usage         (Claude, capped)
```

| Path | What lives there |
|---|---|
| `web/app/` | Next.js App Router page, layout, and the `/api/insights` streaming route |
| `web/components/` | Maps (MapLibre), scatter + bracket charts (Recharts), correlation panel, AI panel |
| `web/convex/` | Convex schema, read-only queries, and the LLM usage-cap mutations |
| `web/lib/` | US state/county geometry helpers and shared visual tokens (`theme.ts`) |
| `web/scripts/export_to_convex.py` | Builds the three Convex tables from the Postgres golden table |

The original ingestion pipeline (ETL + dbt) was retired from `main` and lives in git history at commit [`b6512ee`](../../tree/b6512ee). Rebuilding it as a reproducible, credential-free pipeline is [roadmap item 2](ROADMAP.md#2-reproducible-ingestion-pipeline).

## Quick start

Requirements: Node 22+.

```bash
cd web
cp .env.local.example .env.local   # points at the public, read-only Convex deployment
npm install
npm run dev                        # http://localhost:3000
```

That's enough to work on the UI, charts, and stats: the app reads from a shared read-only Convex deployment.

The AI panel is optional. To enable it locally, add your own `ANTHROPIC_API_KEY` to `web/.env.local`. Without it the panel shows an error and everything else works.

## Data sources & definitions

| Field | Definition | Source |
|---|---|---|
| `math_pct_prof` | Grade-8 math % proficient: **midpoint** of the reported proficiency band | Urban Institute Education Data Portal (EdFacts), 2020–21 |
| `pct_high_income` | % of households earning $150k+ in the school's **ZIP code** | US Census ACS 5-year |
| `read_high_pct` | Grade-8 reading % proficient (upper band) | EdFacts |
| `avg_natwalkind` | National Walkability Index, averaged | EPA Smart Location Database |
| `student_teacher_ratio` | Enrollment ÷ teacher FTE | NCES Common Core of Data |
| `pearson_r` | Pearson correlation vs. math, computed per county/state, n ≥ 3 | derived |

Each source has its own terms of use; please credit them when reusing derived data.

## License

Code is released under the [MIT License](LICENSE). Data remains subject to its original sources' terms.
