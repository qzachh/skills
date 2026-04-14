#!/usr/bin/env node
/**
 * pagespeed-optimizer: font-weight usage scanner
 *
 * Walks src/ and reports which font-weight values are actually used, across
 * inline CSS, stylesheets, Tailwind class attributes, and styled-components /
 * emotion template literals. The goal is to stop you preloading five weights
 * when your UI only renders two.
 *
 * Usage:
 *   node scripts/extract-font-weights.mjs
 *   node scripts/extract-font-weights.mjs path/to/dir
 *
 * Exit code 0 always. Zero dependencies.
 */

import { readFile, readdir } from 'fs/promises';
import path from 'path';
import { existsSync } from 'fs';

const ROOT = process.argv[2] ?? 'src';

const TW_MAP = {
  'font-thin': 100,
  'font-extralight': 200,
  'font-light': 300,
  'font-normal': 400,
  'font-medium': 500,
  'font-semibold': 600,
  'font-bold': 700,
  'font-extrabold': 800,
  'font-black': 900,
};

// Numeric Tailwind: font-[500]
const TW_NUMERIC_RE = /font-\[(\d{3})\]/g;
// CSS: font-weight: 500 / font-weight: bold
const CSS_RE = /font-weight\s*:\s*(\d{1,3}|bold|normal|lighter|bolder)/gi;
// Tailwind named class
const TW_NAMED_RE = new RegExp(`\\b(${Object.keys(TW_MAP).join('|')})\\b`, 'g');

const NAMED_TO_NUMERIC = {
  normal: 400,
  bold: 700,
  lighter: 300,
  bolder: 700,
};

async function walk(dir, onFile) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'build', '.next', '.git'].includes(entry.name)) continue;
      await walk(p, onFile);
    } else if (/\.(tsx?|jsx?|css|scss|html|svelte|vue|astro)$/.test(entry.name)) {
      await onFile(p);
    }
  }
}

async function main() {
  if (!existsSync(ROOT)) {
    console.error(`  Directory not found: ${ROOT}`);
    process.exit(1);
  }

  const weights = new Map(); // weight → {count, files: Set<string>}
  function record(weight, file) {
    const w = Number(weight);
    if (!Number.isFinite(w) || w < 100 || w > 900) return;
    if (!weights.has(w)) weights.set(w, { count: 0, files: new Set() });
    const rec = weights.get(w);
    rec.count++;
    rec.files.add(file);
  }

  await walk(ROOT, async (file) => {
    const txt = await readFile(file, 'utf8');
    const rel = path.relative(process.cwd(), file);

    for (const m of txt.matchAll(CSS_RE)) {
      const raw = m[1].toLowerCase();
      const val = /^\d+$/.test(raw) ? raw : NAMED_TO_NUMERIC[raw];
      if (val) record(val, rel);
    }
    for (const m of txt.matchAll(TW_NUMERIC_RE)) record(m[1], rel);
    for (const m of txt.matchAll(TW_NAMED_RE)) record(TW_MAP[m[1]], rel);
  });

  if (weights.size === 0) {
    console.log(`  No font-weight usage detected under ${ROOT}/.`);
    console.log('  (Might mean the project relies only on @font-face defaults — weight 400.)');
    return;
  }

  console.log(`\nFont-weight usage under ${ROOT}/:\n`);
  const sorted = [...weights.entries()].sort((a, b) => a[0] - b[0]);
  for (const [weight, rec] of sorted) {
    console.log(`  ${String(weight).padStart(3)} — ${String(rec.count).padStart(4)} occurrences across ${rec.files.size} file(s)`);
  }

  const lcpHint = sorted.find(([, rec]) => rec.count >= 20);
  console.log('\nRecommendations:');
  if (lcpHint) {
    console.log(`  - Most-used weight is ${lcpHint[0]}. Preload this one first — it's almost certainly used by above-the-fold text.`);
  }
  const second = sorted.filter(([, rec]) => rec.count >= 5 && rec.count < (lcpHint?.[1].count ?? Infinity))[0];
  if (second) {
    console.log(`  - Second-most-used weight is ${second[0]}. Preload this too if different.`);
  }
  const rare = sorted.filter(([, rec]) => rec.count <= 2);
  if (rare.length) {
    console.log(`  - Weights only used 1–2 times: ${rare.map((r) => r[0]).join(', ')}. Consider dropping these weights if the designs can use an adjacent weight — each extra weight is ~15–30 KB of woff2.`);
  }
}

main().catch((err) => {
  console.error('  Font-weight scan failed:', err);
  process.exit(1);
});
