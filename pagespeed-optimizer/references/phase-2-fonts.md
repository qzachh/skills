# Phase 2: Fonts

Fonts are the second-largest source of render-blocking time on most sites
built with design tools that default to Google Fonts CDN. The reference
optimisation dropped render-blocking savings from 560ms to 150ms in this
phase, moving score from 66 to 77.

But this phase is also where the V3→V4 regression happened — score dropped
from 77 to 62 because the agent tried to inline an "LCP skeleton" at the
same time as font changes. Read `regression-triage.md` before doing
anything unusual.

## Objective

By the end of this phase:
- No `@import` rules for fonts anywhere in the critical CSS path
- The LCP font is fully self-hosted with inline `@font-face` declarations
- Critical weights of the LCP font are preloaded
- Non-critical fonts (if any) load async without blocking render

## Step 1: Identify the LCP font

From the PageSpeed "Largest Contentful Paint element" audit, note the
element. Inspect what `font-family` value is applied to it in your running
site — that's the LCP font. Usually it's whatever heading font you chose.

In the reference optimisation, the LCP element was the hero heading "No
More" rendered in Poppins weight 500. So Poppins became the fully
self-hosted font; Michroma / JetBrains Mono / Kalam / Inter stayed on CDN.

## Step 2: Find the LCP font's actual weights

Run `scripts/extract-font-weights.mjs` to scan your codebase. Record which
weights are actually used for the LCP font. You probably need just one or
two (commonly 400 for body + 500 or 600 for headings).

## Step 3: Remove `@import` font loading

Anti-pattern:

```css
/* DO NOT do this in any CSS file reachable from the critical path */
@import url('https://fonts.googleapis.com/css2?family=Poppins...');
@import url('https://fonts.googleapis.com/css2?family=Michroma...');
```

`@import` *serialises* into render-blocking requests. Five `@import` fonts
means five sequential round-trips before anything paints. This was the
single biggest pre-optimisation miss in the reference project.

Replace with one of the two patterns below depending on the font.

## Step 4: Self-host the LCP font

1. Download woff2 files for each weight you need. Options:
   - Use `google-webfonts-helper` (fonts.coollabs.io)
   - Download directly from fonts.google.com, then convert TTF → woff2
     with `fonttools` or `woff2_compress`
2. Put them in `public/fonts/<family-lowercase>/` e.g.
   `public/fonts/poppins/poppins-500-latin.woff2`
3. Add preload tags in `<head>` for the critical weights:

```html
<link rel="preload"
      href="/fonts/poppins/poppins-500-latin.woff2"
      as="font" type="font/woff2" crossorigin />
<link rel="preload"
      href="/fonts/poppins/poppins-400-latin.woff2"
      as="font" type="font/woff2" crossorigin />
```

Do NOT preload more than 2 weights — the critical-path budget is small.

4. Inline the `@font-face` declarations in a `<style>` block INSIDE the
   HTML `<head>` (not in an external CSS file):

```html
<style>
  @font-face {
    font-family: 'Poppins';
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url('/fonts/poppins/poppins-400-latin.woff2') format('woff2');
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC,
                   U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
                   U+2000-206F, U+20AC, U+2122, U+2191, U+2193,
                   U+2212, U+2215, U+FEFF, U+FFFD;
  }
  @font-face {
    font-family: 'Poppins';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url('/fonts/poppins/poppins-500-latin.woff2') format('woff2');
    unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC,
                   U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
                   U+2000-206F, U+20AC, U+2122, U+2191, U+2193,
                   U+2212, U+2215, U+FEFF, U+FFFD;
  }
</style>
```

Key points:
- `font-display: swap` shows fallback font until the webfont loads — no
  invisible text
- `unicode-range` limits to Latin — smaller cache keys and smaller subsets
- Inline these in HTML `<head>`, not external CSS. If they're external, the
  CSS file needs to load before the browser even discovers the font URL.

Also keep the declarations in your external CSS for cases where the HTML
isn't loaded (service workers, extensions). The inline version is the
critical-path fast one; the external version is the safety net.

## Step 5: Load non-critical fonts async

If the site uses secondary display fonts (mono fonts for code blocks,
display fonts for hero accents, etc.), they can stay on Google Fonts CDN
BUT must load non-render-blocking. Use the `media="print" onload="..."`
trick:

```html
<!-- Preconnect tightens the TCP/TLS handshake -->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />

<!-- Non-critical fonts: loaded async via the media=print swap trick -->
<link rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Michroma&display=swap"
      media="print" onload="this.media='all'" />
<link rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap"
      media="print" onload="this.media='all'" />
```

How this works: `media="print"` means "only apply when printing", which
makes the browser NOT render-block on this stylesheet. The `onload`
handler flips `media` to `all` once downloaded, triggering style
application. Net effect: the font still loads, but doesn't delay the
critical rendering path.

## Step 6: Remove orphan font declarations

After adding the new font-loading, search for and remove:

- Any remaining `@import` of Google Fonts in CSS
- Any `<link rel="stylesheet" href="https://fonts.googleapis.com/...">`
  that doesn't use the `media=print` trick (it's render-blocking)
- `@font-face` declarations for fonts you're no longer using
- Unused font-family values in CSS (run `extract-font-weights.mjs` to see
  what's actually used)

## Step 7: Font-specific CLS prevention

When the fallback font renders at a different metric than the webfont, text
jumps during swap (FOUT). Modern browsers support `size-adjust`,
`ascent-override`, etc. on `@font-face` to match metrics:

```css
@font-face {
  font-family: 'Poppins Fallback';
  src: local('Arial');
  size-adjust: 98%;
  ascent-override: 105%;
  descent-override: 27%;
  line-gap-override: 10%;
}
```

Use Malte Ubl's `fontpie` tool or Google's font-fallback-adjust pages to
compute the override values. This keeps CLS at 0 during font swap.

## Step 8: Verify

Run PageSpeed again. Expect:
- Render-blocking savings reduced to <200ms (often <100ms)
- LCP unchanged or slightly improved
- FCP improved (you removed critical-path blockers)
- CLS unchanged (should still be near 0)

If LCP regressed:
- You may have inadvertently preloaded too many weights. Check the
  "Network" tab or Lighthouse "Preload key requests" audit.
- The inline `@font-face` might have incorrect unicode-range that excludes
  characters actually used in your copy.

If TBT regressed:
- The preload is downloading larger assets than before. Check the weight
  files — are they unsubsetted?

**Do not proceed to Phase 3 if anything regressed.** Consult
`regression-triage.md`.

## Framework notes

### Next.js
`next/font/google` and `next/font/local` handle all of this automatically
including CSS font-display and self-hosting. If you're on Next.js, use
these instead of manual self-hosting.

### Astro
Follow the same manual pattern above, or use `@astrojs/image` with
`@fontsource` packages.

### Plain Vite + React
Exactly as described above.
