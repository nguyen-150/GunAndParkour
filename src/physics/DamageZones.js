// src/physics/DamageZones.js
// Rectangular hazards that appear and disappear while the game runs.

import { ObjectPool } from '../ds/ObjectPool.js';

/** Kinds of zone. A bigger number is a heavier kind: check() returns the heaviest one touched. */
export const ZONE_SHOCK = 1; // hurts and pushes
export const ZONE_LAVA = 2; // hurts, pushes and burns
export const ZONE_KILL = 3; // kills at once

function createZone() {
  return { active: false, kind: 0, x: 0, y: 0, width: 0, height: 0, age: 0, lifetime: Infinity };
}

export class DamageZones {
  constructor(capacity = 16) {
    this.pool = new ObjectPool(capacity, createZone);
    this.touched = null;
  }
  get activeCount() {
    return this.pool.activeCount;
  }
  add(kind, x, y, width, height, lifetime = Infinity) {
    const zone = this.pool.acquire();
    if (zone === null) return null;
    zone.kind = kind;
    zone.x = x;
    zone.y = y;
    zone.width = width;
    zone.height = height;
    zone.age = 0;
    zone.lifetime = lifetime;
    return zone;
  }
  remove(zone) {
    this.pool.release(zone);
  }
  clear() {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) this.pool.release(items[i]);
    this.touched = null;
  }
  update(dt) {
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const z = items[i];
      if (!z.active) continue;
      z.age += dt;
      if (z.age >= z.lifetime) this.pool.release(z);
    }
  }
  check(body) {
    let heaviest = 0;
    this.touched = null;
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const z = items[i];
      if (!z.active || z.kind <= heaviest) continue;
      if (body.x < z.x + z.width && body.x + body.width > z.x && body.y < z.y + z.height && body.y + body.height > z.y) {
        heaviest = z.kind;
        this.touched = z;
      }
    }
    return heaviest;
  }
}