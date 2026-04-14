#!/usr/bin/env node
/**
 * pagespeed-optimizer: image optimisation script
 *
 * Generates correctly-sized WebP variants of the images declared in
 * `pagespeed-optimizer.config.mjs` at the project root. Output goes to
 * whatever `optimizedDir` is set to in the config (default:
 * `public/optimized`). Originals are preserved.
 *
 * Target widths should be 2× the CSS display width for retina sharpness.
 *
 * Usage:
 *   node scripts/optimize-images.mjs           # optimise everything in config
 *   node scripts/optimize-images.mjs --scan    # scan src/ for <img> usage and
 *                                              # print a starter config
 *   node scripts/optimize-images.mjs --force   # rebuild even if up-to-date
 *
 * Requires: `sharp` (npm install --save-dev sharp)
 */

import sharp from 'sharp';
import { mkdir, stat, readFile, readdir } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'pagespeed-optimizer.config.mjs');

const args = new Set(process.argv.slice(2));
const SCAN = args.has('--scan');
const FORCE = args.has('--force');

async function loadConfig() {
  if (!existsSync(CONFIG_PATH)) {
    console.error(
      `  No config found at pagespeed-optimizer.config.mjs.\n` +
        `  Run with --scan to generate a starter config, or copy\n` +
        `  pagespeed-optimizer.config.example.mjs from this skill.`
    );
    process.exit(1);
  }
  const mod = await import(pathToFileURL(CONFIG_PATH).href);
  return mod.default;
}

/**
 * Walk src/ and list every <img src="..."> path that points at a raster file
 * under public/. Prints a ready-to-paste config stub.
 */
async function scan() {
  const srcDir = path.join(ROOT, 'src');
  if (!existsSync(srcDir)) {
    console.error('  No src/ directory found.');
    process.exit(1);
  }

  const found = new Map(); // path → count
  const IMG_RE = /<img[^>]+src=["']([^"']+)["']/g;
  const URL_RE = /url\(["']?([^"')]+\.(webp|png|jpg|jpeg|avif))["']?\)/g;

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', 'build'].includes(entry.name)) continue;
        await walk(p);
      } else if (/\.(tsx?|jsx?|css|scss|html)$/.test(entry.name)) {
        const txt = await readFile(p, 'utf8');
        for (const m of txt.matchAll(IMG_RE)) {
          if (m[1].startsWith('/') && !m[1].startsWith('//'))
            found.set(m[1], (found.get(m[1]) ?? 0) + 1);
        }
        for (const m of txt.matchAll(URL_RE)) {
          if (m[1].startsWith('/') && !m[1].startsWith('//'))
            found.set(m[1], (found.get(m[1]) ?? 0) + 1);
        }
      }
    }
  }
  await walk(srcDir);

  if (found.size === 0) {
    console.log('  No <img src="/..."> or url("/...") raster paths found under src/.');
    return;
  }

  console.log('// Starter config — adjust target widths to 2× your CSS display size');
  console.log('export default {');
  console.log('  publicDir: "public",');
  console.log('  optimizedDir: "public/optimized",');
  console.log('  images: [');
  for (const [src, count] of [...found.entries()].sort()) {
    const cleaned = src.replace(/^\//, '');
    console.log(
      `    [${JSON.stringify(cleaned).padEnd(60)}, 800, 75],  // used ${count}×`
    );
  }
  console.log('  ],');
  console.log('};');
}

async function optimise(config) {
  const {
    publicDir = 'public',
    optimizedDir = 'public/optimized',
    images = [],
  } = config;

  if (images.length === 0) {
    console.error('  Config has no images[] entries. Nothing to do.');
    process.exit(1);
  }

  // Ensure output directories exist
  const dirs = new Set(
    images.map(([src]) => path.join(ROOT, optimizedDir, path.dirname(src)))
  );
  for (const d of dirs) {
    if (!existsSync(d)) await mkdir(d, { recursive: true });
  }

  let totalSaved = 0;
  let skipped = 0;

  await Promise.all(
    images.map(async ([src, targetWidth, quality = 75]) => {
      const inputPath = path.join(ROOT, publicDir, src);
      const outputPath = path.join(ROOT, optimizedDir, src.replace(/\.[^.]+$/, '.webp'));

      if (!existsSync(inputPath)) {
        console.warn(`  SKIP (not found): ${src}`);
        skipped++;
        return;
      }

      // Up-to-date check: skip if output newer than input
      if (!FORCE && existsSync(outputPath)) {
        const [inStat, outStat] = await Promise.all([stat(inputPath), stat(outputPath)]);
        if (outStat.mtimeMs >= inStat.mtimeMs) return;
      }

      const meta = await sharp(inputPath).metadata();
      const originalBuf = await sharp(inputPath).toBuffer();

      const pipeline = sharp(inputPath);
      if (meta.width && meta.width > targetWidth) pipeline.resize(targetWidth);

      const buf = await pipeline.webp({ quality }).toBuffer();
      await sharp(buf).toFile(outputPath);

      const saved = originalBuf.length - buf.length;
      totalSaved += Math.max(0, saved);

      console.log(
        `  ${src}: ${(originalBuf.length / 1024).toFixed(0)} KB → ` +
          `${(buf.length / 1024).toFixed(0)} KB ` +
          `(saved ${(saved / 1024).toFixed(0)} KB)`
      );
    })
  );

  console.log(
    `\n  Total saved: ${(totalSaved / 1024 / 1024).toFixed(2)} MB` +
      (skipped ? ` — ${skipped} missing file(s)` : '')
  );
}

async function main() {
  if (SCAN) {
    await scan();
    return;
  }
  const config = await loadConfig();
  console.log(`Optimising images declared in ${path.relative(ROOT, CONFIG_PATH)}...`);
  await optimise(config);
  console.log('Done.');
}

main().catch((err) => {
  console.error('  Image optimisation failed:', err);
  process.exit(1);
});
