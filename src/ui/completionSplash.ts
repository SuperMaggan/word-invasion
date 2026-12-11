/** Slide-in time (1.8 s) plus the 2 seconds the word rests in the middle. */
const SPLASH_DURATION_MS = 3800;

interface CompletionSplashOptions {
  outcome?: 'win' | 'loss';
  points?: string;
}

/** Floats "WINNER" or "YOU LOST" over the current screen, then resolves so the caller can show the next one. */
export function showCompletionSplash(root: HTMLElement, options: CompletionSplashOptions = {}): Promise<void> {
  const { outcome = 'win', points } = options;
  const overlay = document.createElement('div');
  overlay.className = `level-complete-splash${outcome === 'loss' ? ' level-complete-splash--loss' : ''}`;
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.innerHTML = '<h1 class="level-complete-splash__title"></h1><p class="level-complete-splash__points" hidden></p>';
  overlay.querySelector('h1')!.textContent = outcome === 'loss' ? 'YOU LOST' : 'WINNER';
  const pointsElement = overlay.querySelector<HTMLElement>('.level-complete-splash__points')!;
  if (points) {
    pointsElement.hidden = false;
    pointsElement.textContent = points;
  }
  root.append(overlay);
  return new Promise((resolve) => window.setTimeout(() => {
    overlay.remove();
    resolve();
  }, SPLASH_DURATION_MS));
}
