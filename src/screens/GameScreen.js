// src/screens/GameScreen.js
// The gameplay screen: owns the state of a play session and draws it.
// Being moved here step by step from main.js (see task A0).

/**
 * Gameplay screen. Right now it only holds the two drawing helpers that
 * depend on almost no game state; update/render and the level state follow.
 *
 * Complexity: each draw method is O(1); memory O(1).
 */
import { CONFIG } from '../config.js';
import { castRay, createRayHit } from '../physics/Raycast.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { HazardSystem } from '../physics/HazardSystem.js';
import { Background, THEMES } from '../render/Background.js';
import { Parallax, LAYER_SETS } from '../render/Parallax.js';
import { Cutscene } from '../core/Cutscene.js';
import { Lava } from '../render/Lava.js';
import { LavaFalls } from '../render/LavaFalls.js';
import { CAVE_INTRO, createIntroPose } from '../render/CaveIntro.js';

export class GameScreen {
  /**
   * @param {CanvasRenderingContext2D} ctx main 2D context
   * @param {HTMLCanvasElement} canvas used for the screen size (HUD placement)
   */
  constructor(ctx, canvas) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.aimHit = createRayHit(); // reused every frame, so aiming allocates nothing

    // ---- State of the level being played (filled by applyLevel / applyTheme) ----
    this.currentName = null; // name of the level being played
    this.level = null;
    this.tilesetImage = null;
    this.map = null; // level.tileMap, used by collision, raycast and camera
    this.collision = null;
    this.hazards = null;
    this.bossZone = null; // null on levels without a boss
    this.wasInsideBossZone = false; // so the entry is reported once, not every step
    this.theme = null;
    this.background = null;
    this.parallax = null;
    this.hasBoss = false; // true on levels with the skeleton boss in the background

    // ---- Lava and the opening scene of the boss cave (timeline in CaveIntro.js) ----
    this.lava = null; // null on levels without a `lava_pool` zone
    this.lavaZone = null;
    this.lavaRest = 0; // world y of the lava surface once the room has filled up
    this.lavaMode = 0; // debug (V in the Z view): 0 no lava, 1 the pool, 2 the flooded room

    this.lavaFalls = new LavaFalls(ctx); // gradient built once
    this.fallsSpots = [
      { x: 0, floorY: 0 },
      { x: 0, floorY: 0 },
    ]; // where the two streams pour: along the inner faces of the two side walls
    this.fallsFlow = 0; // 0 to 1, how much lava the streams carry
    this.ambientLevel = 1; // 1 = normal light, 0 = darkness (the intro fades it in)
    this.bossBarAlpha = 0; // opacity of the boss health bar (placeholder: always full)
    this.introPose = createIntroPose(); // reused every frame, nothing is allocated
    this.introScene = new Cutscene(
      [{ at: CAVE_INTRO.duration, run: () => this.finishIntro() }],
      CAVE_INTRO.duration
    );

