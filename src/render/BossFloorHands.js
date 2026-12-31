// src/render/BossFloorHands.js
// The two hands the boss puts on the floor: where they stand, how they look, and their solid blocks.

/** Frames of boss-floor.png, side by side: 0 = lifted (palm toward the viewer), 1 = planted on the floor. */
const FRAME_LIFTED = 0;
const FRAME_PLANTED = 1;
const FRAMES = 2;

/**
 * Numbers measured on the strip built with `--height=180` (frames 192 x 180 px). If the strip is
 * built at another height, everything is scaled by `k` (the real height divided by 180).
 */
const BUILT_HEIGHT = 180;
const LIFTED_TIP_Y = 143; // y of the lowest fingertips of the lifted hand
const PLANTED_TIP_Y = 180; // y of the lowest claws of the planted hand (the bottom of the frame)
const SURFACE_Y = 48; // y of the top of the back of the planted hand: where the player stands

const HOVER_GAP = 50; // px between the fingertips of a hovering hand and the floor
const HAND_OFFSET_TILES = 7; // each hand stands this many tiles from the middle of the room
const SURFACE_ROWS = 4; // the solid block under the back of the hand is this many tiles high (128 px)
const PLANTED_AT = 1.99; // a hand value from this up counts as lying on the floor

/**
 * The boss's two hands for the lava flood skill. A hand is described by one number from the
 * timeline (see FloodTimeline.handValue): 0 = out of view below the screen, 1 = lifted and hovering
 * just above the floor, 2 = planted on the floor. This class turns the numbers into pictures and
 * into the solid blocks the player can stand on.
 *
 * The planted hand sinks into the floor by `sink` px, so its claws seem dug in and the back of the
 * hand ends up exactly SURFACE_ROWS tiles above the floor, matching the tile grid of the collision.
 * The hands are drawn after the terrain, so the claws are in front of the ground.
 * The left hand is the picture; the right hand is the same picture mirrored.
 *
 * Complexity: every method is O(1); memory O(1), nothing is allocated while the game runs.
 */
export class BossFloorHands {
  /**
   * @param {{width:number, height:number}} strip boss-floor.png: 2 frames side by side
   */
  constructor(strip) {
    this.strip = strip;
    this.frameW = Math.floor(strip.width / FRAMES);
    this.k = strip.height / BUILT_HEIGHT;

    // Set by place().
    this.tileSize = 32;
    this.xL = 0; // world x of the middle of the left hand
    this.xR = 0; // and of the right hand
    this.floorRow = 0; // row of the first floor tile
    this.floorY = 0; // world y of the surface of the floor
    this.sink = 0; // px the planted hand sinks into the floor

    // Set by update().
    this.valueL = 0;
    this.valueR = 0;
    this.plantedL = false;
    this.plantedR = false;
    this.landedL = false; // true for exactly one step when the hand reaches the floor
    this.landedR = false;
  }

  /**
   * Decide where the hands stand. Call it when the boss level is entered.
   * @param {number} centerX world x of the middle of the room
   * @param {number} floorY world y of the surface of the floor under the hands
   * @param {number} tileSize size of a map tile in px
   */
  place(centerX, floorY, tileSize) {
    this.tileSize = tileSize;
    // Snap to the tile grid, so each solid block is made of whole tiles centered under its hand.
    this.xL = Math.round((centerX - HAND_OFFSET_TILES * tileSize) / tileSize) * tileSize;
    this.xR = Math.round((centerX + HAND_OFFSET_TILES * tileSize) / tileSize) * tileSize;
    this.floorRow = Math.round(floorY / tileSize);
    this.floorY = this.floorRow * tileSize;
    this.sink = Math.max(0, (PLANTED_TIP_Y - SURFACE_Y) * this.k - SURFACE_ROWS * tileSize);
  }

  /**
   * Take the new hand values of this step and note which hand has just landed.
   * @param {number} handL value of the left hand, 0 to 2
   * @param {number} handR value of the right hand, 0 to 2
   */
  update(handL, handR) {
    this.valueL = handL;
    this.valueR = handR;
    const plantedL = handL >= PLANTED_AT;
    const plantedR = handR >= PLANTED_AT;
    this.landedL = plantedL && !this.plantedL;
    this.landedR = plantedR && !this.plantedR;
    this.plantedL = plantedL;
    this.plantedR = plantedR;
  }

