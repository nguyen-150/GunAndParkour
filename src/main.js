// src/main.js
// Entry point loaded by index.html. It only wires things together;
// no game rules live here (they are in screens/GameScreen.js).

import { CONFIG } from './config.js';
import { Game } from './core/Game.js';
import { GrabHand } from './render/GrabHand.js';
import { InputHandler } from './core/InputHandler.js';
import { LevelManager } from './level/LevelManager.js';
import { TmxLoader } from './level/TmxLoader.js';
import { Player } from './entities/Player.js';
import { Weapon } from './entities/Weapon.js';
import { Camera } from './render/Camera.js';
import { BossBackdrop } from './render/BossBackdrop.js';
import { TracerSystem } from './render/TracerSystem.js';
import { TuningPanel } from './render/TuningPanel.js';
import { PlayerAnimator } from './render/PlayerAnimator.js';
import { GameScreen } from './screens/GameScreen.js';
import { BossFloorHands } from './render/BossFloorHands.js';
import { EventBus } from './core/EventBus.js';
import { AudioManager } from './audio/AudioManager.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const gameScreen = new GameScreen(ctx, canvas);

// Fixed view height, view width follows the window aspect ratio (see Camera).
const camera = new Camera(
  CONFIG.screen.height,
  CONFIG.camera.minViewWidth,
  CONFIG.camera.maxViewWidth
);

/** Match canvas resolution to the camera view and fit it inside the window. */
function resizeCanvas() {
  camera.setWindowSize(window.innerWidth, window.innerHeight);
  canvas.width = camera.viewWidth; // 1 canvas px = 1 world px
  canvas.height = camera.viewHeight;

  // Displayed size: as large as fits the window, same aspect ratio as the view.
  const scale = Math.min(
    window.innerWidth / camera.viewWidth,
    window.innerHeight / camera.viewHeight
  );
  canvas.style.width = `${camera.viewWidth * scale}px`;
  canvas.style.height = `${camera.viewHeight * scale}px`;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// ---- Levels: loaded by name, so the game can move from one level to the next ----
const levels = new LevelManager(
  {
    level1: { url: './assets/maps/level1.tmx', next: 'cave', theme: 'sunset' },
    cave: { url: './assets/maps/cave.tmx', theme: 'cave', boss: true },
  },
  (url) => TmxLoader.load(url),
  async (imageSource, tmxUrl) => {
    const image = new Image();
    // The image path in the .tmx is relative to the .tmx file itself.
    image.src = new URL(imageSource, new URL(tmxUrl, document.baseURI)).href;
    await image.decode();
    return image;
  }
);

let loaded;
try {
  loaded = await levels.load('level1');
} catch (err) {
  ctx.fillStyle = '#ff6b6b';
  ctx.font = '16px sans-serif';
  ctx.fillText(`Cannot load level: ${err.message}`, 20, 40);
  throw err;
}
gameScreen.applyLevel(loaded);
gameScreen.applyTheme(levels.definition(gameScreen.currentName), camera.viewHeight); // sky and mountains for the first level

// ---- Game objects ----
const input = new InputHandler();
input.attach(canvas);
const animator = new PlayerAnimator(); // squash, lean and gun kick values

// Debug keys. Z shows the zones and the player's hitbox; in that view:
// E cycles the eye glow (0, 0.5, 1), J opens or closes the jaw, R makes it roar (pulse and shake),
// L cycles the darkness of dark levels (1, 0.5, 0), V cycles the lava (none, pool, flooded room),
// I replays the opening scene of the boss cave.
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyZ') gameScreen.showZones = !gameScreen.showZones;
  if (!gameScreen.showZones) return; // the boss test keys work only in the debug view
  const pose = gameScreen.bossPose;
  if (e.code === 'KeyE') pose.eyeLevel = pose.eyeLevel >= 1 ? 0 : pose.eyeLevel + 0.5;
  if (e.code === 'KeyJ') pose.jawOpen = !pose.jawOpen;
  if (e.code === 'KeyR') pose.roar = pose.roar > 0 ? 0 : 1;
  if (e.code === 'KeyL') gameScreen.lightStrength = gameScreen.lightStrength <= 0 ? 1 : gameScreen.lightStrength - 0.5;
  if (e.code === 'KeyV') gameScreen.setLavaMode((gameScreen.lavaMode + 1) % 3);
  if (e.code === 'KeyI' && gameScreen.hasBoss) gameScreen.startIntro();
});

// The spawn point in the .tmx marks the player's feet (middle of the bottom edge).
const player = new Player(
  gameScreen.level.spawnX - CONFIG.player.width / 2,
  gameScreen.level.spawnY - CONFIG.player.height
);
const tracers = new TracerSystem();
const weapon = new Weapon(gameScreen.map, tracers); // map lets pellet rays stop at walls

// Hand the objects created above over to the screen, which runs the simulation.
// ---- Audio: listens to game events, so the game code never calls it directly ----
const events = new EventBus();
const audio = new AudioManager();
// Each event has the same name as the sound it triggers.
for (const name of ['shot', 'reload', 'hurt', 'bossHit', 'laser', 'explosion', 'thud']) {
  events.on(name, () => audio.play(name));
}
gameScreen.bind({ camera, input, player, weapon, tracers, animator, levels, events });
gameScreen.makeLava(); // lava pool of the first level (null when it has none)

// ---- Pictures. All optional: the game still runs without them. ----
/** Load one image and wait until it can be drawn. */
async function loadImage(url) {
  const image = new Image();
  image.src = new URL(url, document.baseURI).href;
  await image.decode();
  return image;
}

/** @returns {Promise<HTMLImageElement|null>} the picture, or null (with a warning) if it fails to load */
async function loadOptional(url, fallbackNote) {
  try {
    return await loadImage(url);
  } catch (err) {
    console.warn(`${url} not loaded, ${fallbackNote}:`, err.message);
    return null;
  }
}

const playerSprite = await loadOptional('./assets/sprites/player.png', 'drawing a rectangle instead');
const runStrip = await loadOptional('./assets/sprites/player-run.png', 'using the standing sprite while running');
const airStrip = await loadOptional('./assets/sprites/player-air.png', 'using the standing sprite in the air');
const gunSprite = await loadOptional('./assets/sprites/gun.png', 'the gun will not be drawn');
const handStrip = await loadOptional('./assets/sprites/boss-hands.png', 'the grab scene will have no hand');
const bossStrip = await loadOptional('./assets/sprites/boss-head.png', 'the cave will have no skeleton');
const floorStrip = await loadOptional('./assets/sprites/boss-floor.png', 'the lava flood skill will not be used');

gameScreen.setAssets({
  playerSprite,
  runStrip,
  airStrip,
  gunSprite,
  grabHand: handStrip === null ? null : new GrabHand(handStrip),
  bossBackdrop: bossStrip === null ? null : new BossBackdrop(ctx, bossStrip),
  bossFloorHands: floorStrip === null ? null : new BossFloorHands(floorStrip),
});

const tuningPanel = new TuningPanel(); // remembers start-up values for the Reset button
tuningPanel.mount(); // press P in the game to show or hide it
if (gameScreen.hasBoss) gameScreen.startIntro(); // useful when the game starts directly in a boss level (for testing)

const game = new Game({
  update: (dt) => gameScreen.update(dt),
  render: (alpha) => gameScreen.render(alpha),
});
game.start();