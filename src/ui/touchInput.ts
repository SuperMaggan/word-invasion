/** True on phones and tablets, where there is no physical keyboard to type the answers on. */
export function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}

export interface TouchInput {
  /** Empties the field, e.g. after an answer was sent. */
  clear(): void;
}

interface TouchInputHandlers {
  onText(text: string): void;
  onSubmit(): void;
  onPause?: () => void;
  /** Glyph for the corner button; defaults to a pause symbol. */
  pauseIcon?: string;
}

/**
 * Adds a text field (which brings up the on-screen keyboard) and an optional pause button to a game screen.
 * Does nothing and returns null on devices with a keyboard, so desktop play is untouched.
 */
export function attachTouchInput(host: HTMLElement, handlers: TouchInputHandlers): TouchInput | null {
  if (!isTouchDevice()) return null;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'touch-input';
  input.placeholder = 'Type here, then Enter';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.enterKeyHint = 'send';
  input.setAttribute('autocorrect', 'off');
  input.addEventListener('input', () => handlers.onText(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    handlers.onSubmit();
    input.value = '';
    handlers.onText('');
  });
  host.append(input);
  // Tapping anywhere in the game brings the keyboard back if it was dismissed.
  host.addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest('button')) input.focus({ preventScroll: true });
  });
  if (handlers.onPause) {
    const pause = document.createElement('button');
    pause.type = 'button';
    pause.className = 'touch-pause';
    pause.setAttribute('aria-label', handlers.pauseIcon ? 'Leave' : 'Pause');
    pause.textContent = handlers.pauseIcon ?? '⏸';
    pause.addEventListener('click', handlers.onPause);
    host.append(pause);
  }
  input.focus({ preventScroll: true });
  // The on-screen keyboard shrinks the visual viewport; fit the game into what is left so nothing scrolls out of view.
  const viewport = window.visualViewport;
  if (viewport) {
    const fit = () => {
      if (!host.isConnected) {
        viewport.removeEventListener('resize', fit);
        document.documentElement.style.removeProperty('--vvh');
        return;
      }
      document.documentElement.style.setProperty('--vvh', `${viewport.height}px`);
      window.scrollTo(0, 0);
    };
    viewport.addEventListener('resize', fit);
    fit();
  }
  return {
    clear() {
      input.value = '';
    },
  };
}
