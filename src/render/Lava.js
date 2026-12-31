// src/render/Lava.js
// A pool of lava drawn in code: wavy surface, glowing body, and it lights the scene.

const PIXEL = 4; // px, the surface is built from 4 px blocks like the rest of the art
const CRUST = '#ffe08a'; // bright band on top of the surface
const FLOW = '#ff7a2a'; // orange band under it

/** Color of the body from the surface (0) down to the bottom (1). */
const BODY_STOPS = [
  [0, '#ff6a1f'],
  [0.25, '#c93a14'],
  [1, '#4a0c0c'],
];

// Surface details: spacing in px along the pool (one item per this many px).
const VEIN_SPACING = 90;
const PLATE_SPACING = 130;
const BUBBLE_SPACING = 150;
const EMBER_SPACING = 70;

/** @returns {number} v rounded to the 4 px block grid */
function snap(v) {
  return Math.round(v / PIXEL) * PIXEL;
}

/** @returns {number} fractional part of v, used as a cheap repeatable "random" value in [0, 1) */
function frac(v) {
  return v - Math.floor(v);
}

/** One light along the surface every this many px, and its radius and height above the surface. */
const LIGHT_SPACING = 160;
const LIGHT_RADIUS = 190;
const LIGHT_LIFT = 24;

/**
 * Lava pool. `level` is the world y of the surface (a smaller number is
 * higher); `level` equal to `bottom` means there is no lava yet. The game
 * logic uses `level` as it is: the waves are only drawn, so touching the
 * lava never flips back and forth with the ripples.
 *
 * The body gradient is built once at unit size and stretched when drawing,
 * so a frame allocates nothing. Complexity: draw() is O(width / 4)
 * rectangles, addLights() O(width / 160), overlaps() O(1); memory O(1).
 */
export class Lava {
  /**
   * @param {CanvasRenderingContext2D} ctx used to create the body gradient once
   * @param {{x0:number, x1:number, bottom:number}} bounds world x range of the pool and
   *   the world y of its bottom edge
   */
  constructor(ctx, bounds) {
    this.x0 = bounds.x0;
    this.x1 = bounds.x1;
    this.bottom = bounds.bottom;
    this.level = bounds.bottom; // starts empty
    this.glow = 1; // 0 = does not light the scene, 1 = full light

    this.body = ctx.createLinearGradient(0, 0, 0, 1); // unit height; draw() stretches it
    for (const [offset, color] of BODY_STOPS) this.body.addColorStop(offset, color);
  }

  /** @returns {boolean} true when there is any lava to show */
  get active() {
    return this.level < this.bottom;
  }

  /**
   * Height of the ripple at a world x, in px (about -5 to +5). Visual only.
   * @param {number} x world x
   * @param {number} clock time in seconds
   */
  waveAt(x, clock) {
    return 3 * Math.sin(x * 0.045 + clock * 1.6) + 2 * Math.sin(x * 0.11 - clock * 2.3);
  }

  /**
   * Draw the pool in world space: after the skeleton, before the terrain.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} clock time in seconds (visual only)
   */
  draw(ctx, clock) {
    if (!this.active) return;

    const base = snap(this.level);
    const bodyTop = base + 2 * PIXEL; // the ripples reach at most one block below `base`

    // Body: one rectangle, filled with the unit gradient stretched to its height.
    const bodyHeight = this.bottom - bodyTop;
    if (bodyHeight > 0) {
      ctx.save();
      ctx.translate(this.x0, bodyTop);
      ctx.scale(1, bodyHeight);
      ctx.fillStyle = this.body;
      ctx.fillRect(0, 0, this.x1 - this.x0, 1);
      ctx.restore();
    }

    this.drawVeins(ctx, clock, base);

    // Surface: one column per 4 px, its top moved by the ripple (in whole blocks).
    const columns = Math.ceil((this.x1 - this.x0) / PIXEL);
    for (let j = 0; j < columns; j++) {
      const x = this.x0 + j * PIXEL;
      const top = base + snap(this.waveAt(x, clock));
      ctx.fillStyle = FLOW;
      ctx.fillRect(x, top, PIXEL, Math.max(0, bodyTop - top) + PIXEL);
      ctx.fillStyle = CRUST;
      ctx.fillRect(x, top, PIXEL, PIXEL);
    }

    this.drawPlates(ctx, clock, base);
    this.drawBubbles(ctx, clock, base);
    this.drawEmbers(ctx, clock, base);
    ctx.globalAlpha = 1;
  }

