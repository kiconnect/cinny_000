import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { readOrdinationLink, storeOrdination } from '../registration/ordination';

// KI-Connect als App (Capacitor): Anmeldung und Abmeldung laufen im Browserfenster
// des Geräts, damit Passkeys wie im Browser funktionieren. Der Rückweg in die App
// führt über die eigene Adresse at.kiconnect.app://login.
export const NATIVE_LOGIN_REDIRECT = 'at.kiconnect.app://login';

const LAST_LOGIN_TOKEN_KEY = 'kiconnect.native.lastLoginToken';
const LOGIN_URL_PATTERN = /^at\.kiconnect\.app:\/\/login\/?(?:\?([^#]*))?(?:#.*)?$/i;

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export async function openNativeLogin(ssoUrl: string): Promise<void> {
  await Browser.open({ url: ssoUrl });
}

export async function openNativeBrowser(url: string): Promise<void> {
  await Browser.open({ url });
}

export const readNativeLoginToken = (url: string): string | undefined => {
  const match = LOGIN_URL_PATTERN.exec(url.trim());
  if (!match) return undefined;
  return new URLSearchParams(match[1] ?? '').get('loginToken') ?? undefined;
};

const handleAppUrl = (url: string | undefined): void => {
  if (!url) return;
  // Link der Ordination (QR-Code): Die Registrierung beginnt mit dieser Ordination.
  const ordination = readOrdinationLink(url);
  if (ordination) {
    storeOrdination(ordination);
    return;
  }
  const loginToken = readNativeLoginToken(url);
  if (!loginToken) return;
  // Ein Anmelde-Token gilt nur einmal; denselben Aufruf nach einem Neuladen nicht wiederholen.
  if (sessionStorage.getItem(LAST_LOGIN_TOKEN_KEY) === loginToken) return;
  sessionStorage.setItem(LAST_LOGIN_TOKEN_KEY, loginToken);

  Browser.close().catch(() => undefined);
  // Die App-Fassung arbeitet mit „#“-Adressen; die Anmeldeseite liest loginToken aus der Abfrage.
  window.location.replace(`/?loginToken=${encodeURIComponent(loginToken)}`);
};

export function initNativeApp(): void {
  if (!isNativeApp()) return;
  NativeApp.addListener('appUrlOpen', (event) => handleAppUrl(event.url)).catch(() => undefined);
  NativeApp.getLaunchUrl()
    .then((launch) => handleAppUrl(launch?.url))
    .catch(() => undefined);
}
