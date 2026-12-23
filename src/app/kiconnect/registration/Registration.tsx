import React, { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { Box, Button, Input, Overlay, OverlayBackdrop, OverlayCenter, Spinner, Text, color } from 'folds';
import { LoginRequest, MatrixError } from 'matrix-js-sdk';
import { useAutoDiscoveryInfo } from '../../hooks/useAutoDiscoveryInfo';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { useClientConfig } from '../../hooks/useClientConfig';
import { CustomLoginResponse, login, useLoginComplete } from '../../pages/auth/login/loginUtil';
import * as css from '../../pages/auth/styles.css';
import {
  ORDINATION_EVENT,
  getStoredOrdination,
  readOrdinationLink,
  storeOrdination,
} from './ordination';
import {
  CompleteResult,
  RegistrationOrdination,
  completeRegistration,
  fetchOrdination,
  registrationMessage,
  requestCode,
  startRegistration,
  verifyCode,
} from './registrationApi';

// Erster Start der App für Patienten (Konzept vom 23.12.2026): Ordination, Sozialversicherungsnummer,
// Handynummer mit SMS-Code, Name und Einwilligung. Danach ist dieses Gerät angemeldet.
type Step = 'ordination' | 'svnr' | 'exists' | 'phone' | 'code' | 'name' | 'login';

const formatTime = (iso: string | undefined): string | undefined => {
  if (!iso) return undefined;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? undefined
    : date.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box direction="Column" gap="100">
      <Text as="label" size="L400" priority="300">
        {label}
      </Text>
      {children}
    </Box>
  );
}

function ErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Text size="T300" style={{ color: color.Critical.Main }} role="alert">
      <b>{message}</b>
    </Text>
  );
}

function Submit({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  return (
    <Button type="submit" variant="Primary" size="500" disabled={disabled}>
      <Text as="span" size="B500">
        {children}
      </Text>
    </Button>
  );
}

function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button type="button" variant="Secondary" fill="None" size="400" onClick={onClick}>
      <Text as="span" size="B400">
        {children}
      </Text>
    </Button>
  );
}