  /** Hot streaks drifting under the surface, slower and fainter when deeper. */
  drawVeins(ctx, clock, base) {
    const width = this.x1 - this.x0;
    const count = Math.ceil(width / VEIN_SPACING) * 2;
    ctx.fillStyle = '#ff9a2e';
    for (let i = 0; i < count; i++) {
      const depth = 16 + snap(frac(i * 0.618) * 72);
      if (base + depth + PIXEL > this.bottom) continue;
      const length = 16 + snap(frac(i * 0.377) * 32);
      const speed = (i % 2 === 0 ? 14 : -10) * (1 - depth / 140);
      const x = this.x0 + snap(frac(i * 0.7549 + (clock * speed) / width) * (width - length));
      ctx.globalAlpha = (0.35 + 0.25 * Math.sin(clock * 1.5 + i)) * (1 - depth / 110);
      ctx.fillRect(x, base + depth, length, PIXEL);
    }
    ctx.globalAlpha = 1;
  }

  /** Dark plates of cooled crust floating on the surface and following the ripples. */
  drawPlates(ctx, clock, base) {
    const width = this.x1 - this.x0;
    const count = Math.ceil(width / PLATE_SPACING);
    for (let i = 0; i < count; i++) {
      const length = 24 + snap(frac(i * 0.618) * 32);
      const start = this.x0 + snap(frac(i / count + (clock * 9) / width) * (width - length));
      for (let dx = 0; dx < length; dx += PIXEL) {
        const top = base + snap(this.waveAt(start + dx, clock));
        const inner = dx > 0 && dx < length - PIXEL; // the ends are thinner
        ctx.fillStyle = '#7a1f10';
        ctx.fillRect(start + dx, top, PIXEL, inner ? 2 * PIXEL : PIXEL);
      }
    }
  }

  /** Bubbles that swell on the surface, then burst into droplets at a new place each time. */
  drawBubbles(ctx, clock, base) {
    const width = this.x1 - this.x0;
    const count = Math.ceil(width / BUBBLE_SPACING);
    for (let i = 0; i < count; i++) {
      const time = clock * (0.45 + 0.3 * frac(i * 0.618)) + i * 0.37;
      const p = frac(time); // 0 = born, 1 = gone
      const spot = frac(i * 0.7549 + Math.floor(time) * 0.3819);
      const x = this.x0 + 16 + snap(spot * (width - 32));
      const y = base + snap(this.waveAt(x, clock));

      if (p < 0.75) {
        const size = snap(4 + 12 * (p / 0.75));
        ctx.fillStyle = '#ff7a2a';
        ctx.fillRect(x - size / 2, y - size / 2, size, size / 2 + PIXEL);
        ctx.fillStyle = CRUST;
        ctx.fillRect(x - size / 2, y - size / 2 - PIXEL, size, PIXEL);
      } else {
        const burst = (p - 0.75) / 0.25;
        const lift = snap(20 * 4 * burst * (1 - burst));
        const out = snap(6 + 14 * burst);
        ctx.fillStyle = CRUST;
        ctx.globalAlpha = 1 - burst;
        ctx.fillRect(x - out, y - lift - PIXEL, PIXEL, PIXEL);
        ctx.fillRect(x + out, y - lift - PIXEL, PIXEL, PIXEL);
        ctx.fillRect(x, y - snap(lift * 1.5) - PIXEL, PIXEL, PIXEL);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** Small sparks drifting up from the surface and fading out. */
  drawEmbers(ctx, clock, base) {
    const width = this.x1 - this.x0;
    const count = Math.ceil(width / EMBER_SPACING);
    ctx.fillStyle = '#ffb347';
    for (let i = 0; i < count; i++) {
      const p = frac(clock * (0.2 + 0.2 * frac(i * 0.618)) + i * 0.83);
      const sway = 10 * Math.sin(clock * 2 + i + p * 6);
      const x = this.x0 + snap(frac(i * 0.7549) * width + sway);
      const y = base - snap(p * (60 + 70 * frac(i * 0.377)));
      ctx.globalAlpha = (1 - p) * this.glow;
      ctx.fillRect(x, y, PIXEL, PIXEL);
    }
  }
  
  /**
   * Add the glow of the lava to a Lighting instance: a row of lights just
   * above the surface, flickering a little.
   * @param {{addLight: function(string, number, number, number, number): void}} lighting
   * @param {{x:number, y:number}} camera top-left of the view, to convert to screen px
   * @param {number} clock time in seconds (visual only)
   */
  addLights(lighting, camera, clock) {
    if (!this.active || this.glow <= 0) return;
    const y = this.level - LIGHT_LIFT - camera.y;
    for (let x = this.x0 + LIGHT_SPACING / 2; x < this.x1; x += LIGHT_SPACING) {
      // Each light flickers with its own phase, so the glow dances along the pool.
      const flicker = 0.8 + 0.2 * Math.sin(clock * 3 + x * 0.01);
      lighting.addLight('lava', x - camera.x, y, LIGHT_RADIUS, this.glow * flicker);
    }
  }

  /**
   * True when a body dips into the lava: it is over the pool horizontally and
   * its feet are below the surface. Uses `level`, not the ripples.
   * @param {{x:number, y:number, width:number, height:number}} body
   */
  overlaps(body) {
    return (
      this.active &&
      body.x < this.x1 &&
      body.x + body.width > this.x0 &&
      body.y + body.height > this.level
    );
  }
}