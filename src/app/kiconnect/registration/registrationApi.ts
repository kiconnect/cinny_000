import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { ClientConfig } from '../../hooks/useClientConfig';

// Selbstregistrierung in der App. Die Aufrufe gehen an das Portal, das sie an die API durchreicht.
const BASE_PATH = '/api/public/registration';

export type RegistrationOrdination = { oid: string; name: string; city?: string | null; consent_version?: string };
export type StartResult = { result: 'new' | 'exists'; session?: string; expires_at?: string };
export type CodeRequestResult = { valid_until?: string; retry_at?: string };
export type VerifyResult = { ok: boolean; reason?: string; tries_left?: number };
export type CompleteResult = {
  matrix_user_id: string;
  home_server: string;
  login: { type: string; token: string };
};

export class RegistrationApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: string,
    public readonly retryAt?: string
  ) {
    super(reason);
  }
}

const parse = (data: unknown): Record<string, unknown> => {
  if (data && typeof data === 'object') return data as Record<string, unknown>;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

async function call<T>(
  clientConfig: ClientConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, string>
): Promise<T> {
  if (!clientConfig.portalUrl) throw new RegistrationApiError(0, 'registration_unavailable');
  const url = `${clientConfig.portalUrl.replace(/\/$/, '')}${BASE_PATH}${path}`;
  const headers: Record<string, string> = body ? { 'Content-Type': 'application/json' } : {};
  let status: number;
  let data: Record<string, unknown>;
  try {
    if (Capacitor.isNativePlatform()) {
      // In der App läuft der Aufruf über das Gerät: Das Portal lässt als Herkunft nur die
      // Web-Adresse von Cinny zu, die eingepackte App hat eine andere.
      const response = await CapacitorHttp.request({ url, method, headers, data: body });
      status = response.status;
      data = parse(response.data);
    } else {
      const response = await fetch(url, { method, headers, body: body && JSON.stringify(body) });
      status = response.status;
      data = parse(await response.text());
    }
  } catch {
    throw new RegistrationApiError(0, 'network');
  }
  if (status < 200 || status >= 300) {
    const reason = typeof data.detail === 'string' ? data.detail : 'unknown';
    throw new RegistrationApiError(
      status,
      reason,
      typeof data.retry_at === 'string' ? data.retry_at : undefined
    );
  }
  return data as T;
}

export const fetchOrdination = (config: ClientConfig, oid: string) =>
  call<RegistrationOrdination>(config, 'GET', `/ordinations/${encodeURIComponent(oid)}`);

export const startRegistration = (config: ClientConfig, oid: string, svNummer: string) =>
  call<StartResult>(config, 'POST', '/start', { oid, sv_nummer: svNummer });

export const requestCode = (config: ClientConfig, session: string, phoneNumber: string) =>
  call<CodeRequestResult>(config, 'POST', '/phone', { session, phone_number: phoneNumber });

export const verifyCode = (config: ClientConfig, session: string, code: string) =>
  call<VerifyResult>(config, 'POST', '/verify', { session, code });

export const completeRegistration = (
  config: ClientConfig,
  session: string,
  firstName: string,
  lastName: string,
  consentVersion: string
) =>
  call<CompleteResult>(config, 'POST', '/complete', {
    session,
    first_name: firstName,
    last_name: lastName,
    consent_version: consentVersion,
  });

const MESSAGES: Record<string, string> = {
  network: 'Keine Verbindung. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.',
  registration_unavailable: 'Die Registrierung ist derzeit nicht erreichbar. Bitte versuchen Sie es später noch einmal.',
  registration_disabled: 'Die Registrierung ist derzeit nicht möglich.',
  ordination_unknown: 'Diese Ordination wurde nicht gefunden. Bitte öffnen Sie den Link Ihrer Ordination noch einmal.',
  svnr_invalid: 'Diese Sozialversicherungsnummer ist nicht gültig. Bitte prüfen Sie alle zehn Ziffern.',
  phone_invalid: 'Diese Handynummer ist nicht gültig. Bitte geben Sie sie mit Vorwahl ein, zum Beispiel 0664 1234567.',
  phone_country_not_allowed: 'Derzeit sind nur österreichische Handynummern möglich.',
  phone_in_use: 'Diese Handynummer gehört schon zu einem anderen Konto. Bitte wenden Sie sich an Ihre Ordination.',
  sms_limit: 'Es wurden zu viele SMS angefordert. Bitte warten Sie, bevor Sie es noch einmal versuchen.',
  sms_unavailable: 'Die SMS konnte nicht verschickt werden. Bitte versuchen Sie es in einer Minute noch einmal.',
  too_many_requests: 'Zu viele Versuche. Bitte warten Sie zehn Minuten.',
  session_expired: 'Die Registrierung hat zu lange gedauert. Bitte beginnen Sie noch einmal.',
  wrong_state: 'Dieser Schritt ist nicht mehr gültig. Bitte beginnen Sie noch einmal.',
  name_invalid: 'Bitte geben Sie Vor- und Nachnamen ein. Beide müssen mit einem Buchstaben beginnen.',
  consent_missing: 'Ohne Ihre Einwilligung ist die Registrierung nicht möglich.',
  account_exists: 'Zu dieser Sozialversicherungsnummer gibt es inzwischen ein Konto.',
  account_creation_failed: 'Das Konto konnte nicht angelegt werden. Bitte tippen Sie noch einmal auf „Registrierung abschließen“.',
};

export const registrationMessage = (error: unknown): string => {
  const reason = error instanceof RegistrationApiError ? error.reason : 'unknown';
  return MESSAGES[reason] ?? 'Das hat nicht funktioniert. Bitte versuchen Sie es noch einmal.';
};
