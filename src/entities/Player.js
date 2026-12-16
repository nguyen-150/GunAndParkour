// src/entities/Player.js
// The player body: A/D running, gravity, friction and tile collision.

import { CONFIG } from '../config.js';

/** Tolerance for floating-point drift when counting the respawn timer down. */
const TIME_EPSILON = 1e-9;

/** px per second the body sinks into lava after a fatal hit (visual only). */
const SINK_SPEED = 40;


// Run animation (visual only).
const RUN_FRAMES = 8; // frames in the run strip, side by side
const RUN_FRAME_DISTANCE = 11; // px run on the ground per frame (8 frames = 88 px per stride)
const RUN_MIN_SPEED = 30; // px/s: slower than this the standing sprite is shown

// Air poses (visual only).
const AIR_FRAMES = 2; // frames in the air strip: 0 = rising, 1 = falling

/**
 * Player character. Also a "body" for CollisionSystem (x, y, width, height, vx, vy).
 *
 * Movement uses acceleration and friction instead of setting velocity directly,
 * so momentum gained from weapon recoil is preserved while the player steers.
 *
 * Complexity: update() is O(1); memory O(1), nothing allocated per step.
 */
export class Player {
  /**
   * @param {number} x spawn x (left edge) in px
   * @param {number} y spawn y (top edge) in px
   */
  constructor(x, y) {
    const cfg = CONFIG.player;

    this.x = x;
    this.y = y;
    this.prevX = x; // previous step position, used for render interpolation
    this.prevY = y;
    this.width = cfg.width;
    this.height = cfg.height;
    this.vx = 0; // px/s
    this.vy = 0; // px/s

    // Written by CollisionSystem.move() every step.
    this.onGround = false;
    this.hitWall = false;
    this.hitCeiling = false;
    
    // Death state: while dead the player ignores input, does not move and is not drawn.
    this.dead = false;
    this.respawnTimer = 0; // seconds left before the player may reappear
    this.runDistance = 0; // px run on the ground since the last stop; picks the run frame
    this.sinking = false; // true when the death was in lava: the body slides down instead of vanishing
    this.sinkY = 0; // px the body has sunk so far (visual only)    
  }

  /**
   * Advance one fixed step.
   * @param {number} dt step length in seconds
   * @param {{getMoveAxis: function(): number}} input provides -1, 0 or 1 from A/D
   * @param {import('../physics/CollisionSystem.js').CollisionSystem} collision
   */
  update(dt, input, collision) {
    this.prevX = this.x;
    this.prevY = this.y;
    
    if (this.dead) {
      this.respawnTimer -= dt;
      if (this.sinking) this.sinkY = Math.min(this.height, this.sinkY + SINK_SPEED * dt);
      return; // dead: no input, no gravity, no movement
    }
    this.applyHorizontalControl(dt, input.getMoveAxis());
    
    // Gravity, then clamp so the speed never exceeds what collision can handle.
    const phys = CONFIG.physics;
    this.vy += phys.gravity * dt;
    this.vx = Math.max(-phys.maxSpeedX, Math.min(phys.maxSpeedX, this.vx));
    this.vy = Math.max(-phys.maxSpeedY, Math.min(phys.maxSpeedY, this.vy));

    collision.move(this, dt);
    
    // Distance run on the ground drives the run animation; stopping restarts the stride.
    if (this.onGround && Math.abs(this.vx) > RUN_MIN_SPEED) {
      this.runDistance += Math.abs(this.vx) * dt;
    } else {
      this.runDistance = 0;
    }
  }

  /**
   * A/D acceleration, or friction when no direction is held.
   * @param {number} dt
   * @param {number} axis -1 (left), 0 (none), 1 (right)
   */

    /** @returns {boolean} true when the player is dead and the respawn delay is over */
  get canRespawn() {
    return this.dead && this.respawnTimer <= TIME_EPSILON;
  }

  /**
   * Kill the player. Ignored if already dead, so touching two hazards in the
   * same step cannot restart the countdown.
   * @param {boolean} [sinking] true for a death in lava: the body then slides down while dead
   */
  die(sinking = false) {
    if (this.dead) return;
    this.dead = true;
    this.sinking = sinking;
    this.sinkY = 0;
    this.respawnTimer = CONFIG.player.respawnDelay;
    this.vx = 0;
    this.vy = 0;
  }

  /**
   * Bring the player back, standing still, at a spawn point.
   * @param {number} feetX x of the middle of the feet, in px
   * @param {number} feetY y of the feet (bottom edge), in px
   */
  respawn(feetX, feetY) {
    this.x = feetX - this.width / 2;
    this.y = feetY - this.height;
    // Reset the previous position too, or rendering would interpolate from the death spot.
    this.prevX = this.x;
    this.prevY = this.y;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.hitWall = false;
    this.hitCeiling = false;
    this.dead = false;
    this.respawnTimer = 0;
    this.runDistance = 0;
    this.sinking = false;
    this.sinkY = 0;
  }

