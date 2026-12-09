import { availableWorldIds } from '../core/game';
import type { PlayerProfile } from '../core/types';
import { cleanText, draftOf, formatWordLines, MAX_TEXT, MAX_WORLD_NAME, parseWordLines, THEME_PRESETS, WORLD_ICONS, worldDraftError, type LevelDraft, type WorldDraft } from '../core/customWorlds';
import { iconHtml, worldIconHtml } from '../ui/worldIcons';
import { SELECTED_WORLD_KEY, repo, levels, root, state } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

export async function showWorldManager(profile: PlayerProfile): Promise<void> {
  // Show the screen at once with the worlds we already know; the server is asked in the background.
  let worlds = await levels.listWorlds();
  const chosen = new Set(availableWorldIds(profile, worlds, await levels.list()));
  root.innerHTML = `<div class="screen"><h1>Worlds</h1><p>Tick the worlds you want to see</p><div id="items" class="items world-checks"></div><div><button id="back">Back</button> <button id="create">＋ Create world</button> <button id="done">Done</button></div></div>`;
  root.querySelector('#create')!.addEventListener('click', () => showWorldEditor(profile));
  showBaseBehind(profile);
  const done = root.querySelector<HTMLButtonElement>('#done')!;
  const update = () => {
    done.disabled = chosen.size === 0;
  };
  const renderWorlds = () => {
    const items = root.querySelector('#items')!;
    items.replaceChildren();
    for (const { id, name } of worlds) {
      const label = document.createElement('label');
      label.className = 'world-check';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = chosen.has(id);
      box.addEventListener('change', () => {
        if (box.checked) chosen.add(id);
        else chosen.delete(id);
        update();
      });
      const icon = document.createElement('span');
      icon.className = 'world-check-icon';
      icon.innerHTML = worldIconHtml(id);
      const text = document.createElement('span');
      text.className = 'world-check-text';
      text.textContent = name;
      label.append(box, icon, text);
      if (levels.isOwned(id)) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'world-edit';
        edit.title = 'Edit world';
        edit.textContent = '✎';
        edit.addEventListener('click', (e) => {
          e.preventDefault();
          const stored = levels.customWorld(id);
          if (stored) showWorldEditor(profile, id, draftOf(stored));
        });
        label.append(edit);
      }
      items.append(label);
    }
    update();
  };
  renderWorlds();
  void levels.refresh().then(async () => {
    if (!root.contains(done)) return;
    worlds = await levels.listWorlds();
    renderWorlds();
  });
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  done.addEventListener('click', async () => {
    const next = { ...profile, enabledWorlds: worlds.filter((w) => chosen.has(w.id)).map((w) => w.id) };
    await repo.save(next);
    await showIntro(next);
  });
}

