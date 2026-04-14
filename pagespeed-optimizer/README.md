# pagespeed-optimizer

A Claude Code skill that guides a disciplined, phase-gated PageSpeed Insights
optimisation — images first, fonts second, JavaScript third, with
verification between every phase.

This skill exists because I went through this process the hard way. My
landing page scored **27 out of 100** on mobile. Six iterations later it
scored **80**. Between versions 3 and 4 I dropped *backwards* from 77 to 62
because I fixed two things at once and couldn't tell which one caused the
regression. The commit message that reverted it is titled
*"revert: remove LCP skeleton that worsened score from 77 to 62"* — I
wanted to turn the story into a skill so nobody else has to re-learn it.

## What it does

When you mention PageSpeed Insights, Core Web Vitals, LCP, TBT, CLS, slow
site, or site-speed anywhere in a Claude Code session, this skill activates
and:

1. Asks for your PageSpeed Insights report
2. Parses the report and identifies your LCP element
3. Walks through **Phase 1 (Images)** — compression, resizing, lazy
   loading, `fetchpriority` for the LCP image
4. Verifies the change improved the score — and does not proceed if
   anything regressed
5. Walks through **Phase 2 (Fonts)** — self-hosting, inline `@font-face`,
   preload strategy, the `media="print" onload="this.media='all'"` trick
   for non-critical fonts
6. Verifies again
7. Walks through **Phase 3 (JavaScript)** — route-level code splitting,
   vendor chunking, deferring third-party scripts
8. Final verification

If a phase regresses the score, the skill halts and consults
`references/regression-triage.md` for the specific pattern you hit.

## What it does NOT do

- Fix sites you can't edit source for (Wix, Squarespace themes without
  dev-mode access)
- Fix server-side issues (TTFB, database latency, hosting tier)
- Push scores above ~90. The last 10 points are infrastructure-level
  work — brotli, HTTP/3, subresource integrity — and this skill
  explicitly stops there

## Installation

This skill lives in the [`qzachh/skills`](https://github.com/qzachh/skills)
collection repo. The cleanest way to install just this skill is via
[`degit`](https://github.com/Rich-Harris/degit), which pulls a single
folder without any git history:

### Project-level (recommended)

Install into a single project's `.claude/skills/`:

```bash
npx degit qzachh/skills/pagespeed-optimizer .claude/skills/pagespeed-optimizer
```

### User-global

Install once, available in every Claude Code session:

```bash
npx degit qzachh/skills/pagespeed-optimizer ~/.claude/skills/pagespeed-optimizer
```

See the [collection repo README](https://github.com/qzachh/skills#installation)
for additional install options (symlinks, full clone).

### Dependencies for the helper scripts

The scripts inside `scripts/` require:

```bash
npm install --save-dev sharp
```

`sharp` powers the image optimisation. The other scripts
(`extract-font-weights.mjs`, `parse-pagespeed.mjs`) use only Node
built-ins.

## Usage

Once installed, open Claude Code in your project and say any of:

> "My PageSpeed score is 42 — can you help?"
>
> "Core Web Vitals are failing, LCP is 6 seconds"
>
> "Site feels slow. Can you check?"

The skill will invoke automatically. You can also invoke it explicitly:

> "/use the pagespeed-optimizer skill"

## Configuration

Place a `pagespeed-optimizer.config.mjs` file at your project root:

```js
export default {
  // Source directory (relative to project root)
  publicDir: 'public',

  // Output directory for optimised assets
  optimizedDir: 'public/optimized',

  // Image optimisation targets: [source, target-width-px, webp-quality]
  images: [
    ['hero/hero.jpg',     1400, 80],  // LCP image — higher quality
    ['icons/logo.png',     400, 75],
    // ...
  ],

  // LCP element selector (CSS) — used for fetchpriority="high" logic
  lcpSelector: '#hero > img',

  // LCP font family — the only font that gets fully self-hosted
  lcpFont: 'Poppins',

  // Non-critical fonts — stay on CDN, loaded async
  asyncFonts: ['Michroma', 'JetBrains Mono', 'Inter'],
};
```

If the file doesn't exist, the skill will prompt you to create one using
the scan feature.

## The story (TL;DR)

My HyperArch landing page went from 27 → 80 on mobile PageSpeed over six
iterations. Key moments:

- V1→V2 (**27→66**): images compressed + lazy-loaded
- V2→V3 (**66→77**): Poppins self-hosted, 4 other fonts moved
  non-render-blocking
- V3→V4 (**77→62** ⬇️): inlined an "LCP skeleton" — made LCP *worse*
- V5 (**67**): fixed one issue but worsened TBT (430ms, worst since V1)
- V6 (**80**): final stabilisation

This skill encodes the lessons from those six iterations so the next person
attempting this doesn't need to learn them by hitting the same walls.

## Contributing

Issues, PRs, and suggestions welcome. If you use this skill and hit a trap
not already covered in `references/regression-triage.md`, please open a PR
to add it.

## License

MIT — see `LICENSE`.
