import type { PlayerProfile } from '../core/types';
import { httpServerUrl } from '../net/client';
import { fetchUsers, readCredentials, resetUserPassword, giveUserGold, type AdminUser } from '../storage/accountSync';
import { root } from '../app/context';
import { showIntro } from './intro';

/** Admin page: every registered user, each expandable. Passwords are stored hashed, so they cannot be shown. */
export async function showAdmin(profile: PlayerProfile): Promise<void> {
  root.innerHTML = '<div class="screen"><h1>Admin</h1><p id="admin-status">Loading users…</p><div id="admin-users" class="admin-users"></div><button id="back">Back</button></div>';
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const status = root.querySelector('#admin-status')!;
  const credentials = readCredentials(window.localStorage);
  let users: AdminUser[];
  try {
    if (!credentials) throw new Error('Log in again to use the admin page.');
    users = await fetchUsers(httpServerUrl(), credentials);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load the users.';
    return;
  }
  status.textContent = `${users.length} registered user${users.length === 1 ? '' : 's'}`;
  const list = root.querySelector('#admin-users')!;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'unknown');
  for (const user of users) {
    const item = document.createElement('div');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'admin-user';
    toggle.textContent = user.name;
    toggle.setAttribute('aria-haspopup', 'dialog');
    const details = document.createElement('table');
    details.className = 'stats';
    const p = user.profile;
    const rows: [string, string][] = [
      ['Registered', when(user.createdAt)],
      ['Last saved', when(user.savedAt)],
      ['Password', 'Hidden (stored hashed); use Reset password'],
      ['Gold', p ? String(p.gold) + (user.pendingGold > 0 ? ` (+${user.pendingGold} waiting)` : '') : user.pendingGold > 0 ? `${user.pendingGold} waiting` : '-'],
      ['Class', p?.playerClass ?? 'none'],
      ['Upgrade levels bought', p ? String(Object.values(p.upgrades ?? {}).reduce((sum, n) => sum + n, 0)) : '-'],
      ['Artifacts', p ? String(p.artifacts?.length ?? 0) : '-'],
      ['Levels played', p ? String(Object.keys(p.progress ?? {}).length) : '-'],
      ['Highest difficulty cleared', p ? String(Math.max(0, ...Object.values(p.difficultyCleared ?? {}))) : '-'],
    ];
    for (const [label, value] of rows) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = label;
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(th, td);
      details.append(tr);
    }
    toggle.addEventListener('click', () => dialog.showModal());
    const reset = document.createElement('form');
    reset.className = 'admin-reset';
    reset.innerHTML = '<input placeholder="New password" aria-label="New password" maxlength="100"> <button>Reset password</button> <span role="status"></span>';
    const newPassword = reset.querySelector('input')!;
    const resetStatus = reset.querySelector('span')!;
    reset.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!newPassword.value || !credentials) {
        resetStatus.textContent = 'Enter the new password.';
        return;
      }
      resetStatus.textContent = 'Saving…';
      resetUserPassword(httpServerUrl(), credentials, user.name, newPassword.value).then(
        () => {
          resetStatus.textContent = `Password for ${user.name} changed.`;
          newPassword.value = '';
        },
        (error: unknown) => (resetStatus.textContent = error instanceof Error ? error.message : 'Could not reset the password.'),
      );
    });
    const gift = document.createElement('form');
    gift.className = 'admin-reset';
    gift.innerHTML = '<input type="number" min="1" step="1" placeholder="Gold" aria-label="Gold to give"> <button>Give gold</button> <span role="status"></span>';
    const goldInput = gift.querySelector('input')!;
    const giftStatus = gift.querySelector('span')!;
    gift.addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = Number(goldInput.value);
      if (!credentials || !Number.isInteger(amount) || amount < 1) {
        giftStatus.textContent = 'Enter a whole number of gold.';
        return;
      }
      giftStatus.textContent = 'Sending…';
      giveUserGold(httpServerUrl(), credentials, user.name, amount).then(
        () => {
          giftStatus.textContent = `${amount} gold will reach ${user.name} next time they open the game.`;
          goldInput.value = '';
        },
        (error: unknown) => (giftStatus.textContent = error instanceof Error ? error.message : 'Could not give the gold.'),
      );
    });
    const dialog = document.createElement('dialog');
    dialog.className = 'admin-dialog';
    const heading = document.createElement('h2');
    heading.textContent = user.name;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    // Clicking the backdrop closes it too.
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
    dialog.append(heading, details, reset, gift, close);
    item.append(toggle, dialog);
    list.append(item);
  }
}