export function showWorldEditor(profile: PlayerProfile, editingId?: string, initial?: WorldDraft): void {
  let icon: string = initial?.icon ?? WORLD_ICONS[0]!;
  let preset = initial?.preset ?? 'desert';
  root.innerHTML = `<div class="screen editor"><h1>${editingId ? 'Edit world' : 'Create world'}</h1>
    <div class="editor-head">
      <div class="difficulty-picker"><button type="button" id="iconbtn" class="editor-pick" title="Choose icon"></button><div id="iconopts" class="editor-options" hidden></div></div>
      <input id="wname" maxlength="${MAX_WORLD_NAME}" placeholder="World name" />
      <div class="difficulty-picker"><button type="button" id="themebtn" class="editor-pick" title="Choose theme"></button><div id="themeopts" class="editor-options right" hidden></div></div>
    </div>
    <div class="editor-label">Levels</div><div id="levels"></div>
    <button id="addlevel">＋ Add level</button>
    <div id="error" class="editor-error"></div>
    <div><button id="back">Back</button> ${editingId ? '<button id="delete">Delete world</button> ' : ''}<button id="publish">${editingId ? 'Save changes' : 'Publish for everyone'}</button></div></div>`;
  if (initial) root.querySelector<HTMLInputElement>('#wname')!.value = initial.name;
  showBaseBehind(profile);
  const iconBtn = root.querySelector<HTMLButtonElement>('#iconbtn')!;
  const themeBtn = root.querySelector<HTMLButtonElement>('#themebtn')!;
  const iconOpts = root.querySelector<HTMLElement>('#iconopts')!;
  const themeOpts = root.querySelector<HTMLElement>('#themeopts')!;
  const refreshButtons = () => {
    iconBtn.innerHTML = iconHtml(icon);
    themeBtn.style.background = THEME_PRESETS.find((p) => p.id === preset)?.color ?? '';
  };
  const floating = (btn: HTMLElement, box: HTMLElement, other: HTMLElement, items: { key: string; label: string; title: string; color?: string }[], current: () => string, set: (k: string) => void) => {
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'editor-pick';
      b.innerHTML = it.label;
      b.title = it.title;
      if (it.color) b.style.background = it.color;
      b.addEventListener('click', () => {
        set(it.key);
        box.hidden = true;
        refreshButtons();
      });
      box.append(b);
    }
    btn.addEventListener('click', () => {
      other.hidden = true;
      box.hidden = !box.hidden;
      box.querySelectorAll<HTMLElement>('.editor-pick').forEach((b, i) => b.classList.toggle('selected', items[i]!.key === current()));
    });
  };
  floating(iconBtn, iconOpts, themeOpts, WORLD_ICONS.map((e) => ({ key: e, label: iconHtml(e), title: 'Icon' })), () => icon, (k) => (icon = k));
  floating(themeBtn, themeOpts, iconOpts, THEME_PRESETS.map((p) => ({ key: p.id, label: '', title: p.name, color: p.color })), () => preset, (k) => (preset = k));
  refreshButtons();

  const levelsBox = root.querySelector('#levels')!;
  const addLevel = (draft?: LevelDraft) => {
    const card = document.createElement('div');
    card.className = 'editor-level';
    card.innerHTML = `<button type="button" class="lremove" title="Remove level" aria-label="Remove level">✕</button>
      <input class="lname" maxlength="${MAX_TEXT}" placeholder="Level name" />
      <label class="editor-row"><input type="checkbox" class="lquiz" /> <span>Quiz <small>– small spelling mistakes are accepted (not on short words)</small></span></label>
      <textarea class="lwords" rows="6"></textarea>`;
    const words = card.querySelector<HTMLTextAreaElement>('.lwords')!;
    const quiz = card.querySelector<HTMLInputElement>('.lquiz')!;
    const updateHint = () => {
      words.placeholder = quiz.checked
        ? 'One question per line: question = answer (use | for other accepted answers):\nWhat is the capital of France? = Paris\nWhich planet is the largest? = Jupiter\nWho painted the Mona Lisa? = Leonardo da Vinci | da Vinci'
        : 'One word per line: word = translation (use | for other accepted answers):\nhund = dog\nkatt = cat | kitten';
    };
    quiz.addEventListener('change', updateHint);
    updateHint();
    card.querySelector('.lremove')!.addEventListener('click', () => card.remove());
    if (draft) {
      card.querySelector<HTMLInputElement>('.lname')!.value = draft.name;
      quiz.checked = draft.quiz;
      words.value = formatWordLines(draft.words);
      updateHint();
    }
    levelsBox.append(card);
  };
  if (initial) initial.levels.forEach((l) => addLevel(l));
  else addLevel();
  root.querySelector('#addlevel')!.addEventListener('click', () => addLevel());
  root.querySelector('#back')!.addEventListener('click', () => void showWorldManager(profile));

  const publish = root.querySelector<HTMLButtonElement>('#publish')!;
  const error = root.querySelector<HTMLElement>('#error')!;
  root.querySelector<HTMLButtonElement>('#delete')?.addEventListener('click', async (e) => {
    if (!window.confirm(`Delete "${initial?.name ?? 'this world'}" for everyone? This cannot be undone.`)) return;
    const button = e.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await levels.remove(editingId!);
      const next = profile.enabledWorlds ? { ...profile, enabledWorlds: profile.enabledWorlds.filter((w) => w !== editingId) } : profile;
      if (next !== profile) await repo.save(next);
      await showWorldManager(next);
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : 'Could not delete.';
      button.disabled = false;
    }
  });
  publish.addEventListener('click', async () => {
    const draft: WorldDraft = {
      name: root.querySelector<HTMLInputElement>('#wname')!.value,
      icon,
      preset,
      levels: [...levelsBox.querySelectorAll<HTMLElement>('.editor-level')].map((card) => ({
        name: card.querySelector<HTMLInputElement>('.lname')!.value,
        promptLanguage: 'en',
        answerLanguage: 'en',
        quiz: card.querySelector<HTMLInputElement>('.lquiz')!.checked,
        words: parseWordLines(card.querySelector<HTMLTextAreaElement>('.lwords')!.value),
      })),
    };
    const problem = worldDraftError({ ...draft, name: cleanText(draft.name, MAX_WORLD_NAME), levels: draft.levels.map((l) => ({ ...l, name: cleanText(l.name) })) });
    if (problem) {
      error.textContent = problem;
      return;
    }
    publish.disabled = true;
    error.textContent = editingId ? 'Saving…' : 'Publishing…';
    try {
      if (editingId) {
        await levels.update(editingId, draft);
        await showWorldManager(profile);
        return;
      }
      const worldId = await levels.publish(draft);
      const next = { ...profile, ...(profile.enabledWorlds ? { enabledWorlds: [...profile.enabledWorlds, worldId] } : {}) };
      await repo.save(next);
      state.selectedWorldId = worldId;
      window.localStorage.setItem(SELECTED_WORLD_KEY, worldId);
      await showIntro(next);
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : 'Could not publish.';
      publish.disabled = false;
    }
  });
}
