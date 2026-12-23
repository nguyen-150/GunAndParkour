// src/physics/Blast.js
// An explosion pushes a body away from its center, strongest in the middle.

/**
 * Create a reusable result object. Allocate it once and pass it to blastOnBody()
 * every time, so explosions never create garbage.
 * @returns {{hit:boolean, damaged:boolean, vx:number, vy:number}}
 */
export function createBlastResult() {
  return {
    hit: false, // the body is inside the blast radius: it gets pushed
    damaged: false, // the body is inside the (smaller) damage radius: it also loses health
    vx: 0, // speed to ADD to the body, px/s
    vy: 0,
  };
}

/** How much of an upward push is mixed into the direction away from the center. */
const LIFT = 0.5;

/**
 * Work out what an explosion does to one body.
 *
 * Direction: from the center of the blast toward the body, tilted upward by LIFT,
 * so a body standing on the floor next to the blast is thrown up and away instead
 * of being pressed into the ground. Strength: falls off linearly with the distance,
 * 1 at the center and 0 at the edge of the blast radius.
 *
 * Complexity: O(1), two hypot calls; memory O(1), nothing is allocated.
 *
 * @param {number} cx blast center x in px
 * @param {number} cy blast center y in px
 * @param {number} radius blast radius in px: beyond it nothing happens
 * @param {number} damageRadius radius in px of the inner area that also does damage
 * @param {number} maxSpeed push speed in px/s on a body exactly at the center
 * @param {number} bx x of the middle of the body in px
 * @param {number} by y of the middle of the body in px
 * @param {ReturnType<typeof createBlastResult>} out result object, written in place
 * @returns {ReturnType<typeof createBlastResult>} out
 */
export function blastOnBody(cx, cy, radius, damageRadius, maxSpeed, bx, by, out) {
  const dx = bx - cx;
  const dy = by - cy;
  const dist = Math.hypot(dx, dy);

  out.hit = dist < radius;
  out.damaged = dist < damageRadius;
  out.vx = 0;
  out.vy = 0;
  if (!out.hit) return out;

  // Direction away from the center (straight up when the body is exactly in the center).
  let ux = 0;
  let uy = -1;
  if (dist > 0) {
    ux = dx / dist;
    uy = dy / dist - LIFT;
    const len = Math.hypot(ux, uy);
    ux /= len;
    uy /= len;
  }

  const strength = 1 - dist / radius;
  out.vx = ux * maxSpeed * strength;
  out.vy = uy * maxSpeed * strength;
  return out;
}