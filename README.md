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

Run `npm run server` alongside `npm run dev`, then choose **Multiplayer** on the intro screen. Connect, then host a room or join one from the live room list (up to 4 players per room); the host and picks level and difficulty. The server runs the game; clients only send typed answers. Your upgrades and class apply in multiplayer too; the server clamps loadout levels to their game-defined limits. In co-op every player has their own health bar and each enemy aims at one player; the match is lost when everyone has fallen. Gold earned is added to your profile when the match ends (plus bank interest on a win).

- **Co-op** – all players' bases are on one zoomed-out field and everyone types against the same enemies; each enemy walks to the base it targets.
- **Versus** – everyone has their own base and enemy mobs. Now and then a word appears underneath an opponent's base; type its translation to launch a missile at that base. The victim destroys the missile by typing the missile's word. Last base standing wins.

The server address can be changed on the connect screen (`PORT` env var changes the server port). GitHub Pages only hosts the client, so the server must be hosted elsewhere.

### Deploying the server to Fly.io

1. Create the Fly app once: `fly apps create word-invasion` (the name is set in `fly.toml`).
2. Add a repository secret `FLY_API_TOKEN` (from `fly tokens create deploy`). Pushes to `main` that touch the server then deploy via `.github/workflows/fly-deploy.yml`.
3. Add a repository variable `SERVER_URL` (`wss://word-invasion.fly.dev`) so the GitHub Pages build defaults to that server.

The server must run as a single machine because rooms live in memory.

## Gameplay

- Pick a world and week, then a difficulty (1–20). Clearing a difficulty unlocks the next. Higher difficulties send more enemies (+50% of the word count per step), so words come back repeatedly.
- Type the translation of an enemy's word and press Enter to hit it.
- Enemies differ in speed, lives (hearts below them) and damage. Difficulties 5 and 10 end with a boss once all other enemies are slain.
- Press Esc to pause. From the pause menu you can resume or abandon the base.

### Base upgrades (20 levels each, houses 10)

Levels 1–10 keep their existing prices; levels 11–20 use a steeper 2× cost increase per level.

- **Houses** – inhabitants yell clues (partial answers) every 12 seconds.
- **Refinery** – +0.75 gold per kill per level.
- **Wall** – reduces damage taken by 1 per level (minimum 1).
- **Lives** – +1 base life per level.
- **Factory** – each level gives 1 gold every 5 seconds while you defend.
- **Laser beam** – +1 damage per level; each level gives the laser and turret a new look.
- **Bank** – after a won round you earn interest on all your gold: 5% at level 1, +5% per level.
### Harvester tab

A Dune 2 style harvester drives from the base to a spice field, fills up (10 spice, 1 gold each, 1 life, slow) and returns to unload its gold. Enemies closer to a harvester than to your base go for it. If one is destroyed, a "harvester" word appears now and then; type it to send a new one. Single-player only. Upgrades:

- **Harvesters** (3 levels, from 1500) – one harvester per level.
- **Spice price** (10 levels, from 200) – +1 gold per spice.
- **Harvester armour** (10 levels, from 150) – +1 life.
- **Spice hopper** (10 levels, from 200) – +2 spice capacity.
- **Repair crew** (10 levels, from 100) – heals 1 life per 5 spice brought back, per level.
- **Turret** (10 levels, from 300) – mounts a gun on every harvester; +1 damage per level. Kills pay half the usual gold and exp.
- **Turret speed** (10 levels, from 250) – faster shots (5 s down to 0.5 s).
- **Turret range** (10 levels, from 200) – +15 range per level (from 100).

Spice fields hold 15 units plus 5 per difficulty level (varied by up to 40%) and a new field appears every 40 s: a field shrinks as it is harvested and disappears when empty. The number of fields is random and grows with difficulty. A harvester with no field left waits at the base.

**Dune worm:** now and then, while a harvester is out in the field, the ground under it bubbles and a word appears with a 6 second countdown. Type the word to drive the worm off; otherwise it bursts out and eats the harvester. The worm only targets harvesters, and is not part of the level's kill quota.

### Classes