export function Registration() {
  const clientConfig = useClientConfig();
  const discovery = useAutoDiscoveryInfo();
  const baseUrl = discovery['m.homeserver'].base_url;

  const [oid, setOid] = useState<string | undefined>(getStoredOrdination);
  const [ordination, setOrdination] = useState<RegistrationOrdination>();
  const [step, setStep] = useState<Step>('ordination');
  const [svnr, setSvnr] = useState('');
  const [session, setSession] = useState('');
  const [phone, setPhone] = useState('');
  const [validUntil, setValidUntil] = useState<string>();
  const [retryAt, setRetryAt] = useState<string>();
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const [loginState, startLogin] = useAsyncCallback<
    CustomLoginResponse,
    MatrixError,
    Parameters<typeof login>
  >(useCallback(login, []));
  useLoginComplete(loginState.status === AsyncStatus.Success ? loginState.data : undefined);

  // Der Link der Ordination kann auch ankommen, während die App schon offen ist.
  useEffect(() => {
    const update = () => setOid(getStoredOrdination());
    window.addEventListener(ORDINATION_EVENT, update);
    return () => window.removeEventListener(ORDINATION_EVENT, update);
  }, []);

  useEffect(() => {
    setOrdination(undefined);
    if (!oid) return undefined;
    let active = true;
    setBusy(true);
    setError(undefined);
    fetchOrdination(clientConfig, oid)
      .then((data) => {
        if (active) setOrdination(data);
      })
      .catch((err) => {
        if (active) setError(registrationMessage(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [clientConfig, oid]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (err) {
      setError(registrationMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setSession('');
    setPhone('');
    setError(undefined);
    setStep(ordination ? 'svnr' : 'ordination');
  };

  const submitOrdination = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    const { ordinationInput } = evt.target as HTMLFormElement & { ordinationInput: HTMLInputElement };
    const found = readOrdinationLink(ordinationInput.value);
    if (!found) {
      setError('Das ist kein Link und keine Kennung einer Ordination.');
      return;
    }
    storeOrdination(found);
  };

  const submitSvnr = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (!oid) return;
    const { svnrInput } = evt.target as HTMLFormElement & { svnrInput: HTMLInputElement };
    const value = svnrInput.value.replace(/[\s./-]/g, '');
    if (!/^[0-9]{10}$/.test(value)) {
      setError('Die Sozialversicherungsnummer hat zehn Ziffern.');
      return;
    }
    run(async () => {
      const result = await startRegistration(clientConfig, oid, value);
      setSvnr(value);
      if (result.result === 'exists' || !result.session) {
        setStep('exists');
        return;
      }
      setSession(result.session);
      setStep('phone');
    });
  };

  const sendCode = (number: string) =>
    run(async () => {
      const result = await requestCode(clientConfig, session, number);
      setPhone(number);
      setValidUntil(result.valid_until);
      setRetryAt(result.retry_at);
      setStep('code');
    });

  const submitPhone = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    const { phoneInput } = evt.target as HTMLFormElement & { phoneInput: HTMLInputElement };
    const value = phoneInput.value.trim();
    if (value.replace(/[^0-9]/g, '').length < 7) {
      setError('Bitte geben Sie Ihre Handynummer mit Vorwahl ein.');
      return;
    }
    sendCode(value);
  };

  const submitCode = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    const { codeInput } = evt.target as HTMLFormElement & { codeInput: HTMLInputElement };
    const value = codeInput.value.replace(/\s/g, '');
    if (!/^[0-9]{6}$/.test(value)) {
      setError('Der Code hat sechs Ziffern.');
      return;
    }
    run(async () => {
      const result = await verifyCode(clientConfig, session, value);
      if (result.ok) {
        setStep('name');
        return;
      }
      codeInput.value = '';
      if (result.reason === 'falsch') {
        setError(`Der Code stimmt nicht. Noch ${result.tries_left ?? 0} Versuche.`);
      } else if (result.reason === 'gesperrt') {
        setError('Zu viele falsche Eingaben. Bitte fordern Sie einen neuen Code an.');
      } else {
        setError('Der Code ist abgelaufen. Bitte fordern Sie einen neuen Code an.');
      }
    });
  };

  const submitName = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    const { firstNameInput, lastNameInput } = evt.target as HTMLFormElement & {
      firstNameInput: HTMLInputElement;
      lastNameInput: HTMLInputElement;
    };
    if (!consent) {
      setError('Bitte tippen Sie zuerst auf das Kästchen neben dem Text, um einzuwilligen.');
      return;
    }
    run(async () => {
      const result: CompleteResult = await completeRegistration(
        clientConfig,
        session,
        firstNameInput.value,
        lastNameInput.value,
        ordination?.consent_version ?? ''
      );
      storeOrdination(undefined);
      setStep('login');
      startLogin(baseUrl, {
        type: result.login.type,
        token: result.login.token,
        initial_device_display_name: 'KI-Connect App',
      } as LoginRequest);
    });
  };

  const ordinationLine = ordination
    ? `${ordination.name}${ordination.city ? `, ${ordination.city}` : ''}`
    : undefined;
  let current: Step = 'ordination';
  if (ordination) current = step === 'ordination' ? 'svnr' : step;

  return (
    <Box direction="Column" gap="500">
      <Text size="H2" priority="400">
        Neu registrieren
      </Text>

      {ordinationLine && current !== 'login' && (
        <Box className={css.KiconnectLoginInfo} direction="Column" gap="100">
          <Text size="L400">Ihre Ordination</Text>
          <Text size="T300">
            <b>{ordinationLine}</b>
          </Text>
          {current === 'svnr' && (
            <TextButton onClick={() => storeOrdination(undefined)}>Andere Ordination</TextButton>
          )}
        </Box>
      )}

      {current === 'ordination' && (
        <Box as="form" onSubmit={submitOrdination} direction="Column" gap="400">
          <Text size="T300">
            Öffnen Sie den Link oder QR-Code Ihrer Ordination. Sie finden ihn auf der Homepage der
            Ordination. Sie können den Link oder die Kennung auch hier eingeben.
          </Text>
          <Field label="Link oder Kennung der Ordination">
            <Input name="ordinationInput" variant="Background" size="500" outlined required />
          </Field>
          <ErrorText message={error} />
          <Submit disabled={busy}>Weiter</Submit>
        </Box>
      )}

      {current === 'svnr' && (
        <Box as="form" onSubmit={submitSvnr} direction="Column" gap="400">
          <Field label="Ihre Sozialversicherungsnummer (zehn Ziffern)">
            <Input
              name="svnrInput"
              variant="Background"
              size="500"
              outlined
              required
              inputMode="numeric"
              autoComplete="off"
              defaultValue={svnr}
              maxLength={14}
            />
          </Field>
          <ErrorText message={error} />
          <Submit disabled={busy}>Weiter</Submit>
        </Box>
      )}

      {current === 'exists' && (
        <Box direction="Column" gap="400">
          <Text size="T300">
            Zur Sozialversicherungsnummer <b>{svnr}</b> gibt es schon ein Konto.
          </Text>
          <Text size="T300">
            Um es auf diesem Gerät zu verwenden, brauchen Sie einen Wiederherstellungscode: von Ihrem
            bisherigen Gerät oder von Ihrer Ordination.
          </Text>
          <Text size="T300">
            Sie haben sich noch nie registriert? Dann wenden Sie sich bitte an Ihre Ordination.
          </Text>
          <TextButton onClick={restart}>Nummer ändern</TextButton>
        </Box>
      )}

      {current === 'phone' && (
        <Box as="form" onSubmit={submitPhone} direction="Column" gap="400">
          <Text size="T300">
            Wir schicken einen Code per SMS an Ihr Handy. Damit prüfen wir einmal, dass die Nummer
            Ihnen gehört.
          </Text>
          <Field label="Ihre Handynummer">
            <Input
              name="phoneInput"
              variant="Background"
              size="500"
              outlined
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              defaultValue={phone}
            />
          </Field>
          <ErrorText message={error} />
          <Submit disabled={busy}>Code per SMS schicken</Submit>
        </Box>
      )}

      {current === 'code' && (
        <Box as="form" onSubmit={submitCode} direction="Column" gap="400">
          <Text size="T300">
            Die SMS an <b>{phone}</b> ist unterwegs. Das kann bis zu einer Minute dauern.
            {formatTime(validUntil) ? ` Der Code gilt bis ${formatTime(validUntil)} Uhr.` : ''}
          </Text>
          <Field label="Code aus der SMS (sechs Ziffern)">
            <Input
              name="codeInput"
              variant="Background"
              size="500"
              outlined
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </Field>
          <ErrorText message={error} />
          <Submit disabled={busy}>Code prüfen</Submit>
          <TextButton onClick={() => sendCode(phone)}>
            {formatTime(retryAt) ? `Neuen Code schicken (ab ${formatTime(retryAt)} Uhr)` : 'Neuen Code schicken'}
          </TextButton>
          <TextButton onClick={() => setStep('phone')}>Andere Handynummer</TextButton>
        </Box>
      )}

      {current === 'name' && (
        <Box as="form" onSubmit={submitName} direction="Column" gap="400">
          <Text size="T300">Ihre Handynummer ist bestätigt. Jetzt fehlt noch Ihr Name.</Text>
          <Field label="Vorname">
            <Input name="firstNameInput" variant="Background" size="500" outlined required autoComplete="given-name" maxLength={60} />
          </Field>
          <Field label="Nachname">
            <Input name="lastNameInput" variant="Background" size="500" outlined required autoComplete="family-name" maxLength={60} />
          </Field>
          <Box gap="300" alignItems="Start">
            <button
              type="button"
              role="checkbox"
              aria-checked={consent}
              aria-label="Einwilligung"
              onClick={() => setConsent(!consent)}
              style={{
                width: 30,
                height: 30,
                flexShrink: 0,
                padding: 0,
                borderRadius: 6,
                border: `2px solid ${color.Primary.Main}`,
                background: consent ? color.Primary.Main : 'transparent',
                color: color.Primary.OnMain,
                fontSize: 20,
                fontWeight: 700,
                lineHeight: '24px',
                cursor: 'pointer',
              }}
            >
              {consent ? '✓' : ''}
            </button>
            <Text size="T300" onClick={() => setConsent(!consent)}>
              Ich bin einverstanden, dass KI-Connect meinen Namen, meine Sozialversicherungsnummer und
              meine Handynummer speichert und an {ordination?.name ?? 'meine Ordination'} weitergibt, damit
              ich mit der Ordination in Kontakt treten kann.
            </Text>
          </Box>
          <ErrorText message={error} />
          <Submit disabled={busy}>Registrierung abschließen</Submit>
        </Box>
      )}

      {current === 'login' && (
        <Box direction="Column" gap="400">
          <Text size="T300">Ihr Konto ist angelegt. Sie werden angemeldet …</Text>
          {loginState.status === AsyncStatus.Error && (
            <ErrorText message="Die Anmeldung hat nicht funktioniert. Bitte schließen Sie die App und öffnen Sie sie noch einmal." />
          )}
        </Box>
      )}

      <Overlay
        open={busy || loginState.status === AsyncStatus.Loading || loginState.status === AsyncStatus.Success}
        backdrop={<OverlayBackdrop />}
      >
        <OverlayCenter>
          <Spinner variant="Secondary" size="600" />
        </OverlayCenter>
      </Overlay>
    </Box>
  );
}
