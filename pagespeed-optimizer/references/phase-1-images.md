# Phase 1: Images

Images are almost always the largest single source of PageSpeed score loss
for under-optimised sites. In the reference 27→80 optimisation, images went
from 13,255 KiB of saveable bytes to 90 KiB — 99.3% reduction — and that
single phase moved the score from 27 to 66.

## Objective

By the end of this phase:
- Every raster image is WebP (exceptions: transparency + legacy-IE-support)
- Every image is sized to at most 2× its CSS display width
- Every `<img>` has explicit `width` and `height` attributes
- The LCP image has `loading="eager"` and `fetchpriority="high"`
- Every non-LCP image has `loading="lazy"` and `decoding="async"`
- Image files live in `public/optimized/` or an equivalent generated directory

## Step 1: Identify the LCP image

From the PageSpeed report, find the "Largest Contentful Paint element" audit.
It will identify the exact element (e.g. `<img class="hero-bg" ...>` or
`<h1 class="hero-title">`). If it's an image, proceed differently for *that*
image throughout this phase. If it's text, skip to Phase 2 — images below the
fold still need all the other treatment below, but there's no special LCP
image to care for.

## Step 2: Measure your current image budget

Run the PageSpeed report and look at the "Opportunities" and "Diagnostics"
sections:

- "Properly size images" — tells you which images are served larger than
  displayed
- "Efficiently encode images" — tells you which images could be compressed
  further
- "Serve images in next-gen formats" — tells you which aren't WebP/AVIF

Record the estimated savings (in KiB) for each. That's your Phase 1 target.

## Step 3: Create the optimised image pipeline

If the project doesn't already have an image optimisation script:

1. `npm install --save-dev sharp`
2. Copy `scripts/optimize-images.mjs` from this skill into the project's
   `scripts/` directory
3. Copy `pagespeed-optimizer.config.example.mjs` to the project root as
   `pagespeed-optimizer.config.mjs`
4. Run `node scripts/optimize-images.mjs --scan` to generate a starter image
   list based on what's actually referenced in `src/`
5. Edit the config: set each image's target width to 2× its CSS display
   width. The LCP image can have quality 80; everything else 75.
6. Add a build hook: `"prebuild": "node scripts/optimize-images.mjs"` in
   `package.json` so production builds always get fresh optimised images
7. Add `public/optimized/` to `.gitignore` (it's a build artefact)

## Step 4: Update image references

For every `<img>` and `<picture>` in the codebase:

### Non-LCP images

```jsx
<img
  src="/optimized/path/to/image.webp"
  alt="..."
  width={400}            // CSS display width
  height={300}           // CSS display height
  loading="lazy"
  decoding="async"
/>
```

### The LCP image

```jsx
<img
  src="/optimized/hero.webp"
  alt="..."
  width={1200}
  height={675}
  loading="eager"
  fetchpriority="high"
  decoding="async"
/>
```

**Note:** `fetchpriority="high"` is a relatively new attribute. It tells the
browser to upgrade this request above other `<img>` requests in the queue.
Lighthouse rewards it for the LCP image specifically. Do not add it to
every image — the whole point is prioritisation.

### Background images via CSS

Background images in CSS cannot be preloaded by `<link rel="preload">` as
cleanly. If your LCP image is a CSS background, consider converting it to
an actual `<img>` element with `object-fit: cover` absolutely-positioned in
the container. You gain: preload capability, responsive source via
`srcset`, and fetchpriority support.

## Step 5: Add width/height to prevent CLS

Missing `width` and `height` attributes cause Cumulative Layout Shift —
the browser doesn't know how much space to reserve until the image loads,
then content jumps. CLS is a Core Web Vital; keep it at 0.

If using responsive images with `srcset`/`sizes`, you still need `width`
and `height` (they set the aspect ratio, not the display size).

## Step 6: Responsive images (optional but worth it)

For images that display at different sizes on different viewports:

```jsx
<img
  src="/optimized/hero-800.webp"
  srcset="/optimized/hero-400.webp 400w,
          /optimized/hero-800.webp 800w,
          /optimized/hero-1600.webp 1600w"
  sizes="(max-width: 600px) 400px, (max-width: 1200px) 800px, 1600px"
  width={1600}
  height={900}
  alt="..."
  loading="eager"
  fetchpriority="high"
/>
```

Generate the three WebP variants by expanding your config:

```js
// In pagespeed-optimizer.config.mjs
images: [
  ['hero/hero.jpg',  400, 75, 'hero-400.webp'],
  ['hero/hero.jpg',  800, 75, 'hero-800.webp'],
  ['hero/hero.jpg', 1600, 80, 'hero-1600.webp'],
  // ...
]
```

(Note: the example `optimize-images.mjs` currently derives output filenames
automatically from the source path. Extending it to accept an optional 4th
element is a small change if you need multiple variants per source.)

## Step 7: Verify

Run PageSpeed again. Expect:

- LCP substantially improved (often 50–90% reduction)
- "Properly size images" savings should be <100 KiB
- "Serve images in next-gen formats" should disappear or have trivial savings
- Score jumped by 20–40 points typically

If LCP did *not* improve:
- Your LCP image probably isn't the one you optimised. Re-check the
  PageSpeed "LCP element" audit.
- The LCP image might be coming from a third-party CDN you can't control
  (Unsplash, Cloudinary free tier). Consider self-hosting a copy.
- The LCP element might actually be text — skip to Phase 2.

If a new issue appeared:
- CLS went up → you added new images without width/height
- TBT went up → you added JS-based lazy-loading instead of native `loading="lazy"`

**Do not proceed to Phase 2 if anything regressed.** Fix the regression first.

## Framework-specific notes

### Next.js
Use `next/image` where possible. It handles sizing, WebP conversion, and
lazy-loading automatically. For LCP images, pass `priority` prop.

### Astro
Use the built-in `<Image>` component from `astro:assets`. It handles
optimization at build time.

### Plain Vite + React (the reference stack)
The `scripts/optimize-images.mjs` approach works as-is.

### Gatsby
Use `gatsby-plugin-image` with the `GatsbyImage` component.

### Plain HTML
Run the script manually before deployment, or wire it into a Netlify/Vercel
build command.