    // Pose of the skeleton, updated every frame and reused (nothing is allocated).
    this.bossPose = { clock: 0, eyeLevel: 1, jawOpen: false, roar: 0, targetX: null, targetY: 0 };    
  }

  /**
   * Boss health bar at the top of the screen (screen space).
   * Placeholder: the boss has no health yet, so it is always full.
   * @param {number} alpha opacity 0 (hidden) to 1
   */
  drawBossBar(alpha) {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    const w = Math.min(520, this.canvas.width - 80);
    const x = Math.round((this.canvas.width - w) / 2);
    const y = 22;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#1a0a0a';
    ctx.fillRect(x - 3, y - 3, w + 6, 20); // dark frame
    ctx.fillStyle = '#b3141b';
    ctx.fillRect(x, y, w, 14); // the red bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(x, y, w, 3); // highlight on top
    ctx.globalAlpha = 1;
  }

  /**
   * Bobbing triangle above the boss trigger zone, pointing down at it (world space).
   * @param {{x:number, y:number, width:number, height:number}|null} bossZone
   */
  drawGoalMarker(bossZone) {
    if (bossZone === null) return;
    const ctx = this.ctx;
    const cx = Math.round(bossZone.x + bossZone.width / 2);
    // The bobbing is visual only: it reads the clock but never touches the simulation.
    const bob = Math.round(Math.sin(performance.now() / 300) * 4);
    const tip = bossZone.y - 10 + bob; // the point of the triangle, just above the zone

    ctx.beginPath();
    ctx.moveTo(cx, tip);
    ctx.lineTo(cx - 12, tip - 18);
    ctx.lineTo(cx + 12, tip - 18);
    ctx.closePath();
    ctx.fillStyle = '#ffd36b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3b2a14';
    ctx.stroke();
  }
  
  /**
   * Debug view: the level's zones in blue and the player's hitbox in green (world space).
   * The caller decides whether to call it (the Z toggle stays in main.js for now).
   * @param {{zones: Array<{x:number,y:number,width:number,height:number}>}} level
   * @param {{x:number, y:number, width:number, height:number}} player
   */
  drawZones(level, player) {
    const ctx = this.ctx;
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(80, 200, 255, 0.25)';
    ctx.strokeStyle = 'rgba(80, 200, 255, 0.9)';
    for (let i = 0; i < level.zones.length; i++) {
      const z = level.zones[i];
      ctx.fillRect(z.x, z.y, z.width, z.height);
      ctx.strokeRect(z.x + 0.5, z.y + 0.5, z.width - 1, z.height - 1);
    }
    ctx.strokeStyle = 'rgba(120, 255, 120, 0.9)';
    ctx.strokeRect(Math.round(player.x) + 0.5, Math.round(player.y) + 0.5, player.width, player.height);
  }

  /**
   * Draw the gun turning around the hand toward the aim angle (world space).
   * @param {HTMLImageElement} gunSprite the caller checks it is not null
   * @param {{gunKick:number}} animator provides the recoil slide of the gun
   * @param {number} handX world x of the hand (whole pixels)
   * @param {number} handY world y of the hand (whole pixels)
   * @param {number} angle aim direction in radians
   */
  drawGun(gunSprite, animator, handX, handY, angle) {
    const ctx = this.ctx;
    const g = CONFIG.gun;
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(angle);
    ctx.translate(-Math.round(animator.gunKick), 0); // kick: slide back along the barrel
    // Aiming left, a plain rotation would turn the gun upside down: mirror it
    // across the barrel axis so the stock stays below the barrel.
    if (Math.cos(angle) < 0) ctx.scale(1, -1);
    ctx.drawImage(gunSprite, -g.pivotX, -g.pivotY);
    ctx.restore();
  }

  /**
   * Aim line from the barrel end to the first wall (or max range), world space.
   * Starts at the same hand position and angle as the gun picture, so it
   * stays glued to the gun while flying fast.
   * @param {import('../level/TileMap.js').TileMap} map used to find where the ray ends
   * @param {number} ox world x of the hand (the interpolated one used to draw the gun)
   * @param {number} oy world y of the hand
   * @param {number} angle aim direction in radians
   */
  drawAim(map, ox, oy, angle) {
    const ctx = this.ctx;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);

    const range = CONFIG.weapon.range;
    const hit = castRay(map, ox, oy, ux, uy, range, this.aimHit);
    const dist = hit ? this.aimHit.distance : range;

    // Start at the barrel end, but never past the wall.
    const start = Math.min(CONFIG.gun.muzzleLength, dist);

    ctx.strokeStyle = 'rgba(255, 80, 80, 0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox + ux * start, oy + uy * start);
    ctx.lineTo(ox + ux * dist, oy + uy * dist);
    ctx.stroke();

    if (hit) {
      ctx.fillStyle = '#ff5050';
      ctx.fillRect(ox + ux * dist - 3, oy + uy * dist - 3, 6, 6); // dot where the ray meets the wall
    }
  }

  
  /**
   * Draw the tileset picture of tile id gid at map position (col, row) (world space).
   * @param {{tileMap:{tileSize:number}, tileset:{firstGid:number, columns:number}}} level
   * @param {CanvasImageSource} tilesetImage picture with all tiles in a grid
   * @param {number} gid Tiled tile id (not 0)
   * @param {number} col tile column
   * @param {number} row tile row
   */
  drawTile(level, tilesetImage, gid, col, row) {
    const ts = level.tileMap.tileSize;
    const { firstGid, columns } = level.tileset;
    const index = gid - firstGid;
    this.ctx.drawImage(
      tilesetImage,
      (index % columns) * ts, // position of the picture in the tileset image
      Math.floor(index / columns) * ts,
      ts,
      ts,
      col * ts, // position in the world
      row * ts,
      ts,
      ts
    );
  }

  /**
   * Draw the tiles inside the camera view: ground first, hazards on top (world space).
   * Only the visible range is visited, so the cost does not grow with the map size.
   * @param {import('../level/Level.js').Level} level
   * @param {CanvasImageSource} tilesetImage
   * @param {{x:number, y:number, viewWidth:number, viewHeight:number}} camera
   */
  drawTiles(level, tilesetImage, camera) {
    const map = level.tileMap;
    const ts = map.tileSize;

    // Visible range of tiles, clamped to the map.
    const firstCol = Math.max(0, Math.floor(camera.x / ts));
    const lastCol = Math.min(map.width - 1, Math.floor((camera.x + camera.viewWidth) / ts));
    const firstRow = Math.max(0, Math.floor(camera.y / ts));
    const lastRow = Math.min(map.height - 1, Math.floor((camera.y + camera.viewHeight) / ts));

    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const ground = level.getGid(col, row);
        if (ground !== 0) this.drawTile(level, tilesetImage, ground, col, row);

        const hazard = level.getHazardGid(col, row);
        // Hazards marked visible: false (the abyss) still kill the player but are not drawn.
        if (hazard !== 0 && CONFIG.hazards[hazard]?.visible !== false) {
          this.drawTile(level, tilesetImage, hazard, col, row);
        }
      }
    }
  }

  
  /**
   * Take over a loaded level: rebuild everything that depends on its map.
   * Does not touch the player, the weapon or the scenes; the caller resets those.
   * @param {{name:string, level:import('../level/Level.js').Level, image:CanvasImageSource}} result from LevelManager.load()
   */
  applyLevel(result) {
    this.currentName = result.name;
    this.level = result.level;
    this.tilesetImage = result.image;
    this.map = this.level.tileMap;
    this.collision = new CollisionSystem(this.map);
    this.hazards = new HazardSystem(this.level);
    this.bossZone = this.level.getZone('boss_trigger');
    this.wasInsideBossZone = false;
  }

  /**
   * Rebuild the sky and the parallax layers for the theme of a level.
   * @param {{theme?:string, boss?:boolean}} def the level definition from LevelManager
   * @param {number} viewHeight visible height in px (camera.viewHeight)
   */
  applyTheme(def, viewHeight) {
    const name = def.theme ?? 'sunset';
    this.theme = THEMES[name] ?? THEMES.sunset;
    this.background = new Background(this.ctx, viewHeight, this.theme);
    this.parallax = new Parallax(viewHeight, LAYER_SETS[name] ?? LAYER_SETS.sunset);
    this.hasBoss = def.boss === true;
  }

  /** Build the lava pool of the current level from its `lava_pool` zone (null when there is none). */
  makeLava() {
    const zone = this.level.getZone('lava_pool');
    this.lavaZone = zone;
    this.lava =
      zone === null
        ? null
        : new Lava(this.ctx, {
            x0: zone.x,
            x1: zone.x + zone.width,
            bottom: zone.y + zone.height,
          });
    this.lavaRest = zone === null ? 0 : zone.y + 64; // 64 px below the top of the zone
    this.setLavaMode(0);
  }

  /**
   * Debug: put the lava in one of three states. The cave intro animates `lava.level` instead.
   * @param {number} mode 0 = no lava, 1 = the pool, 2 = the flooded room
   */
  setLavaMode(mode) {
    this.lavaMode = mode;
    const lava = this.lava;
    if (lava === null) return;
    const zone = this.lavaZone;
    if (mode === 0) {
      lava.level = lava.bottom; // empty
    } else if (mode === 1) {
      lava.x0 = zone.x; // just the pool between the ledges
      lava.x1 = zone.x + zone.width;
      lava.level = this.lavaRest;
    } else {
      lava.x0 = 0; // the whole room
      lava.x1 = this.map.pixelWidth;
      lava.level = zone.y - 48; // only something higher than this stays above the lava
    }
  }

  /** Find where the two streams pour: the inner faces of the side walls, read on a row above the platforms. */
  findFallsSpots() {
    const map = this.map;
    const ts = map.tileSize;
    const row = 5;
    let left = 0;
    while (left < map.width && map.isSolid(left, row)) left++;
    let right = map.width - 1;
    while (right >= 0 && map.isSolid(right, row)) right--;
    const columns = [left, right];
    this.fallsSpots[0].x = left * ts + 42; // 42 = half the width of a full stream, so it runs along the wall
    this.fallsSpots[1].x = (right + 1) * ts - 42;
    for (let i = 0; i < 2; i++) {
      // The stream ends on the first solid tile below the ceiling, or at the bottom of the map.
      let r = 0;
      while (r < map.height && !map.isSolid(columns[i], r)) r++;
      this.fallsSpots[i].floorY = r * ts;
    }
  }

  /**
   * World y where a stream ends: the lava surface, or the ledge or floor if that is higher.
   * @param {{floorY:number}} spot one of fallsSpots
   */
  fallsBottom(spot) {
    const lava = this.lava;
    return lava !== null && lava.active ? Math.min(spot.floorY, lava.level) : spot.floorY;
  }

  /** Start the opening scene of the boss cave. The player has no control until it ends. */
  startIntro() {
    this.findFallsSpots();
    this.bossPose.eyeLevel = 0; // everything starts dark and quiet
    this.bossPose.jawOpen = false;
    this.bossPose.roar = 0;
    this.fallsFlow = 0;
    this.ambientLevel = 0;
    this.bossBarAlpha = 0;
    const lava = this.lava;
    if (lava !== null) {
      lava.x0 = this.lavaZone.x;
      lava.x1 = this.lavaZone.x + this.lavaZone.width;
      lava.level = lava.bottom; // empty: the scene raises it
      lava.glow = 0;
    }
    this.introScene.start();
  }

  /** The scene is over: everything stays at its final value and the player gets control back. */
  finishIntro() {
    this.bossPose.eyeLevel = 1;
    this.bossPose.jawOpen = false;
    this.bossPose.roar = 0;
    this.fallsFlow = 0;
    this.ambientLevel = 1;
    this.bossBarAlpha = 1;
    const lava = this.lava;
    if (lava !== null) {
      lava.level = this.lavaRest;
      lava.glow = 1;
    }
  }  
}