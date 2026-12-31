// src/render/LavaFalls.js
// Streams of lava pouring from the ceiling, drawn in code.

const PIXEL = 4; // px, everything is built from 4 px blocks like the rest of the art
const MAX_WIDTH = 84; // px, width of a stream at full flow
const FLOW_SPEED = 220; // px/s, how fast the ripples travel down
const BLOBS = 8; // bright and dark lumps carried by each stream
const DROPS = 10; // droplets splashing at the foot of each stream
const DROP_COLOR = '#ffb347';
const LIGHT_SPACING = 140; // px between the lights along a stream
const LIGHT_RADIUS = 160;
const BASE_LIGHT_RADIUS = 210; // the splash lights its surroundings more

// Nested bands from the dark rim to the hot core: width as a fraction of the stream, and color.
const BAND_WIDTHS = [1, 0.8, 0.48, 0.18];
const BAND_COLORS = ['#8a1a08', '#e8541a', '#ff9a2e', '#ffd36b'];

/** @returns {number} v rounded to the 4 px block grid */
function snap(v) {
  return Math.round(v / PIXEL) * PIXEL;
}

/**
 * Lava streams. One LavaFalls draws any number of streams (call draw() once
 * per stream). A stream is built from 4 px rows whose width and position
 * ripple downward, so it looks like liquid instead of a rigid column.
 *
 * Complexity: draw() is O(height / 4); addLights() is O(height / 140);
 * memory O(1), nothing is allocated per frame.
 */
export class LavaFalls {
  /**
   * Draw one stream in world space (after the terrain, so it runs down the rock).
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} clock time in seconds (visual only)
   * @param {number} x world x of the middle of the stream
   * @param {number} topY world y where the stream starts (the ceiling)
   * @param {number} bottomY world y where it ends (the lava surface or the floor)
   * @param {number} falls how much lava flows, 0 (none) to 1 (full)
   */
  draw(ctx, clock, x, topY, bottomY, falls) {
    if (falls <= 0) return;
    const length = bottomY - topY;
    if (length <= 0) return;
    const width = MAX_WIDTH * falls;
    if (width < PIXEL) return;

    // Body: one row at a time.
    for (let y = topY; y < bottomY; y += PIXEL) {
      const depth = y - topY;
      const flow = depth - clock * FLOW_SPEED; // the pattern moves down as time passes
      const loose = Math.min(1, depth / 48); // calm at the source, wavier below
      const sway = (3 * Math.sin(flow * 0.07 + x) + 2 * Math.sin(flow * 0.17)) * loose;
      const pinch = 1 + 0.09 * Math.sin(flow * 0.05) + 0.05 * Math.sin(flow * 0.13 + 2);
      const foot = Math.max(0, 1 - (bottomY - y) / 36); // 0 above, 1 at the very bottom
      const w = width * (0.75 + 0.25 * loose) * pinch * (1 + 0.45 * foot * foot);
      const h = Math.min(PIXEL, bottomY - y);

      for (let b = 0; b < BAND_WIDTHS.length; b++) {
        const bandW = snap(w * BAND_WIDTHS[b]);
        if (bandW < PIXEL) continue;
        // Inner bands drift a little on their own, so the core twists inside the stream.
        const drift = b * 1.5 * Math.sin(flow * 0.04 + b * 2);
        ctx.fillStyle = BAND_COLORS[b];
        ctx.fillRect(snap(x + sway + drift - bandW / 2), y, bandW, h);
      }
    }

    // Lumps carried by the flow: small, with different speeds and lanes.
    for (let i = 0; i < BLOBS; i++) {
      const speed = 190 + ((i * 37) % 90); // px/s
      const phase = (clock * speed + i * 83 + x) % length;
      const lane = ((((i * 53) % 7) - 3) / 3) * width * 0.28;
      const h = Math.min(i % 2 === 0 ? 20 : 12, length - phase);
      ctx.fillStyle = i % 3 === 0 ? '#b5340f' : '#fff0b0';
      ctx.fillRect(snap(x + lane), snap(topY + phase), PIXEL, snap(h));
    }

    // Foam mound where the stream hits.
    const pulse = 1 + 0.12 * Math.sin(clock * 14 + x);
    const outer = snap(width * 1.8 * pulse);
    const inner = snap(width * 1.2 * pulse);
    ctx.fillStyle = '#ff7a2a';
    ctx.fillRect(snap(x - outer / 2), bottomY - PIXEL, outer, PIXEL * 2);
    ctx.fillStyle = '#ffd36b';
    ctx.fillRect(snap(x - inner / 2), bottomY - PIXEL * 2, inner, PIXEL);

    // Splash: droplets jump up from the foot and fall back, fading out.
    ctx.fillStyle = DROP_COLOR;
    for (let k = 0; k < DROPS; k++) {
      const p = (clock * 1.6 + k / DROPS + x * 0.013) % 1; // 0 = just thrown, 1 = gone
      const side = k % 2 === 0 ? 1 : -1;
      const rise = (30 + (k % 3) * 14) * 4 * p * (1 - p); // arcs of three heights
      const reach = width * 0.5 + 6 * k;
      ctx.globalAlpha = (1 - p) * falls;
      ctx.fillRect(snap(x + side * reach * (0.4 + 0.6 * p)), bottomY - snap(rise) - PIXEL, PIXEL, PIXEL);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Add the glow of one stream to a Lighting instance: a light every 140 px
   * along the stream and a bigger one at its foot.
   * @param {{addLight: function(string, number, number, number, number): void}} lighting
   * @param {{x:number, y:number}} camera top-left of the view, to convert to screen px
   * @param {number} clock time in seconds (visual only)
   * @param {number} x world x of the middle of the stream
   * @param {number} topY world y of the top of the stream
   * @param {number} bottomY world y of the foot of the stream
   * @param {number} falls how much lava flows, 0 to 1
   */
  addLights(lighting, camera, clock, x, topY, bottomY, falls) {
    if (falls <= 0 || bottomY <= topY) return;
    const flicker = 0.85 + 0.15 * Math.sin(clock * 5 + x * 0.02);
    for (let y = topY + LIGHT_SPACING / 2; y < bottomY; y += LIGHT_SPACING) {
      lighting.addLight('lava', x - camera.x, y - camera.y, LIGHT_RADIUS, 0.7 * falls * flicker);
    }
    lighting.addLight('lava', x - camera.x, bottomY - 12 - camera.y, BASE_LIGHT_RADIUS, falls * flicker);
  }
}