import { BLAST_SECONDS, CLOUD_SIZE, CLOUD_WORD_HEIGHT, cloudPresence, cloudSlot, cloudWordWidth, EXPLOSION_SECONDS, isBoss, isShielded, MISSED_ANSWER_SECONDS, POPUP_SECONDS, type Beam, type BattleState, type Enemy, type EnemyType, type Pickup } from '../core/battle';
import { buildClue } from '../core/clues';
import { MATCH_VIEW } from '../core/multiplayer';
import type { WorldTheme } from '../core/types';
import { ARTIFACTS, MAX_ACTIVE_ARTIFACTS } from '../core/upgrades';
import { housePosition, MAX_HOUSES, type Point, type World } from '../core/world';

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
  /** Purchased wall level (0-10). */
  wall: number;
  /** Purchased refinery level (0-10). */
  refinery: number;
  /** Clock in seconds, used to stagger the houses' shouting. */
  time: number;
  /** Purchased laser level (0-10): changes the turret and beam look. */
  laser?: number;
  /** Purchased factory level (0-10). */
  factory?: number;
  /** Ids of the equipped artifacts, shown on the wall. */
  artifacts?: string[];
  /** The player's chosen icon, flown on a banner in the base. */
  avatar?: string;
  /** Player names by id, used to label whom a co-op enemy is aiming at. */
  names?: Record<string, string>;
}

