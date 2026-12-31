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
import { GRAB_TIMELINE } from '../render/GrabHand.js';
import { Atmosphere } from '../render/Atmosphere.js';
import { Lighting } from '../render/Lighting.js';
import { sampleIntro } from '../render/CaveIntro.js';
import { PlayerHealth } from '../entities/PlayerHealth.js';
import { SmokeSystem } from '../render/SmokeSystem.js';
import { Boss } from '../entities/boss/Boss.js';
import { BossBrain } from '../entities/boss/BossBrain.js';
import { LaserEffect } from '../render/LaserEffect.js';
import { blastOnBody, createBlastResult } from '../physics/Blast.js';
import { TILE_EMPTY, TILE_SOLID } from '../level/TileMap.js';
import { DamageZones, ZONE_LAVA } from '../physics/DamageZones.js';
import { Decorations } from '../render/Decorations.js';
import { EscapeSequence, EXIT_X, EXIT_Y } from '../level/EscapeSequence.js';
import { BossDeath } from '../entities/boss/BossDeath.js';

const BOSS_BOTTOM = 570; // world y of the bottom edge of the skeleton picture
const BLAST_SHAKE = 8; // px, strength of the screen shake at the moment of an explosion
const BLAST_SHAKE_TIME = 0.3; // s the shake lasts
const FLOOD_DEPTH = 40; // px the lava covers the floor with at the top of the lava flood skill
const MOUTH_Y = BOSS_BOTTOM - 240; // world y where the lava pours out of the boss's mouth (estimated from the artwork)
const STREAM_WIDTH = 84; // px, width of the lava stream at full flow (the same as LavaFalls draws)
const STREAM_MIN = 0.15; // the danger zone of the stream exists from this much flow on
const KNOCK_UP = 700; // px/s upward speed when lava hurts the player
const KNOCK_SIDE = 250; // px/s sideways speed, away from the middle of the pool
const BOSS_RESPAWN_X = 384; // world x of the feet when coming back in the boss cave
const SPAWN_PROTECT = 2; // s of invulnerability after a respawn
const SPAWN_BOSS_WAIT = 3.5; // s the boss rests after a respawn
const DEATH_FADE = 0.4; // s to fade to black, and back

/** Pixel heart, 7 x 6 cells: X = filled. Drawn with fillRect, like the rest of the art. */
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const HEART_PX = 3; // px per cell
const HEART_GAP = 28; // px between the left edges of two hearts

export class GameScreen {
  /**
   * @param {CanvasRenderingContext2D} ctx main 2D context
   * @param {HTMLCanvasElement} canvas used for the screen size (HUD placement)
   */
  constructor(ctx, canvas) {
    this.ctx = ctx;
    this.canvas = canvas;
    this.aimHit = createRayHit(); // reused every frame, so aiming allocates nothing
    this.spawnAge = Infinity; // seconds since the last respawn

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
    this.escape = new EscapeSequence();
    this.bossDeath = new BossDeath();
    this.events = parts.events;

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
    
    // ---- Drawing helpers and debug switches ----
    this.atmosphere = new Atmosphere(ctx); // mist and vignette gradients are created once, here
    this.decorations = new Decorations();
    // Dark levels (the cave): a light map is multiplied over the scene. The ambient light is
    // deliberately not black, so the platforms stay visible until lava lights the room.
    this.lighting = new Lighting(undefined, '90, 62, 82');
    this.eyePos = { x: 0, y: 0 }; // reused, so lighting the eyes allocates nothing
    this.showZones = false; // debug view (Z): zones and the player's hitbox
    this.lightStrength = 1; // debug (L): darkness of dark levels, 1 / 0.5 / 0
    this.health = new PlayerHealth(); // hearts and invulnerability of the player
    this.smoke = new SmokeSystem(); // black puffs when lava hurts the player (pool of 64 particles)
    this.boss = null; // health and head hitbox of the skeleton; null on levels without a boss    
    this.brain = null; // the attacks of the boss (skills and rests); null on levels without a boss
    
    // ---- Boss laser: the visible effect, and the data for the explosion ----
    this.laserFx = new LaserEffect(ctx); // beams, flash, ring and sparks
    this.blast = createBlastResult(); // reused, so an explosion allocates nothing
    this.eyeA = { x: 0, y: 0 }; // world positions of the two eyes, reused
    this.eyeB = { x: 0, y: 0 };
    this.blastShake = 0; // seconds of screen shake left after an explosion
    
    // ---- Boss skill 2: the two hands that lie on the floor while lava floods the room ----
    this.handBlocks = [false, false]; // true while the solid tiles of the left / right hand are written into the map
    this.handRect = { x: 0, y: 0, width: 0, height: 0 }; // reused: the solid block of a hand
    this.handTiles = { col0: 0, col1: 0, row0: 0, row1: 0 }; // reused: the same block as map tiles
    this.floodLavaOn = false; // true while the lava is above its resting level because of the flood skill
    this.zones = new DamageZones(); // temporary rectangular hazards (here: the lava stream)
    this.stream = null; // the zone of the lava stream while it flows

    // Pictures and helpers made from them; filled by setAssets(). All optional.
    this.assets = {
      playerSprite: null,
      runStrip: null,
      airStrip: null,
      gunSprite: null,
      grabHand: null,
      bossBackdrop: null,
      bossFloorHands: null,
    };

    // Pose of the skeleton, updated every frame and reused (nothing is allocated).
    this.bossPose = { clock: 0, eyeLevel: 1, jawOpen: false, roar: 0, targetX: null, targetY: 0, pupils: 1 };
    
    // ---- Parts given by main.js through bind() ----
    this.camera = null;
    this.input = null;
    this.player = null;
    this.weapon = null;
    this.tracers = null;
    this.animator = null;
    this.levels = null; // LevelManager, used to preload the next level

    // ---- Grab scene: the skeleton's hand pulls the player down into the next level ----
    this.noInput = { getMoveAxis: () => 0 }; // fake keyboard used while the player has no control
    this.grabSpot = { x: 0, groundY: 0 }; // where the hand comes out of the ground
    this.preloadedLevel = null; // the next level, loaded in the background while the scene plays
    this.grabPending = false; // in the trigger zone, waiting to land before the scene starts
    this.grabScene = new Cutscene(
      [{ at: GRAB_TIMELINE.restartAt, run: () => this.onGrabRestart() }], // the screen is black: switch levels now
      GRAB_TIMELINE.duration
    );  
  }

