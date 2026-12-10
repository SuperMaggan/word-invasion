import { buildClue } from '../core/clues';
import { housePosition, MAX_HOUSES } from '../core/world';
import { Overlay } from './worldRenderer';

export function drawGear(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, color: string): void {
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
export function drawRefinery(ctx: CanvasRenderingContext2D, level: number, time: number, cy = 52, cx = 0): void {
  if (level <= 0) return;
  const gold = level >= 10;
  const metal = level >= 18 ? '#f5dc8c' : gold ? '#e0b63a' : level >= 7 ? '#9aa3ab' : '#7a6a58';
  const dark = level >= 18 ? '#795d1c' : gold ? '#a47c12' : '#4a4038';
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
    for (let i = 0; i < 3 + Math.floor(Math.max(0, level - 10) / 2); i++) {
      const a = time * 3 + i * 2.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 24, Math.sin(a) * 18, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (level > 10) {
    ctx.fillStyle = '#fff3bf';
    for (let i = 0; i < level - 10; i++) {
      ctx.beginPath();
      ctx.arc(-16 + i * 3.5, -11, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number, level = 3): void {
  const lv = Math.max(1, Math.min(20, Math.round(level)));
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

  if (lv > 10) {
    const accents = lv - 10;
    for (let i = 0; i < accents; i++) {
      rect(i % 2 === 0 ? '#f2d98a' : '#8dd8e8', -17 + (i % 5) * 8, 3 + Math.floor(i / 5) * 4, 3, 2);
    }
  }
}

/** A launcher rack of missiles pointing up; it holds more missiles as the level grows. */
export function drawMissileDeck(ctx: CanvasRenderingContext2D, level: number): void {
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
export function drawBank(ctx: CanvasRenderingContext2D, level: number): void {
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
  for (let i = 0; i < Math.max(0, level - 10); i++) {
    ctx.beginPath();
    ctx.ellipse(-20 + (i % 5) * 10, i < 5 ? 8 : 12, 2.5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/** A workshop whose chimneys, ingot stack and gold trim grow with the level. */
export function drawFactory(ctx: CanvasRenderingContext2D, level: number, time: number, cx = -56, cy = 22): void {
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
  if (level > 10) {
    ctx.fillStyle = '#fff3bf';
    for (let i = 0; i < level - 10; i++) ctx.fillRect(-16 + i * 3.5, 5, 2, 2);
  }
  ctx.restore();
}

export const YELL_CYCLE = 12;
export const YELL_SECONDS = 2.2;

export function drawHouses(ctx: CanvasRenderingContext2D, overlay: Overlay): void {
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
