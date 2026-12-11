import { isBoss, nearestHarvester, type Beam, type BattleState, type EnemyType } from '../core/battle';
import { SPELL_COLORS, SPELL_ICONS, type PlayerBuffs, type Spell } from '../core/buffs';
import { drawSpellFx } from './spellFx';
import { MATCH_VIEW } from '../core/multiplayer';
import type { WorldTheme } from '../core/types';
import { housePosition, MAX_HOUSES, type Point, type World } from '../core/world';
import { drawEnemy } from './enemySprites';
import { drawBlasts, drawExplosions, drawMissedAnswers, drawGoldPopups, drawBeams, drawFreeze, drawPickup } from './effects';
import { drawRefinery, drawHouse, drawMissileDeck, drawBank, drawFactory, drawHouses } from './buildings';
import { drawSpiceField, drawHarvester, drawWorm, drawWormWarning } from './harvester';
import { drawTyped, drawBase, drawBanner, drawWallRing, laserLook, drawParticleTurret } from './defense';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Dune {
  pos: Point;
  rx: number;
  ry: number;
  rotation: number;
}

function generateDunes(world: World): Dune[] {
  const rand = mulberry32(world.seed);
  const half = world.size / 2;
  const dunes: Dune[] = [];
  for (let i = 0; i < 40; i++) {
    const pos = { x: (rand() * 2 - 1) * half, y: (rand() * 2 - 1) * half };
    const rx = 50 + rand() * 90;
    const ry = 15 + rand() * 25;
    const rotation = (rand() - 0.5) * 0.6;
    // Keep the area around the base clear.
    if (Math.hypot(pos.x, pos.y) < world.base.wallRadius + 60) continue;
    dunes.push({ pos, rx, ry, rotation });
  }
  return dunes;
}

export interface Overlay {
  battle: BattleState;
  /** What the player has typed so far; shown underneath the base. */
  typed: string;
  gold?: number;
  /** Enemies still to be slain before the level is cleared. */
  enemiesLeft?: number;
  /** Purchased house level (0-10). */
  houses: number;
  /** Purchased wall level (0-20). */
  wall: number;
  /** Purchased refinery level (0-20). */
  refinery: number;
  /** Clock in seconds, used to stagger the houses' shouting. */
  time: number;
  /** Purchased laser level (0-20): changes the turret and beam look. */
  laser?: number;
  /** Purchased factory level (0-20). */
  factory?: number;
  /** Purchased harvester count (0-3); the spice field is shown once bought. */
  harvesterLevel?: number;
  /** Ids of the equipped artifacts, shown on the wall. */
  artifacts?: string[];
  /** The player's chosen icon, flown on a banner in the base. */
  avatar?: string;
  /** Player title, class and name, shown above the base. */
  playerLabel?: string;
  /** The player's class icon, shown before their name. */
  classIcon?: string;
  /** Player names by id, used to label whom a co-op enemy is aiming at. */
  names?: Record<string, string>;
}

/** Draws an enemy facing up, centred in a small canvas. */
export function drawEnemyIcon(canvas: HTMLCanvasElement, type: EnemyType): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const size = 72;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const scale = isBoss(type) ? 0.4 : 1.1;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, (size * dpr) / 2, (size * dpr) / 2);
  const word = { id: '', prompt: '', answers: [] };
  drawEnemy(ctx, { id: 0, type, word, pos: { x: 0, y: 0 }, lives: 1, maxLives: 1 }, false, undefined, { x: 0, y: -1 });
}

