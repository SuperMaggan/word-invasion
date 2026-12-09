import { SPELL_COLORS, SPELL_ICONS, type PlayerBuffs, type Spell } from '../core/buffs';
import type { World } from '../core/world';

const BURST_SECONDS = 1.5;
const PARTICLES = 7;
/** A gap this long between two looks at a base means a new game, not a cast. */
const STALE_SECONDS = 1;

interface Seen {
  time: number;
  health: number;
  buffs: Required<Pick<PlayerBuffs, 'empowerTtl' | 'bulkTtl' | 'shieldTtl' | 'immuneTtl'>>;
}
interface Burst {
  spell: Spell;
  born: number;
}

const seen = new Map<string, Seen>();
const bursts = new Map<string, Burst[]>();

const ttlsOf = (b: PlayerBuffs | undefined): Seen['buffs'] => ({ empowerTtl: b?.empowerTtl ?? 0, bulkTtl: b?.bulkTtl ?? 0, shieldTtl: b?.shieldTtl ?? 0, immuneTtl: b?.immuneTtl ?? 0 });

/** Spells that were cast on the base since it was last looked at: health only rises by a heal and a buff's timer only rises by a cast. */
function detectCasts(key: string, health: number, buffs: PlayerBuffs | undefined, time: number): Spell[] {
  const prev = seen.get(key);
  const now = ttlsOf(buffs);
  seen.set(key, { time, health, buffs: now });
  if (!prev || time - prev.time > STALE_SECONDS) return [];
  const cast: Spell[] = [];
  if (health > prev.health) cast.push('heal');
  if (now.empowerTtl > prev.buffs.empowerTtl) cast.push('empower');
  if (now.bulkTtl > prev.buffs.bulkTtl) cast.push('bulk');
  if (now.shieldTtl > prev.buffs.shieldTtl) cast.push('barrier');
  if (now.immuneTtl > prev.buffs.immuneTtl) cast.push('divine');
  return cast;
}

function drawAura(ctx: CanvasRenderingContext2D, radius: number, buffs: PlayerBuffs | undefined, time: number): void {
  if (!buffs) return;
  const pulse = 0.5 + 0.5 * Math.sin(time * 4);
  ctx.save();
  if (buffs.bulkTtl > 0) {
    ctx.strokeStyle = SPELL_COLORS.bulk;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (buffs.empowerTtl > 0) {
    ctx.strokeStyle = SPELL_COLORS.empower;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.6 + 0.3 * pulse;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (buffs.shieldTtl > 0 && buffs.shield > 0) {
    ctx.globalAlpha = 0.18 + 0.1 * pulse;
    ctx.fillStyle = SPELL_COLORS.barrier;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = '#a9c8ff';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (buffs.immuneTtl > 0) {
    const glow = ctx.createRadialGradient(0, 0, radius * 0.6, 0, 0, radius + 40);
    glow.addColorStop(0, 'rgba(255, 236, 140, 0)');
    glow.addColorStop(0.7, `rgba(255, 224, 100, ${0.35 + 0.25 * pulse})`);
    glow.addColorStop(1, 'rgba(255, 224, 100, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 40, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBurst(ctx: CanvasRenderingContext2D, radius: number, burst: Burst, time: number): void {
  const t = (time - burst.born) / BURST_SECONDS;
  const color = SPELL_COLORS[burst.spell];
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - t);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, radius * (0.6 + t * 0.9), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  for (let i = 0; i < PARTICLES; i++) {
    const x = (i - (PARTICLES - 1) / 2) * (radius / 3.2);
    const delay = (i % 3) * 0.08;
    const rise = Math.max(0, t - delay);
    const y = -radius * 0.3 - rise * radius * 1.1 + Math.sin(i * 2.3) * 8;
    ctx.strokeText(SPELL_ICONS[burst.spell], x, y);
    ctx.fillText(SPELL_ICONS[burst.spell], x, y);
  }
  ctx.restore();
}

/** Draws the lasting auras of a base's buffs and a burst of icons over it for each spell just cast on it. The canvas origin must be the base's centre. */
export function drawSpellFx(ctx: CanvasRenderingContext2D, world: World, key: string, health: number, buffs: PlayerBuffs | undefined, time: number): void {
  const radius = world.base.wallRadius;
  const fresh = detectCasts(key, health, buffs, time).map((spell) => ({ spell, born: time }));
  const live = [...(bursts.get(key) ?? []), ...fresh].filter((b) => time - b.born < BURST_SECONDS && time >= b.born);
  bursts.set(key, live);
  drawAura(ctx, radius, buffs, time);
  for (const burst of live) drawBurst(ctx, radius, burst, time);
}
