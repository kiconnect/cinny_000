import React, { forwardRef, useCallback } from 'react';
import { Dialog, Header, config, Box, Text, Button, Spinner, color } from 'folds';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useClientConfig } from '../../hooks/useClientConfig';
import { useAccountData } from '../../hooks/useAccountData';
import {
  ACCOUNT_DELETION_DAYS,
  ACCOUNT_DELETION_EVENT,
  AccountDeletionRequest,
  isAccountDeletionRequested,
  requestAccountDeletion,
} from './accountDeletion';

type AccountDeletionDialogProps = {
  handleClose: () => void;
};

export const useAccountDeletionRequested = (): boolean => {
  const event = useAccountData(ACCOUNT_DELETION_EVENT);
  return isAccountDeletionRequested(event?.getContent() as AccountDeletionRequest | undefined);
};

export const AccountDeletionDialog = forwardRef<HTMLDivElement, AccountDeletionDialogProps>(
  ({ handleClose }, ref) => {
    const mx = useMatrixClient();
    const clientConfig = useClientConfig();
    const requested = useAccountDeletionRequested();

    const [requestState, request] = useAsyncCallback<void, Error, []>(
      useCallback(async () => {
        await requestAccountDeletion(mx, clientConfig);
      }, [mx, clientConfig])
    );
    const sending = requestState.status === AsyncStatus.Loading;
    const done = requested || requestState.status === AsyncStatus.Success;

    return (
      <Dialog variant="Surface" ref={ref}>
        <Header
          style={{
            padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
            borderBottomWidth: config.borderWidth.B300,
          }}
          variant="Surface"
          size="500"
        >
          <Box grow="Yes">
            <Text size="H4">Konto löschen</Text>
          </Box>
        </Header>
        <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
          {done ? (
            <>
              <Text priority="400">
                Ihr Antrag auf Löschung bei KI-Connect wurde eingereicht. Wir prüfen ihn und
                bestätigen die Löschung innerhalb von {ACCOUNT_DELETION_DAYS} Tagen.
              </Text>
              <Text priority="400">
                Ihre medizinischen Daten werden in der jeweiligen Ordination gemäß der
                österreichischen Gesetzeslage weiter archiviert.
              </Text>
              <Button variant="Secondary" fill="Soft" onClick={handleClose}>
                <Text size="B400">Schließen</Text>
              </Button>
            </>
          ) : (
            <>
              <Text priority="400">
                Sie können die Löschung Ihres KI-Connect-Kontos beantragen. Wir prüfen den Antrag
                und bestätigen die Löschung innerhalb von {ACCOUNT_DELETION_DAYS} Tagen. Danach sind
                Ihr Konto und Ihre Nachrichten bei KI-Connect gelöscht.
              </Text>
              <Text priority="400">
                Ihre medizinischen Daten werden in der jeweiligen Ordination gemäß der
                österreichischen Gesetzeslage weiter archiviert.
              </Text>
              {requestState.status === AsyncStatus.Error && (
                <Text style={{ color: color.Critical.Main }} size="T300">
                  {requestState.error.message}
                </Text>
              )}
              <Box direction="Column" gap="200">
                <Button
                  variant="Critical"
                  onClick={request}
                  disabled={sending}
                  before={sending && <Spinner variant="Critical" fill="Solid" size="200" />}
                >
                  <Text size="B400">Löschung beantragen</Text>
                </Button>
                <Button variant="Secondary" fill="Soft" onClick={handleClose} disabled={sending}>
                  <Text size="B400">Abbrechen</Text>
                </Button>
              </Box>
            </>
          )}
        </Box>
      </Dialog>
    );
  }
);
