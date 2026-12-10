import { ARTIFACTS, MAX_ACTIVE_ARTIFACTS } from '../core/upgrades';
import { type Point, type World } from '../core/world';
import { mulberry32 } from './worldRenderer';

export function drawTyped(ctx: CanvasRenderingContext2D, world: World, typed: string, y = world.base.wallRadius + 40): void {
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

export function drawBase(ctx: CanvasRenderingContext2D, world: World, turretAngle: number, wallLevel: number, damage = 0, laser = 0, artifacts: string[] = []): void {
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

export const ARTIFACT_PLATE = { common: '#9a9a9a', boss: '#d8b04a', epic: '#8e3fd6' };

/** Equipped artifacts, mounted as small medals on the top of the wall. */
export function drawWallArtifacts(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number, ids: string[]): void {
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
export function drawBanner(ctx: CanvasRenderingContext2D, avatar: string | undefined, time: number, x = 50, y = 14, scale = 1.4): void {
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

export const MAX_BREACHES = 7;
export const MAX_CRACKS = 16;

/** Cracks, breaches and rubble that accumulate on the wall as the base loses health (damage 0-1). */
export function drawWallDamage(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number, damage: number): void {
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

export function drawWallRing(ctx: CanvasRenderingContext2D, wallRadius: number, wallLevel: number): void {
  const wl = wallLevel;
  const thickness = 12 + wl * 2.4;
  const mid = wallRadius + (thickness - 12) / 2;
  const body = wl >= 18 ? '#55476b' : wl >= 10 ? '#4a4f57' : wl >= 7 ? '#5d646d' : wl >= 4 ? '#6b6155' : '#5b5348';
  ctx.beginPath();
  ctx.arc(0, 0, mid, 0, Math.PI * 2);
  ctx.lineWidth = thickness;
  ctx.strokeStyle = body;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = wl >= 18 ? '#caaaff' : wl >= 10 ? '#e0b63a' : '#8a7f70';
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
      ctx.fillStyle = wl >= 18 ? '#b9a2df' : wl >= 10 ? '#8c8f94' : wl >= 7 ? '#7a828c' : '#8a7f70';
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeStyle = wl >= 18 ? '#caaaff' : wl >= 10 ? '#e0b63a' : '#2e2a24';
      ctx.lineWidth = 2;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      if (wl >= 7) {
        // outward spike
        ctx.fillStyle = wl >= 18 ? '#caaaff' : wl >= 10 ? '#e0b63a' : '#c9ced4';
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

export const LASER_COLORS: readonly (readonly [number, number, number])[] = [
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
  [255, 186, 80],
  [255, 144, 64],
  [255, 104, 48],
  [255, 72, 48],
  [245, 54, 76],
  [230, 48, 115],
  [210, 50, 157],
  [190, 60, 195],
  [165, 75, 225],
  [135, 85, 255],
];

/** Every laser level has its own colour; barrels and spikes are added as it grows. */
export function laserLook(level: number): { rgb: string; glow: string; core: string; metal: string; barrels: number; spikes: number } {
  const lv = Math.max(0, Math.min(20, Math.round(level)));
  const [r, g, b] = LASER_COLORS[lv]!;
  const mix = (v: number) => Math.round(v + (255 - v) * 0.75);
  return {
    rgb: `${r}, ${g}, ${b}`,
    glow: `rgba(${r}, ${g}, ${b}, 0.6)`,
    core: `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`,
    metal: lv >= 18 ? '#c6a9e8' : lv >= 14 ? '#e0c16d' : lv >= 9 ? '#c9b25a' : lv >= 5 ? '#8f9ba8' : '#6c7a89',
    barrels: 1 + Math.floor(lv / 3),
    spikes: lv,
  };
}

export function drawParticleTurret(ctx: CanvasRenderingContext2D, at: Point, angle: number, laser = 0): void {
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