  /**
   * Boss health bar at the top of the screen (screen space).
   * @param {number} alpha opacity 0 (hidden) to 1
   * @param {number} [fraction] health left, 0 to 1; the frame always stays full width
   */
  drawBossBar(alpha, fraction = 1) {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    const w = Math.min(520, this.canvas.width - 80);
    const x = Math.round((this.canvas.width - w) / 2);
    const y = 22;
    const filled = Math.round(w * fraction);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#1a0a0a';
    ctx.fillRect(x - 3, y - 3, w + 6, 20); // dark frame
    ctx.fillStyle = '#b3141b';
    ctx.fillRect(x, y, filled, 14); // the red bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(x, y, filled, 3); // highlight on top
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
    this.boss = this.hasBoss ? new Boss() : null; // a fresh boss with full health    
    this.brain = this.hasBoss ? new BossBrain() : null;
    this.placeFloorHands();
    this.zones.clear(); // a new level starts without temporary hazards
    this.stream = null;
    this.escape.reset();
    this.bossDeath.reset();
  }

  /** Build the lava pool of the current level from its `lava_pool` zone (null when there is none). */
  makeLava() {
    const zone = this.level.getZone('lava_pool');
    this.lavaZone = zone;
    this.floodLavaOn = false; // a new pool starts at its resting level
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
    if (this.brain !== null) this.brain.reset(); // the fight starts again from resting
    this.endStream();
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
  
  /**
   * Hand over the objects that main.js creates (the player needs the level's spawn point first).
   * @param {{camera:object, input:object, player:object, weapon:object,
   *   tracers:object, animator:object, levels:object}} parts
   */
  bind(parts) {
    this.camera = parts.camera;
    this.input = parts.input;
    this.player = parts.player;
    this.weapon = parts.weapon;
    this.weapon.boss = this.boss; // pellets that reach the head hurt the boss (null on levels without one)    
    this.tracers = parts.tracers;
    this.animator = parts.animator;
    this.levels = parts.levels;
  }

  /**
   * Switch the game to a loaded level: rebuild everything that depends on the
   * map, and put the player at the new spawn point with a fresh weapon.
   * @param {{name:string, level:import('../level/Level.js').Level, image:CanvasImageSource}} result from LevelManager.load()
   */
  enterLevel(result) {
    this.applyLevel(result); // level, map, collision, hazards, boss zone
    this.applyTheme(this.levels.definition(result.name), this.camera.viewHeight);
    this.makeLava();
    this.weapon.map = this.map; // the weapon casts its pellet rays through the new map
    this.weapon.boss = this.boss; // applyTheme above has just made the boss of this level    
    this.weapon.reset();
    this.animator.reset();
    this.player.respawn(this.level.spawnX, this.level.spawnY);
    this.health.reset();
    // Boss levels open with a scripted scene; other levels reset what that scene controls.
    if (this.hasBoss) {
      this.startIntro();
    } else {
      this.ambientLevel = 1;
      this.fallsFlow = 0;
      this.bossBarAlpha = 0;
    }
    console.log('Playing level:', this.currentName);
  }

  /** Runs when the grab scene screen is black: go to the next level, or restart this one. */
  onGrabRestart() {
    if (this.preloadedLevel !== null) {
      this.enterLevel(this.preloadedLevel);
      this.preloadedLevel = null;
    } else {
      // No next level, or it did not load in time: just start this level again.
      this.player.respawn(this.level.spawnX, this.level.spawnY);
      this.health.reset();
      this.weapon.reset();
      this.animator.reset();
    }
  }
  
  startGrabScene() {
    this.grabPending = false;
    this.grabScene.start();
    this.trackGrabSpot(); // where the hand will come out of the ground
    this.preloadNextLevel(); // load the next level while the scene plays
  }

  /** Cracks and flying dirt where the hand breaks out (world space). */
  drawGrabGround(t) {
    const ctx = this.ctx;
    const { x, groundY } = this.grabSpot;
    const tl = GRAB_TIMELINE;

    const cracks = Math.floor(14 * this.grabScene.progress(0.15, tl.rise[0], t));
    ctx.fillStyle = '#1a0a0a';
    for (let i = 0; i < cracks; i++) {
      const y = groundY + ((i * 7) % 3) * 4;
      ctx.fillRect(x + i * 8, y, 8, 4);
      ctx.fillRect(x - i * 8 - 8, y, 8, 4);
    }

    for (let burst = 0; burst < 2; burst++) {
      const e = t - (burst === 0 ? tl.rise[0] : tl.pull[0]); // seconds since this burst
      if (e < 0) continue;
      for (let i = 0; i < 24; i++) {
        const y = groundY - (180 + ((i * 53) % 200)) * e + 450 * e * e;
        if (y > groundY) continue; // fallen back into the ground
        const size = i % 3 === 0 ? 8 : 4;
        ctx.fillStyle = i % 4 === 0 ? '#2fbf3a' : '#7a4a24';
        ctx.fillRect(Math.round(x + (((i * 37) % 24) - 11.5) * 16 * e), Math.round(y) - size, size, size);
      }
    }
  }

  /** Zoom in on the player by redrawing part of the canvas over itself. */
  zoomOnGrab(t) {
    if (t >= GRAB_TIMELINE.restartAt) return; // the new level is shown at normal size
    const { ctx, canvas, camera, grabSpot } = this;
    const k = this.grabScene.progress(0, GRAB_TIMELINE.grabAt, t);
    const zoom = 1 + 0.35 * k * k * (3 - 2 * k);
    const fx = Math.max(0, Math.min(canvas.width, grabSpot.x - camera.x));
    const fy = Math.max(0, Math.min(canvas.height, grabSpot.groundY - 80 - camera.y));
    const keep = 1 - 1 / zoom;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      canvas,
      fx * keep, fy * keep, canvas.width / zoom, canvas.height / zoom,
      0, 0, canvas.width, canvas.height
    );
    ctx.restore();
  }

