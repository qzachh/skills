/**
 * pagespeed-optimizer config template
 * ------------------------------------
 * Copy this file to your project root as `pagespeed-optimizer.config.mjs`
 * (without the `.example` in the name) and customise.
 *
 * The image list drives `scripts/optimize-images.mjs`. You can run
 * `node scripts/optimize-images.mjs --scan` to auto-discover image paths
 * from your src/ directory and generate a starter list.
 */
export default {
  // Directory where your raw images live, relative to project root
  publicDir: 'public',

  // Where optimised outputs should be written (conventionally gitignored)
  optimizedDir: 'public/optimized',

  /**
   * Image optimisation targets.
   *
   * Shape: [sourcePath, targetWidthPx, webpQuality = 75]
   *
   * - sourcePath is relative to `publicDir`
   * - targetWidthPx should be 2× the CSS display width for retina
   *   (if your <img> renders at 400px wide, target 800)
   * - webpQuality: 75 is a good default. The LCP image may deserve 80.
   *   Below 65 usually looks bad.
   */
  images: [
    // Example LCP hero image (higher quality for the one users see first)
    // ['hero/hero.jpg', 1400, 80],

    // Example thumbnail (displayed at 200px)
    // ['gallery/thumb-1.jpg', 400, 75],

    // Example icon (displayed at 64px but retina-sharpness demands 2×)
    // ['icons/logo.png', 128, 80],
  ],

  /**
   * CSS selector for the LCP element. Used by the skill to identify which
   * <img> gets fetchpriority="high" and loading="eager", vs everything
   * else which gets loading="lazy".
   *
   * Find this by running PageSpeed and looking at the "Largest Contentful
   * Paint element" audit.
   */
  lcpSelector: null, // e.g. '#hero > img'

  /**
   * The font used by the LCP text element. ONLY this font gets fully
   * self-hosted + preloaded + inline @font-face. Secondary fonts stay on
   * CDN (loaded non-render-blocking).
   *
   * Identified by inspecting what font-family is applied to the element
   * PageSpeed highlights in "Largest Contentful Paint element".
   */
  lcpFont: null, // e.g. 'Poppins'

  /**
   * Fonts that can remain on Google Fonts CDN, loaded with
   *   <link rel="stylesheet" ... media="print" onload="this.media='all'" />
   * so they don't render-block. Usually: display fonts, mono fonts,
   * handwriting fonts — anything not used above the fold.
   */
  asyncFonts: [
    // 'Michroma',
    // 'JetBrains Mono',
    // 'Inter',
  ],
};
