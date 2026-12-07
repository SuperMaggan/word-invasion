import { EXPLOSION_SECONDS, isBoss, POPUP_SECONDS, type BattleState, type Enemy } from '../core/battle';
import { buildClue } from '../core/clues';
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
  /** Purchased house level (0-10). */
  houses: number;
  /** Purchased wall level (0-10). */
  wall: number;
  /** Purchased refinery level (0-10). */
  refinery: number;
  /** Clock in seconds, used to stagger the houses' shouting. */
  time: number;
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
function drawRefinery(ctx: CanvasRenderingContext2D, level: number, time: number, cy = 52): void {
  if (level <= 0) return;
  const cx = 0;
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
  }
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

function drawGround(ctx: CanvasRenderingContext2D, world: World): void {
  const half = world.size / 2;
  const sand = ctx.createRadialGradient(0, 0, 0, 0, 0, half * 1.4);
  sand.addColorStop(0, '#e8c987');
  sand.addColorStop(1, '#c99a54');
  ctx.fillStyle = sand;
  ctx.fillRect(-half, -half, world.size, world.size);
  // Dunes may overhang the world edge; keep them inside the field.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-half, -half, world.size, world.size);
  ctx.clip();

  let dunes = duneCache.get(world);
  if (!dunes) {
    dunes = generateDunes(world);
    duneCache.set(world, dunes);
  }
  for (const d of dunes) {
    ctx.save();
    ctx.translate(d.pos.x, d.pos.y);
    ctx.rotate(d.rotation);
    ctx.beginPath();
    ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160, 110, 50, 0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-d.rx * 0.08, -d.ry * 0.2, d.rx * 0.9, d.ry * 0.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 235, 180, 0.25)';
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end world clip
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
  houses: number;
  wall: number;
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
  drawGround(ctx, world);

  ctx.scale(INTRO_ZOOM, INTRO_ZOOM);
  drawBase(ctx, { ...world, base: { ...world.base, structures: [] } }, 0, scene.wall);
  for (let i = 0; i < Math.min(scene.houses, MAX_HOUSES); i++) {
    const { x, y } = housePosition(i);
    drawHouse(ctx, x, y, scene.houses);
  }

  const phase = scene.time % INTRO_SHOT_CYCLE;
  const aim = Math.atan2(INTRO_TARGET.y - INTRO_TURRET.y, INTRO_TARGET.x - INTRO_TURRET.x);
  // Scans back and forth, then settles on the title just before firing.
  const sway = Math.sin(scene.time * 1.3) * 0.35 * Math.max(0, 1 - phase / (INTRO_SHOT_CYCLE - 0.5));
  drawParticleTurret(ctx, INTRO_TURRET, aim + sway);
  if (phase < INTRO_SHOT_SECONDS) {
    const alpha = 1 - phase / INTRO_SHOT_SECONDS;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(INTRO_TURRET.x + Math.cos(aim) * 14, INTRO_TURRET.y + Math.sin(aim) * 14);
    ctx.lineTo(INTRO_TARGET.x, INTRO_TARGET.y);
    ctx.strokeStyle = 'rgba(60, 200, 255, 0.6)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#e8fdff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Monsters pace outside the wall, lunging at it. Drawn at normal scale, not zoomed.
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

/** Draws the world top-down, fitted and centred in the canvas. */
export function renderWorld(canvas: HTMLCanvasElement, world: World, overlay?: Overlay): void {
  const prepared = prepareCanvas(canvas);
  if (!prepared) return;
  const { ctx, width, height } = prepared;

  const scale = Math.min(width, height) / world.size;
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  drawGround(ctx, world);

  const angle = overlay?.battle.turretAngle ?? -Math.PI / 2;
  const battle = overlay?.battle;
  const damage = battle ? 1 - battle.baseHealth / battle.maxHealth : 0;
  drawBase(ctx, world, angle, overlay?.wall ?? 0, Math.max(0, Math.min(1, damage)));

  if (overlay) {
    drawRefinery(ctx, overlay.refinery, overlay.time);
    drawHouses(ctx, overlay);
    drawBeams(ctx, overlay.battle);
    for (const e of overlay.battle.enemies) drawEnemy(ctx, e);
    drawExplosions(ctx, overlay.battle);
    drawTyped(ctx, world, overlay.typed);
    drawGoldPopups(ctx, overlay.battle);
    drawStatus(ctx, world, overlay.battle.baseHealth, overlay.battle.maxHealth, overlay.gold);
  }
}

function drawStatus(ctx: CanvasRenderingContext2D, world: World, health: number, maxHealth: number, gold?: number): void {
  const half = world.size / 2;
  const y = -half + 28;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
  ctx.fillRect(-half, -half, world.size, 56);
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff5a5a';
  const lives = Math.max(0, health);
  ctx.fillText('♥'.repeat(lives) + '♡'.repeat(Math.max(0, maxHealth - lives)), -half + 16, y);

  if (gold !== undefined) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(`● ${gold}`, half - 16, y);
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

function drawGoldPopups(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of battle.popups) {
    const t = 1 - p.ttl / POPUP_SECONDS;
    const y = p.pos.y - 50 - t * 40;
    ctx.globalAlpha = Math.min(1, p.ttl / (POPUP_SECONDS * 0.5));
    const text = `+${p.amount}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#5a3d00';
    ctx.strokeText(text, p.pos.x, y);
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(text, p.pos.x, y);
  }
  ctx.restore();
}

function drawBeams(ctx: CanvasRenderingContext2D, battle: BattleState): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const b of battle.beams) {
    const alpha = Math.min(1, b.ttl / 0.2);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(b.target.x, b.target.y);
    ctx.strokeStyle = 'rgba(60, 200, 255, 0.6)';
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.strokeStyle = '#e8fdff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.target.x, b.target.y, 30 * (1.5 - alpha), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 240, 180, 0.8)';
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, decorate = true): void {
  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);

  ctx.save();
  // Bodies are drawn facing up; rotate so they face the base.
  ctx.rotate(Math.atan2(-e.pos.y, -e.pos.x) + Math.PI / 2);
  if (isBoss(e.type)) ctx.scale(2.8, 2.8);
  if (e.type === 'scarab') drawScarab(ctx);
  else if (e.type === 'overlord') drawOverlord(ctx);
  else if (e.type === 'crawler' || e.type === 'boss') drawCrawler(ctx);
  else if (e.type === 'missile') drawMissile(ctx);
  else drawDrone(ctx);
  ctx.restore();
  if (!decorate) {
    ctx.restore();
    return;
  }
  const boss = isBoss(e.type);
  const labelY = boss ? -105 : -50;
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
  const heartsY = boss ? 66 : 36;
  const hearts = '♥'.repeat(e.lives) + '♡'.repeat(e.maxLives - e.lives);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
  ctx.strokeText(hearts, 0, heartsY);
  ctx.fillStyle = '#ff5a5a';
  ctx.fillText(hearts, 0, heartsY);
  ctx.restore();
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

/** The difficulty-10 boss: a giant scorpion, claws forward and stinger tail curled over its back. */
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

function drawTyped(ctx: CanvasRenderingContext2D, world: World, typed: string): void {
  const y = world.base.wallRadius + 40;
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = typed + '▏';
  const w = Math.max(120, ctx.measureText(text).width + 24);
  ctx.fillStyle = 'rgba(20, 20, 20, 0.75)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, y - 22, w, 44, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 0, y);
}

function drawBase(ctx: CanvasRenderingContext2D, world: World, turretAngle: number, wallLevel: number, damage = 0): void {
  const { wallRadius, structures } = world.base;

  // Packed ground inside the walls.
  ctx.beginPath();
  ctx.arc(0, 0, wallRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#b98a4a';
  ctx.fill();

  drawWallRing(ctx, wallRadius, wallLevel);
  drawWallDamage(ctx, wallRadius, wallLevel, damage);

  for (const s of structures) {
    if (s.type === 'particle-turret') drawParticleTurret(ctx, s.offset, turretAngle);
  }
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

function drawParticleTurret(ctx: CanvasRenderingContext2D, at: Point, angle: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(angle + Math.PI / 2);

  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#3a4048';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e2227';
  ctx.stroke();

  // Barrel pointing up.
  ctx.fillStyle = '#6c7a89';
  ctx.fillRect(-5, -44, 10, 40);

  // Glowing particle core.
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
  glow.addColorStop(0, '#d9fbff');
  glow.addColorStop(1, 'rgba(60, 200, 255, 0.1)');
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();

  ctx.restore();
}
