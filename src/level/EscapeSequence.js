// src/level/EscapeSequence.js
// After the boss dies: the cave collapses, a blast opens the way out, then a lava wave chases.

import { TILE_EMPTY, TILE_SOLID } from './TileMap.js';

export const EXIT_X = 1520; // world position of the doorway, where the camera looks
export const EXIT_Y = 416;

const PAN_IN = [0.6, 1.4]; // s, camera moves to the wall
const BOOM_AT = 1.9; // s, the wall explodes
const PAN_OUT = [3.2, 4.0]; // s, camera comes back
const CUT_END = PAN_OUT[1]; // the player gets control back
const WAVE_AT = CUT_END + 1; // the lava starts moving
const START_SPEED = 130; // px/s
const MAX_SPEED = 200; // px/s, below the player's run speed (220)
const ACCEL = 12; // px/s^2
const TOP = 288; // world y of the crest of the wave

function smooth(t, [from, to]) {
  const x = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/**
 * Complexity: update() and overlaps() are O(1) (opening changes a fixed number of tiles);
 * draw() is O(width / 4 + height / 8). Memory O(1).
 */
export class EscapeSequence {
  constructor() {
    this.reset();
  }

  reset() {
    this.active = false;
    this.escaped = false;
    this.level = null;
    this.boom = false; // true for the one step of the explosion
    this.restart();
  }

  /** A new attempt after a death: no cutscene again, only the wave starts over. */
  restart() {
    this.age = CUT_END;
    this.front = 0; // world x of the leading edge of the wave
    this.speed = START_SPEED;
  }

  /** @param {import('./Level.js').Level} level the boss cave */
  start(level) {
    this.restart();
    this.active = true;
    this.level = level;
    this.age = 0;
  }

  get cutscene() {
    return this.active && this.age < CUT_END;
  }

  /** @returns {number} 0 = camera on the player, 1 = camera on the doorway */
  get pan() {
    return this.active ? smooth(this.age, PAN_IN) * (1 - smooth(this.age, PAN_OUT)) : 0;
  }

  /** Blow the doorway through the right wall and lay a bridge over the lava gap. */
  open() {
    const map = this.level.tileMap;
    const set = (col, row, solid, gid) => {
      map.setTile(col, row, solid ? TILE_SOLID : TILE_EMPTY); // collision
      this.level.gids[row * map.width + col] = gid; // picture
    };
    for (let col = 45; col < 50; col++) {
      for (let row = 11; row < 15; row++) set(col, row, false, 0);
    }
    for (let col = 41; col < 45; col++) set(col, 15, true, 1);
  }

  update(dt, player, mapWidth) {
    this.boom = false;
    if (!this.active || this.escaped) return;
    if (player.x + player.width >= mapWidth - 8) {
      this.escaped = true;
      return;
    }
    const before = this.age;
    this.age += dt;
    if (before < BOOM_AT && this.age >= BOOM_AT) {
      this.boom = true;
      this.open();
    }
    if (this.age < WAVE_AT) return;
    this.speed = Math.min(MAX_SPEED, this.speed + ACCEL * dt);
    this.front += this.speed * dt;
  }

  overlaps(body) {
    return this.active && !this.escaped && body.x < this.front && body.y + body.height > TOP;
  }

  draw(ctx, clock, bottom) {
    if (!this.active) return;
    this.drawWave(ctx, clock, bottom);
    this.drawExplosion(ctx);
    if (!this.escaped) this.drawRocks(ctx, clock);
  }

  drawWave(ctx, clock, bottom) {
    if (this.front <= 0) return;
    for (let y = TOP; y < bottom; y += 8) {
      const edge = Math.round((this.front + 12 * Math.sin(y * 0.05 - clock * 8)) / 4) * 4;
      if (edge <= 0) continue;
      ctx.fillStyle = y < TOP + 64 ? '#ff6a1f' : y < TOP + 180 ? '#d9400f' : '#8a1a08';
      ctx.fillRect(0, y, edge, 8);
      ctx.fillStyle = '#ffd36b';
      ctx.fillRect(Math.max(0, edge - 12), y, 12, 8);
    }
    for (let x = 0; x < this.front - 12; x += 4) {
      const lift = Math.round((6 + 5 * Math.sin(x * 0.04 + clock * 6)) / 4) * 4;
      ctx.fillStyle = '#ffe08a';
      ctx.fillRect(x, TOP - lift, 4, 4);
      ctx.fillStyle = '#ff6a1f';
      ctx.fillRect(x, TOP - lift + 4, 4, lift);
    }
  }

  /** Cracks on the wall, then the fireball and the flying stones. */
  drawExplosion(ctx) {
    const e = this.age - BOOM_AT; // s since the blast
    if (e < 0) {
      const cracks = Math.floor(16 * smooth(this.age, [PAN_IN[0], BOOM_AT]));
      ctx.fillStyle = '#ffb347';
      for (let i = 0; i < cracks; i++) {
        const step = Math.floor(i / 4) * 12;
        const dx = i % 2 === 0 ? -step : step;
        const dy = i % 4 < 2 ? -step : step;
        ctx.fillRect(EXIT_X - 40 + dx / 2, EXIT_Y + dy, 4, 16);
      }
      return;
    }
    if (e > 1.2) return;

    if (e < 0.4) {
      const k = e / 0.4;
      ctx.globalAlpha = 1 - k;
      for (const [radius, color] of [[150, '#ff5a20'], [100, '#ffb347'], [55, '#fff2b0']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(EXIT_X - 60, EXIT_Y, radius * (0.4 + k), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 28; i++) {
      const x = EXIT_X - 60 - (80 + ((i * 47) % 260)) * e;
      const y = EXIT_Y + (((i * 31) % 100) - 50) - (60 + ((i * 53) % 220)) * e + 420 * e * e;
      const size = 8 + (i % 3) * 4;
      ctx.fillStyle = i % 5 === 0 ? '#ff8a30' : '#4a2a2e';
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    }
  }

  /** Stones and dust falling from the ceiling (visual only). */
  drawRocks(ctx, clock) {
    for (let i = 0; i < 40; i++) {
      const x = Math.round((i * 0.618 * 1600) % 1600);
      const y = Math.round((clock * (240 + ((i * 37) % 200)) + i * 97) % 620);
      const size = i % 4 === 0 ? 12 : 4;
      ctx.fillStyle = size > 4 ? '#3a2228' : '#8a6a5a';
      ctx.fillRect(x, y, size, size);
      if (size > 4) {
        ctx.fillStyle = '#6a3a34';
        ctx.fillRect(x, y, size, 4);
      }
    }
  }

  addLights(lighting, camera) {
    if (!this.active) return;
    for (let x = 80; x < this.front; x += 200) {
      lighting.addLight('lava', x - camera.x, TOP + 40 - camera.y, 240, 1);
    }
    // Glow of the cracks, the flash of the blast, then daylight from the way out.
    const flash = this.age >= BOOM_AT ? Math.max(0, 1 - (this.age - BOOM_AT) / 0.8) : 0;
    lighting.addLight('warm', EXIT_X - camera.x, EXIT_Y - camera.y, 220 + 300 * flash, 1);
  }
}