import { CLOUD_SIZE, CLOUD_WORD_HEIGHT, cloudPresence, cloudSlot, cloudWordWidth, isBoss, isShielded, type Enemy } from '../core/battle';
import { type Point } from '../core/world';

export function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, decorate = true, targetName?: string, aim: Point = { x: 0, y: 0 }, labelScale = 1): void {
  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);
  if (e.stasis && e.stasis > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 220, 255, 0.95)';
    ctx.fillStyle = 'rgba(150, 220, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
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

export function drawWordcloud(ctx: CanvasRenderingContext2D, e: Enemy, words: boolean): void {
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

export function drawMissile(ctx: CanvasRenderingContext2D): void {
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

export function drawScarab(ctx: CanvasRenderingContext2D): void {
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

export function drawCrawler(ctx: CanvasRenderingContext2D): void {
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
export function drawRaid(ctx: CanvasRenderingContext2D): void {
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
export function drawOverlord(ctx: CanvasRenderingContext2D): void {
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
export const RUNNER_COLORS = [
  { body: '#e8c32b', stripe: '#6b4e00' },
  { body: '#3fb6e8', stripe: '#0b3a52' },
  { body: '#d94cc2', stripe: '#4d0d44' },
];

/** A lean, long-legged sprinter with speed streaks behind it; the colour varies per enemy. */
export function drawRunner(ctx: CanvasRenderingContext2D, id: number): void {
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

export const CARRIER_COLORS = [
  { shell: '#5c6b3c', belly: '#9fb36a' },
  { shell: '#6b4a7a', belly: '#b894cc' },
  { shell: '#7a5a3a', belly: '#d2a971' },
];

/** A fat armoured hauler with egg sacs on its back; the colour varies per enemy. */
export function drawCarrier(ctx: CanvasRenderingContext2D, id: number): void {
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

export const HATCHLING_COLORS = ['#c6e04a', '#7ad0e0', '#f08aa8'];

/** A tiny larva released by a carrier. */
export function drawHatchling(ctx: CanvasRenderingContext2D, id: number): void {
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

export function drawWasp(ctx: CanvasRenderingContext2D): void {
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
export function drawWraith(ctx: CanvasRenderingContext2D): void {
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
export function drawGolem(ctx: CanvasRenderingContext2D): void {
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

export function drawDrone(ctx: CanvasRenderingContext2D): void {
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
