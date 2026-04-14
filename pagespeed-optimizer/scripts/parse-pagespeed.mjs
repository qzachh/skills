#!/usr/bin/env node
/**
 * pagespeed-optimizer: PageSpeed Insights report parser
 *
 * Accepts a PageSpeed Insights report as:
 *   - A file path to a JSON response from the PageSpeed Insights API
 *   - A file path to a plain-text copy-paste of the report (any source)
 *   - Raw text via stdin
 *
 * Normalises to a consistent shape and prints:
 *   - Performance score
 *   - Five key metrics (LCP, TBT, FCP, CLS, Speed Index)
 *   - Top-3 highest-saving opportunities
 *   - Recommended starting phase (images / fonts / js)
 *
 * Usage:
 *   node scripts/parse-pagespeed.mjs report.json
 *   node scripts/parse-pagespeed.mjs report.txt
 *   pbpaste | node scripts/parse-pagespeed.mjs
 *   cat report.txt | node scripts/parse-pagespeed.mjs
 *
 * Zero dependencies.
 */

import { readFile } from 'fs/promises';
import { existsSync } from 'fs';

async function getInput() {
  const arg = process.argv[2];
  if (arg) {
    if (!existsSync(arg)) {
      console.error(`  File not found: ${arg}`);
      process.exit(1);
    }
    return readFile(arg, 'utf8');
  }
  // stdin
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', reject);
  });
}

function tryJSON(raw) {
  try {
    const j = JSON.parse(raw);
    if (j.lighthouseResult || j.audits) return j;
    return null;
  } catch {
    return null;
  }
}

function parseJSON(j) {
  const lh = j.lighthouseResult ?? j;
  const audits = lh.audits ?? {};
  const cats = lh.categories ?? {};
  const perf = cats.performance?.score;

  const metric = (id) => audits[id]?.numericValue;
  const display = (id) => audits[id]?.displayValue;

  const opportunities = Object.values(audits)
    .filter(
      (a) =>
        a?.details?.type === 'opportunity' &&
        typeof a.numericValue === 'number' &&
        a.numericValue > 0
    )
    .map((a) => ({ id: a.id, title: a.title, ms: a.numericValue, bytes: a.details.overallSavingsBytes }))
    .sort((a, b) => b.ms - a.ms);

  return {
    source: 'json',
    score: perf != null ? Math.round(perf * 100) : null,
    metrics: {
      lcp: metric('largest-contentful-paint'),
      tbt: metric('total-blocking-time'),
      fcp: metric('first-contentful-paint'),
      cls: metric('cumulative-layout-shift'),
      speedIndex: metric('speed-index'),
    },
    displayMetrics: {
      lcp: display('largest-contentful-paint'),
      tbt: display('total-blocking-time'),
      fcp: display('first-contentful-paint'),
      cls: display('cumulative-layout-shift'),
      speedIndex: display('speed-index'),
    },
    opportunities,
  };
}

function parseText(raw) {
  // Heuristic parser for pasted-from-PDF or pasted-from-website reports
  const text = raw.replace(/\s+/g, ' ');

  function firstNum(patterns) {
    for (const p of patterns) {
      const m = text.match(p);
      if (m) return m[1];
    }
    return null;
  }

  const score = firstNum([/Performance\s+(\d{1,3})\b/i, /\bPerformance score\D+(\d{1,3})/i]);
  const lcp = firstNum([/Largest Contentful Paint\s+([\d.]+\s*s)/i]);
  const tbt = firstNum([/Total Blocking Time\s+([\d,]+\s*ms)/i]);
  const fcp = firstNum([/First Contentful Paint\s+([\d.]+\s*s)/i]);
  const cls = firstNum([/Cumulative Layout Shift\s+([\d.]+)/i]);
  const si  = firstNum([/Speed Index\s+([\d.]+\s*s)/i]);

  // Opportunities heuristic: "Potential savings of <N> ms" or "<N> KiB"
  const oppRe = /([A-Z][A-Za-z0-9 /]{8,60})\s+Est savings of ([\d,]+\s*(?:ms|KiB|KB))/g;
  const opportunities = [];
  for (const m of text.matchAll(oppRe)) {
    opportunities.push({
      id: m[1].trim().toLowerCase().replace(/\s+/g, '-'),
      title: m[1].trim(),
      savings: m[2],
    });
  }

  return {
    source: 'text',
    score: score ? Number(score) : null,
    metrics: { lcp, tbt, fcp, cls, speedIndex: si },
    displayMetrics: { lcp, tbt, fcp, cls, speedIndex: si },
    opportunities,
  };
}

function phaseRecommendation(parsed) {
  const opps = parsed.opportunities ?? [];
  const joined = opps.map((o) => (o.title || '').toLowerCase()).join(' | ');

  // Weight by opportunity category
  const weights = { images: 0, fonts: 0, js: 0 };
  for (const o of opps) {
    const t = (o.title || '').toLowerCase();
    if (/image|webp|avif|lazy|responsive/.test(t)) weights.images += o.ms ?? 100;
    if (/font|render-block|render blocking|critical css/.test(t)) weights.fonts += o.ms ?? 80;
    if (/javascript|script|unused.*js|code.*split|main.?thread|long tasks/.test(t))
      weights.js += o.ms ?? 60;
  }

  const top = Object.entries(weights).sort((a, b) => b[1] - a[1])[0];
  return top[1] > 0 ? top[0] : 'images';
}

function fmt(v, unit) {
  if (v == null) return '—';
  if (typeof v === 'string') return v;
  if (unit === 'ms') return `${Math.round(v)} ms`;
  if (unit === 's') return `${(v / 1000).toFixed(2)} s`;
  if (unit === 'cls') return v.toFixed(3);
  return String(v);
}

function print(parsed) {
  console.log('\nPageSpeed Report Summary');
  console.log('========================');
  console.log(`Source: ${parsed.source}`);
  console.log(`Score:  ${parsed.score ?? '—'}\n`);

  console.log('Metrics:');
  const m = parsed.metrics;
  const d = parsed.displayMetrics;
  console.log(`  LCP          ${d.lcp ?? fmt(m.lcp, 's')}`);
  console.log(`  TBT          ${d.tbt ?? fmt(m.tbt, 'ms')}`);
  console.log(`  FCP          ${d.fcp ?? fmt(m.fcp, 's')}`);
  console.log(`  CLS          ${d.cls ?? fmt(m.cls, 'cls')}`);
  console.log(`  Speed Index  ${d.speedIndex ?? fmt(m.speedIndex, 's')}\n`);

  if (parsed.opportunities.length) {
    console.log('Top opportunities:');
    for (const [i, o] of parsed.opportunities.slice(0, 3).entries()) {
      const savings = o.ms != null ? `${Math.round(o.ms)} ms` : o.savings ?? '';
      console.log(`  ${i + 1}. ${o.title} — ${savings}`);
    }
    console.log('');
  }

  console.log(`Recommended phase to start with: ${phaseRecommendation(parsed).toUpperCase()}`);
  console.log(
    `  (If you have not done images yet, always start there regardless — images tend to be\n` +
      `   the single largest win and the simplest to verify.)`
  );
}

async function main() {
  const raw = await getInput();
  if (!raw.trim()) {
    console.error('  No input. Pass a file path, or pipe text via stdin.');
    process.exit(1);
  }
  const asJSON = tryJSON(raw);
  const parsed = asJSON ? parseJSON(asJSON) : parseText(raw);
  print(parsed);
}

main().catch((err) => {
  console.error('  Parse failed:', err);
  process.exit(1);
});
