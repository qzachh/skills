# Regression Triage

When the PageSpeed score drops after a change, DO NOT proceed to the next
phase. Regressions compound: "fixing" them while layering more changes on
top is how the reference project went 77 → 62 → 67 → 80 (two bad steps
before recovery). Spend the 15 minutes now.

## Prime directive

If the score dropped by >5 points, or any Core Web Vital (LCP, TBT, CLS)
got worse, revert the last change and investigate. You cannot optimise
what you can't measure, and you can't isolate a regression that's buried
under additional changes.

```bash
git log --oneline -5
# Identify the last known-good commit
git diff <last-good>..HEAD   # What actually changed
```

## Known regression patterns

### Pattern A: LCP skeleton made LCP worse

**Symptom:** Added a pre-rendered "skeleton" div meant to paint fast so LCP
looks good. LCP metric went *up*, not down.

**Why:** Lighthouse is smart — it measures the *actual* LCP element, which
is typically your real heading or hero image. The skeleton's presence
introduces either a layout shift during hydration (CLS hit) or delays the
real element's paint (render-delay hit).

**Fix:** Remove the skeleton. Paint the real content directly. Use critical
CSS + inline font-face (Phase 2) to make the real heading paint fast — no
placeholder needed.

This is exactly the V3→V4 regression in the reference project. The commit
that reverted it is titled *"revert: remove LCP skeleton that worsened
score from 77 to 62"*.

### Pattern B: TBT spike after "fixing" LCP

**Symptom:** Changed hero image or font loading, LCP improved, but TBT
doubled.

**Why:** The fix probably loaded more JS or font data earlier in the pipe.
Common culprits:
- Preloading too many fonts at once (each is a parse+decode task)
- Moving hero rendering to a dynamic import with a heavy Suspense fallback
- Adding client-side image optimization libraries

**Fix:** Walk back what you added. The principle is: fewer things happening
during the critical path, not more.

This is the V4→V5 pattern in the reference project. TBT went from 270 to
430ms (worst since V1) because the "fix" for LCP involved more client-side
work.

### Pattern C: CLS regression after image changes

**Symptom:** Images now size-correctly but CLS jumped from 0 to 0.15.

**Why:** The image optimiser is outputting different aspect ratios than
the original. Or the `<img>` elements lost their `width`/`height`
attributes during refactoring. Or a non-image element on the page uses the
same container and shifts when the image loads.

**Fix:**
1. Confirm every `<img>` has explicit numerical `width` and `height`
2. Confirm the WebP outputs maintain the original aspect ratio
3. Check if fallback fonts swap causing CLS — add font-metric overrides
   (see `phase-2-fonts.md`)
4. Check for CSS `@media` rules that add/remove elements above the fold

### Pattern D: Render-blocking went up despite removing @import

**Symptom:** Removed `@import url('https://fonts.googleapis.com/...')`,
added `<link rel="stylesheet" media="print" onload="...">`, but
render-blocking time didn't improve.

**Why:** You might have multiple copies of the font-loading code. Or the
inline `<style>` block in `<head>` got too large (>8 KB triggers browser
reparse penalties). Or a `.css` file in your bundle still contains the old
`@import`.

**Fix:** Search for every occurrence of `fonts.googleapis.com` in the
codebase and make sure each one uses either inline `@font-face` OR the
`media="print" onload="..."` trick. Never both for the same font.

### Pattern E: Score dropped after adding fetchpriority="high"

**Symptom:** Added `fetchpriority="high"` to the LCP image. Score went down.

**Why:** You added it to the wrong image. `fetchpriority="high"` only helps
the *actual* LCP image; adding it to anything else competes for bandwidth
with the LCP element.

**Fix:** Only one `fetchpriority="high"` per page. Confirm via PageSpeed's
"Preload LCP image" audit that Lighthouse agrees with your choice.

### Pattern F: Mobile regressed while desktop improved

**Symptom:** Desktop score improved. Mobile got worse.

**Why:** The optimisations assumed a desktop viewport. Common cases:
- Responsive images serving too-large variants to small screens
- Font weights that look fine at desktop sizes but fail at mobile
- JS lazy-loading thresholds too aggressive for mobile scroll speed
- Third-party scripts deferred 2s — fine on desktop, slow on 3G mobile where
  the 2s landmark is later than expected

**Fix:** Always test mobile PageSpeed. The reference 27→80 journey was all
measured on mobile — desktop scores were already higher from the start.

### Pattern G: Random variance

**Symptom:** Same code, different score by 5–10 points between runs.

**Why:** PageSpeed runs on shared infrastructure with network conditions
that fluctuate. Single-run numbers are noisy.

**Fix:** Run 3–5 times. Take the median. Mobile is noisier than desktop.
Use `/diagnostics/lighthouse` from the PageSpeed API and look at actual
metric values rather than just the overall score.

## Debugging checklist (when no pattern matches)

1. Revert the last commit. Confirm the score returns to the prior value.
   (If it doesn't, it wasn't the last commit — it was an earlier one,
   possibly deployed later via caching.)
2. Look at the exact diff of that commit. What are ALL the changes?
3. For each change, hypothesise which metric it could affect:
   - HTML changes → LCP, FCP, CLS
   - CSS changes → Render-blocking, CLS, FCP
   - JS changes → TBT, Main thread work, LCP (if JS hydrates LCP)
   - Image changes → LCP, CLS, Image-size opportunities
   - Font changes → Render-blocking, LCP (if LCP is text)
4. Apply the changes one at a time, measuring after each. The one that
   causes the regression is the culprit.
5. Fix just that one, then re-apply the rest.

## Meta-lesson: do not fix what you cannot measure

Every phase of this skill ends with "verify before proceeding". That is
not ritual. It's the only way to know what's working.

The reference project's 77→62 regression happened because the agent was
given a PageSpeed report, did 4 things at once, and re-ran the report. At
that point, the only options are (a) revert all 4 or (b) binary-search
through the diff. Both cost more time than doing the changes one at a time
would have.
