import { httpServerUrl } from './net/client';
import { loginAccount, readCredentials, rememberCredentials } from './storage/accountSync';
import { LAST_USER_KEY, loadPlayer, grantBonus } from './app/context';
import { showIntro } from './screens/intro';

/** Picks up gold the admin gave to the account this device is logged in to. */
async function claimGifts(): Promise<void> {
  const credentials = readCredentials(window.localStorage);
  if (!credentials) return;
  const result = await loginAccount(httpServerUrl(), credentials.name, credentials.password);
  if (result.status === 'ok') {
    // Devices that still hold a password swap it for a session token.
    if (result.token !== credentials.password) rememberCredentials(window.localStorage, result.name, result.token);
    await grantBonus(`user:${result.name.toLowerCase()}`, result.name, result.bonusGold);
  }
}

await Promise.race([claimGifts(), new Promise((resolve) => setTimeout(resolve, 2500))]);
await showIntro(await loadPlayer(window.localStorage.getItem(LAST_USER_KEY)));
