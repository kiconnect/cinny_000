import type { MatrixClient } from 'matrix-js-sdk';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { ClientConfig } from '../../hooks/useClientConfig';

// „Konto löschen“: Der Patient stellt einen Antrag. KI-Connect prüft und bestätigt ihn;
// gelöscht wird nicht automatisch. Der Antrag geht an das Portal, der Stand steht
// zusätzlich in den Kontodaten am Chat-Server, damit ihn jedes Gerät anzeigen kann.
export const ACCOUNT_DELETION_EVENT = 'io.kiconnect.account_deletion_request';
export const ACCOUNT_DELETION_DAYS = 30;

const REQUEST_PATH = '/api/user/account-deletion-request';

export type AccountDeletionRequest = {
  status?: string;
  requested_at?: number;
};

export const isAccountDeletionRequested = (content: AccountDeletionRequest | undefined): boolean =>
  content?.status === 'requested';

export async function requestAccountDeletion(
  mx: MatrixClient,
  clientConfig: ClientConfig
): Promise<void> {
  if (!clientConfig.portalUrl) {
    throw new Error('Der Antrag kann derzeit nicht übermittelt werden.');
  }
  const url = `${clientConfig.portalUrl.replace(/\/$/, '')}${REQUEST_PATH}`;
  const headers = {
    Authorization: `Bearer ${mx.getAccessToken() ?? ''}`,
    'Content-Type': 'application/json',
  };
  const requestedAt = Date.now();
  const body = {
    requested_at: requestedAt,
    client: Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web',
  };

  let status: number;
  if (Capacitor.isNativePlatform()) {
    // In der App läuft der Aufruf über das Gerät: Das Portal lässt als Herkunft nur die
    // Web-Adresse von Cinny zu, die eingepackte App hat eine andere.
    const response = await CapacitorHttp.post({ url, headers, data: body });
    status = response.status;
  } else {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    status = response.status;
  }
  if (status < 200 || status >= 300) {
    throw new Error(`Der Antrag konnte nicht übermittelt werden (${status}).`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await mx.setAccountData(
    ACCOUNT_DELETION_EVENT as any,
    {
      status: 'requested',
      requested_at: requestedAt,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any
  );
}
