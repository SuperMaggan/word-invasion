import { ANSWER_SECONDS, ARTIFACT_POPUP_SECONDS, BLAST_SECONDS, EXPLOSION_SECONDS, MISSED_ANSWER_SECONDS, POPUP_SECONDS, type Beam, type BattleState, type Pickup } from '../core/battle';
import { isSpell, SPELL_COLORS, SPELL_ICONS } from '../core/buffs';
import { type World } from '../core/world';
import { laserLook } from './defense';
import { drawHarvester } from './harvester';

type PopupCanvas = Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'font' | 'textAlign' | 'textBaseline' | 'globalAlpha' | 'lineWidth' | 'lineJoin' | 'strokeStyle' | 'fillStyle' | 'strokeText' | 'fillText' | 'createRadialGradient' | 'beginPath' | 'arc' | 'fill'>;

export function drawBlasts(ctx: CanvasRenderingContext2D, battle: BattleState): void {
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

export function drawExplosions(ctx: CanvasRenderingContext2D, battle: BattleState): void {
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

export function drawMissedAnswers(ctx: CanvasRenderingContext2D, battle: BattleState): void {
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

const ARTIFACT_GLOW = {
  common: { color: 'rgba(190, 200, 210, 0.55)', radius: 26, font: 30 },
  boss: { color: 'rgba(80, 160, 255, 0.6)', radius: 32, font: 32 },
  epic: { color: 'rgba(190, 90, 255, 0.7)', radius: 40, font: 36 },
  mythic: { color: 'rgba(255, 170, 40, 0.85)', radius: 54, font: 42 },
} as const;

export function drawGoldPopups(ctx: PopupCanvas, battle: BattleState): void {
  ctx.save();
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of battle.popups) {
    if (p.icon) {
      const t = 1 - p.ttl / ARTIFACT_POPUP_SECONDS;
      const x = p.pos.x + 28;
      const y = p.pos.y - 48 - t * 58;
      ctx.globalAlpha = Math.min(1, p.ttl / (ARTIFACT_POPUP_SECONDS * 0.25));
      const glow = p.tier ? ARTIFACT_GLOW[p.tier] : undefined;
      if (glow) {
        // The bigger the rarity, the larger and more insistent the halo.
        const pulse = 1 + 0.12 * Math.sin(t * 24);
        const radius = glow.radius * pulse;
        const halo = ctx.createRadialGradient(x, y, 2, x, y, radius);
        halo.addColorStop(0, glow.color);
        halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
      }
      ctx.font = `${glow?.font ?? 30}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#4b3100';
      ctx.strokeText(p.icon, x, y);
      ctx.fillText(p.icon, x, y);
      continue;
    }
    if (p.answer !== undefined) {
      const at = 1 - p.ttl / ANSWER_SECONDS;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.globalAlpha = Math.min(1, p.ttl / (ANSWER_SECONDS * 0.4));
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(10, 50, 20, 0.9)';
      ctx.fillStyle = '#b8ff9a';
      ctx.strokeText(p.answer, p.pos.x, p.pos.y - 34 - at * 18);
      ctx.fillText(p.answer, p.pos.x, p.pos.y - 34 - at * 18);
      continue;
    }
    const t = 1 - p.ttl / POPUP_SECONDS;
    if (p.damage !== undefined) {
      ctx.font = p.crit ? 'bold 38px system-ui, sans-serif' : 'bold 28px system-ui, sans-serif';
      const text = `-${p.damage}`;
      const x = p.pos.x + 34;
      const dy = p.pos.y - 20 - t * 36;
      ctx.globalAlpha = Math.min(1, p.ttl / (POPUP_SECONDS * 0.5));
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#3a0a0a';
      ctx.fillStyle = p.crit ? '#ff1a1a' : '#ffffff';
      ctx.strokeText(text, x, dy);
      ctx.fillText(text, x, dy);
      continue;
    }
    const y = p.pos.y - 50 - t * 40;
    ctx.globalAlpha = Math.min(1, p.ttl / (POPUP_SECONDS * 0.5));
    ctx.font = 'bold 17px system-ui, sans-serif';
    const text = p.label ?? `+${p.amount}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.label ? '#3a1010' : '#5a3d00';
    ctx.strokeText(text, p.pos.x, y);
    ctx.fillStyle = p.label ? '#ff8a8a' : '#ffd34d';
    ctx.fillText(text, p.pos.x, y);
    if (p.exp) {
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.strokeStyle = '#0d2a5a';
      ctx.fillStyle = '#7fc4ff';
      ctx.strokeText(`+${p.exp} xp`, p.pos.x, y + 17);
      ctx.fillText(`+${p.exp} xp`, p.pos.x, y + 17);
    }
  }
  ctx.restore();
}

export function drawBeams(ctx: CanvasRenderingContext2D, battle: BattleState, laserOf: number | ((b: Beam) => number) = 0): void {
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

export function drawFreeze(ctx: CanvasRenderingContext2D, world: World, seconds: number, viewHalfW = 0, viewHalfH = 0): void {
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

const CLASS_PICKUPS: Record<string, [string, string] | undefined> = { whirlwind: ['🌀', '#c4412c'], rampage: ['🔥', '#d9722b'], fireball: ['☄', '#e8602c'], nova: ['❄', '#6cc4ff'], missiles: ['✨', '#b66cff'], meteor: ['🌠', '#8a5a2b'], fortify: ['🛡', '#3b79d8'], bash: ['💫', '#e0b83a'], quake: ['🌋', '#8a5a2b'], bloodbath: ['🩸', '#a8142a'], rewind: ['⏪', '#2f8fa8'], haste: ['💨', '#d9922b'], stasis: ['🧊', '#5fb4e6'], harvester: ['', '#c9822e'] };

/** A clock flying past or a shield on the field; its word must be typed to use it. */
export function drawPickup(ctx: CanvasRenderingContext2D, p: Pickup): void {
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
  } else if (p.kind in CLASS_PICKUPS) {
    ctx.fillStyle = CLASS_PICKUPS[p.kind]![1];
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    if (p.kind === 'harvester') {
      ctx.scale(0.8, 0.8);
      drawHarvester(ctx, { slot: 0, status: 'returning', pos: { x: 0, y: 0 }, spice: 6, capacity: 10, lives: 1, maxLives: 1, speed: 0, value: 1, heal: 0 }, [], 0);
    } else {
      ctx.fillText(CLASS_PICKUPS[p.kind]![0], 0, 2);
    }
  } else if (isSpell(p.kind)) {
    ctx.fillStyle = SPELL_COLORS[p.kind];
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(SPELL_ICONS[p.kind], 0, 2);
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
  const label = p.kind === 'clock' || p.kind === 'shield' || p.kind === 'harvester' ? p.word.prompt : !isSpell(p.kind) ? `${CLASS_PICKUPS[p.kind]![0]} ${p.word.prompt}` : `${SPELL_ICONS[p.kind]} ${p.word.prompt}`;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = p.kind === 'clock' ? 'rgba(20, 50, 90, 0.9)' : p.kind === 'shield' ? 'rgba(20, 40, 100, 0.9)' : p.kind in CLASS_PICKUPS ? 'rgba(40, 40, 70, 0.92)' : 'rgba(20, 60, 30, 0.92)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -64, w, 26, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText(label, 0, -51);
  ctx.restore();
}
