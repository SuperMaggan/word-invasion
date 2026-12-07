import { EXPLOSION_SECONDS, POPUP_SECONDS, type BattleState, type Enemy } from '../core/battle';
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
  gold: number;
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

function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(x - 11, y - 9, 22, 18);
  ctx.fillStyle = '#b5532f';
  ctx.beginPath();
  ctx.moveTo(x - 14, y - 9);
  ctx.lineTo(x, y - 20);
  ctx.lineTo(x + 14, y - 9);
  ctx.closePath();
  ctx.fill();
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
    const count = Math.max(1, Math.min(3, Math.ceil(level / 4)));
    const xs = count === 1 ? [0] : count === 2 ? [-13, 13] : [-18, 0, 18];
    xs.forEach((x, i) => drawHouse(ctx, x, 6 + (count === 3 && i === 1 ? -4 : 0)));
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
    drawHouse(ctx, x, y);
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

/** Draws the world top-down, fitted and centred in the canvas. */
export function renderWorld(canvas: HTMLCanvasElement, world: World, overlay?: Overlay): void {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const scale = Math.min(width, height) / world.size;
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);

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

  const angle = overlay?.battle.turretAngle ?? -Math.PI / 2;
  drawBase(ctx, world, angle, overlay?.wall ?? 0);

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

function drawStatus(ctx: CanvasRenderingContext2D, world: World, health: number, maxHealth: number, gold: number): void {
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

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(`● ${gold}`, half - 16, y);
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

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);

  ctx.save();
  // Bodies are drawn facing up; rotate so they face the base.
  ctx.rotate(Math.atan2(-e.pos.y, -e.pos.x) + Math.PI / 2);
  if (e.type === 'boss') ctx.scale(2.8, 2.8);
  if (e.type === 'scarab') drawScarab(ctx);
  else if (e.type === 'crawler' || e.type === 'boss') drawCrawler(ctx);
  else drawDrone(ctx);
  ctx.restore();

  const boss = e.type === 'boss';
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

function drawBase(ctx: CanvasRenderingContext2D, world: World, turretAngle: number, wallLevel: number): void {
  const { wallRadius, structures } = world.base;

  // Packed ground inside the walls.
  ctx.beginPath();
  ctx.arc(0, 0, wallRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#b98a4a';
  ctx.fill();

  drawWallRing(ctx, wallRadius, wallLevel);

  for (const s of structures) {
    if (s.type === 'particle-turret') drawParticleTurret(ctx, s.offset, turretAngle);
  }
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
