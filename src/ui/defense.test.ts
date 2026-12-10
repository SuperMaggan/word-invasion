import { describe, expect, it } from 'vitest';
import { laserLook } from './defense';

describe('laserLook', () => {
  it('gives each level from 0 to 20 a distinct beam colour', () => {
    const looks = Array.from({ length: 21 }, (_, level) => laserLook(level));
    expect(new Set(looks.map((look) => look.rgb)).size).toBe(21);
    expect(laserLook(20).spikes).toBe(20);
    expect(laserLook(21)).toEqual(laserLook(20));
  });
});