/** Draws the graphic for an upgrade at its current level (dimmed at level 0) into a small canvas. */
export function drawUpgradeIcon(canvas: HTMLCanvasElement, upgradeId: string, level: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const size = 64;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  ctx.setTransform(dpr * 1.2, 0, 0, dpr * 1.2, (size * dpr) / 2, (size * dpr) / 2);
  ctx.globalAlpha = level > 0 ? 1 : 0.35;
  if (upgradeId === 'refinery') {
    drawRefinery(ctx, Math.max(level, 1), 0, 0);
  } else if (upgradeId === 'lives') {
    const count = Math.max(1, Math.min(3, Math.ceil(level / 4)));
    const xs = count === 1 ? [0] : count === 2 ? [-12, 12] : [-17, 0, 17];
    ctx.fillStyle = '#ff5a5a';
    ctx.font = `bold ${count === 1 ? 36 : 24}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    xs.forEach((x) => ctx.fillText('♥', x, 0));
  } else if (upgradeId === 'harvester-count') {
    ctx.scale(1.15, 1.15);
    drawHarvester(
      ctx,
      { slot: 0, status: 'returning', pos: { x: 0, y: 0 }, spice: 6, capacity: 10, lives: 1, maxLives: 1, speed: 0, value: 1, heal: 0 },
      [],
      0,
    );
  } else if (upgradeId.startsWith('harvester-')) {
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e0872e';
    ctx.fillText({ 'harvester-gold': '💰', 'harvester-life': '🛡', 'harvester-capacity': '🛢', 'harvester-heal': '🔧', 'harvester-turret-damage': '🎯', 'harvester-turret-speed': '⚡', 'harvester-turret-radius': '📡' }[upgradeId] ?? '', 0, 2);
  } else if (upgradeId === 'wall') {
    // A section of the real wall, seen from the base side.
    ctx.translate(0, 26);
    ctx.scale(0.3, 0.3);
    drawWallRing(ctx, 120, level);
  } else if (upgradeId === 'houses') {
    drawHouse(ctx, 0, 8, Math.max(level, 1));
  } else if (upgradeId === 'factory') {
    drawFactory(ctx, Math.max(level, 1), 0, 0, 6);
  } else if (upgradeId === 'laser') {
    ctx.scale(0.75, 0.75);
    drawParticleTurret(ctx, { x: 0, y: 8 }, -Math.PI / 2, level);
  } else if (upgradeId === 'bank') {
    drawBank(ctx, level);
  } else if (upgradeId === 'missile-deck') {
    drawMissileDeck(ctx, level);
  } else if (upgradeId === 'healer-power' || upgradeId === 'chrono-power' || upgradeId === 'mage-power' || upgradeId === 'crit-chance' || upgradeId === 'crit-damage' || upgradeId === 'double-swing' || upgradeId.startsWith('chrono-') || upgradeId.startsWith('berserk-') || upgradeId.startsWith('tank-') || upgradeId.startsWith('mage-') || upgradeId === 'drain' || upgradeId === 'healer-swiftness' || upgradeId === 'healer-empower' || upgradeId === 'healer-bulk' || upgradeId === 'healer-shield' || upgradeId === 'healer-divine') {
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const style = { 'healer-power': ['#3fcf5a', '✚'], 'chrono-power': ['#6cc4ff', '⏱'], 'mage-power': ['#b66cff', '✨'], 'crit-chance': ['#ff6a4a', '🎯'], 'crit-damage': ['#ff6a4a', '💥'], 'double-swing': ['#ff6a4a', '🌀'], drain: ['#d6304a', '🩸'], 'chrono-slow': ['#6cc4ff', '🐌'], 'chrono-rewind': ['#6cc4ff', '⏪'], 'chrono-bank': ['#6cc4ff', '⌛'], 'chrono-haste': ['#6cc4ff', '💨'], 'chrono-stasis': ['#6cc4ff', '🧊'], 'chrono-warp': ['#6cc4ff', '🌀'], 'mage-focus': ['#b66cff', '🔮'], 'mage-chain': ['#b66cff', '⚡'], 'mage-fireball': ['#e8602c', '☄'], 'mage-nova': ['#6cc4ff', '❄'], 'mage-surge': ['#b66cff', '🌊'], 'mage-missiles': ['#b66cff', '✨'], 'mage-meteor': ['#8a5a2b', '🌠'], 'mage-overload': ['#e8602c', '💥'], 'mage-echo': ['#b66cff', '🔁'], 'tank-power': ['#8aa0b8', '🛡'], 'tank-skin': ['#8aa0b8', '🧱'], 'tank-retaliate': ['#8aa0b8', '⚔'], 'tank-fortify': ['#3b79d8', '🛡'], 'tank-bulwark': ['#8aa0b8', '🏰'], 'tank-bash': ['#e0b83a', '💫'], 'tank-rally': ['#8aa0b8', '📣'], 'tank-unbreakable': ['#c9a227', '🗿'], 'tank-quake': ['#8a5a2b', '🌋'], 'berserk-rage': ['#ff6a4a', '😡'], 'berserk-cleave': ['#ff6a4a', '🪓'], 'berserk-execute': ['#ff6a4a', '💀'], 'berserk-rampage': ['#ff6a4a', '🔥'], 'berserk-last-stand': ['#ff6a4a', '🩹'], 'berserk-bloodbath': ['#d6304a', '🩸'], 'healer-swiftness': ['#3fcf5a', '⚡'], 'healer-empower': ['#3fcf5a', '⚔'], 'healer-bulk': ['#3fcf5a', '💪'], 'healer-shield': ['#6cc4ff', '🛡'], 'healer-divine': ['#ffd84a', '👼'] }[upgradeId]!;
    ctx.fillStyle = style[0]!;
    ctx.fillText(style[1]!, 0, 2);
  }
  if (['factory', 'laser', 'bank', 'houses', 'refinery', 'wall', 'lives', 'harvester-count', 'harvester-gold', 'harvester-life', 'harvester-capacity', 'harvester-heal', 'harvester-turret-damage', 'harvester-turret-speed', 'harvester-turret-radius'].includes(upgradeId) && level > 0) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = level > 10 ? '#49345f' : 'rgba(43, 33, 22, 0.9)';
    ctx.strokeStyle = level > 10 ? '#d9b8ff' : '#ffd34d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(8, 12, 17, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(level), 16.5, 18);
    ctx.restore();
  }
}

const duneCache = new WeakMap<World, Dune[]>();

let groundTheme: Pick<WorldTheme, 'ground' | 'dune'> = {};

/** Selects the field colours; call with no theme to return to the desert. */
export function setGroundTheme(theme?: WorldTheme): void {
  groundTheme = { ground: theme?.ground, dune: theme?.dune };
}

function drawGround(ctx: CanvasRenderingContext2D, world: World, viewHalfW = 0, viewHalfH = 0): void {
  const half = world.size / 2;
  // The ground continues past the square on tall or wide screens.
  const w = Math.max(half, viewHalfW);
  const h = Math.max(half, viewHalfH);
  const sand = ctx.createRadialGradient(0, 0, 0, 0, 0, half * 1.4);
  sand.addColorStop(0, groundTheme.ground?.[0] ?? '#e8c987');
  sand.addColorStop(1, groundTheme.ground?.[1] ?? '#c99a54');
  ctx.fillStyle = sand;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  // Dunes may overhang the field edge; keep them inside it.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w, -h, w * 2, h * 2);
  ctx.clip();

  let dunes = duneCache.get(world);
  if (!dunes) {
    dunes = generateDunes(world);
    duneCache.set(world, dunes);
  }
  const tilesX = Math.ceil((w - half) / world.size);
  const tilesY = Math.ceil((h - half) / world.size);
  for (let tx = -tilesX; tx <= tilesX; tx++) {
    for (let ty = -tilesY; ty <= tilesY; ty++) {
      for (const d of dunes) {
        ctx.save();
        ctx.translate(d.pos.x + tx * world.size, d.pos.y + ty * world.size);
        ctx.rotate(d.rotation);
        ctx.beginPath();
        ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = groundTheme.dune?.[0] ?? 'rgba(160, 110, 50, 0.22)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-d.rx * 0.08, -d.ry * 0.2, d.rx * 0.9, d.ry * 0.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = groundTheme.dune?.[1] ?? 'rgba(255, 235, 180, 0.25)';
        ctx.fill();
        ctx.restore();
      }
    }
  }

  ctx.restore(); // end field clip
}

function prepareCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  return { ctx, width, height };
}

export interface IntroScene {
  /** Seconds since the intro screen opened. */
  time: number;
  /** False draws only the base, for menus where no enemies should lurk. Defaults to true. */
  enemies?: boolean;
  houses: number;
  wall: number;
  laser?: number;
  refinery?: number;
  factory?: number;
  bank?: number;
  missile?: number;
  /** Ids of the equipped artifacts, shown on the wall. */
  artifacts?: string[];
  avatar?: string;
}

const INTRO_ZOOM = 3.3;
const INTRO_TURRET: Point = { x: -88, y: 5 };
const INTRO_TARGET: Point = { x: 0, y: -62 };
export const INTRO_SHOT_CYCLE = 4;
const INTRO_SHOT_SECONDS = 0.25;
const INTRO_MONSTERS: { type: 'crawler' | 'scarab' | 'drone'; angle: number }[] = [
  { type: 'crawler', angle: -150 },
  { type: 'drone', angle: -100 },
  { type: 'scarab', angle: -35 },
  { type: 'crawler', angle: 25 },
  { type: 'drone', angle: 75 },
  { type: 'scarab', angle: 125 },
  { type: 'crawler', angle: 170 },
];

/** Draws the menu backdrop: the player's base zoomed in, its turret shooting at the title. */
export function renderIntro(canvas: HTMLCanvasElement, world: World, scene: IntroScene): void {
  const prepared = prepareCanvas(canvas);
  if (!prepared) return;
  const { ctx, width, height } = prepared;
  const scale = Math.min(width, height) / world.size;
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  drawGround(ctx, world, width / scale / 2, height / scale / 2);

  ctx.scale(INTRO_ZOOM, INTRO_ZOOM);
  drawBase(ctx, { ...world, base: { ...world.base, structures: [] } }, 0, scene.wall, 0, 0, scene.artifacts);
  // Placed at the sides, clear of the menu buttons covering the centre.
  drawRefinery(ctx, scene.refinery ?? 0, scene.time, 22, 80);
  drawFactory(ctx, scene.factory ?? 0, scene.time, -76, 58);
  drawBanner(ctx, scene.avatar, scene.time, 76, -2, 1);
  for (const [draw, x, y] of [
    [(c: CanvasRenderingContext2D) => drawBank(c, scene.bank ?? 0), 84, 52],
    [(c: CanvasRenderingContext2D) => drawMissileDeck(c, scene.missile ?? 0), -30, 84],
  ] as const) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.55, 0.55);
    ctx.globalAlpha = 1;
    draw(ctx);
    ctx.restore();
  }
  for (let i = 0; i < Math.min(scene.houses, MAX_HOUSES); i++) {
    const { x, y } = housePosition(i);
    drawHouse(ctx, x, y, scene.houses);
  }

  const phase = scene.time % INTRO_SHOT_CYCLE;
  const aim = Math.atan2(INTRO_TARGET.y - INTRO_TURRET.y, INTRO_TARGET.x - INTRO_TURRET.x);
  // Scans back and forth, then settles on the title just before firing.
  const sway = Math.sin(scene.time * 1.3) * 0.35 * Math.max(0, 1 - phase / (INTRO_SHOT_CYCLE - 0.5));
  const introLook = laserLook(scene.laser ?? 0);
  drawParticleTurret(ctx, INTRO_TURRET, aim + sway, scene.laser ?? 0);
  if (phase < INTRO_SHOT_SECONDS && scene.enemies !== false) {
    const alpha = 1 - phase / INTRO_SHOT_SECONDS;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(INTRO_TURRET.x + Math.cos(aim) * 14, INTRO_TURRET.y + Math.sin(aim) * 14);
    ctx.lineTo(INTRO_TARGET.x, INTRO_TARGET.y);
    ctx.strokeStyle = introLook.glow;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = introLook.core;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Monsters pace outside the wall, lunging at it. Drawn at normal scale, not zoomed.
  if (scene.enemies === false) return;
  ctx.scale(1 / INTRO_ZOOM, 1 / INTRO_ZOOM);
  const wallOuter = (126 + scene.wall * 2.4) * INTRO_ZOOM;
  INTRO_MONSTERS.forEach((m, i) => {
    const lunge = Math.abs(Math.sin(scene.time * 1.4 + i * 1.7)) * 28;
    const r = wallOuter + 38 - lunge;
    const a = (m.angle * Math.PI) / 180;
    drawEnemy(
      ctx,
      { id: i, type: m.type, word: { id: '', prompt: '', answers: [] }, pos: { x: Math.cos(a) * r, y: Math.sin(a) * r }, lives: 1, maxLives: 1 },
      false,
    );
  });

  // A boss lurks at the edge of the screen, only partly in view.
  const lurkers: { type: 'boss' | 'overlord'; angle: number; sway: number; r: number }[] = [
    { type: 'boss', angle: 62, sway: 0, r: 590 },
    { type: 'overlord', angle: -128, sway: 2, r: 660 },
  ];
  for (const l of lurkers) {
    const a = (l.angle * Math.PI) / 180;
    const r = Math.max(wallOuter + 110, l.r) + Math.sin(scene.time * 0.8 + l.sway) * 8;
    drawEnemy(
      ctx,
      { id: 99, type: l.type, word: { id: '', prompt: '', answers: [] }, pos: { x: Math.cos(a) * r, y: Math.sin(a) * r }, lives: 1, maxLives: 1 },
      false,
    );
  }
}

/** Maps a pointer position to world units for a canvas drawn with `renderWorld`/`renderMatch` (`viewSize` is the world or match size). */
export function canvasToWorld(canvas: HTMLCanvasElement, viewSize: number, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width, rect.height) / viewSize;
  return { x: (clientX - rect.left - rect.width / 2) / scale, y: (clientY - rect.top - rect.height / 2) / scale };
}

/** Draws the world top-down, fitted and centred in the canvas. */
export function renderWorld(canvas: HTMLCanvasElement, world: World, overlay?: Overlay): void {
  const prepared = prepareCanvas(canvas);
  if (!prepared) return;
  const { ctx, width, height } = prepared;

  const scale = Math.min(width, height) / world.size;
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  drawGround(ctx, world, width / scale / 2, height / scale / 2);

  const angle = overlay?.battle.turretAngle ?? -Math.PI / 2;
  const battle = overlay?.battle;
  const damage = battle ? 1 - battle.baseHealth / battle.maxHealth : 0;
  drawBase(ctx, world, angle, overlay?.wall ?? 0, Math.max(0, Math.min(1, damage)), overlay?.laser ?? 0, overlay?.artifacts);
  if (overlay) drawSpellFx(ctx, world, 'solo', overlay.battle.baseHealth, overlay.battle.buffs, overlay.time);

  if (overlay) {
    drawRefinery(ctx, overlay.refinery, overlay.time);
    drawFactory(ctx, overlay.factory ?? 0, overlay.time);
    drawBanner(ctx, overlay.avatar, overlay.time);
    drawPlayerLabel(ctx, world, overlay.playerLabel);
    const out = overlay.battle.harvesters ?? [];
    for (const f of overlay.battle.fields ?? []) drawSpiceField(ctx, f, overlay.time);
    if (overlay.battle.worm) drawWorm(ctx, overlay.battle.worm, overlay.time);
    for (const h of out) if (h.status !== 'idle') drawHarvester(ctx, h, overlay.battle.fields ?? [], overlay.time);
    drawHouses(ctx, overlay);
    drawBeams(ctx, overlay.battle, overlay.laser ?? 0);
    for (const e of overlay.battle.enemies) {
      const hv = isBoss(e.type) ? undefined : nearestHarvester(out, e.pos);
      const chasing = hv && Math.hypot(e.pos.x - hv.pos.x, e.pos.y - hv.pos.y) < Math.hypot(e.pos.x, e.pos.y);
      drawEnemy(ctx, e, true, e.target ? overlay.names?.[e.target] : undefined, chasing ? hv.pos : undefined);
    }
    for (const p of overlay.battle.pickups) drawPickup(ctx, p);
    if (overlay.battle.worm) drawWormWarning(ctx, overlay.battle.worm);
    drawBlasts(ctx, overlay.battle);
    drawExplosions(ctx, overlay.battle);
    drawMissedAnswers(ctx, overlay.battle);
    if (overlay.battle.freeze > 0) drawFreeze(ctx, world, overlay.battle.freeze, width / scale / 2, height / scale / 2);
    drawTyped(ctx, world, overlay.typed);
    drawGoldPopups(ctx, overlay.battle);
    drawStatus(ctx, world, overlay.battle.baseHealth, overlay.battle.maxHealth, overlay.gold, overlay.enemiesLeft, width / scale / 2, height / scale / 2);
  }
}

function drawPlayerLabel(ctx: CanvasRenderingContext2D, world: World, label?: string): void {
  if (!label) return;
  ctx.save();
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.9)';
  const y = -world.base.wallRadius - 34;
  ctx.strokeText(label, 0, y, world.size * 0.85);
  ctx.fillStyle = '#ffe9a0';
  ctx.fillText(label, 0, y, world.size * 0.85);
  ctx.restore();
}

export interface MatchBaseView {
  id: string;
  name: string;
  /** Where the base stands on the shared field. */
  slot: Point;
  wall: number;
  houses: number;
  laser: number;
  /** Missile deck level; the deck is drawn in the base once bought. */
  missile: number;
  /** Ids of the equipped artifacts, shown on the wall. */
  artifacts?: string[];
  health: number;
  maxHealth: number;
  /** Temporary buffs on this player. */
  buffs?: PlayerBuffs;
  you: boolean;
  /** The player's chosen icon, flown on a banner in the base. */
  avatar?: string;
  /** The player's class icon, shown before their name. */
  classIcon?: string;
  /** Versus: this base's own battle, in coordinates relative to the base. */
  battle?: BattleState;
  /** Versus: the red attack word shown underneath the base. */
  attack?: string;
  /** Co-op: the spell words a healer can type to cast on this player, shown underneath the base. */
  spells?: { text: string; spell: Spell }[];
}

export interface MatchField {
  bases: MatchBaseView[];
  /** The battle the viewer takes part in: their own (versus) or the shared one in world coordinates (co-op). */
  mine: BattleState;
  shared: boolean;
  typed: string;
  gold: number;
  enemiesLeft?: number | null;
  time: number;
  names: Record<string, string>;
}

const matchWorlds = new WeakMap<World, World>();
const LABEL_SCALE = 1.4;

function latestShot(battle: BattleState, slot: Point): Beam | undefined {
  return battle.beams.filter((b) => b.from && Math.hypot(b.from.x - slot.x, b.from.y - slot.y) < 1).sort((a, b) => b.ttl - a.ttl)[0];
}

/** Draws a match: every player's base on one zoomed-out field, with the viewer's own base marked. */
export function renderMatch(canvas: HTMLCanvasElement, world: World, field: MatchField): void {
  const prepared = prepareCanvas(canvas);
  if (!prepared) return;
  const { ctx, width, height } = prepared;
  const scale = Math.min(width, height) / MATCH_VIEW;
  // UI drawn in "world.size" units is enlarged by this to keep its on-screen size.
  const ui = MATCH_VIEW / world.size;
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  let wide = matchWorlds.get(world);
  if (!wide) {
    wide = { ...world, size: MATCH_VIEW };
    matchWorlds.set(world, wide);
  }
  drawGround(ctx, wide, width / scale / 2, height / scale / 2);

  const me = field.bases.find((b) => b.you);
  for (const b of field.bases) {
    const battle = b.battle ?? field.mine;
    let angle = -Math.PI / 2;
    if (field.shared) {
      const shot = latestShot(battle, b.slot);
      const aimAt = shot?.target ?? battle.enemies
        .filter((e) => e.target === b.id)
        .sort((p, q) => Math.hypot(p.pos.x - b.slot.x, p.pos.y - b.slot.y) - Math.hypot(q.pos.x - b.slot.x, q.pos.y - b.slot.y))[0]?.pos;
      if (aimAt) angle = Math.atan2(aimAt.y - b.slot.y, aimAt.x - b.slot.x);
    } else {
      angle = battle.turretAngle;
    }
    ctx.save();
    ctx.translate(b.slot.x, b.slot.y);
    const damage = b.maxHealth > 0 ? 1 - Math.max(0, b.health) / b.maxHealth : 1;
    drawBase(ctx, world, angle, b.wall, Math.max(0, Math.min(1, damage)), b.laser, b.artifacts);
    drawSpellFx(ctx, world, b.id, b.health, b.buffs, field.time);
    drawBanner(ctx, b.avatar, field.time);
    if (b.missile > 0) {
      ctx.save();
      ctx.translate(-34, 34);
      ctx.scale(0.45, 0.45);
      drawMissileDeck(ctx, b.missile);
      ctx.restore();
    }
    if (b.you) {
      // Only the viewer's own houses shout clues, about the enemies that threaten their base.
      const local: BattleState = field.shared
        ? { ...battle, enemies: battle.enemies.filter((e) => e.target === b.id).map((e) => ({ ...e, pos: { x: e.pos.x - b.slot.x, y: e.pos.y - b.slot.y } })) }
        : battle;
      drawHouses(ctx, { battle: local, typed: '', houses: b.houses, wall: b.wall, refinery: 0, time: field.time });
    } else {
      for (let i = 0; i < Math.min(b.houses, MAX_HOUSES); i++) {
        const { x, y } = housePosition(i);
        drawHouse(ctx, x, y, b.houses);
      }
    }
    ctx.restore();
  }

  const layers: { offset: Point; battle: BattleState; mine: boolean }[] = field.shared
    ? [{ offset: { x: 0, y: 0 }, battle: field.mine, mine: true }]
    : field.bases.filter((b) => b.battle).map((b) => ({ offset: b.slot, battle: b.battle!, mine: b.you }));
  for (const layer of layers) {
    ctx.save();
    ctx.translate(layer.offset.x, layer.offset.y);
    if (!layer.mine) ctx.globalAlpha = 0.6;
    drawBeams(ctx, layer.battle, (beam) => {
      const owner = beam.from ? field.bases.find((b) => Math.hypot(b.slot.x - beam.from!.x, b.slot.y - beam.from!.y) < 1) : me;
      return owner?.laser ?? 0;
    });
    for (const e of layer.battle.enemies) {
      const target = field.shared ? field.bases.find((b) => b.id === e.target) : undefined;
      drawEnemy(ctx, e, layer.mine, undefined, target?.slot, LABEL_SCALE);
    }
    for (const p of layer.battle.pickups) drawPickup(ctx, p);
    drawBlasts(ctx, layer.battle);
    drawExplosions(ctx, layer.battle);
    if (layer.mine) drawMissedAnswers(ctx, layer.battle);
    drawGoldPopups(ctx, layer.battle);
    ctx.restore();
  }

  for (const b of field.bases) {
    ctx.save();
    ctx.translate(b.slot.x, b.slot.y);
    ctx.scale(ui, ui);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nameY = -world.base.wallRadius / ui - 14;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
    const label = b.classIcon ? ` ` : b.name;
    ctx.strokeText(label, 0, nameY);
    ctx.fillStyle = b.you ? '#ffe9a0' : '#fff';
    ctx.fillText(label, 0, nameY);
    const belowY = world.base.wallRadius / ui + 28;
    if (b.you) {
      drawTyped(ctx, world, field.typed, belowY);
    } else {
      ctx.font = 'bold 22px system-ui, sans-serif';
      const tags = [...(b.attack ? [{ text: `🎯 ${b.attack}`, color: 'rgba(150, 20, 20, 0.92)' }] : []), ...(b.spells ?? []).map((s) => ({ text: `${SPELL_ICONS[s.spell]} ${s.text}`, color: SPELL_COLORS[s.spell] }))];
      // Fanned out above the base, never stacked or underneath it.
      const radius = world.base.wallRadius / ui + 90;
      tags.forEach((tag, i) => {
        const angle = Math.PI + (Math.PI * (i + 1)) / (tags.length + 1);
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        const w = ctx.measureText(tag.text).width + 20;
        ctx.fillStyle = tag.color;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - 18, w, 36, 8);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(tag.text, x, y);
      });
    }
    ctx.restore();
  }

  ctx.save();
  ctx.scale(ui, ui);
  if (field.mine.freeze > 0) drawFreeze(ctx, world, field.mine.freeze);
  drawStatus(ctx, world, me?.health ?? 0, me?.maxHealth ?? 0, field.gold, field.enemiesLeft ?? undefined);
  ctx.restore();
}
function drawStatus(ctx: CanvasRenderingContext2D, world: World, health: number, maxHealth: number, gold?: number, enemiesLeft?: number, viewHalfW = 0, viewHalfH = 0): void {
  const half = Math.max(world.size / 2, viewHalfW);
  const top = Math.max(world.size / 2, viewHalfH);
  const y = -top + 28;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
  ctx.fillRect(-half, -top, half * 2, 56);
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff5a5a';
  const lives = Math.max(0, health);
  ctx.fillText('♥'.repeat(lives) + '♡'.repeat(Math.max(0, maxHealth - lives)), -half + 16, y);

  if (enemiesLeft !== undefined) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText(`Enemies left: ${enemiesLeft}`, 0, y);
  }

  if (gold !== undefined) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(`● ${gold}`, half - 16, y);
  }
  ctx.restore();
}
