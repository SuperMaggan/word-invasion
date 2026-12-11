/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showCompletionSplash } from './completionSplash';

const mockMotion = (reduced: boolean) => Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: reduced }) });

describe('showCompletionSplash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('floats WINNER over the existing screen, then removes itself', async () => {
    mockMotion(false);
    const root = document.createElement('main');
    root.innerHTML = '<p id="battle">battle</p>';
    let resolved = false;
    const transition = showCompletionSplash(root, { points: '+16 victory points' }).then(() => { resolved = true; });

    expect(root.querySelector('#battle')).not.toBeNull();
    expect(root.querySelector('h1')?.textContent).toBe('WINNER');
    expect(root.querySelector('.level-complete-splash--loss')).toBeNull();
    expect(root.querySelector('.level-complete-splash__points')?.textContent).toBe('+16 victory points');
    await vi.advanceTimersByTimeAsync(3799);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await transition;
    expect(resolved).toBe(true);
    expect(root.querySelector('.level-complete-splash')).toBeNull();
    expect(root.querySelector('#battle')).not.toBeNull();
  });

  it('shows YOU LOST for a loss and waits the same time regardless of motion preference', async () => {
    mockMotion(true);
    const root = document.createElement('main');
    const transition = showCompletionSplash(root, { outcome: 'loss' });

    expect(root.querySelector('h1')?.textContent).toBe('YOU LOST');
    expect(root.querySelector('.level-complete-splash--loss')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(3800);
    await expect(transition).resolves.toBeUndefined();
  });
});
