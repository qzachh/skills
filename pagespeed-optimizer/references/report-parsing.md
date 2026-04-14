# PageSpeed Report Parsing

PageSpeed reports can arrive in several formats. This doc explains what to
look for in each, and when to use the `scripts/parse-pagespeed.mjs`
helper.

## Report formats

### 1. PageSpeed Insights web UI (pagespeed.web.dev)

Generated when the user runs the test manually at pagespeed.web.dev. The
user typically sends:
- A URL link to the result page (expires after ~30 days)
- A screenshot/PDF export of the result
- Copy-pasted text from the page

For copy-paste and PDF-text: feed into `scripts/parse-pagespeed.mjs` via
stdin. It has heuristic parsers for the text format.

### 2. PageSpeed Insights JSON API

```bash
curl "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://example.com&strategy=mobile" > report.json
```

This is the most useful format because it's structured. Pipe to
`scripts/parse-pagespeed.mjs`:

```bash
node scripts/parse-pagespeed.mjs report.json
```

### 3. Lighthouse CLI

```bash
npx lighthouse https://example.com --preset=mobile --output=json --output-path=./report.json
```

Output is structurally similar to the PageSpeed Insights API (same
underlying Lighthouse engine). `parse-pagespeed.mjs` handles both.

## What to extract from any report

### Primary metrics (always)

| Metric | What it measures | Good | Needs improvement | Poor |
|--------|------------------|------|-------------------|------|
| LCP    | Largest Contentful Paint — when main content appears | <2.5s | 2.5–4s | >4s |
| TBT    | Total Blocking Time — main thread blocked during load | <200ms | 200–600ms | >600ms |
| CLS    | Cumulative Layout Shift — visual stability | <0.1 | 0.1–0.25 | >0.25 |
| FCP    | First Contentful Paint — any content paints | <1.8s | 1.8–3s | >3s |
| Speed Index | Filmstrip-weighted progress to full paint | <3.4s | 3.4–5.8s | >5.8s |

**On mobile, these are measured with throttling applied.** A score of 80
on mobile is roughly equivalent to 95 on desktop for the same site.

### Secondary metrics (sometimes)

- **Time to Interactive (TTI)** — deprecated in Lighthouse 10+ but
  sometimes present in reports
- **INP (Interaction to Next Paint)** — field-data metric, replaces FID
- **Total Size** — not a Lighthouse metric but often in reports

### Opportunities vs Diagnostics

Lighthouse distinguishes:
- **Opportunities** have a quantified "Estimated savings" in ms. These are
  your phase-ranking signal.
- **Diagnostics** are qualitative — "Avoid enormous network payloads",
  "Avoid excessive DOM size". Useful but not quantified.

Always focus on Opportunities first. Sort them by estimated ms savings and
attack the top 3.

### The LCP element audit

This is the single most important piece of information in the report:

> Largest Contentful Paint element: `<img class="hero-background" src="...">`
> Time: 4.2s

From this you learn:
- What the LCP element is (`<img>`, `<h1>`, `<video>`, etc.)
- Where it lives in the markup
- What to prioritise in Phase 1 (if image) or Phase 2 (if text)

If the LCP element is something weird (a `<div>` with CSS background, a
blank loading skeleton, etc.), that's the diagnosis: you have a pattern
issue before you even start optimisation work.

### Field data vs Lab data

PageSpeed reports have two sections:

**Field Data (Chrome UX Report / CrUX):**
- Real user measurements from Chrome users over the last 28 days
- Only available for sites with enough traffic
- Shows whether your site *actually* passes Core Web Vitals in the field
- What Google uses for search ranking signals

**Lab Data (Lighthouse):**
- Synthetic test run in a controlled environment
- Reproducible, same numbers for same deploy
- What most people see first — the big score in the top-right

It is possible to have good Lab data but bad Field data, and vice versa.
If the user's Field data is worse than Lab:
- User's real-world network conditions are worse than Lighthouse throttling
- User's real device CPU is slower than the simulated one
- There's a measurement artefact (ad scripts, A/B test injected code not
  visible to Lighthouse)

Lab data is what the skill targets. Field data improvements follow with
~28-day lag once Lab data is fixed and new visits roll in.

## Parsing heuristics the script uses

`scripts/parse-pagespeed.mjs` accepts:

1. **JSON input** (detected by successful `JSON.parse`): extracts metrics
   from the Lighthouse schema structure.

2. **Plain text input** (from PDF paste, web copy, etc.): uses regex
   heuristics to find:
   - `/Performance\s+(\d{1,3})/` for score
   - `/Largest Contentful Paint\s+([\d.]+\s*s)/` for LCP
   - `/Total Blocking Time\s+([\d,]+\s*ms)/` for TBT
   - etc.

The text parser is best-effort and can miss if the formatting differs. If
it fails, check the raw text matches the expected pattern.

## Tips for users pasting reports

When the user pastes a report that `parse-pagespeed.mjs` fails on:

1. Ask them for the JSON API response instead:
   ```bash
   curl "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=<URL>&strategy=mobile" > report.json
   ```
2. If they can't generate JSON, extract the metrics manually by reading
   the pasted text for the score and the five primary metrics. The
   phase-ranking heuristic still works with just the Opportunities list.

## Using the parsed output

The script prints a recommended starting phase based on which category of
Opportunities has the largest total ms savings:

- If images-related opportunities dominate → Phase 1
- If render-blocking/font opportunities dominate → Phase 2
- If JS execution/main-thread opportunities dominate → Phase 3

In practice, almost every under-optimised site starts with Phase 1
regardless, because images are both the largest category of savings AND
the simplest to verify — the feedback loop is fastest, so it's the best
phase to build momentum with.