  applyHorizontalControl(dt, axis) {
    const cfg = CONFIG.player;

    if (axis !== 0) {
      // Only accelerate while below running speed; never slow down a faster
      // player (for example one launched by recoil).
      if (this.vx * axis < cfg.maxRunSpeed) {
        const accel = this.onGround ? cfg.runAccelGround : cfg.runAccelAir;
        this.vx += axis * accel * dt;
        if (this.vx * axis > cfg.maxRunSpeed) this.vx = axis * cfg.maxRunSpeed;
      }
    } else {
      // Friction pulls velocity toward zero without crossing it.
      const f = (this.onGround ? cfg.frictionGround : cfg.frictionAir) * dt;
      if (this.vx > 0) this.vx = Math.max(0, this.vx - f);
      else if (this.vx < 0) this.vx = Math.min(0, this.vx + f);
    }
  }

  /**
   * Draw the player, interpolated between the last two steps. The feet are
   * aligned with the bottom of the hitbox and the picture is centered on it.
   * Running on the ground uses the run strip, being in the air uses the air
   * strip (rising or falling), anything else the standing sprite; with no
   * sprite at all a rectangle is drawn.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha fraction of a step left in the accumulator, [0, 1)
   * @param {HTMLImageElement|null} [sprite] standing picture, facing right
   * @param {number} [facing] 1 = facing right, -1 = facing left (pictures are mirrored)
   * @param {HTMLImageElement|null} [runStrip] RUN_FRAMES run frames side by side, facing right
   * @param {HTMLImageElement|null} [airStrip] AIR_FRAMES air frames (rising, falling), facing right
   * @param {{leanAngle:number, scaleX:number, scaleY:number}|null} [pose] landing squash and lean, from PlayerAnimator
   */
  render(ctx, alpha, sprite = null, facing = 1, runStrip = null, airStrip = null, pose = null) {
    if (this.dead && !this.sinking) return; // a dead player is not drawn, unless it is sinking into lava

    const drawX = this.prevX + (this.x - this.prevX) * alpha;
    const drawY = this.prevY + (this.y - this.prevY) * alpha + this.sinkY; // sinkY is 0 unless sinking
    
    if (sprite === null) {
      ctx.fillStyle = '#ffcc33';
      ctx.fillRect(drawX, drawY, this.width, this.height);
      return;
    }

    // Whole pixels only: pixel art drawn at fractional positions looks blurry.
    const centerX = Math.round(drawX + this.width / 2);
    const feetY = Math.round(drawY + this.height);

    ctx.save();
    ctx.translate(centerX, feetY);
    if (pose !== null) {
      ctx.scale(pose.scaleX, pose.scaleY); // landing squash: the feet stay on the ground
      // Lean around the hand, so the gun (mounted there) stays on the body.
      ctx.translate(0, -CONFIG.gun.mountHeight);
      ctx.rotate(pose.leanAngle);
      ctx.translate(0, CONFIG.gun.mountHeight);
    }
    
    ctx.scale(facing, 1); // -1 mirrors the picture around the vertical axis
    const running = runStrip !== null && this.onGround && Math.abs(this.vx) > RUN_MIN_SPEED;
    const airborne = airStrip !== null && !this.onGround;
    if (running) {
      const frameW = Math.floor(runStrip.width / RUN_FRAMES);
      let frame = Math.floor(this.runDistance / RUN_FRAME_DISTANCE) % RUN_FRAMES;
      // Moving against the aiming side (backpedalling): play the stride backwards.
      if (this.vx * facing < 0) frame = RUN_FRAMES - 1 - frame;
      ctx.drawImage(
        runStrip,
        frame * frameW, 0, frameW, runStrip.height, // source: one frame of the strip
        -Math.round(frameW / 2), -runStrip.height, frameW, runStrip.height // feet on the origin
      );
    } else if (airborne) {
      const frameW = Math.floor(airStrip.width / AIR_FRAMES);
      const frame = this.vy < 0 ? 0 : 1; // going up: rising pose, otherwise falling pose
      ctx.drawImage(
        airStrip,
        frame * frameW, 0, frameW, airStrip.height,
        -Math.round(frameW / 2), -airStrip.height, frameW, airStrip.height
      );
    } else {
      ctx.drawImage(sprite, -Math.round(sprite.width / 2), -sprite.height);
    }
    ctx.restore();
  }
}