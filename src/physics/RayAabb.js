// src/physics/RayAabb.js
// Ray against an axis-aligned rectangle, by the slab method.

/**
 * Find where a ray first enters a rectangle.
 *
 * Slab idea: the rectangle is where two strips cross, one between its left and
 * right sides and one between its top and bottom. For each strip, work out at
 * which distance along the ray it is entered and left. The ray is inside the
 * rectangle exactly while it is inside both strips, so the entry distance is
 * the larger of the two entries, and there is a hit when that is not later
 * than the smaller of the two exits.
 *
 * Complexity: O(1), one hypot and four divisions; memory O(1), nothing is allocated.
 *
 * @param {number} ox ray start x in px
 * @param {number} oy ray start y in px
 * @param {number} dirX ray direction x (does not need to be normalized)
 * @param {number} dirY ray direction y
 * @param {number} left x of the left side of the rectangle
 * @param {number} top y of the top side
 * @param {number} width rectangle width in px
 * @param {number} height rectangle height in px
 * @param {number} maxDistance ignore hits farther than this, in px
 * @returns {number} distance from the start to the entry point in px (0 when the start is
 *   already inside), or -1 when the ray misses or the hit is farther than maxDistance
 */
export function rayVsRect(ox, oy, dirX, dirY, left, top, width, height, maxDistance) {
  const len = Math.hypot(dirX, dirY);
  if (len === 0) return -1;
  const dx = dirX / len;
  const dy = dirY / len;

  let tMin = 0; // latest entry so far
  let tMax = maxDistance; // earliest exit so far

  // Strip between left and right.
  if (dx === 0) {
    if (ox < left || ox > left + width) return -1; // parallel to the strip and outside it
  } else {
    let t1 = (left - ox) / dx;
    let t2 = (left + width - ox) / dx;
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  // Strip between top and bottom.
  if (dy === 0) {
    if (oy < top || oy > top + height) return -1;
  } else {
    let t1 = (top - oy) / dy;
    let t2 = (top + height - oy) / dy;
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }

  return tMin;
}