A new tab in the upgrade screen. Choosing a class costs 100 gold; unlearning it (which resets its upgrades) costs 250 gold; each class has one own upgrade (100 gold start).

- **Healer** – in co-op a green word shows under hurt teammates; typing it heals them (1 + upgrade level).
- **Chronomancer** – a clock flies past with a word; typing it freezes all enemies (5 s + 1 s per upgrade level).
- **Tank** – a shield appears with a word; typing it makes every enemy and projectile target you (in versus, opponents' enemies are moved to your base; in co-op and single player you take half damage meanwhile).

Bosses fire projectiles at the base; type a projectile's word to destroy it.

### Artifacts

The Artifacts tab lets you filter the collection by rarity and focus. Equip up to 3 artifacts at once, but only 1 mythic. Effects that require a trigger show it in the artifact description.

- **Common** (0.1% per regular enemy kill): Four-leaf clover (+1 life), Shiny button (+1 factory gold and doubles every fifth payout), Old compass (+2% bank interest plus up to 5% from bosses defeated), Rabbit's foot (+2% crit chance and heals 1 on a critical kill every 15 seconds), Whetstone (+20% crit damage), Spice ledger (+10% harvester delivery gold), Scholar's seal (+20% experience for 8 seconds after five correct answers in a row).
- **Boss** (20% per standard boss kill): Lucky coin (+1 gold per kill), Heart amulet (+2 lives), Sharp lens (+1 laser damage and chains 1 damage to another enemy every eighth correct answer), Golden gear (+2 factory gold), Piggy bank (+5% bank interest), Crown (+1 life and gold per kill), Lucky dice (+5% crit chance and up to +10% from consecutive non-crit shots), Executioner's axe (+50% crit damage and chains half the overkill damage on a critical kill), Echo prism (chains half shot damage to another enemy every sixth correct answer), Sandglass (slows enemies every 30 seconds).
- **Epic** (20% per raid boss kill): Void core (+3 laser damage), Phoenix feather (+5 lives), Midas touch (+3 gold per kill), Dragon vault (+15% bank interest), Eagle eye (+10% crit chance), Dragon fang (+100% crit damage), Worm ward (extends the first worm warning by 2 seconds).
- **Mythic** (1% per raid boss kill): Phoenix heart (once per level, prevents a lethal hit and freezes enemies for 2 seconds), Hourglass of dominion (every tenth correct answer freezes regular enemies and slows bosses), Spice sovereign (50% more harvester capacity, +1 gold per spice and +25% delivery gold). A raid boss roll awards either a mythic or, if that roll fails, an epic.

### Daily quests

The 📜 button on the start screen shows 3 quests per day (kill N enemies, kill N of one enemy type, defeat a boss, clear a difficulty, clear N levels). Quests grow harder and pay more with the share of upgrades owned; the base reward is the first-clear gold of your hardest cleared difficulty, and the exp reward equals the gold. Claim each one once it is complete.

### Achievements and titles

The 🏅 button lists achievements earned through wins, enemy kills, difficulty clears, artifacts and upgrades. Each achievement grants a title; choose one to display above your base alongside your class and player name. The selected title also appears beside your name on highscore boards.

### Statistics and level complete

Winning shows a Level complete screen (kills, misses, accuracy, time, gold incl. interest) with Menu, Upgrades and Next. The **Statistics** screen lists the words you let through most and per-level totals (single player only).

## Project structure

- `src/core/` – game rules (battle, upgrades, difficulty, clues) and tests
- `src/ui/` – canvas rendering
- `src/storage/` – player profile persistence behind an async repository (localStorage now, so a server can replace it for multiplayer)
- `src/levels/` – level provider and data
- `src/main.ts` – screens and the game loop

## Adding levels

Levels are JSON files in `src/levels/data/` (for example `english-week-50.json`), registered in `worlds.json`. Each level is a set of words with accepted answers. Set `"quiz": true` on a level for trivia questions whose answers forgive small typos (see the One Piece world).

A world in `worlds.json` can have a `theme` (`ground`, `dune`, `screen`, `button`, `frame` colours) that restyles its field, menus and buttons; anything left out uses the desert look.

## Roadmap

Multiplayer (versus the computer and a friend) with a synchronising server.
