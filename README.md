# Word Invasion

A browser game for training vocabulary in different languages. You defend a desert base against enemies labelled with words by typing their translations. Kills earn gold, which you spend on base upgrades.

## Getting started

Requires Node.js.

```
npm install
npm run dev
```

Open http://localhost:5173/. The game cannot be run by opening `index.html` directly (`file://`).

| Command             | Purpose                      |
| ------------------- | ---------------------------- |
| `npm run dev`       | Start the dev server         |
| `npm run build`     | Typecheck and build          |
| `npm run preview`   | Preview the production build |
| `npm run typecheck` | Typecheck only               |
| `npm test`          | Run unit tests (Vitest)      |

## Gameplay

- Pick a world and week, then a difficulty (1–10). Clearing a difficulty unlocks the next. Higher difficulties send more enemies (+50% of the word count per step), so words come back repeatedly.
- Type the translation of an enemy's word and press Enter to hit it.
- Enemies differ in speed, lives (hearts below them) and damage. Difficulties 5 and 10 end with a boss once all other enemies are slain.
- Press Esc to pause. From the pause menu you can resume or abandon the base.

### Upgrades (10 levels each)

- **Houses** – inhabitants yell clues (partial answers) every 12 seconds.
- **Refinery** – +1 gold per kill.
- **Wall** – reduces damage taken by 1 per level (minimum 1).
- **Lives** – +1 base life per level.

## Project structure

- `src/core/` – game rules (battle, upgrades, difficulty, clues) and tests
- `src/ui/` – canvas rendering
- `src/storage/` – player profile persistence behind an async repository (localStorage now, so a server can replace it for multiplayer)
- `src/levels/` – level provider and data
- `src/main.ts` – screens and the game loop

## Adding levels

Levels are JSON files in `src/levels/data/` (for example `english-week-50.json`), registered in `worlds.json`. Each level is a set of words with accepted answers.

## Roadmap

Multiplayer (versus the computer and a friend) with a synchronising server.