function drawGear(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, color: string): void {
  const teeth = 8;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? r : r * 0.78;
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2b2116';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A grinder that gains gears, a hopper, a smokestack and a gold finish as it is upgraded. */
function drawRefinery(ctx: CanvasRenderingContext2D, level: number, time: number, cy = 52, cx = 0): void {
  if (level <= 0) return;
  const gold = level >= 10;
  const metal = gold ? '#e0b63a' : level >= 7 ? '#9aa3ab' : '#7a6a58';
  const dark = gold ? '#a47c12' : '#4a4038';
  ctx.save();
  ctx.translate(cx, cy);

  if (level >= 4) {
    // pipe feeding the second tier
    ctx.fillStyle = dark;
    ctx.fillRect(18, -2, 14, 5);
  }
  if (level >= 7) {
    ctx.fillStyle = dark;
    ctx.fillRect(-26, -22, 8, 16);
    for (let i = 0; i < 3; i++) {
      const p = (time * 0.8 + i / 3) % 1;
      ctx.fillStyle = `rgba(90,90,90,${0.5 * (1 - p)})`;
      ctx.beginPath();
      ctx.arc(-22 + Math.sin(p * 6 + i) * 3, -24 - p * 22, 3 + p * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = metal;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.fillRect(-20, -14, 40, 28);
  ctx.strokeRect(-20, -14, 40, 28);
  // hopper feeds the grinder
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-14, -14);
  ctx.lineTo(14, -14);
  ctx.lineTo(8, -4);
  ctx.lineTo(-8, -4);
  ctx.closePath();
  ctx.fill();

  drawGear(ctx, -7, 4, 9, time * 2, level >= 7 ? '#d8dde2' : '#b59a6a');
  if (level >= 4) drawGear(ctx, 8, 4, 7, -time * 2.6, level >= 7 ? '#d8dde2' : '#b59a6a');
  if (level >= 4) drawGear(ctx, 26, 0, 6, time * 3, '#b59a6a');

  if (level >= 2) {
    ctx.fillStyle = '#3fae49';
    for (let i = 0; i < Math.min(level, 6); i++) ctx.fillRect(-18 + i * 6.4, 10, 4.4, 2.5);
  }
  if (gold) {
    ctx.fillStyle = `rgba(255,230,120,${0.5 + 0.4 * Math.sin(time * 6)})`;
    for (let i = 0; i < 3; i++) {
      const a = time * 3 + i * 2.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 24, Math.sin(a) * 18, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number, level = 3): void {
  const lv = Math.max(1, Math.min(10, Math.round(level)));
  const rect = (color: string, dx: number, dy: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, y + dy, w, h);
  };
  const tri = (color: string, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + x1, y + y1);
    ctx.lineTo(x + x2, y + y2);
    ctx.lineTo(x + x3, y + y3);
    ctx.closePath();
    ctx.fill();
  };
  const dome = (color: string, cx: number, cy: number, r: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + cx, y + cy, r, Math.PI, 0);
    ctx.fill();
  };
  const flag = (fx: number, fy: number) => {
    rect('#3a2a18', fx, fy, 1.5, 12);
    tri('#d33a3a', fx + 1.5, fy, fx + 9, fy + 3, fx + 1.5, fy + 6);
  };

  if (lv === 1) {
    // Tent
    tri('#d9bf8c', -13, 9, 0, -14, 13, 9);
    tri('#6b4a2b', -4, 9, 0, -2, 4, 9);
  } else if (lv === 2) {
    // Mud hut with a thatched roof
    rect('#a9794a', -11, -7, 22, 16);
    rect('#d8b85a', -13, -12, 26, 6);
    rect('#4a3220', -3, 1, 6, 8);
  } else if (lv === 3) {
    // Wooden house
    rect('#6b4a2b', -11, -9, 22, 18);
    tri('#b5532f', -14, -9, 0, -20, 14, -9);
    rect('#3a2a18', -3, 1, 6, 8);
  } else if (lv === 4) {
    rect('#6b4a2b', -12, -9, 24, 18);
    rect('#7a7068', 6, -22, 5, 10);
    tri('#b5532f', -15, -9, 0, -21, 15, -9);
    rect('#3a2a18', -8, 0, 6, 9);
    rect('#f2d98a', 2, -4, 6, 6);
  } else if (lv === 5) {
    // Stone house
    rect('#9a9a9a', -13, -9, 26, 18);
    rect('#6e6e6e', 7, -23, 5, 12);
    tri('#b5532f', -16, -9, 0, -22, 16, -9);
    rect('#3a2a18', -8, 0, 6, 9);
    rect('#f2d98a', 3, -4, 6, 6);
  } else if (lv === 6) {
    // Stone house with a tiled roof and a side wing
    rect('#a8a8a8', -17, -3, 12, 12);
    rect('#a8a8a8', -9, -10, 22, 19);
    tri('#a04325', -20, -3, -11, -10, -2, -3);
    tri('#a04325', -12, -10, 2, -23, 16, -10);
    rect('#7a2f1a', -9, -10, 22, 2);
    rect('#3a2a18', -2, 0, 6, 9);
    rect('#f2d98a', 6, -5, 5, 5);
  } else if (lv === 7) {
    // Two floors with a balcony
    rect('#c9b79a', -12, -18, 24, 27);
    rect('#8a6a43', -14, -6, 28, 3);
    tri('#8c3b22', -15, -18, 0, -30, 15, -18);
    rect('#3a2a18', -3, 2, 6, 7);
    rect('#f2d98a', -9, -14, 5, 5);
    rect('#f2d98a', 4, -14, 5, 5);
  } else if (lv === 8) {
    // Manor with a corner tower
    rect('#d6c7a6', -15, -10, 30, 19);
    rect('#bfae8a', 7, -26, 10, 35);
    dome('#2f6f8f', 12, -26, 7);
    tri('#8c3b22', -18, -10, -4, -22, 10, -10);
    rect('#3a2a18', -8, 0, 6, 9);
    rect('#f2d98a', -13, -5, 4, 4);
    rect('#f2d98a', 1, -5, 4, 4);
    rect('#f2d98a', 10, -20, 4, 5);
  } else if (lv === 9) {
    // Mansion with two towers and a flag
    rect('#e3d6b8', -17, -10, 34, 19);
    rect('#cdbd98', -19, -24, 9, 33);
    rect('#cdbd98', 10, -24, 9, 33);
    tri('#2f6f8f', -21, -24, -14.5, -34, -8, -24);
    tri('#2f6f8f', 8, -24, 14.5, -34, 21, -24);
    tri('#8c3b22', -12, -10, 0, -20, 12, -10);
    rect('#3a2a18', -3, 0, 6, 9);
    rect('#f2d98a', -16, -18, 5, 5);
    rect('#f2d98a', 11, -18, 5, 5);
    flag(0, -32);
  } else {
    // Golden palace
    rect('#f1e6c4', -20, -10, 40, 19);
    rect('#e7d9ae', -23, -26, 10, 35);
    rect('#e7d9ae', 13, -26, 10, 35);
    dome('#e0b030', -18, -26, 7);
    dome('#e0b030', 18, -26, 7);
    dome('#f0c93c', 0, -12, 13);
    rect('#e0b030', -20, -10, 40, 2);
    rect('#7a2f1a', -4, -1, 8, 10);
    rect('#f2d98a', -17, -19, 5, 5);
    rect('#f2d98a', 12, -19, 5, 5);
    flag(0, -36);
  }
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
  } else if (upgradeId === 'healer-power' || upgradeId === 'chrono-power' || upgradeId === 'mage-power' || upgradeId === 'crit-chance' || upgradeId === 'crit-damage') {
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const style = { 'healer-power': ['#3fcf5a', '✚'], 'chrono-power': ['#6cc4ff', '⏱'], 'mage-power': ['#b66cff', '✨'], 'crit-chance': ['#ff6a4a', '🎯'], 'crit-damage': ['#ff6a4a', '💥'] }[upgradeId]!;
    ctx.fillStyle = style[0]!;
    ctx.fillText(style[1]!, 0, 2);
  }
}

/** A launcher rack of missiles pointing up; it holds more missiles as the level grows. */
function drawMissileDeck(ctx: CanvasRenderingContext2D, level: number): void {
  const count = Math.max(1, Math.min(3, Math.ceil(level / 4)));
  const xs = count === 1 ? [0] : count === 2 ? [-11, 11] : [-18, 0, 18];
  ctx.fillStyle = '#5a5f6b';
  ctx.fillRect(-26, 16, 52, 8);
  ctx.fillStyle = '#3d414a';
  ctx.fillRect(-26, 22, 52, 3);
  for (const x of xs) {
    ctx.fillStyle = '#e8e8ee';
    ctx.fillRect(x - 5, -12, 10, 28);
    ctx.fillStyle = '#e0401a';
    ctx.beginPath();
    ctx.moveTo(x - 5, -12);
    ctx.lineTo(x, -26);
    ctx.lineTo(x + 5, -12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 5, 10);
    ctx.lineTo(x - 10, 18);
    ctx.lineTo(x - 5, 16);
    ctx.moveTo(x + 5, 10);
    ctx.lineTo(x + 10, 18);
    ctx.lineTo(x + 5, 16);
    ctx.fill();
    ctx.fillStyle = '#ffb030';
    ctx.beginPath();
    ctx.arc(x, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A vault with columns; its coin pile grows with the level. */
function drawBank(ctx: CanvasRenderingContext2D, level: number): void {
  ctx.fillStyle = '#d9d2c0';
  ctx.beginPath();
  ctx.moveTo(-26, -8);
  ctx.lineTo(0, -24);
  ctx.lineTo(26, -8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b9b09a';
  for (let i = 0; i < 4; i++) ctx.fillRect(-22 + i * 12.5, -6, 6, 24);
  ctx.fillStyle = '#8a8270';
  ctx.fillRect(-28, 18, 56, 6);
  ctx.fillStyle = '#ffd34d';
  ctx.strokeStyle = '#a47c12';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < Math.min(Math.max(level, 1), 5); i++) {
    ctx.beginPath();
    ctx.ellipse(-20 + i * 10, 14, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** A workshop whose chimneys, ingot stack and gold trim grow with the level. */
function drawFactory(ctx: CanvasRenderingContext2D, level: number, time: number, cx = -56, cy = 22): void {
  if (level <= 0) return;
  const gold = level >= 10;
  const wall = gold ? '#e0b63a' : level >= 7 ? '#8d98a3' : '#9a7a5a';
  const dark = gold ? '#a47c12' : '#4a4038';
  ctx.save();
  ctx.translate(cx, cy);
  const stacks = level >= 8 ? 3 : level >= 4 ? 2 : 1;
  for (let i = 0; i < stacks; i++) {
    const x = -14 + i * 10;
    ctx.fillStyle = dark;
    ctx.fillRect(x, -26, 6, 14);
    for (let j = 0; j < 2; j++) {
      const p = (time * 0.7 + j / 2 + i * 0.3) % 1;
      ctx.fillStyle = `rgba(100,100,100,${0.5 * (1 - p)})`;
      ctx.beginPath();
      ctx.arc(x + 3 + Math.sin(p * 6 + i) * 3, -28 - p * 20, 3 + p * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = wall;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.fillRect(-20, -12, 40, 24);
  ctx.strokeRect(-20, -12, 40, 24);
  // sawtooth roof
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-20, -12);
  for (let i = 0; i < 4; i++) {
    ctx.lineTo(-20 + i * 10 + 10, -18);
    ctx.lineTo(-20 + i * 10 + 10, -12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe9a0';
  ctx.fillRect(-14, -4, 8, 6);
  ctx.fillRect(2, -4, 8, 6);
  // door and ingots
  ctx.fillStyle = dark;
  ctx.fillRect(12, 2, 6, 10);
  ctx.fillStyle = '#ffd34d';
  for (let i = 0; i < Math.min(level, 6); i++) ctx.fillRect(-18 + i * 6, 14, 5, 3);
  ctx.restore();
}

const YELL_CYCLE = 12;
const YELL_SECONDS = 2.2;

function drawHouses(ctx: CanvasRenderingContext2D, overlay: Overlay): void {
  const level = overlay.houses;
  if (level <= 0) return;
  const count = Math.min(level, MAX_HOUSES);
  const byDistance = [...overlay.battle.enemies].sort(
    (a, b) => Math.hypot(a.pos.x, a.pos.y) - Math.hypot(b.pos.x, b.pos.y),
  );
  for (let i = 0; i < count; i++) {
    const { x, y } = housePosition(i);
    drawHouse(ctx, x, y, level);
  }
  if (byDistance.length === 0) return;
  for (let i = 0; i < count; i++) {
    const t = overlay.time + i * 0.7;
    if (t % YELL_CYCLE > YELL_SECONDS) continue;
    const target = byDistance[(Math.floor(t / YELL_CYCLE) + i) % byDistance.length]!;
    const answer = target.word.answers[0];
    if (!answer) continue;
    const { x, y } = housePosition(i);
    const text = buildClue(answer, level);
    ctx.font = 'bold 14px sans-serif';
    const w = ctx.measureText(text).width + 14;
    const bx = Math.max(-480, Math.min(480 - w, x - w / 2));
    const by = y - 46;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = '#3a2a18';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2b2116';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 7, by + 11);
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

  if (overlay) {
    drawRefinery(ctx, overlay.refinery, overlay.time);
    drawFactory(ctx, overlay.factory ?? 0, overlay.time);
    drawBanner(ctx, overlay.avatar, overlay.time);
    drawHouses(ctx, overlay);
    drawBeams(ctx, overlay.battle, overlay.laser ?? 0);
    for (const e of overlay.battle.enemies) drawEnemy(ctx, e, true, e.target ? overlay.names?.[e.target] : undefined);
    for (const p of overlay.battle.pickups) drawPickup(ctx, p);
    drawBlasts(ctx, overlay.battle);
    drawExplosions(ctx, overlay.battle);
    drawMissedAnswers(ctx, overlay.battle);
    if (overlay.battle.freeze > 0) drawFreeze(ctx, world, overlay.battle.freeze, width / scale / 2, height / scale / 2);
    drawTyped(ctx, world, overlay.typed);
    drawGoldPopups(ctx, overlay.battle);
    drawStatus(ctx, world, overlay.battle.baseHealth, overlay.battle.maxHealth, overlay.gold, overlay.enemiesLeft, width / scale / 2, height / scale / 2);
  }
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
  you: boolean;
  /** The player's chosen icon, flown on a banner in the base. */
  avatar?: string;
  /** Versus: this base's own battle, in coordinates relative to the base. */
  battle?: BattleState;
  /** A word shown underneath the base: a red attack word (versus) or a green heal word (co-op). */
  tag?: { text: string; kind: 'attack' | 'heal' };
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
    ctx.strokeText(b.name, 0, nameY);
    ctx.fillStyle = b.you ? '#ffe9a0' : '#fff';
    ctx.fillText(b.name, 0, nameY);
    const belowY = world.base.wallRadius / ui + 28;
    if (b.you) {
      drawTyped(ctx, world, field.typed, belowY);
    } else if (b.tag) {
      ctx.font = 'bold 22px system-ui, sans-serif';
      const text = b.tag.kind === 'attack' ? `🎯 ${b.tag.text}` : `✚ ${b.tag.text}`;
      const w = ctx.measureText(text).width + 20;
      ctx.fillStyle = b.tag.kind === 'attack' ? 'rgba(150, 20, 20, 0.92)' : 'rgba(20, 120, 40, 0.92)';
      ctx.beginPath();
      ctx.roundRect(-w / 2, belowY - 18, w, 36, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(text, 0, belowY);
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

function drawBlasts(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  for (const b of battle.blasts ?? []) {
    const t = 1 - b.ttl / BLAST_SECONDS;
    const r = b.radius * (0.4 + 0.6 * Math.min(1, t * 2.5));
    ctx.globalAlpha = 1 - t;
    const g = ctx.createRadialGradient(b.pos.x, b.pos.y, 0, b.pos.x, b.pos.y, r);
    g.addColorStop(0, 'rgba(190, 130, 255, 0.5)');
    g.addColorStop(1, 'rgba(120, 80, 255, 0.15)');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#d9b3ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(b.pos.x, b.pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawExplosions(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  for (const x of battle.explosions) {
    const t = 1 - x.ttl / EXPLOSION_SECONDS;
    const r = 15 + t * 55;
    ctx.globalAlpha = 1 - t;
    const g = ctx.createRadialGradient(x.pos.x, x.pos.y, 0, x.pos.x, x.pos.y, r);
    g.addColorStop(0, '#fffbd0');
    g.addColorStop(0.4, '#ffb030');
    g.addColorStop(0.8, '#e0401a');
    g.addColorStop(1, 'rgba(224, 64, 26, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x.pos.x, x.pos.y, r, 0, Math.PI * 2);
    ctx.fill();
    // Debris sparks flying outwards.
    ctx.fillStyle = '#ffd34d';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const d = r * 1.2;
      ctx.beginPath();
      ctx.arc(x.pos.x + Math.cos(a) * d, x.pos.y + Math.sin(a) * d, 3 * (1 - t) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawMissedAnswers(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const m of battle.missed) {
    const t = 1 - m.ttl / MISSED_ANSWER_SECONDS;
    const dist = 30 + t * 70;
    const x = m.pos.x + m.drift.x * dist;
    const y = m.pos.y + m.drift.y * dist;
    ctx.globalAlpha = Math.min(1, m.ttl / (MISSED_ANSWER_SECONDS * 0.4));
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(60, 10, 10, 0.9)';
    ctx.strokeText(m.text, x, y);
    ctx.fillStyle = '#ffe9a0';
    ctx.fillText(m.text, x, y);
  }
  ctx.restore();
}

function drawGoldPopups(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of battle.popups) {
    const t = 1 - p.ttl / POPUP_SECONDS;
    const y = p.pos.y - 50 - t * 40;
    ctx.globalAlpha = Math.min(1, p.ttl / (POPUP_SECONDS * 0.5));
    const text = p.label ?? `+${p.amount}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = p.label ? '#3a1010' : '#5a3d00';
    ctx.strokeText(text, p.pos.x, y);
    ctx.fillStyle = p.label ? '#ff8a8a' : '#ffd34d';
    ctx.fillText(text, p.pos.x, y);
  }
  ctx.restore();
}

function drawBeams(ctx: CanvasRenderingContext2D, battle: BattleState, laserOf: number | ((b: Beam) => number) = 0): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const b of battle.beams) {
    const laser = typeof laserOf === 'number' ? laserOf : laserOf(b);
    const look = laserLook(laser);
    const alpha = Math.min(1, b.ttl / 0.2);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(b.from?.x ?? 0, b.from?.y ?? 0);
    ctx.lineTo(b.target.x, b.target.y);
    ctx.strokeStyle = look.glow;
    ctx.lineWidth = 14 + laser * 1.6;
    ctx.stroke();
    ctx.strokeStyle = look.core;
    ctx.lineWidth = 4 + laser * 0.5;
    ctx.stroke();
    if (b.miss) continue;
    ctx.beginPath();
    ctx.arc(b.target.x, b.target.y, 30 * (1.5 - alpha), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 240, 180, 0.8)';
    ctx.fill();
  }
  ctx.restore();
}

function drawFreeze(ctx: CanvasRenderingContext2D, world: World, seconds: number, viewHalfW = 0, viewHalfH = 0): void {
  const halfW = Math.max(world.size / 2, viewHalfW);
  const halfH = Math.max(world.size / 2, viewHalfH);
  ctx.save();
  ctx.fillStyle = 'rgba(120, 190, 255, 0.2)';
  ctx.fillRect(-halfW, -halfH, halfW * 2, halfH * 2);
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d6efff';
  ctx.strokeStyle = 'rgba(20, 60, 110, 0.9)';
  ctx.lineWidth = 7;
  const text = `⏱ Time frozen ${seconds.toFixed(1)}s`;
  ctx.strokeText(text, 0, -halfH + 100);
  ctx.fillText(text, 0, -halfH + 100);
  ctx.restore();
}

/** A clock flying past or a shield on the field; its word must be typed to use it. */
function drawPickup(ctx: CanvasRenderingContext2D, p: Pickup): void {
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  if (p.kind === 'clock') {
    ctx.fillStyle = '#f4f1e6';
    ctx.strokeStyle = '#b8892b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#2a2a2a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -16);
    ctx.moveTo(0, 0);
    ctx.lineTo(11, 4);
    ctx.stroke();
    // wings
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 34, -6, 14, 7, s * -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#3b79d8';
    ctx.strokeStyle = '#d9e8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-22, -22);
    ctx.lineTo(22, -22);
    ctx.lineTo(22, 4);
    ctx.quadraticCurveTo(22, 22, 0, 30);
    ctx.quadraticCurveTo(-22, 22, -22, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d9e8ff';
    ctx.fillRect(-3, -14, 6, 30);
    ctx.fillRect(-12, -4, 24, 6);
  }
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(p.word.prompt).width + 16;
  ctx.fillStyle = p.kind === 'clock' ? 'rgba(20, 50, 90, 0.9)' : 'rgba(20, 40, 100, 0.9)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -64, w, 26, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(p.word.prompt, 0, -51);
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, decorate = true, targetName?: string, aim: Point = { x: 0, y: 0 }, labelScale = 1): void {
  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);
  const presence = cloudPresence(e);
  if (presence < 1) {
    // The cloud swirls in and out of existence around each teleport.
    ctx.globalAlpha *= presence;
    const s = 0.3 + 0.7 * presence;
    ctx.scale(s, s);
    ctx.rotate((1 - presence) * Math.PI * 3 * (e.teleportTimer! < 1 ? -1 : 1));
  }

  ctx.save();
  // Bodies are drawn facing up; rotate so they face the base.
  if (e.type !== 'wordcloud') {
    ctx.rotate(Math.atan2(aim.y - e.pos.y, aim.x - e.pos.x) + Math.PI / 2);
    if (isBoss(e.type)) ctx.scale(e.type === 'raid' ? 4 : 2.8, e.type === 'raid' ? 4 : 2.8);
  }
  if (e.type === 'scarab') drawScarab(ctx);
  else if (e.type === 'raid') drawRaid(ctx);
  else if (e.type === 'overlord') drawOverlord(ctx);
  else if (e.type === 'crawler' || e.type === 'boss') drawCrawler(ctx);
  else if (e.type === 'missile') drawMissile(ctx);
  else if (e.type === 'wasp') drawWasp(ctx);
  else if (e.type === 'wraith') drawWraith(ctx);
  else if (e.type === 'golem') drawGolem(ctx);
  else if (e.type === 'runner') drawRunner(ctx, e.id);
  else if (e.type === 'wordcloud') {
    ctx.scale(decorate ? labelScale : 1, decorate ? labelScale : 1);
    drawWordcloud(ctx, e, decorate);
  } else if (e.type === 'carrier') drawCarrier(ctx, e.id);
  else if (e.type === 'hatchling') drawHatchling(ctx, e.id);
  else drawDrone(ctx);
  ctx.restore();
  if (!decorate) {
    ctx.restore();
    return;
  }
  ctx.scale(labelScale, labelScale);
  const boss = isBoss(e.type);
  if (e.type === 'wordcloud' && isShielded(e)) {
    ctx.restore();
    return;
  }
  const labelY = e.type === 'raid' ? -130 : e.type === 'wordcloud' ? -108 : boss ? -105 : -50;
  ctx.font = `bold ${boss ? 26 : 20}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(e.word.prompt).width + 16;
  ctx.fillStyle = boss ? 'rgba(90, 10, 10, 0.9)' : 'rgba(20, 20, 20, 0.8)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, labelY, w, boss ? 34 : 26, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(e.word.prompt, 0, labelY + (boss ? 17 : 13));

  ctx.font = 'bold 22px system-ui, sans-serif';
  const heartsY = e.type === 'wordcloud' ? 98 : boss ? 66 : 36;
  if (e.maxLives > 20) {
    // Too many lives for hearts: show a health bar.
    const barW = 160;
    ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
    ctx.fillRect(-barW / 2 - 2, heartsY + 40, barW + 4, 16);
    ctx.fillStyle = '#ff5a5a';
    ctx.fillRect(-barW / 2, heartsY + 42, (barW * e.lives) / e.maxLives, 12);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(`${e.lives}/${e.maxLives}`, 0, heartsY + 70);
    ctx.restore();
    return;
  }
  const hearts = '♥'.repeat(e.lives) + '♡'.repeat(e.maxLives - e.lives);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
  ctx.strokeText(hearts, 0, heartsY);
  ctx.fillStyle = '#ff5a5a';
  ctx.fillText(hearts, 0, heartsY);
  if (targetName) {
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9a0';
    ctx.strokeText(`→ ${targetName}`, 0, heartsY + 22);
    ctx.fillText(`→ ${targetName}`, 0, heartsY + 22);
  }
  ctx.restore();
}

function drawWordcloud(ctx: CanvasRenderingContext2D, e: Enemy, words: boolean): void {
  const shielded = isShielded(e);
  ctx.save();
  ctx.scale(CLOUD_SIZE, CLOUD_SIZE);
  const puffs: [number, number, number, number][] = [
    [-120, -20, 90, 70], [0, -45, 110, 75], [120, -20, 90, 70],
    [-135, 40, 80, 60], [135, 40, 80, 60], [0, 40, 130, 75], [-60, 10, 110, 80], [60, 10, 110, 80],
  ];
  ctx.fillStyle = shielded ? '#3b3350' : '#4a2a2a';
  ctx.strokeStyle = shielded ? '#8a6bd6' : '#c0504d';
  ctx.lineWidth = 5;
  for (const [x, y, rx, ry] of puffs) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const [x, y, rx, ry] of puffs) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Glaring eyes.
  ctx.fillStyle = '#ffdf5a';
  for (const x of [-30, 30]) {
    ctx.beginPath();
    ctx.ellipse(x, -85, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (shielded) {
  ctx.strokeStyle = 'rgba(140, 200, 255, 0.8)';
  ctx.fillStyle = 'rgba(100, 170, 255, 0.12)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 5, 215, 125, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  }
  ctx.restore();
  if (!shielded || !words || !e.cloud) return;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  e.cloud.forEach((word, i) => {
    const slot = cloudSlot(i);
    const w = cloudWordWidth(word.text);
    const flashing = (word.flash ?? 0) > 0;
    ctx.fillStyle = flashing ? '#e03030' : word.done ? '#2f9e44' : '#f3ead2';
    ctx.beginPath();
    ctx.roundRect(slot.x - w / 2, slot.y - CLOUD_WORD_HEIGHT / 2, w, CLOUD_WORD_HEIGHT, 8);
    ctx.fill();
    ctx.fillStyle = flashing || word.done ? '#fff' : '#2a2438';
    ctx.fillText(word.text, slot.x, slot.y + 1, w - 8);
  });
}

function drawMissile(ctx: CanvasRenderingContext2D): void {
  // Like the enemies, drawn with the nose up (towards the base).
  ctx.fillStyle = '#ff9a2e';
  ctx.beginPath();
  ctx.moveTo(-5, -14);
  ctx.lineTo(0, -28);
  ctx.lineTo(5, -14);
  ctx.fill();
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(-5, -14, 10, 24);
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(-5, 10);
  ctx.lineTo(0, 22);
  ctx.lineTo(5, 10);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, -6);
  ctx.lineTo(-12, 6);
  ctx.lineTo(-5, 6);
  ctx.moveTo(5, -6);
  ctx.lineTo(12, 6);
  ctx.lineTo(5, 6);
  ctx.fill();
}

function drawScarab(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 3;
  for (const y of [-8, 0, 8]) {
    ctx.beginPath();
    ctx.moveTo(-16, y);
    ctx.lineTo(16, y + 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 16, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1f6f5c';
  ctx.fill();
  ctx.strokeStyle = '#0d3a30';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -17, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#0d3a30';
  ctx.fill();
}

function drawCrawler(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = i % 2 === 0 ? 20 : 14;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#8a2f1d';
  ctx.fill();
  ctx.strokeStyle = '#4a150b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-5, -8, 3, 0, Math.PI * 2);
  ctx.arc(5, -8, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd34d';
  ctx.fill();
}

/** The difficulty-10 raid boss: an armoured war machine with missile pods, a glowing core and red eyes. */
function drawRaid(ctx: CanvasRenderingContext2D): void {
  ctx.lineJoin = 'round';
  // Missile pods on both flanks
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#2b2f3a';
    ctx.fillRect(side * 14 - 5, -16, 10, 26);
    ctx.fillStyle = '#ff9a2e';
    for (const y of [-12, -5, 2]) {
      ctx.beginPath();
      ctx.arc(side * 14, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Hull
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(13, -12);
  ctx.lineTo(16, 10);
  ctx.lineTo(8, 22);
  ctx.lineTo(-8, 22);
  ctx.lineTo(-16, 10);
  ctx.lineTo(-13, -12);
  ctx.closePath();
  ctx.fillStyle = '#4a4f5e';
  ctx.fill();
  ctx.strokeStyle = '#14161c';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.lineTo(9, -4);
  ctx.moveTo(-10, 6);
  ctx.lineTo(10, 6);
  ctx.stroke();
  // Glowing core
  ctx.beginPath();
  ctx.arc(0, 8, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#b44bff';
  ctx.shadowColor = '#b44bff';
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.shadowBlur = 0;
  // Eyes
  ctx.fillStyle = '#ff2d2d';
  ctx.beginPath();
  ctx.moveTo(-9, -14);
  ctx.lineTo(-2, -11);
  ctx.lineTo(-9, -9);
  ctx.moveTo(9, -14);
  ctx.lineTo(2, -11);
  ctx.lineTo(9, -9);
  ctx.fill();
}

/** The difficulty-9 boss: a giant scorpion, claws forward and stinger tail curled over its back. */
function drawOverlord(ctx: CanvasRenderingContext2D): void {
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1a0f26';
  ctx.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    for (const y of [-6, 0, 6, 12]) {
      ctx.beginPath();
      ctx.moveTo(side * 8, y);
      ctx.lineTo(side * 19, y + 2);
      ctx.lineTo(side * 22, y + 8);
      ctx.stroke();
    }
    // Claw arm and pincer
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 7, -12);
    ctx.lineTo(side * 17, -22);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(side * 17, -28, 7, 9, side * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#5b2a86';
    ctx.fill();
    ctx.strokeStyle = '#1a0f26';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 17, -33);
    ctx.lineTo(side * 17, -24);
    ctx.stroke();
  }
  // Tail with a stinger
  ctx.strokeStyle = '#3d1c5c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.bezierCurveTo(-14, 30, 14, 34, 4, 18);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4, 18);
  ctx.lineTo(7, 10);
  ctx.lineTo(1, 13);
  ctx.closePath();
  ctx.fillStyle = '#ff4de2';
  ctx.fill();
  // Segmented body
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#3d1c5c';
  ctx.fill();
  ctx.strokeStyle = '#1a0f26';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  for (const y of [-6, 0, 6]) {
    ctx.beginPath();
    ctx.moveTo(-9, y);
    ctx.lineTo(9, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(-4, -11, 2.2, 0, Math.PI * 2);
  ctx.arc(4, -11, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ff4de2';
  ctx.fill();
}

/** A fast, slender flier with blurred wings. */
const RUNNER_COLORS = [
  { body: '#e8c32b', stripe: '#6b4e00' },
  { body: '#3fb6e8', stripe: '#0b3a52' },
  { body: '#d94cc2', stripe: '#4d0d44' },
];

/** A lean, long-legged sprinter with speed streaks behind it; the colour varies per enemy. */
function drawRunner(ctx: CanvasRenderingContext2D, id: number): void {
  const c = RUNNER_COLORS[id % RUNNER_COLORS.length]!;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  for (const x of [-7, 0, 7]) {
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x, 28 + Math.abs(x));
    ctx.stroke();
  }
  ctx.strokeStyle = c.stripe;
  ctx.lineWidth = 2.5;
  for (const y of [-6, 2, 10]) {
    ctx.beginPath();
    ctx.moveTo(-13, y + 5);
    ctx.lineTo(-5, y);
    ctx.moveTo(13, y + 5);
    ctx.lineTo(5, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.quadraticCurveTo(10, -4, 6, 16);
  ctx.lineTo(-6, 16);
  ctx.quadraticCurveTo(-10, -4, 0, -22);
  ctx.fillStyle = c.body;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(4, 0);
  ctx.moveTo(-4, 7);
  ctx.lineTo(4, 7);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-3, -13, 2, 0, Math.PI * 2);
  ctx.arc(3, -13, 2, 0, Math.PI * 2);
  ctx.fill();
}

const CARRIER_COLORS = [
  { shell: '#5c6b3c', belly: '#9fb36a' },
  { shell: '#6b4a7a', belly: '#b894cc' },
  { shell: '#7a5a3a', belly: '#d2a971' },
];

/** A fat armoured hauler with egg sacs on its back; the colour varies per enemy. */
function drawCarrier(ctx: CanvasRenderingContext2D, id: number): void {
  const c = CARRIER_COLORS[id % CARRIER_COLORS.length]!;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 3;
  for (const y of [-10, 0, 10]) {
    ctx.beginPath();
    ctx.moveTo(-22, y + 4);
    ctx.lineTo(22, y + 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, 4, 19, 24, 0, 0, Math.PI * 2);
  ctx.fillStyle = c.shell;
  ctx.fill();
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = c.belly;
  for (const [x, y] of [[-8, 0], [8, 0], [0, 8], [-8, 14], [8, 14]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, -22, 8, 0, Math.PI * 2);
  ctx.fillStyle = c.shell;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.arc(-3, -24, 2, 0, Math.PI * 2);
  ctx.arc(3, -24, 2, 0, Math.PI * 2);
  ctx.fill();
}

const HATCHLING_COLORS = ['#c6e04a', '#7ad0e0', '#f08aa8'];

/** A tiny larva released by a carrier. */
function drawHatchling(ctx: CanvasRenderingContext2D, id: number): void {
  ctx.fillStyle = HATCHLING_COLORS[id % HATCHLING_COLORS.length]!;
  ctx.strokeStyle = '#2b2116';
  ctx.lineWidth = 1.5;
  for (const y of [8, 1]) {
    ctx.beginPath();
    ctx.arc(0, y, 5 - (y === 8 ? 1 : 0), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, -6, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2b2116';
  ctx.beginPath();
  ctx.arc(-2.2, -7, 1.3, 0, Math.PI * 2);
  ctx.arc(2.2, -7, 1.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawWasp(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = 'rgba(220, 240, 255, 0.55)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 12, -2, 12, 5, s * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, 4, 6, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e0b020';
  ctx.fill();
  ctx.strokeStyle = '#2a2208';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#2a2208';
  for (const y of [0, 7]) ctx.fillRect(-6, y, 12, 3);
  ctx.beginPath();
  ctx.arc(0, -12, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2, 17);
  ctx.lineTo(0, 24);
  ctx.lineTo(2, 17);
  ctx.fill();
}

/** A ghostly, ragged-hemmed spirit. */
function drawWraith(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-14, 18);
  ctx.quadraticCurveTo(-18, -14, 0, -20);
  ctx.quadraticCurveTo(18, -14, 14, 18);
  for (let i = 0; i < 4; i++) ctx.lineTo(14 - (i + 0.5) * 7, i % 2 === 0 ? 10 : 18);
  ctx.closePath();
  ctx.fillStyle = 'rgba(150, 110, 210, 0.85)';
  ctx.fill();
  ctx.strokeStyle = '#3a2468';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#e8ffd0';
  ctx.beginPath();
  ctx.ellipse(-5, -6, 3, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(5, -6, 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** A heavy stone brute. */
function drawGolem(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#7d766a';
  ctx.strokeStyle = '#3d382f';
  ctx.lineWidth = 2.5;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(s * 20 - 7, -8, 14, 22, 5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.roundRect(-16, -14, 32, 32, 7);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-8, -24, 16, 12, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff8a2a';
  ctx.fillRect(-5, -20, 4, 3);
  ctx.fillRect(1, -20, 4, 3);
  ctx.strokeStyle = '#5a5448';
  ctx.beginPath();
  ctx.moveTo(-8, -2);
  ctx.lineTo(0, 6);
  ctx.lineTo(8, 0);
  ctx.stroke();
}

function drawDrone(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(16, 14);
  ctx.lineTo(0, 7);
  ctx.lineTo(-16, 14);
  ctx.closePath();
  ctx.fillStyle = '#5a6270';
  ctx.fill();
  ctx.strokeStyle = '#2b2f36';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ff4d4d';
  ctx.fill();
}

function drawTyped(ctx: CanvasRenderingContext2D, world: World, typed: string, y = world.base.wallRadius + 40): void {
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cursorGap = 3;
  const textWidth = typed ? ctx.measureText(typed).width : 0;
  // Text plus a drawn caret form one group that is centred in the box.
  const groupWidth = textWidth + (typed ? cursorGap : 0) + 2;
  const w = Math.max(120, groupWidth + 24);
  ctx.fillStyle = 'rgba(20, 20, 20, 0.75)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, y - 22, w, 44, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  const left = -groupWidth / 2;
  ctx.textAlign = 'left';
  if (typed) ctx.fillText(typed, left, y);
  ctx.fillRect(left + textWidth + (typed ? cursorGap : 0), y - 15, 2, 30);
}

function drawBase(ctx: CanvasRenderingContext2D, world: World, turretAngle: number, wallLevel: number, damage = 0, laser = 0, artifacts: string[] = []): void {
  const { wallRadius, structures } = world.base;

  // Packed ground inside the walls.
  ctx.beginPath();
  ctx.arc(0, 0, wallRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#b98a4a';
  ctx.fill();

  drawWallRing(ctx, wallRadius, wallLevel);
  drawWallDamage(ctx, wallRadius, wallLevel, damage);
  drawWallArtifacts(ctx, wallRadius, wallLevel, artifacts);

  for (const s of structures) {
    if (s.type === 'particle-turret') drawParticleTurret(ctx, s.offset, turretAngle, laser);
  }
}

const ARTIFACT_PLATE = { common: '#9a9a9a', boss: '#d8b04a', epic: '#8e3fd6' };

/** Equipped artifacts, mounted as small medals on the top of the wall. */
function drawWallArtifacts(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number, ids: string[]): void {
  const defs = ids.slice(0, MAX_ACTIVE_ARTIFACTS).flatMap((id) => ARTIFACTS.find((a) => a.id === id) ?? []);
  if (defs.length === 0) return;
  const radius = wallRadius - 6 + (12 + wallLevel * 2.4) / 2;
  ctx.save();
  ctx.font = '13px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  defs.forEach((def, i) => {
    const angle = -Math.PI / 2 + (i - (defs.length - 1) / 2) * 0.22;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = ARTIFACT_PLATE[def.epic ? 'epic' : def.common ? 'common' : 'boss'];
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2b2116';
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.fillText(def.icon, x, y + 1);
  });
  ctx.restore();
}

/** A flag planted in the base, its pennant showing the player's chosen icon. */
function drawBanner(ctx: CanvasRenderingContext2D, avatar: string | undefined, time: number, x = 50, y = 14, scale = 1.4): void {
  if (!avatar) return;
  const wave = Math.sin(time * 2.2) * 1.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#4a3320';
  ctx.fillRect(-1, -30, 2, 32);
  ctx.beginPath();
  ctx.moveTo(1, -30);
  ctx.quadraticCurveTo(12, -31 + wave, 24, -29);
  ctx.lineTo(24, -11);
  ctx.quadraticCurveTo(12, -12 - wave, 1, -10);
  ctx.closePath();
  ctx.fillStyle = '#f3e6c8';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#4a3320';
  ctx.stroke();
  ctx.font = '15px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(avatar, 12.5, -20 + wave * 0.3);
  ctx.restore();
}

const MAX_BREACHES = 7;
const MAX_CRACKS = 16;

/** Cracks, breaches and rubble that accumulate on the wall as the base loses health (damage 0-1). */
function drawWallDamage(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number, damage: number): void {
  if (damage <= 0) return;
  const thickness = 12 + wallLevel * 2.4;
  const inner = wallRadius - 6;
  const outer = inner + thickness;
  const rand = mulberry32(7);
  const cracks = Math.ceil(damage * MAX_CRACKS);
  const breaches = Math.floor(damage * (MAX_BREACHES + 1));

  ctx.save();
  ctx.lineJoin = 'round';
  // Random numbers are drawn for every slot so existing damage never moves as more is added.
  for (let i = 0; i < MAX_CRACKS; i++) {
    const a = rand() * Math.PI * 2;
    const len = thickness * (0.5 + rand() * 0.6);
    const jitter = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    if (i >= cracks) continue;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (inner + 1), Math.sin(a) * (inner + 1));
    jitter.forEach((j, k) => {
      const r = inner + 1 + (len * (k + 1)) / 3;
      const aa = a + j * 0.08;
      ctx.lineTo(Math.cos(aa) * r, Math.sin(aa) * r);
    });
    ctx.strokeStyle = 'rgba(25, 20, 15, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  for (let i = 0; i < MAX_BREACHES; i++) {
    const a = ((i + rand() * 0.6) / MAX_BREACHES) * Math.PI * 2;
    const half = 0.03 + rand() * 0.035;
    const stones = [rand(), rand(), rand()];
    if (i >= breaches) continue;
    ctx.beginPath();
    ctx.arc(0, 0, outer + 2, a - half, a + half);
    ctx.arc(0, 0, inner - 2, a + half, a - half, true);
    ctx.closePath();
    ctx.fillStyle = '#b98a4a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(25, 20, 15, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    stones.forEach((s, k) => {
      const aa = a + (k - 1) * half * 1.2;
      const r = outer + 3 + s * 8;
      ctx.fillStyle = '#6b6155';
      ctx.fillRect(Math.cos(aa) * r - 3, Math.sin(aa) * r - 3, 3 + s * 4, 3 + s * 3);
    });
  }
  ctx.restore();
}

function drawWallRing(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number): void {
  const wl = wallLevel;
  const thickness = 12 + wl * 2.4;
  const mid = wallRadius + (thickness - 12) / 2;
  const body = wl >= 10 ? '#4a4f57' : wl >= 7 ? '#5d646d' : wl >= 4 ? '#6b6155' : '#5b5348';
  ctx.beginPath();
  ctx.arc(0, 0, mid, 0, Math.PI * 2);
  ctx.lineWidth = thickness;
  ctx.strokeStyle = body;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = wl >= 10 ? '#e0b63a' : '#8a7f70';
  ctx.beginPath();
  ctx.arc(0, 0, mid + thickness / 2 + 1, 0, Math.PI * 2);
  ctx.stroke();
  if (wl >= 1) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, mid, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (wl >= 4) {
    // battlement towers
    const towers = wl >= 7 ? 16 : 8;
    const size = 14 + (wl - 4) * 0.8;
    for (let i = 0; i < towers; i++) {
      const a = (i / towers) * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(a) * mid, Math.sin(a) * mid);
      ctx.rotate(a);
      ctx.fillStyle = wl >= 10 ? '#8c8f94' : wl >= 7 ? '#7a828c' : '#8a7f70';
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeStyle = wl >= 10 ? '#e0b63a' : '#2e2a24';
      ctx.lineWidth = 2;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      if (wl >= 7) {
        // outward spike
        ctx.fillStyle = wl >= 10 ? '#e0b63a' : '#c9ced4';
        ctx.beginPath();
        ctx.moveTo(size / 2, -3);
        ctx.lineTo(size / 2 + 8, 0);
        ctx.lineTo(size / 2, 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

const LASER_COLORS: readonly (readonly [number, number, number])[] = [
  [60, 200, 255],
  [70, 230, 120],
  [170, 235, 60],
  [255, 225, 60],
  [255, 150, 40],
  [255, 70, 60],
  [235, 70, 200],
  [150, 100, 255],
  [70, 110, 255],
  [190, 235, 255],
  [255, 215, 90],
];

/** Every laser level has its own colour; barrels and spikes are added as it grows. */
function laserLook(level: number): { rgb: string; glow: string; core: string; metal: string; barrels: number; spikes: number } {
  const lv = Math.max(0, Math.min(10, Math.round(level)));
  const [r, g, b] = LASER_COLORS[lv]!;
  const mix = (v: number) => Math.round(v + (255 - v) * 0.75);
  return {
    rgb: `${r}, ${g}, ${b}`,
    glow: `rgba(${r}, ${g}, ${b}, 0.6)`,
    core: `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`,
    metal: lv >= 9 ? '#c9b25a' : lv >= 5 ? '#8f9ba8' : '#6c7a89',
    barrels: 1 + Math.floor(lv / 3),
    spikes: lv,
  };
}

function drawParticleTurret(ctx: CanvasRenderingContext2D, at: Point, angle: number, laser = 0): void {
  const look = laserLook(laser);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(angle + Math.PI / 2);

  // Spikes around the rim.
  ctx.fillStyle = look.metal;
  for (let i = 0; i < look.spikes; i++) {
    const a = (i / look.spikes) * Math.PI * 2 + Math.PI / look.spikes;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-4, -26);
    ctx.lineTo(0, -35);
    ctx.lineTo(4, -26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#3a4048';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e2227';
  ctx.stroke();

  // Barrels pointing up, spread evenly.
  const width = 10 - Math.min(3, look.barrels - 1);
  for (let i = 0; i < look.barrels; i++) {
    const x = (i - (look.barrels - 1) / 2) * (width + 3);
    ctx.fillStyle = look.metal;
    ctx.fillRect(x - width / 2, -44 - Math.min(10, laser), width, 40 + Math.min(10, laser));
    ctx.fillStyle = look.core;
    ctx.fillRect(x - 1.5, -46 - Math.min(10, laser), 3, 4);
  }

  // Glowing particle core.
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  glow.addColorStop(0, look.core);
  glow.addColorStop(1, `rgba(${look.rgb}, 0.1)`);
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();

  ctx.restore();
}
