// src/entities/boss/FloodTimeline.js
// Timeline of the boss's lava flood skill, as a pure function of time.

/**
 * Times of the skill in seconds from its start. Each pair is [start, end] of a change.
 * The boss lifts its left hand, slams it onto the floor, then does the same with its right
 * hand; its pupils vanish and its jaw opens; lava pours from its mouth, the lava in the room
 * rises over the whole floor and the player has to stand on the hands; then the lava goes
 * back, and both hands leave the floor at the same time, doing in reverse what they did to arrive.
 */
export const FLOOD = {
  pupilsOut: [0, 0.4], // the pupils fade away: the eyes are empty
  jawOpenAt: 0.3, // the mouth opens...
  jawCloseAt: 13.0, // ...and closes again
  left: { lift: [0.2, 0.9], slam: [1.2, 1.35] }, // the left hand comes up, hovers, then hits the floor
  right: { lift: [0.7, 1.4], slam: [1.7, 1.85] }, // the right hand does the same, a little later
  spoutIn: [2.0, 2.5], // lava starts pouring from the mouth (both hands are down by now)
  rise: [2.3, 5.5], // the lava rises to cover the floor
  spoutOut: [10.0, 10.5], // the stream stops
  recede: [10.5, 13.0], // the lava sinks back to its resting level
  unplant: [13.0, 13.5], // both hands come off the floor together...
  retreat: [13.5, 14.2], // ...and sink out of view
  pupilsBack: [13.5, 14.1], // the pupils return
  duration: 14.4, // total length of the skill
};

/**
 * Smooth progress between two moments: 0 before `from`, 1 after `to`,
 * with slow starts and ends (smoothstep: x * x * (3 - 2x)).
 * @param {number} t time in seconds
 * @param {number} from
 * @param {number} to
 */
function smooth(t, from, to) {
  const x = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/** Slow start, fast end (x * x): a heavy thing falling, fastest at the impact. */
function accel(t, from, to) {
  const x = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return x * x;
}

/**
 * Where one hand is, as one number from 0 to 2:
 *   0 = out of view below the screen, 1 = lifted and hovering just above the floor,
 *   2 = planted on the floor. Going up adds smooth lifting then the hard slam; the
 *   two withdraw steps subtract them again, so leaving is the arrival played backwards.
 * @param {number} t time in seconds
 * @param {{lift:number[], slam:number[]}} hand the times of this hand
 */
function handValue(t, hand) {
  const f = FLOOD;
  const v = smooth(t, ...hand.lift) + accel(t, ...hand.slam) - smooth(t, ...f.unplant) - smooth(t, ...f.retreat);
  return Math.max(0, v);
}

/**
 * @returns {{pupils:number, jawOpen:boolean, handL:number, handR:number, spout:number, rise:number}}
 *   a pose object to reuse with sampleFlood()
 */
export function createFloodPose() {
  return { pupils: 1, jawOpen: false, handL: 0, handR: 0, spout: 0, rise: 0 };
}

/**
 * Compute everything that is animated in the flood skill at time `t`.
 * It keeps no state, so it gives the same result at any frame rate, and the
 * skill can be tested (or tuned) by asking for any moment.
 *
 * Complexity O(1); writes into `out` and allocates nothing.
 *
 * @param {number} t seconds since the skill started
 * @param {ReturnType<typeof createFloodPose>} out result object, written in place
 * @returns {ReturnType<typeof createFloodPose>} out
 *   pupils: 1 = normal eyes, 0 = no pupils · jawOpen: the mouth is open ·
 *   handL, handR: 0 = out of view, 1 = lifted, 2 = planted on the floor (see handValue) ·
 *   spout: lava from the mouth, 0 to 1 · rise: lava level, 0 = resting level, 1 = the floor is flooded
 */
export function sampleFlood(t, out) {
  const f = FLOOD;
  out.pupils = 1 - smooth(t, ...f.pupilsOut) * (1 - smooth(t, ...f.pupilsBack));
  out.jawOpen = t >= f.jawOpenAt && t < f.jawCloseAt;
  out.handL = handValue(t, f.left);
  out.handR = handValue(t, f.right);
  out.spout = smooth(t, ...f.spoutIn) * (1 - smooth(t, ...f.spoutOut));
  out.rise = smooth(t, ...f.rise) * (1 - smooth(t, ...f.recede));
  return out;
}