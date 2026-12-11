/** Injected by Vite from package.json and git. */
declare const __APP_VERSION__: string;

declare module 'virtual:level-index' {
  import type { LevelSummary } from './core/types';
  const summaries: LevelSummary[];
  export default summaries;
}
