import { fieldRadius, type Harvester, type SpiceField } from '../core/harvester';
import { WORM_BURST_SECONDS, WORM_WARNING_SECONDS, type Worm } from '../core/worm';

/** The Dune worm: sand that bubbles and cracks under its prey, then a ringed maw with a dark Y-shaped mouth bursts out. */
export function drawWorm(ctx: CanvasRenderingContext2D, worm: Worm, time: number): void {
  ctx.save();
  ctx.translate(worm.pos.x, worm.pos.y);
  if (worm.burst === undefined) {
    const urgency = 1 - worm.ttl / WORM_WARNING_SECONDS;
    const r = 26 + urgency * 14;
    ctx.fillStyle = `rgba(90, 52, 24, ${0.35 + urgency * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(0, 2, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 32, 12, 0.8)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.4);
      ctx.lineTo(Math.cos(a + 0.15) * r * 1.05, Math.sin(a + 0.15) * r * 0.85);
      ctx.stroke();
    }
    // Bubbles rise and burst faster the closer the strike is.
    const speed = 2 + urgency * 5;
    for (let i = 0; i < 9; i++) {
      const phase = (time * speed * 0.35 + i * 0.37) % 1;
      const a = i * 2.4;
      const d = r * (0.25 + 0.6 * ((i * 0.618) % 1));
      const size = 1.5 + phase * 4.5;
      ctx.fillStyle = `rgba(176, 120, 64, ${1 - phase})`;
      ctx.strokeStyle = `rgba(60, 32, 12, ${1 - phase})`;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.8 - phase * 4, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    const t = 1 - worm.burst / WORM_BURST_SECONDS;
    const grow = Math.min(1, t * 4);
    const r = 12 + grow * 18;
    // Sand thrown up.
    ctx.fillStyle = 'rgba(196, 140, 80, 0.8)';
    for (let i = 0; i < 12; i++) {
      const a = i * 0.9;
      const d = r + 6 + t * 34 * (0.5 + ((i * 0.37) % 1));
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d - Math.sin(t * Math.PI) * 10, 3 * (1 - t) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rough outer ring of the maw.
    const ring = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r);
    ring.addColorStop(0, '#2a2420');
    ring.addColorStop(0.55, '#8c8678');
    ring.addColorStop(1, '#e8e2d2');
    ctx.fillStyle = ring;
    ctx.strokeStyle = '#3a342c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = r * (i % 2 === 0 ? 1 : 0.88);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Dark Y-shaped mouth.
    ctx.fillStyle = '#0d0b0a';
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 + 0.5;
      const tip = r * 0.72;
      const wing = r * 0.2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.5) * wing, Math.sin(a - 0.5) * wing);
      ctx.lineTo(Math.cos(a) * tip, Math.sin(a) * tip);
      ctx.lineTo(Math.cos(a + 0.5) * wing, Math.sin(a + 0.5) * wing);
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

/** The word to type to drive the worm off, with the seconds left. */
export function drawWormWarning(ctx: CanvasRenderingContext2D, worm: Worm): void {
  if (worm.burst !== undefined) return;
  ctx.save();
  ctx.translate(worm.pos.x, worm.pos.y);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = `🪱 ${worm.word.prompt} ${Math.ceil(worm.ttl)}`;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = worm.ttl < 2 ? 'rgba(120, 20, 20, 0.95)' : 'rgba(70, 38, 14, 0.95)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -64, w, 26, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, 0, -51);
  ctx.restore();
}

/** An orange patch of spice on the sand, with darker ripples that drift slowly. Its size follows the spice left in it. */
export function drawSpiceField(ctx: CanvasRenderingContext2D, field: SpiceField, time: number): void {
  const { x, y } = field.pos;
  ctx.save();
  ctx.translate(x, y);
  const r = fieldRadius(field.units);
  const glow = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
  glow.addColorStop(0, 'rgba(214, 120, 40, 0.85)');
  glow.addColorStop(0.7, 'rgba(196, 98, 32, 0.6)');
  glow.addColorStop(1, 'rgba(196, 98, 32, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 52, 16, 0.55)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const wobble = Math.sin(time * 0.6 + i * 2) * 3;
    ctx.beginPath();
    ctx.ellipse(wobble, (i - 1) * 12, r * (0.7 - i * 0.12), r * 0.12, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A Dune 2 style harvester: a chunky blue rounded hull on dark tracks, a spice hopper at the back and a dark intake at the front. */
export function drawHarvester(ctx: CanvasRenderingContext2D, harvester: Harvester, fields: readonly SpiceField[], time: number): void {
  const field = fields.find((f) => f.id === harvester.fieldId)?.pos ?? { x: 0, y: 0 };
  const heading = harvester.status === 'outbound' || harvester.status === 'harvesting'
    ? Math.atan2(field.y - harvester.pos.y, field.x - harvester.pos.x)
    : Math.atan2(-harvester.pos.y, -harvester.pos.x);
  ctx.save();
  ctx.translate(harvester.pos.x, harvester.pos.y);
  ctx.rotate(heading);
  // Soft ground shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 21, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  // Dark tracks under the hull.
  ctx.fillStyle = '#1d2a4a';
  ctx.beginPath();
  ctx.roundRect(-18, -15, 36, 30, 7);
  ctx.fill();
  // Chunky rounded blue hull.
  const hull = ctx.createLinearGradient(0, -13, 0, 13);
  hull.addColorStop(0, '#6f8cff');
  hull.addColorStop(0.45, '#3a56c8');
  hull.addColorStop(1, '#22348a');
  ctx.fillStyle = hull;
  ctx.strokeStyle = '#141f55';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-17, -12, 34, 24, 9);
  ctx.fill();
  ctx.stroke();
  // Rear spice hopper: a raised dome that shows how full it is.
  const fill = harvester.capacity > 0 ? harvester.spice / harvester.capacity : 0;
  ctx.fillStyle = '#18246a';
  ctx.beginPath();
  ctx.roundRect(-15, -8, 17, 16, 6);
  ctx.fill();
  if (fill > 0) {
    ctx.fillStyle = '#e0872e';
    ctx.beginPath();
    ctx.roundRect(-13, 6 - 12 * fill, 13, 12 * fill, 4);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(160, 190, 255, 0.55)';
  ctx.lineWidth = 1;
  for (const y of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(-14, y);
    ctx.lineTo(1, y);
    ctx.stroke();
  }
  // Front: dark intake slot between two scoops.
  ctx.fillStyle = '#0a1030';
  ctx.beginPath();
  ctx.roundRect(8, -8, 9, 16, 3);
  ctx.fill();
  ctx.fillStyle = '#4766e0';
  ctx.fillRect(9, -9, 6, 2);
  ctx.fillRect(9, 7, 6, 2);
  // Highlight along the top edge.
  ctx.strokeStyle = 'rgba(200, 215, 255, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-10, -11);
  ctx.lineTo(8, -11);
  ctx.stroke();
  if (harvester.turret) {
    ctx.fillStyle = '#10163a';
    ctx.strokeStyle = '#8fa6ff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-1, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8fa6ff';
    ctx.fillRect(-1, -1.5, 13, 3);
  }
  if (harvester.status === 'harvesting') {
    ctx.fillStyle = 'rgba(224, 135, 46, 0.7)';
    for (let i = 0; i < 4; i++) {
      const a = time * 4 + i * 1.7;
      ctx.beginPath();
      ctx.arc(20 + Math.cos(a) * 4, Math.sin(a * 1.3) * 7, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  if (harvester.maxLives > 1) {
    ctx.fillStyle = '#ff5a5a';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${harvester.lives}♥`, harvester.pos.x, harvester.pos.y - 22);
  }
}