  /**
   * @param {number} side -1 = left hand, 1 = right hand
   * @returns {boolean} true while that hand lies on the floor (its block is solid)
   */
  isPlanted(side) {
    return side < 0 ? this.plantedL : this.plantedR;
  }

  /**
   * The solid block under the back of a hand, in world px.
   * @param {number} side -1 = left hand, 1 = right hand
   * @param {{x:number, y:number, width:number, height:number}} out reused result, written in place
   * @returns {{x:number, y:number, width:number, height:number}} out
   */
  blockRect(side, out) {
    const ts = this.tileSize;
    out.x = (side < 0 ? this.xL : this.xR) - ts;
    out.y = this.floorY - SURFACE_ROWS * ts;
    out.width = 2 * ts;
    out.height = SURFACE_ROWS * ts;
    return out;
  }

  /**
   * The same block as map tiles (both ends included): what to write into the TileMap.
   * @param {number} side -1 = left hand, 1 = right hand
   * @param {{col0:number, col1:number, row0:number, row1:number}} out reused result, written in place
   * @returns {{col0:number, col1:number, row0:number, row1:number}} out
   */
  blockTiles(side, out) {
    const column = Math.round((side < 0 ? this.xL : this.xR) / this.tileSize);
    out.col0 = column - 1;
    out.col1 = column;
    out.row0 = this.floorRow - SURFACE_ROWS;
    out.row1 = this.floorRow - 1;
    return out;
  }

  /**
   * Draw the hands that are not on the floor yet: rising, hovering or falling. Call it BEFORE the
   * terrain, so the floor hides them while they come up from below it.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} hideY world y below which a hidden hand stays: under the bottom of the view
   */
  drawBehind(ctx, hideY) {
    this.drawHand(ctx, this.valueL, this.xL, false, hideY, false);
    this.drawHand(ctx, this.valueR, this.xR, true, hideY, false);
  }

  /**
   * Draw the hands that lie on the floor. Call it AFTER the terrain, so the claws are in front of the ground.
   * @param {CanvasRenderingContext2D} ctx
   */
  drawFront(ctx) {
    this.drawHand(ctx, this.valueL, this.xL, false, 0, true);
    this.drawHand(ctx, this.valueR, this.xR, true, 0, true);
  }

  /**
   * Draw one hand, but only in its own pass: the ones lying on the floor in the front pass, the others
   * in the back pass. The lifted picture is drawn upside down (fingers up, palm to the viewer), so the
   * hand rises from below the screen fingers first, hovers, and falls like that; the planted picture
   * (claws dug into the floor) takes over once it lies on the floor.
   */
  drawHand(ctx, value, centerX, mirrored, hideY, front) {
    if (value <= 0.001) return; // out of view
    const planted = value >= PLANTED_AT;
    if (planted !== front) return; // this hand is drawn in the other pass
    const k = this.k;
    const tipLength = LIFTED_TIP_Y * k; // from the wrist to the fingertips of the lifted hand
    let frame;
    let originY; // world y of the wrist (lifted, upside down) or of the top of the picture (planted)
    let upsideDown = false;
    if (planted) {
      frame = FRAME_PLANTED;
      originY = this.floorY + this.sink - PLANTED_TIP_Y * k;
    } else {
      frame = FRAME_LIFTED;
      upsideDown = true;
      const hoverWrist = this.floorY - HOVER_GAP; // the wrist is the lowest point of the hovering hand
      const hiddenWrist = hideY + tipLength; // the whole hand is below hideY
      originY =
        value <= 1
          ? hiddenWrist + (hoverWrist - hiddenWrist) * value // rising: fingers lead
          : hoverWrist + (this.floorY - hoverWrist) * (value - 1); // falling: the wrist reaches the floor at 2
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false; // keep pixel art crisp
    ctx.translate(Math.round(centerX), Math.round(originY));
    if (mirrored) ctx.scale(-1, 1); // the right hand is the mirrored picture
    if (upsideDown) ctx.scale(1, -1); // flip the picture top to bottom: the wrist is now at the bottom
    ctx.drawImage(
      this.strip,
      frame * this.frameW, 0, this.frameW, this.strip.height,
      -Math.round(this.frameW / 2), 0, this.frameW, this.strip.height
    );
    ctx.restore();
  }
}