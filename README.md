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
| `npm run server`    | Start the multiplayer server (ws://localhost:8787) |

## Multiplayer

Run `npm run server` alongside `npm run dev`, then choose **Multiplayer** on the intro screen. Everyone who enters the same room name joins the same match (up to 4); the first to join is the host and picks level and difficulty. The server runs the game; clients only send typed answers. No upgrades are used, so everyone starts equal.

- **Co-op** – all players defend one shared base and type against the same enemies.
- **Versus** – everyone has their own base and enemy mobs. Now and then a word appears at the bottom of an opponent's card; type its translation to launch a missile at that base. The victim destroys the missile by typing the missile's word. Last base standing wins.

The server address can be changed on the connect screen (`PORT` env var changes the server port). GitHub Pages only hosts the client, so the server must be hosted elsewhere.

### Deploying the server to Fly.io

1. Create the Fly app once: `fly apps create word-invasion` (the name is set in `fly.toml`).
2. Add a repository secret `FLY_API_TOKEN` (from `fly tokens create deploy`). Pushes to `main` that touch the server then deploy via `.github/workflows/fly-deploy.yml`.
3. Add a repository variable `SERVER_URL` (`wss://word-invasion.fly.dev`) so the GitHub Pages build defaults to that server.

The server must run as a single machine because rooms live in memory.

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
