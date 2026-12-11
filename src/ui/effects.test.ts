import { describe, expect, it } from 'vitest';
import { ARTIFACT_POPUP_SECONDS, createBattle } from '../core/battle';
import { drawGoldPopups } from './effects';

describe('drawGoldPopups', () => {
  it('draws artifact icons above the enemy and moves them upward over time', () => {
    const drawn: { text: string; x: number; y: number }[] = [];
    const ctx = {
      save: () => {},
      restore: () => {},
      font: '',
      textAlign: 'center' as CanvasTextAlign,
      textBaseline: 'middle' as CanvasTextBaseline,
      globalAlpha: 1,
      lineWidth: 0,
      lineJoin: 'miter' as CanvasLineJoin,
      strokeStyle: '',
      fillStyle: '',
      strokeText: () => {},
      fillText: (text: string, x: number, y: number) => drawn.push({ text, x, y }),
    };
    const pos = { x: 100, y: 100 };
    const draw = (ttl: number) => drawGoldPopups(ctx, {
      ...createBattle(),
      popups: [{ pos, amount: 0, icon: '🪙', ttl }],
    });

    draw(ARTIFACT_POPUP_SECONDS);
    draw(ARTIFACT_POPUP_SECONDS / 2);

    expect(drawn[0]).toEqual({ text: '🪙', x: 128, y: 52 });
    expect(drawn[1]!.y).toBeLessThan(drawn[0]!.y);
  });
});
