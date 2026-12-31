// src/render/Decorations.js
// Grass, flowers, rocks, trees, vines and fireflies, placed by a hash of the tile position.

const FIREFLY_SPACING = 140; // px, one firefly per this much world width
const FLOWER_COLORS = ['#ff7a8a', '#ffd36b', '#b9a2ff'];

/** @returns {number} a repeatable pseudo-random unsigned integer for a grid cell */
function hash(col, row) {
  let h = (Math.imul(col, 73856093) ^ Math.imul(row, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Visual-only scenery: it never affects collision.
 * Complexity: draw() is O(visible tiles); memory O(1).
 */
export class Decorations {
  /**
   * Draw in world space, after the tiles and before the player.
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../level/Level.js').Level} level
   * @param {{x:number, y:number, viewWidth:number, viewHeight:number}} camera
   * @param {number} clock time in seconds (visual only)
   */
  draw(ctx, level, camera, clock) {
    const map = level.tileMap;
    const ts = map.tileSize;
    // A few extra tiles around the view, so trees and vines do not pop in.
    const firstCol = Math.max(0, Math.floor(camera.x / ts) - 2);
    const lastCol = Math.min(map.width - 1, Math.floor((camera.x + camera.viewWidth) / ts) + 2);
    const firstRow = Math.max(0, Math.floor(camera.y / ts) - 3);
    const lastRow = Math.min(map.height - 1, Math.floor((camera.y + camera.viewHeight) / ts) + 3);

    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        if (level.getGid(col, row) === 0) continue;
        const h = hash(col, row);
        const x = col * ts;
        const y = row * ts;

        // Open top: plants and rocks (never on top of spikes).
        if (row > 0 && level.getGid(col, row - 1) === 0 && level.getHazardGid(col, row - 1) === 0) {
          const wide = level.getGid(col - 1, row) !== 0 && level.getGid(col + 1, row) !== 0;
          if (wide && h % 13 === 0) this.drawTree(ctx, x + 16, y, h, clock);
          else if (h % 3 !== 0) this.drawGrass(ctx, x, y, h, clock);
          if (h % 7 === 1) this.drawFlower(ctx, x + 8 + (h % 16), y, h, clock);
          if (h % 11 === 2) this.drawRock(ctx, x + 4 + (h % 12), y);
        }

        // Open bottom: hanging vines.
        if (row < map.height - 1 && level.getGid(col, row + 1) === 0 && h % 3 === 0) {
          this.drawVine(ctx, x + 4 + (h % 24), y + ts, h, clock);
        }
      }
    }
    this.drawFireflies(ctx, camera, clock);
  }

  drawGrass(ctx, x, y, h, clock) {
    ctx.fillStyle = '#2fbf3a';
    for (let i = 0; i < 4; i++) {
      const bx = x + i * 8 + ((h >> i) & 3);
      const height = 6 + ((h >> (i * 3)) % 3) * 2;
      const sway = Math.round(Math.sin(clock * 2 + bx * 0.05)) * 2;
      ctx.fillRect(bx, y - height / 2, 2, height / 2);
      ctx.fillRect(bx + sway, y - height, 2, height / 2);
    }
  }

  drawFlower(ctx, x, y, h, clock) {
    const sway = Math.round(Math.sin(clock * 1.7 + x * 0.07)) * 2;
    ctx.fillStyle = '#1f8f2a';
    ctx.fillRect(x, y - 10, 2, 10);
    ctx.fillStyle = FLOWER_COLORS[h % FLOWER_COLORS.length];
    ctx.fillRect(x - 2 + sway, y - 14, 6, 6);
  }

  drawRock(ctx, x, y) {
    ctx.fillStyle = '#6d6478';
    ctx.fillRect(x, y - 6, 14, 6);
    ctx.fillRect(x + 2, y - 10, 8, 4);
    ctx.fillStyle = '#978ca6';
    ctx.fillRect(x + 2, y - 10, 8, 2);
  }

  /** A dark pine, so it reads as background and not as something to stand on. */
  drawTree(ctx, x, y, h, clock) {
    const tiers = 4 + (h % 3);
    ctx.fillStyle = '#2a1c24';
    ctx.fillRect(x - 3, y - 18, 6, 18);
    ctx.fillStyle = '#17393a';
    for (let i = 0; i < tiers; i++) {
      const width = 44 - i * (32 / tiers);
      const sway = Math.round(Math.sin(clock + x * 0.01) * i * 0.6);
      ctx.fillRect(Math.round(x - width / 2) + sway, y - 28 - i * 11, Math.round(width), 12);
    }
  }

  drawVine(ctx, x, y, h, clock) {
    const links = 3 + ((h >> 5) % 6);
    ctx.fillStyle = '#1f7a35';
    for (let i = 0; i < links; i++) {
      const sway = Math.round(Math.sin(clock * 1.3 + x * 0.1 + i * 0.4) * i * 0.5);
      ctx.fillRect(x + sway, y + i * 5, 2, 5);
      if (i % 2 === 1) ctx.fillRect(x + sway + (i % 4 === 1 ? 2 : -4), y + i * 5, 4, 2);
    }
  }

  drawFireflies(ctx, camera, clock) {
    const first = Math.floor(camera.x / FIREFLY_SPACING) - 1;
    const last = Math.floor((camera.x + camera.viewWidth) / FIREFLY_SPACING) + 1;
    ctx.fillStyle = '#e9ff8a';
    for (let i = first; i <= last; i++) {
      const h = hash(i, 99);
      const x = i * FIREFLY_SPACING + (h % 100) + 24 * Math.sin(clock * 0.7 + i);
      const y = camera.y + 240 + (h % 260) + 16 * Math.sin(clock * 1.1 + i * 2);
      const glow = 0.5 + 0.5 * Math.sin(clock * 2.5 + i * 1.7);
      ctx.globalAlpha = 0.2 * glow;
      ctx.fillRect(Math.round(x) - 3, Math.round(y) - 3, 9, 9);
      ctx.globalAlpha = glow;
      ctx.fillRect(Math.round(x), Math.round(y), 3, 3);
    }
    ctx.globalAlpha = 1;
  }
}