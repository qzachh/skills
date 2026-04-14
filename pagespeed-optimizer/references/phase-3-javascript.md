# Phase 3: JavaScript

JavaScript optimisation is the last phase because it has the most subtle
interactions with the earlier phases and the smallest per-hour ROI. In the
reference project, Phase 3 moved the score from 67 to 80 — still worthwhile,
but dwarfed by the 27→66 image win.

## Objective

By the end of this phase:
- Every route has its own code-split chunk
- Large third-party dependencies are in named vendor chunks
- Third-party scripts (analytics, tag managers, chat widgets) load after
  `window.onload` + a delay
- Main-thread work under 3.5s on mobile
- TBT under 300ms on mobile

## Step 1: Profile the current bundle

Use the PageSpeed report's "JavaScript execution time" and "Minimize main
thread work" audits. Also install `rollup-plugin-visualizer` (for Vite) or
`@next/bundle-analyzer` (for Next.js) to see the bundle composition.

Look for:
- A single `main.js` larger than ~50 KiB (gzipped) suggests no splitting
- A single dependency dominating the bundle (e.g. a chart library, PDF
  renderer, rich-text editor)
- Unused exports from large libraries (`lodash` imports without tree-shaking,
  `moment.js` used for basic formatting)

## Step 2: Route-level code splitting

Every route should lazy-load. For React + React Router:

```jsx
// Before
import LandingPage from './pages/Landing';
import AboutPage from './pages/About';
// ...
<Route path="/" element={<LandingPage />} />

// After
import { lazy, Suspense } from 'react';
const LandingPage = lazy(() => import('./pages/Landing'));
const AboutPage = lazy(() => import('./pages/About'));
// ...
<Suspense fallback={<PageSkeleton />}>
  <Route path="/" element={<LandingPage />} />
</Suspense>
```

**Note on `<Suspense fallback>`:** the fallback only paints if the chunk
takes noticeable time to fetch. For small chunks on fast networks it flashes
for milliseconds and is usually not worth obsessing over. But be careful —
a *large* fallback that looks like the real content can get measured as the
LCP element, which then degrades the metric when it swaps. Keep fallbacks
minimal (a centred spinner, or nothing).

The reference project had 22 routes. Before splitting, the main bundle was
948 KB uncompressed (260 KiB gzipped). After splitting, it was 392 KB
(about 15 KiB gzipped main + 26 KiB gzipped vendor-ui).

## Step 3: Vendor chunking

Heavy UI dependencies (shadcn/Radix/MUI/Chakra + icon libraries) should be
in a named chunk so they're cached across routes. For Vite:

```ts
// vite.config.ts
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-ui': [
            '@radix-ui/react-hover-card',
            '@radix-ui/react-scroll-area',
            '@radix-ui/react-separator',
            '@radix-ui/react-tooltip',
            'lucide-react',
          ],
        },
      },
    },
  },
});
```

Principles:
- Group by **likelihood of cache invalidation**, not by size. Dependencies
  that change rarely (`react-dom`) go together. Libraries that churn more
  frequently (your UI kit) go in their own chunk.
- Don't over-split. More than 5–6 chunks means more HTTP requests and
  cache-miss cascades.
- A library you only use in one route should NOT be in a shared chunk —
  let it code-split with that route.

## Step 4: Defer third-party scripts

GTM, Google Analytics, Segment, Intercom, Drift, Hotjar — none of these
should load during the critical render path.

Pattern (from the reference):

```html
<!-- In-page gtag bootstrap (for dataLayer availability) -->
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-XXXXX');

  // Defer the actual GTM script until after page is interactive
  window.addEventListener('load', function() {
    setTimeout(function() {
      var s = document.createElement('script');
      s.src = 'https://www.googletagmanager.com/gtag/js?id=G-XXXXX';
      s.async = true;
      document.head.appendChild(s);
    }, 2000);
  });
</script>
```

Why 2 seconds? By that point the page is rendered, user-visible,
interactive. The analytics library can load without affecting any user-
facing metric. Some teams even delay by `requestIdleCallback` for modern
browsers with a setTimeout fallback.

**Important:** Always double-check with your analytics team before delaying
more than 2–3 seconds. You'll lose bounce-event data for users who leave
before the script loads. That's intentional — bounce in <2s means they
didn't see your page anyway — but it should be a conscious decision.

## Step 5: Tree-shaking + import hygiene

```js
// Bad — pulls in all of lodash
import _ from 'lodash';
const result = _.debounce(fn, 300);

// Better — pulls in only debounce
import debounce from 'lodash/debounce';

// Best — native, no dependency
function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
```

Check your bundle analyzer after splitting. If you still see `lodash.js`
or `moment.js` occupying a noticeable share, hunt down the offending
imports.

## Step 6: Avoid common JS regressions

- **Don't JS-hydrate the LCP image.** If your framework renders the hero
  image client-side (e.g. an `<img>` wrapped in a custom component with
  `useEffect` fetching state), you're delaying LCP by however long the
  hydration takes. Render the LCP image in the initial server response /
  pre-built HTML.
- **Don't add "skeleton loaders" as LCP elements.** This was the reference
  project's V3→V4 regression — a skeleton intended to "show something fast"
  actually became the measured LCP element, and its swap introduced layout
  shift.
- **Avoid large inline scripts.** If you inline >5 KB of JS in `<head>`,
  that's render-blocking by definition. Move to external file with
  `async`/`defer`.
- **Don't preload JS modules you don't need yet.** `<link rel="modulepreload">`
  competes with font and image preloads for bandwidth.

## Step 7: Verify

Run PageSpeed again. Expect:
- TBT dropped substantially (often 50–80% reduction)
- Main thread work dropped
- Long tasks count dropped
- JavaScript execution time dropped
- LCP and CLS unchanged (should be — nothing JS-related should affect the
  first paint if your LCP image and font are already handled)

If LCP regressed after a JS change, you probably:
- Moved an LCP image to a route-split chunk
- Added a Suspense fallback that's paint-heavy
- Introduced a loading skeleton that competes for LCP measurement

Read `regression-triage.md`.

## When to stop

Once the score is 85+, further gains come from infrastructure, not
application code:
- HTTP/3
- Brotli compression tier
- CDN edge caching
- Subresource integrity
- 103 Early Hints

These are worth pursuing only if your hosting platform supports them
natively — chasing the last 10 points by app-level optimisation is rarely
worth the engineering time.
