# Roadmap: ten ways to contribute

Each item is scoped so one person (or a small group) can own it. Comment on the matching GitHub issue before starting so work isn't duplicated. Items marked 🟢 are good first contributions.

**Labels:** `data` · `stats` · `pipeline` · `frontend` · `good first issue`

---

## 1. Validate the data pulls
`data` `pipeline`

The numbers on screen have never been independently checked against the source. Known red flags:

- **School geography is joined by school name.** `export_to_convex.py` matches `golden_table` to the NCES directory on `UPPER(school_name)`. Common names (e.g. "Lincoln Middle School") can pick up another school's state, county, and coordinates.
- **Coverage looks low.** Only 45 states appear, and some have single-digit school counts (Arizona: 8).

**Deliverables**
- [ ] Re-key the join on `ncessch` (NCES school ID) and measure how many rows change county/state.
- [ ] A coverage report: schools per state in our data vs. the EdFacts universe for grade-8 math, 2020–21.
- [ ] Spot-check 50 random schools by hand against the Urban Institute portal; document the results in `docs/validation/`.
- [ ] Explain every state that is missing or under-covered.

## 2. Reproducible ingestion pipeline
`pipeline`

Today the Convex tables come from a private Postgres "golden table". Anyone should be able to rebuild the data from public sources with one command. The retired ETL + dbt code is in history at `b6512ee` (`etl/`, `dbt_project/`) as a starting point.

**Deliverables**
- [ ] A `pipeline/` package that pulls from the Urban Institute Education Data API, Census ACS API, and EPA Smart Location Database with no private credentials.
- [ ] Output identical in schema to the current NDJSON export, plus a small checked-in sample (one state) for tests.
- [ ] Documented, idempotent import into Convex (`--replace`).

## 3. Sample size & uncertainty 🟢
`stats` `frontend`

A county with 4 schools and r = 0.9 currently looks as authoritative as a state with 2,000.

**Deliverables**
- [ ] 95% confidence interval for every r (Fisher z-transform); show it on the correlation track as a range, not just a dot.
- [ ] Flag or grey out estimates below a minimum n; propose and justify the threshold (currently 3).
- [ ] Surface `math_counts` (students tested): a school's percentage from 9 students is noisy.

## 4. Fix the proficiency measure
`data` `stats`

EdFacts reports proficiency as **ranges** for privacy (e.g. `GE50`, `LT10`, `40-44`). We take the midpoint, which biases small schools.

**Deliverables**
- [ ] Document exactly how bands are parsed today, including suppressed values.
- [ ] Sensitivity analysis: do correlations change using lower bound / upper bound / midpoint?
- [ ] Recommend and implement the most defensible approach.

## 5. Beyond Pearson: richer correlation analysis
`stats`

**Deliverables**
- [ ] Spearman rank correlation alongside Pearson (robust to outliers and the skewed income share).
- [ ] Partial correlations: income vs. math controlling for walkability, student-teacher ratio, reading.
- [ ] A simple multivariate model with a "beats expectations" list: schools/counties with the largest positive residuals.

## 6. Aggregation pitfalls: weighting & Simpson's paradox
`stats`

State averages are unweighted means of schools, and state-level r mixes between-state and within-state variation.

**Deliverables**
- [ ] Enrollment-weighted averages as an option.
- [ ] Compare national r across state averages vs. pooled school-level r vs. mean within-state r, and explain the differences in-app.

## 7. Add new datasets
`data` `pipeline`

Candidate factors, each as its own small PR (new fields + a new "Beyond income" panel):

- [ ] Per-pupil spending (NCES F-33 / school-level finance)
- [ ] Free/reduced-price lunch eligibility share
- [ ] Chronic absenteeism (Civil Rights Data Collection)
- [ ] Teacher experience / certification (CRDC)
- [ ] Household broadband access (Census ACS / FCC)
- [ ] NAEP state results, as an external validity check on our state averages

## 8. Better income measures
`data` `stats`

"% of households earning $150k+ in the ZIP" is a narrow proxy, and ZIP ≠ attendance zone.

**Deliverables**
- [ ] Add median household income and child poverty rate (ACS).
- [ ] Map schools to attendance boundaries or school-district geography (NCES EDGE) instead of ZIP; compare results.
- [ ] Let the user switch the income measure in the UI.

## 9. More than one year
`data` `frontend`

Everything is 2020–21, a pandemic year with unusual testing participation.

**Deliverables**
- [ ] Load at least 2018–19 and 2022–23 alongside 2020–21.
- [ ] A year selector, and a change-over-time view of the income–math relationship.

## 10. Tests, CI & accessibility 🟢
`frontend`

**Deliverables**
- [ ] Extract stats helpers (`pearsonR`, quintile bracketing, trend line) from components into `web/lib/stats.ts` with Vitest unit tests, including the edge cases (n < 3, zero variance, duplicate cut points).
- [ ] Python tests for `export_to_convex.py` aggregations.
- [ ] Keyboard navigation for the maps, a table alternative for each chart, mobile layout pass, and dark mode.
- [ ] An in-app **Methodology** page generated from this repo's docs.