  /** Red flash at the grab and the two cinema bars (screen space). */
  drawGrabScreen(t) {
    const { ctx, canvas, grabScene } = this;
    const tl = GRAB_TIMELINE;
    const since = t - tl.grabAt;
    if (since >= 0 && since < 0.2) {
      ctx.fillStyle = `rgba(255, 90, 60, ${0.5 * (1 - since / 0.2)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const shown =
      t < tl.restartAt ? grabScene.progress(0, 0.4, t) : 1 - grabScene.progress(tl.fadeIn[0], tl.fadeIn[1], t);
    const bar = Math.round(70 * shown);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, bar);
    ctx.fillRect(0, canvas.height - bar, canvas.width, bar);
  }
  /** Update grabSpot from the player's current position (a ray straight down finds the ground). */
  trackGrabSpot() {
    const player = this.player;
    const cx = player.x + player.width / 2;
    const feetY = player.y + player.height;
    const hit = castRay(this.map, cx, feetY, 0, 1, 4096, this.aimHit);
    this.grabSpot.x = cx;
    this.grabSpot.groundY = hit ? feetY + this.aimHit.distance : feetY;
  }

  /** Start loading the next level (if there is one) so it is ready when the screen is black. */
  preloadNextLevel() {
    const next = this.levels.nextName(this.currentName);
    if (next === null) return;
    this.preloadedLevel = null;
    this.levels
      .load(next)
      .then((result) => {
        this.preloadedLevel = result;
      })
      .catch((err) => console.warn('Next level not loaded:', err.message));
  }

  /**
   * Advance the simulation by one fixed step.
   * Reads this.collision / this.hazards / this.level on every use, never a copy:
   * the grab scene can switch to a new level in the middle of a step.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    const { player, weapon, input, camera, animator } = this; // objects that are never replaced
    const wasReady = weapon.isReady;
    weapon.update(dt);
    if (!wasReady && weapon.isReady) this.events.emit('reload');
    this.tracers.update(dt);
    this.health.update(dt); // counts the invulnerability down
    this.spawnAge += dt;
    this.smoke.update(dt);
    this.laserFx.update(dt);
    if (this.blastShake > 0) this.blastShake = Math.max(0, this.blastShake - dt);
    this.updateFloorHands(); // before the returns below, so the hands always follow the brain
    if (this.boss !== null) {
      this.boss.setPosition(this.map.pixelWidth / 2, BOSS_BOTTOM); // before firing: the shot reads the hitbox
      this.boss.update(dt);
    }    

    // Dead: only count the respawn delay down, then come back with a fresh weapon.
    if (player.dead) {
      player.update(dt, input, this.collision);
      if (player.canRespawn) {
        this.health.reset();
        if (this.brain !== null) this.brain.reset(); // a charge in progress is cancelled
        if (this.boss !== null && !this.boss.dead) this.boss.reset(); // a new attempt starts with a full health boss
        this.endStream();
        player.respawn(this.hasBoss ? BOSS_RESPAWN_X : this.level.spawnX, this.level.spawnY);
        this.health.invulnerableTimer = SPAWN_PROTECT;
        this.spawnAge = 0;
        if (this.brain !== null) this.brain.timer = SPAWN_BOSS_WAIT;
        weapon.reset();
        this.escape.restart();
        animator.reset();
      }
      return;
    }

    // Waiting to land: no input and no firing, only gravity.
    if (this.grabPending) {
      player.update(dt, this.noInput, this.collision);
      animator.update(dt, player);
      if (player.onGround) this.startGrabScene();
      return;
    }
    // The way out is being blown open: the player only watches.
    if (this.escape.cutscene) {
      this.escape.update(dt, player, this.map.pixelWidth);
      this.blastShake = Math.max(this.blastShake, 0.08);
      if (this.escape.boom) {
        this.events.emit('explosion');
        this.blastShake = 0.6;
        this.smoke.burst(EXIT_X - 60, EXIT_Y, 40);
      }
      player.update(dt, this.noInput, this.collision);
      animator.update(dt, player);
      return;
    }
    // Scripted scenes: no input, no firing, and nothing can kill the player.
    if (this.grabScene.active || this.introScene.active) {
      if (this.grabScene.active) {
        this.grabScene.update(dt);
        // Until the hand appears, follow the player so it rises exactly where he ended up (he may still slide or fall).
        if (this.grabScene.time < GRAB_TIMELINE.rise[0]) this.trackGrabSpot();
      }
      if (this.introScene.active) this.introScene.update(dt);
      player.update(dt, this.noInput, this.collision);
      animator.update(dt, player);
      return;
    }

    const heartsBefore = this.health.hearts; // to detect damage from any source in this step
    // Boss attacks: tell the brain where the player is, then advance its skills.
    const brain = this.brain;
    if (brain !== null) {
      if (this.boss.dead) {
        // A dead boss stops whatever it was doing: the hands leave the floor, the lava goes down, the stream stops.
        if (brain.state !== brain.idle) brain.reset();
        this.updateFloodLava();
        this.endStream();
      } else {
        brain.playerX = player.x + player.width / 2;
        brain.playerY = player.y + player.height / 2;
        brain.update(dt);
        this.bossPose.eyeLevel = brain.eyeLevel; // the glow of the eyes is the warning of the laser
        this.bossPose.jawOpen = brain.jawOpen;
        this.bossPose.pupils = brain.flood.pupils; // 0 during the lava flood: the eyes are empty
        this.updateFloodLava();
        this.updateStream();
        if (brain.shot) this.fireLaser();
      }
    }
    
    // Fire before moving the player, so the recoil is applied in this very step.
    if (input.mouseDown) {
      const dx = camera.screenToWorldX(input.mouseX) - weapon.handX(player);
      const dy = camera.screenToWorldY(input.mouseY) - weapon.handY(player);
      const bossHealth = this.boss !== null ? this.boss.health : 0;
      if (weapon.fire(player, dx, dy)) {
        animator.onShot();
        this.events.emit('shot');
        // One sound per shot, however many pellets hit the head.
        if (this.boss !== null && this.boss.health < bossHealth) this.events.emit('bossHit');
      }
    }

    player.update(dt, input, this.collision);
    animator.update(dt, player); // after the move, so it sees the resolved position
    
    if (this.boss !== null && this.boss.dead && !this.escape.active) this.updateBossDeath(dt);
    this.escape.update(dt, player, this.map.pixelWidth);
    if (this.escape.active && !this.escape.escaped) this.blastShake = Math.max(this.blastShake, 0.06); // quake
    if (this.escape.overlaps(player)) {
      this.health.kill();
      player.die(true);
    }
    // Check after moving and collision, so the position is already resolved.
    if (this.hazards.check(player) !== 0) {
      this.health.kill(); // spikes and pits are not survivable
      player.die();
    } else if (this.lava !== null && this.lava.overlaps(player) && this.health.hurt()) {
      this.smoke.burst(player.x + player.width / 2, this.lava.level); // smoke rises from the surface
      if (this.health.dead) player.die(true); // the last heart: sink into the lava
      else this.knockFromLava();
    } else if (this.zones.check(player) !== 0 && this.health.hurt()) {
      this.smoke.burst(player.x + player.width / 2, player.y + player.height); // the lava stream burns
      if (this.health.dead) player.die();
      else this.knockFromStream();
    }

    // Boss trigger: start the scripted scene the moment the player steps into the zone.
    if (this.health.hearts < heartsBefore) this.events.emit('hurt');
    if (this.bossZone !== null && !player.dead) {
      const inside = this.level.overlapsZone('boss_trigger', player);
      if (inside && !this.wasInsideBossZone) {
        player.vx = 0; // stop sideways at once
        this.grabPending = true;
        if (player.onGround) this.startGrabScene();
      }
      this.wasInsideBossZone = inside;
    }
  }
  
  /**
   * Give the screen the pictures (and the objects built from them) loaded by main.js.
   * Any of them may be null: the game then draws a fallback or skips that part.
   * @param {{playerSprite:?HTMLImageElement, runStrip:?HTMLImageElement, airStrip:?HTMLImageElement,
   *   gunSprite:?HTMLImageElement, grabHand:?object, bossBackdrop:?object}} assets
   */
  setAssets(assets) {
    this.assets = assets;
    this.placeFloorHands(); // the pictures arrive after the first level was applied
  }

  /**
   * Draw the whole scene. Reads the state only; nothing here changes the simulation
   * (the intro block writes the visual values of the cave scene, as before).
   * @param {number} alpha fraction of a step left in the accumulator, [0, 1)
   */
  render(alpha) {
    const { ctx, canvas, camera, player, input, animator, weapon, tracers } = this; // never replaced
    const { grabScene, introScene, introPose, bossPose, lavaFalls, fallsSpots, grabSpot, atmosphere, lighting, eyePos } = this;
    const { map, level, tilesetImage, bossZone, theme, background, parallax, hasBoss, lava } = this; // read-only for this frame
    const { playerSprite, runStrip, airStrip, gunSprite, grabHand, bossBackdrop, bossFloorHands } = this.assets;

    // Follow the interpolated player position so the camera does not jitter.
    const px = player.prevX + (player.x - player.prevX) * alpha + player.width / 2;
    const py = player.prevY + (player.y - player.prevY) * alpha + player.height / 2;
    const pan = this.escape.pan; // the camera looks at the doorway during the escape cutscene
    camera.follow(px + (EXIT_X - px) * pan, py + (EXIT_Y - py) * pan, map.pixelWidth, map.pixelHeight);
    const lavaClock = performance.now() / 1000; // visual only: ripples and flicker

    // Opening scene of the boss cave: sample the timeline at the interpolated scene time and
    // apply it to the eyes, the jaw, the streams, the lava, the light and the health bar.
    let introShakeX = 0;
    let introShakeY = 0;
    if (introScene.active) {
      const s = sampleIntro(introScene.time + alpha * CONFIG.loop.fixedStep, introPose);
      bossPose.eyeLevel = s.eyeLevel;
      bossPose.jawOpen = s.jawOpen;
      bossPose.roar = s.roar;
      this.fallsFlow = s.falls;
      this.ambientLevel = s.ambient;
      this.bossBarAlpha = s.hud;
      if (lava !== null) {
        lava.level = lava.bottom - (lava.bottom - this.lavaRest) * s.lavaRise; // 0 = empty, 1 = resting level
        lava.glow = s.glow;
      }
      introShakeX = Math.round(Math.sin(lavaClock * 90) * s.shake);
      introShakeY = Math.round(Math.cos(lavaClock * 70) * s.shake);
    }
    const { fallsFlow, ambientLevel, bossBarAlpha } = this; // read after the intro block above has written them
    // Screen shake after an explosion: strongest at first, fading to 0.
    const blastK = this.blastShake / BLAST_SHAKE_TIME;
    const bsx = Math.round(Math.sin(lavaClock * 90) * BLAST_SHAKE * blastK);
    const bsy = Math.round(Math.cos(lavaClock * 70) * BLAST_SHAKE * blastK);

    // Scripted scene effects follow the interpolated scene time, so they stay smooth at any frame rate.
    const tl = GRAB_TIMELINE;
    const sceneT = grabScene.active ? grabScene.time + alpha * CONFIG.loop.fixedStep : 0;
    let shakeX = 0;
    let shakeY = 0;
    let fade = 0; // 0 = clear, 1 = black
    if (grabScene.active) {
      // Rumble: ramps up at the start and dies away before the fade completes.
      const impact = sceneT >= tl.grabAt ? Math.max(0, 1 - (sceneT - tl.grabAt) / 0.25) : 0;
      const strength =
        5 * grabScene.progress(0, tl.shakeIn, sceneT) * (1 - grabScene.progress(tl.shakeOut[0], tl.shakeOut[1], sceneT)) +
        8 * impact;
      const clock = performance.now() / 1000; // visual only, does not touch the simulation
      shakeX = Math.round(Math.sin(clock * 90) * strength);
      shakeY = Math.round(Math.cos(clock * 70) * strength);
      fade =
        sceneT < tl.restartAt
          ? grabScene.progress(tl.fadeOut[0], tl.fadeOut[1], sceneT)
          : 1 - grabScene.progress(tl.fadeIn[0], tl.fadeIn[1], sceneT);
    }
    // From the moment the fist closes until the restart, the player is inside the hand.
    const playerGrabbed = grabScene.active && sceneT >= tl.grabAt && sceneT < tl.restartAt;

    ctx.save();
    ctx.translate(shakeX + introShakeX + bsx, shakeY + introShakeY + bsy); // sky and mountains
    background.draw(ctx, camera); // sky and sun, after camera.follow so the sun drifts with it
    parallax.draw(ctx, camera); // mountains between the sky and the world
    if (theme.mist) atmosphere.drawMist(ctx, camera); // haze at the horizon, behind the terrain
    ctx.restore(); // end of the shaken part of the picture

    // World space: everything here is shifted by the camera position.
    ctx.save();
    ctx.translate(-camera.x + shakeX + bsx, -camera.y + shakeY + bsy); // the world
    if (hasBoss && bossBackdrop !== null) {
      // Behind the terrain, in front of the far parallax layers.
      bossPose.clock = performance.now() / 1000; // visual only
      bossPose.targetX = px; // the eyes follow the player (interpolated position, world space)
      bossPose.targetY = py;
      bossPose.hit = this.boss !== null ? this.boss.flash / CONFIG.boss.hitFlash : 0;
      bossBackdrop.draw(ctx, map.pixelWidth / 2, BOSS_BOTTOM + this.bossDeath.sink, bossPose);
    }
    // The boss's floor hands while they rise, hover and fall: BEHIND the terrain, so the floor hides them as they come up from below.
    if (hasBoss && bossFloorHands !== null) bossFloorHands.drawBehind(ctx, camera.y + camera.viewHeight + 200);    
    this.drawTiles(level, tilesetImage, camera);
    if (!theme.dark) this.decorations.draw(ctx, level, camera, lavaClock);
    // Hands lying on the floor: AFTER the terrain, so the claws are in front of the ground. Still before the lava.
    if (hasBoss && bossFloorHands !== null) bossFloorHands.drawFront(ctx);
    if (lava !== null) lava.draw(ctx, lavaClock); // after the terrain, so rising lava covers the platforms
    this.escape.draw(ctx, lavaClock, map.pixelHeight);
    if (hasBoss && fallsFlow > 0) {
      for (let i = 0; i < 2; i++) {
        lavaFalls.draw(ctx, lavaClock, fallsSpots[i].x, 0, this.fallsBottom(fallsSpots[i]), fallsFlow);
      }
    }
    if (hasBoss && bossFloorHands !== null && this.brain !== null && this.brain.flood.spout > 0) {
      // The lava pouring from the mouth of the boss during the lava flood skill.
      this.drawLavaSpill(lavaClock, map.pixelWidth / 2, bossFloorHands.floorY, this.streamBottom(), this.brain.flood.spout);
      lavaFalls.draw(ctx, lavaClock, map.pixelWidth / 2, MOUTH_Y, this.streamBottom(), this.brain.flood.spout);
    }
    if (!grabScene.active && !this.grabPending) this.drawGoalMarker(bossZone);
    if (this.showZones) {
      this.drawZones(level, player);
      const boss = this.boss;
      if (boss !== null) {
        ctx.strokeStyle = 'rgba(255, 120, 120, 0.9)'; // the head hitbox of the boss
        ctx.strokeRect(boss.headLeft + 0.5, boss.headTop + 0.5, boss.headWidth - 1, boss.headHeight - 1);
      }
      const brain = this.brain;
      if (brain !== null && brain.state === brain.laser && brain.targetLocked) {
        // Debug: where the laser will land (the last 0.2 s before the shot).
        const r = 14;
        ctx.strokeStyle = '#ff3030';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(brain.targetX - r, brain.targetY);
        ctx.lineTo(brain.targetX + r, brain.targetY);
        ctx.moveTo(brain.targetX, brain.targetY - r);
        ctx.lineTo(brain.targetX, brain.targetY + r);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (hasBoss && bossFloorHands !== null) {
        // Debug (Z): the solid block of each hand (green), where the player can stand.
        ctx.strokeStyle = 'rgba(120, 255, 120, 0.9)';
        for (let s = -1; s <= 1; s += 2) {
          const r = bossFloorHands.blockRect(s, this.handRect);
          ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1);
        }
      }
      // Debug (Z): every danger zone in orange (the lava stream), to tune MOUTH_Y and STREAM_WIDTH.
      const zs = this.zones.pool.items;
      ctx.strokeStyle = 'rgba(255, 160, 60, 0.95)';
      for (let i = 0; i < zs.length; i++) {
        if (zs[i].active) ctx.strokeRect(zs[i].x + 0.5, zs[i].y + 0.5, zs[i].width - 1, zs[i].height - 1);
      }
    }    
    ctx.imageSmoothingEnabled = false; // keep pixel art crisp (resizing the canvas resets this)
    const facing = camera.screenToWorldX(input.mouseX) < px ? -1 : 1; // face the mouse
    if (!playerGrabbed) {
      if (player.dead && player.sinking && lava !== null) {
        // Sinking in lava: clip everything below the surface, so the body seems to slide under it.
        ctx.save();
        ctx.beginPath();
        ctx.rect(camera.x, camera.y, camera.viewWidth, Math.max(0, lava.level - camera.y));
        ctx.clip();
        player.render(ctx, alpha, playerSprite, facing, runStrip, airStrip, animator);
        ctx.restore();
      } else {
        player.render(ctx, alpha, playerSprite, facing, runStrip, airStrip, animator);
      }
    }
    
    // One hand position and one aim angle per frame, shared by the gun picture and
    // the aim line. Both use the interpolated position, so neither jitters.
    const handX = Math.round(px);
    // The hand sinks with the landing squash, so the gun stays on the body.
    const handY = Math.round(py + player.height / 2 - CONFIG.gun.mountHeight * animator.scaleY);
    const aimAngle = Math.atan2(
      camera.screenToWorldY(input.mouseY) - handY,
      camera.screenToWorldX(input.mouseX) - handX
    );
    if (gunSprite !== null && !player.dead && !playerGrabbed) this.drawGun(gunSprite, animator, handX, handY, aimAngle);

    if (this.spawnAge < 0.6) {
      const k = 1 - this.spawnAge / 0.6; // 1 at the respawn, 0 at the end
      const width = Math.round(36 * k);
      ctx.fillStyle = `rgba(255, 240, 190, ${0.7 * k})`;
      ctx.fillRect(Math.round(px - width / 2), Math.round(py - 160), width, Math.round(160 + player.height / 2));
    }
    tracers.render(ctx);
    this.smoke.render(ctx); // inside the camera transform: smoke lives in world space
    this.laserFx.render(ctx); // beams, flash, ring and sparks, still in world space
    if (!player.dead && !grabScene.active && !this.grabPending) this.drawAim(map, handX, handY, aimAngle);

    // The skeleton's hand is drawn last in the world, so it is in front of the player and the gun.
    if (grabHand !== null && grabScene.active) {
      grabHand.draw(ctx, sceneT, grabSpot.x, grabSpot.groundY, grabSpot.groundY - player.height / 2);
    }
    if (grabScene.active) this.drawGrabGround(sceneT);
    ctx.restore();

    // Dark levels: a light map (ambient darkness plus colored lights) is multiplied over the scene.
    if (theme.dark) {
      lighting.begin(canvas.width, canvas.height, ambientLevel);
      this.laserFx.addLights(lighting, camera); // the explosion lights the cave for a moment
      this.escape.addLights(lighting, camera);
      if (lava !== null) lava.addLights(lighting, camera, lavaClock);
      if (hasBoss && fallsFlow > 0) {
        for (let i = 0; i < 2; i++) {
          lavaFalls.addLights(lighting, camera, lavaClock, fallsSpots[i].x, 0, this.fallsBottom(fallsSpots[i]), fallsFlow);
        }
      }
      if (hasBoss && bossFloorHands !== null && this.brain !== null && this.brain.flood.spout > 0) {
        lavaFalls.addLights(lighting, camera, lavaClock, map.pixelWidth / 2, MOUTH_Y, this.streamBottom(), this.brain.flood.spout);
      }
      if (hasBoss && bossBackdrop !== null) {
        // Both eyes shine with the same flicker as their drawing.
        const brightness = bossBackdrop.eyeBrightness(bossPose.clock, bossPose.eyeLevel);
        for (let i = 0; i < 2; i++) {
          bossBackdrop.eyePosition(i, map.pixelWidth / 2, BOSS_BOTTOM + this.bossDeath.sink, eyePos);
          lighting.addLight('eye', eyePos.x - camera.x, eyePos.y - camera.y, 260, brightness);
        }
      }
      if (!player.dead && !playerGrabbed) {
        lighting.addLight('warm', px - camera.x, py - camera.y, 130, 0.85); // a small light around the player
      }
      lighting.end(ctx, this.lightStrength);
    }

    if (grabScene.active) this.zoomOnGrab(sceneT);
    atmosphere.drawVignette(ctx, camera); // dark edges over the world, under the HUD text
    this.drawBossBar(bossBarAlpha, this.boss !== null ? this.boss.healthFraction : 1); // the boss health bar fades in at the end of the cave intro
    if (!grabScene.active) this.drawHearts();
    else this.drawGrabScreen(sceneT);

    // Debug text (screen space), only in the debug view (Z).
    if (this.showZones) {
      ctx.fillStyle = '#f2f2f2';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `onGround: ${player.onGround}   vx: ${player.vx.toFixed(0)}   vy: ${player.vy.toFixed(0)}`,
        40,
        52
      );
      ctx.fillText(`weapon: ${weapon.state.name}   reload: ${weapon.reloadTimer.toFixed(2)}s`, 40, 72);
      if (this.boss !== null) ctx.fillText(`boss health: ${this.boss.health}`, 40, 92);
      if (this.brain !== null) {
        ctx.fillText(`boss skill: ${this.brain.stateName}   eyes: ${this.brain.eyeLevel.toFixed(2)}`, 40, 112);
      }
    }

    const deathFade = player.dead
      ? 1 - player.respawnTimer / DEATH_FADE
      : 1 - this.spawnAge / DEATH_FADE;
    if (deathFade > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, deathFade)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (this.escape.escaped) {
      ctx.fillStyle = '#ffd36b';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ESCAPED!', canvas.width / 2, canvas.height / 3);
      ctx.textAlign = 'left';
    }
    // Death notice (screen space) until the player respawns.
    if (player.dead) {
      ctx.fillStyle = '#ff6b6b';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU DIED', canvas.width / 2, canvas.height / 2);
      ctx.textAlign = 'left';
    }

    // Fade to black during the scripted scene (drawn last, over everything).
    if (fade > 0) {
      ctx.globalAlpha = fade;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
  }
  
  /**
   * Throw the player up and out of the lava, toward the nearer edge of the pool. During the lava
   * flood the way out is a hand of the boss, so then the player is thrown toward the nearer hand.
   */
  knockFromLava() {
    const { player, lava } = this;
    const hands = this.assets.bossFloorHands ?? null;
    const x = player.x + player.width / 2;
    let side;
    if (hands !== null && this.floodLavaOn) {
      const target = Math.abs(x - hands.xL) < Math.abs(x - hands.xR) ? hands.xL : hands.xR;
      side = x < target ? 1 : -1;
    } else {
      const middle = (lava.x0 + lava.x1) / 2;
      side = x < middle ? -1 : 1;
    }
    player.vy = -KNOCK_UP;
    player.vx = side * KNOCK_SIDE;
  }

  /**
   * Raise and lower the lava with the lava flood skill: `brain.flood.rise` goes from 0 (resting level)
   * to 1 (FLOOD_DEPTH px above the floor). Does nothing unless the skill has moved the lava, so the
   * debug key V and the cave intro keep working. The last write puts the lava exactly back at rest.
   */
  updateFloodLava() {
    const lava = this.lava;
    const hands = this.assets.bossFloorHands ?? null;
    if (lava === null || hands === null) return;
    const rise = this.brain.flood.rise;
    if (rise <= 0 && !this.floodLavaOn) return; // nothing to do
    this.floodLavaOn = rise > 0;
    const flooded = hands.floorY - FLOOD_DEPTH; // lava level at the top of the flood
    lava.level = this.lavaRest + (flooded - this.lavaRest) * rise;
  }

  /**
   * Hearts at the top left of the screen (screen space). They blink while the
   * player is protected after a hit; lost hearts are drawn dark.
   * Complexity: O(maxHearts * 42) rectangles, a constant; nothing is allocated.
   */
  drawHearts() {
    const ctx = this.ctx;
    const { hearts, invulnerable } = this.health;
    const blink = invulnerable && Math.floor(performance.now() / 100) % 2 === 0;
    ctx.globalAlpha = blink ? 0.4 : 1;
    for (let i = 0; i < CONFIG.health.maxHearts; i++) {
      ctx.fillStyle = i < hearts ? '#e0262f' : '#3a2a30';
      const x0 = 40 + i * HEART_GAP;
      for (let r = 0; r < HEART.length; r++) {
        for (let c = 0; c < HEART[r].length; c++) {
          if (HEART[r][c] === 'X') ctx.fillRect(x0 + c * HEART_PX, 18 + r * HEART_PX, HEART_PX, HEART_PX);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Play the death of the boss; when it ends, the escape begins. */
  updateBossDeath(dt) {
    const { bossDeath: death, boss, bossPose: pose } = this;
    if (death.update(dt)) {
      this.smoke.burst(boss.headLeft + boss.headWidth * death.spotX, boss.headTop + boss.headHeight * death.spotY);
      boss.flash = CONFIG.boss.hitFlash;
      this.blastShake = BLAST_SHAKE_TIME;
    }
    pose.jawOpen = true;
    pose.roar = 1 - death.progress;
    pose.eyeLevel = 1 - death.progress;
    this.bossBarAlpha = 1 - death.progress;
    if (death.done && this.player.onGround) {
      this.player.vx = 0;
      this.escape.start(this.level);
    }
  }
  
  /**
   * The boss fires the laser: both beams go from the eyes to the locked target (or to the first
   * wall on the way), the explosion pushes the player away and may cost a heart, the screen shakes.
   * Called for exactly one step by update(), when the brain sets its `shot` flag.
   */
  fireLaser() {
    const { brain, player, map, boss, laserFx, blast } = this;
    const cfg = CONFIG.boss.laser;

    // Where the eyes are (the middle of the head hitbox when the skeleton picture is missing).
    const backdrop = this.assets.bossBackdrop;
    if (backdrop !== null) {
      backdrop.eyePosition(0, map.pixelWidth / 2, BOSS_BOTTOM, this.eyeA);
      backdrop.eyePosition(1, map.pixelWidth / 2, BOSS_BOTTOM, this.eyeB);
    } else {
      this.eyeA.x = this.eyeB.x = boss.headLeft + boss.headWidth / 2;
      this.eyeA.y = this.eyeB.y = boss.headTop + boss.headHeight / 2;
    }
    const mx = (this.eyeA.x + this.eyeB.x) / 2;
    const my = (this.eyeA.y + this.eyeB.y) / 2;

    // The explosion is at the locked target, or at the first wall between the eyes and it.
    let ex = brain.targetX;
    let ey = brain.targetY;
    const dx = ex - mx;
    const dy = ey - my;
    const dist = Math.hypot(dx, dy);
    if (dist > 0 && castRay(map, mx, my, dx, dy, dist, this.aimHit)) {
      ex = this.aimHit.x;
      ey = this.aimHit.y;
    }

    laserFx.fire(this.eyeA.x, this.eyeA.y, this.eyeB.x, this.eyeB.y, ex, ey);
    this.events.emit('laser');
    this.events.emit('explosion');
    this.blastShake = BLAST_SHAKE_TIME;

    // The blast pushes the player away; inside the inner radius it also costs a heart.
    blastOnBody(
      ex, ey, cfg.blastRadius, cfg.blastDamageRadius, cfg.blastSpeed,
      player.x + player.width / 2, player.y + player.height / 2, blast
    );
    if (blast.hit) {
      player.vx += blast.vx;
      player.vy += blast.vy;
      if (blast.damaged && this.health.hurt() && this.health.dead) player.die();
    }
  }

  /**
   * Choose where the boss's two floor hands stand, and let the boss use the lava flood skill
   * only when it has the picture for the hands. Called when a level is applied and when the
   * pictures arrive, whichever comes second.
   */
  placeFloorHands() {
    const hands = this.assets.bossFloorHands ?? null;
    const brain = this.brain;
    if (brain !== null) {
      brain.skills = hands !== null ? [brain.laser, brain.lavaFlood] : [brain.laser];
      brain.lastSkill = -1;
    }
    this.handBlocks[0] = false; // a new map has none of the blocks
    this.handBlocks[1] = false;
    if (hands === null || brain === null || this.map === null) return;

    // The floor under the middle of the room: the first solid tile found going down that column.
    const map = this.map;
    const col = map.worldToTile(map.pixelWidth / 2);
    let row = 0;
    while (row < map.height && !map.isSolid(col, row)) row++;
    const floorY = row < map.height ? row * map.tileSize : BOSS_BOTTOM - 90;
    hands.place(map.pixelWidth / 2, floorY, map.tileSize);
    console.log('Boss floor hands placed, floor y =', hands.floorY);
  }

  /**
   * Follow the lava flood skill: the hands move with the brain, solid blocks appear in the map
   * while a hand lies on the floor and go away when it leaves, a landing shakes the screen.
   */
  updateFloorHands() {
    const hands = this.assets.bossFloorHands ?? null;
    const brain = this.brain;
    if (hands === null || brain === null) return;

    hands.update(brain.flood.handL, brain.flood.handR);
    if (hands.landedL) this.onHandLanded(hands.xL, hands.floorY);
    if (hands.landedR) this.onHandLanded(hands.xR, hands.floorY);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const planted = hands.isPlanted(side);
      if (planted === this.handBlocks[i]) continue; // nothing changed for this hand
      this.handBlocks[i] = planted;
      const t = hands.blockTiles(side, this.handTiles);
      for (let row = t.row0; row <= t.row1; row++) {
        for (let col = t.col0; col <= t.col1; col++) this.map.setTile(col, row, planted ? TILE_SOLID : TILE_EMPTY);
      }
      if (planted) this.liftPlayerOnto(hands.blockRect(side, this.handRect));
    }
  }

  /** A hand has hit the floor: the screen shakes and dust rises. */
  onHandLanded(x, floorY) {
    this.events.emit('thud');
    this.blastShake = BLAST_SHAKE_TIME;
    this.smoke.burst(x, floorY, 16);
  }

  /**
   * If the player stands where a block has just become solid, put the player on top of it,
   * so the player is never stuck inside it.
   * @param {{x:number, y:number, width:number, height:number}} rect the new solid block
   */
  liftPlayerOnto(rect) {
    const p = this.player;
    if (p.dead) return;
    if (p.x < rect.x + rect.width && p.x + p.width > rect.x && p.y < rect.y + rect.height && p.y + p.height > rect.y) {
      p.y = rect.y - p.height;
      p.prevY = p.y; // no interpolation from inside the block
      p.vy = 0;
    }
  }
  
    /**
   * Lava spreading over the floor and running down its front face into the pool
   * (world space, visual only). Complexity: O(spill width / 4); memory O(1).
   * @param {number} clock time in seconds
   * @param {number} x world x of the middle of the stream
   * @param {number} floorY world y of the floor surface
   * @param {number} surfaceY world y of the lava pool surface
   * @param {number} spread 0 (none) to 1 (full)
   */
  drawLavaSpill(clock, x, floorY, surfaceY, spread) {
    const depth = surfaceY - floorY;
    if (depth <= 0) return; // the floor is already under the lava

    const ctx = this.ctx;
    const half = Math.round((150 * spread) / 4) * 4; // px to each side of the stream
    for (let dx = -half; dx < half; dx += 4) {
      const edge = Math.abs(dx) / 150; // 0 in the middle, 1 at the widest point
      const ripple = 0.15 * Math.sin(dx * 0.11) + 0.1 * Math.sin(dx * 0.037 + clock * 2);
      const reach = Math.max(0, Math.min(1, spread * 1.8 - edge + ripple));
      const length = Math.round((depth * reach) / 4) * 4;

      // Film on top of the floor, then the sheet running down the front face.
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(x + dx, floorY - 4, 4, 4);
      ctx.fillStyle = Math.sin(dx * 0.19) > 0 ? '#e8541a' : '#b5340f';
      ctx.fillRect(x + dx, floorY, 4, length);

      // A bright drop sliding down this column.
      if (length > 12) {
        const y = Math.floor(((clock * 60 + dx * dx * 0.7) % (length - 8)) / 4) * 4;
        ctx.fillStyle = '#ffd36b';
        ctx.fillRect(x + dx, floorY + y, 4, 8);
      }
    }
  }

  /** @returns {number} world y where the lava stream ends: the pool surface, or the floor when there is no lava */
  streamBottom() {
    const hands = this.assets.bossFloorHands ?? null;
    if (hands === null) return MOUTH_Y;
    const lava = this.lava;
    return lava !== null && lava.active ? lava.level : hands.floorY;
  }

  /** Remove the danger zone of the lava stream, if it exists. */
  endStream() {
    if (this.stream !== null) {
      this.zones.remove(this.stream);
      this.stream = null;
    }
  }

  /**
   * The stream of lava from the mouth of the boss during the lava flood skill. Its danger zone is
   * a rectangle under the mouth, as wide as the stream that is drawn, from the mouth down to the
   * floor (or to the lava once it covers the floor): whoever stands under the head is burned.
   * Complexity: O(1) per step; the zone comes from a pool, so nothing is allocated.
   */
  updateStream() {
    const spout = this.brain.flood.spout;
    if (this.assets.bossFloorHands == null || spout < STREAM_MIN) {
      this.endStream();
      return;
    }
    let zone = this.stream;
    if (zone === null) {
      zone = this.zones.add(ZONE_LAVA, 0, 0, 0, 0);
      this.stream = zone;
      if (zone === null) return; // pool full: the stream is then only a picture
    }
    const width = STREAM_WIDTH * spout;
    zone.x = this.map.pixelWidth / 2 - width / 2;
    zone.y = MOUTH_Y;
    zone.width = width;
    zone.height = Math.max(0, this.streamBottom() - MOUTH_Y);
  }

  /** Throw the player out of the lava stream: sideways, away from its middle, and up. */
  knockFromStream() {
    const { player, map } = this;
    const side = player.x + player.width / 2 < map.pixelWidth / 2 ? -1 : 1;
    player.vy = -KNOCK_UP;
    player.vx = side * KNOCK_SIDE;
  }
}