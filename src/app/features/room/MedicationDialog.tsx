import React, { ChangeEvent, useEffect, useRef, useState } from 'react';
import FocusTrap from 'focus-trap-react';
import {
  Box,
  Button,
  Dialog,
  Icon,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Text,
} from 'folds';
import type { Room } from 'matrix-js-sdk/src/matrix';
import { StateEvent } from '../../../types/matrix/room';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useStateEvent } from '../../hooks/useStateEvent';
import { getRoomOwner, isPatientRoom } from '../../kiconnect/logic/roomState';

const DIALOG_EVENT = 'io.kiconnect.medication_dialog';
const ACTION_EVENT = 'io.kiconnect.medication_action';
const MAX_PACKAGES_NOTICE = 'Maximum erreicht.';

type EkoPackage = {
  eeko_id?: string;
  authorization_number?: string;
  name?: string;
  box?: string;
  package_text?: string;
  max_request_packages?: number;
  reimbursement_rule?: string;
};

type EkoInfo = {
  matched?: boolean;
  match_status?: string;
  packages?: EkoPackage[];
  preferred_package?: EkoPackage | null;
  box?: string | null;
  reimbursement_rule?: string | null;
  max_request_packages?: number;
};

type MedicationItem = {
  id: string;
  name: string;
  package_count?: number;
  max_request_packages?: number;
  package_text?: string;
  box?: string;
  reimbursement_rule?: string;
  preferred_package?: EkoPackage;
  eko?: EkoInfo;
  last_requested_at?: number;
  request_count?: number;
};

type MedicationBeneficiary = {
  medication_for?: 'self' | 'relative' | 'unclear' | string;
  relative_relation?: string;
  relative_first_name?: string;
  relative_last_name?: string;
  relative_social_insurance_number?: string;
};

type MedicationDialogContent = {
  protocol?: number;
  status?: string;
  stage?: 'beneficiary' | 'relative_details' | 'method' | 'selection';
  session_id?: string;
  initial_query?: string;
  query?: string;
  results?: MedicationItem[];
  selected?: MedicationItem[];
  previous?: MedicationItem[];
  hidden_previous?: MedicationItem[];
  beneficiary?: MedicationBeneficiary;
  error?: string;
};

function MedicationFrame({
  inline,
  title,
  style,
  children,
}: {
  inline: boolean;
  title: string;
  style: React.CSSProperties;
  children: React.ReactElement;
}) {
  if (inline)
    return (
      <section aria-labelledby={title} className="wc-form">
        {children}
      </section>
    );
  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            escapeDeactivates: false,
            clickOutsideDeactivates: false,
            initialFocus: false,
          }}
        >
          <Dialog
            variant="Surface"
            role="dialog"
            aria-modal="true"
            aria-labelledby={title}
            style={style}
          >
            {children}
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}

type MedicationDialogProps = {
  onCancel?: () => void;
  inline?: boolean;
  room: Room;
};

export function MedicationDialogView({ room, inline = false, onCancel }: MedicationDialogProps) {
  const mx = useMatrixClient();
  const dialogEvent =
    useStateEvent(room, DIALOG_EVENT as StateEvent) ??
    room.currentState.getStateEvents(DIALOG_EVENT, '');
  const content = (dialogEvent?.getContent?.() ?? {}) as MedicationDialogContent;
  const dialogEventId = dialogEvent?.getId?.() ?? '';
  const sessionId = content.session_id ?? '';

  const [query, setQuery] = useState('');
  const [networkSending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const sending = networkSending || submitting;
  const [hideCandidate, setHideCandidate] = useState<MedicationItem>();
  const [locallySubmitted, setLocallySubmitted] = useState(false);
  const [activeList, setActiveList] = useState<'previous' | 'search' | 'selected'>(
    inline ? 'search' : 'previous'
  );
  const [showHidden, setShowHidden] = useState(false);
  const [localError, setLocalError] = useState<string>();
  const [limitItemId, setLimitItemId] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [confirmRemoveId, setConfirmRemoveId] = useState<string>();
  const [relativeFirstName, setRelativeFirstName] = useState('');
  const [relativeLastName, setRelativeLastName] = useState('');
  const [relativeSvnr, setRelativeSvnr] = useState('');
  const lastSentQuery = useRef('');
  const pending =
    !locallySubmitted &&
    isPatientRoom(room) &&
    getRoomOwner(room) === mx.getUserId() &&
    (content.protocol === 1 || content.protocol === 2) &&
    content.status === 'pending' &&
    sessionId.length > 0;

  useEffect(() => {
    const nextQuery = content.query ?? content.initial_query ?? '';
    // A reply to an earlier search must not replace text still being typed.
    if (!inline || content.stage !== 'selection') {
      setQuery(nextQuery);
      lastSentQuery.current = nextQuery;
    }
    setLocalError(undefined);
    setNotice(undefined);
    setConfirmRemoveId(undefined);
    setRelativeFirstName(content.beneficiary?.relative_first_name ?? '');
    setRelativeLastName(content.beneficiary?.relative_last_name ?? '');
    setRelativeSvnr(content.beneficiary?.relative_social_insurance_number ?? '');
  }, [
    room.roomId,
    sessionId,
    dialogEventId,
    content.beneficiary,
    content.stage,
    content.query,
    content.initial_query,
    inline,
  ]);

  useEffect(() => {
    if (inline) {
      setQuery('');
      lastSentQuery.current = '';
    }
    setSubmitting(false);
    setHideCandidate(undefined);
    setActiveList(inline ? 'search' : 'previous');
    setShowHidden(false);
    setLocallySubmitted(false);
    setNotice(undefined);
    setConfirmRemoveId(undefined);
    setLimitItemId(undefined);
  }, [room.roomId, sessionId, inline]);

  useEffect(() => {
    if (!submitting) return undefined;
    if (content.status === 'resolved') {
      setSubmitting(false);
      window.dispatchEvent(
        new CustomEvent('kiconnect.medication.completed', {
          detail: { roomId: room.roomId },
        })
      );
      return undefined;
    }
    if (content.error) {
      setSubmitting(false);
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setSubmitting(false);
      setLocalError(
        'Noch keine Bestätigung erhalten. Bitte prüfen Sie den Chat, bevor Sie erneut fortfahren.'
      );
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, [submitting, content.status, content.error, room.roomId]);

  const sendAction = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!sessionId) return false;
    setSending(true);
    setLocalError(undefined);
    try {
      await mx.sendEvent(room.roomId, ACTION_EVENT, {
        protocol: 1,
        session_id: sessionId,
        action,
        ...extra,
      });
      return true;
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : 'Die Medikamentenauswahl konnte nicht gesendet werden.'
      );
      return false;
    } finally {
      setSending(false);
    }
  };

  const maxPackages = (item: MedicationItem) => {
    const raw = item.max_request_packages ?? item.eko?.max_request_packages ?? 1;
    const value = Number.isFinite(Number(raw)) ? Number(raw) : 1;
    return Math.min(3, Math.max(1, Math.trunc(value)));
  };

  const packageCount = (item: MedicationItem) => {
    const value = Number.isFinite(Number(item.package_count)) ? Number(item.package_count) : 1;
    return Math.min(maxPackages(item), Math.max(1, Math.trunc(value)));
  };

  const packageLabel = (count: number) => (count === 1 ? 'Packung' : 'Packungen');

  const hasEkoInfo = (item: MedicationItem) =>
    item.eko !== undefined || Boolean(item.box || item.package_text || item.preferred_package);

  const ekoMatched = (item: MedicationItem) =>
    item.eko?.matched === true || item.box === 'G' || item.box === 'Y';

  const addMedication = (item: MedicationItem, source: 'previous' | 'search') => {
    if (hasEkoInfo(item) && !ekoMatched(item)) {
      setNotice('Dieses Medikament wird von der Krankenversicherung nicht erstattet.');
      setConfirmRemoveId(undefined);
      return;
    }
    setQuery('');
    lastSentQuery.current = '';
    void sendAction('add', {
      medication_id: item.id,
      package_count: packageCount(item),
      selection_source: source,
    });
  };

  const setPackageCount = (item: MedicationItem, nextCount: number) => {
    const currentMax = maxPackages(item);
    if (nextCount > currentMax) {
      setLimitItemId(item.id);
      setConfirmRemoveId(undefined);
      return;
    }
    setLimitItemId(undefined);
    void sendAction('set_package_count', {
      medication_id: item.id,
      package_count: Math.min(currentMax, Math.max(1, nextCount)),
    });
  };

  const decrementMedication = (item: MedicationItem) => {
    const current = packageCount(item);
    if (current <= 1) {
      setLimitItemId(undefined);
      setConfirmRemoveId(item.id);
      setNotice(undefined);
      return;
    }
    setPackageCount(item, current - 1);
  };

  const removeMedication = (medicationId: string) => {
    setLimitItemId(undefined);
    setConfirmRemoveId(undefined);
    void sendAction('remove', { medication_id: medicationId });
  };

  const renderEkoBadge = (item: MedicationItem) => {
    const box =
      item.box ||
      item.eko?.box ||
      item.preferred_package?.box ||
      item.eko?.preferred_package?.box ||
      '';
    const rule =
      item.reimbursement_rule ||
      item.eko?.reimbursement_rule ||
      item.preferred_package?.reimbursement_rule ||
      item.eko?.preferred_package?.reimbursement_rule ||
      '';
    const packageText =
      item.package_text ||
      item.preferred_package?.package_text ||
      item.eko?.preferred_package?.package_text ||
      '';
    const known = hasEkoInfo(item);
    const matched = ekoMatched(item);
    const color = box === 'G' ? '#2f8f46' : box === 'Y' ? '#b7791f' : '#6b7280';
    const label = !known
      ? 'EKO-Info fehlt'
      : matched
      ? [box, rule, packageText].filter(Boolean).join(' · ')
      : 'nicht im EKO';
    return (
      <span
        style={{
          display: 'inline-flex',
          flex: '0 0 auto',
          width: 'fit-content',
          maxWidth: '100%',
          minHeight: 22,
          padding: '3px 8px',
          borderRadius: 999,
          backgroundColor: color,
          color: '#ffffff',
          fontSize: 12,
          lineHeight: '16px',
          overflowWrap: 'anywhere',
          whiteSpace: 'normal',
          alignItems: 'center',
        }}
      >
        {label}
      </span>
    );
  };

  const renderMedicationButtonContent = (item: MedicationItem, suffix?: string) => (
    <span
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        alignItems: 'flex-start',
        width: '100%',
        minWidth: 0,
      }}
    >
      <span style={{ display: 'block', lineHeight: '20px', overflowWrap: 'anywhere' }}>
        {suffix ? `${item.name} ${suffix}` : item.name}
      </span>
      {renderEkoBadge(item)}
    </span>
  );

  const renderRemoveButton = (item: MedicationItem, source: 'previous' | 'selected') => (
    <button
      type="button"
      disabled={sending}
      aria-label={`${item.name} aus der ${source === 'previous' ? 'Liste' : 'Anfrage'} entfernen`}
      onClick={() => {
        if (source === 'previous') {
          sendAction('hide_previous', { medication_id: item.id });
        } else {
          removeMedication(item.id);
        }
      }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        minHeight: 44,
        gap: 5,
        fontSize: 14,
        fontWeight: 600,
        color: '#982b39',
        background: 'transparent',
        border: 0,
        padding: '4px 2px',
      }}
    >
      <Icon size="50" src={Icons.Delete} />
      Entfernen
    </button>
  );

  const renderSelectedItem = (item: MedicationItem) => {
    const count = packageCount(item);
    const currentMax = maxPackages(item);
    const confirmRemove = confirmRemoveId === item.id;
    const showLimit = limitItemId === item.id && count === currentMax;
    return (
      <Box
        key={item.id}
        direction="Column"
        gap="100"
        style={{
          flex: '0 0 auto',
          padding: '8px 0',
          borderBottom: '1px solid rgba(139, 139, 139, 0.35)',
        }}
      >
        <Box alignItems="Center" gap="100" style={{ justifyContent: 'space-between' }}>
          <Text style={{ overflowWrap: 'anywhere', minWidth: 0, fontWeight: 600 }}>
            {item.name}
          </Text>
          {inline && renderRemoveButton(item, 'selected')}
        </Box>
        {renderEkoBadge(item)}
        <div
          style={{
            display: 'grid',
            justifyItems: 'center',
            alignSelf: 'flex-start',
            maxWidth: '100%',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <Button
              variant="Secondary"
              disabled={sending}
              aria-label={
                count <= 1 ? `${item.name} entfernen` : `${item.name} eine Packung weniger`
              }
              onClick={() => decrementMedication(item)}
              style={{
                minWidth: 44,
                minHeight: 44,
                padding: 0,
                backgroundColor: '#ffffff',
                color: '#111111',
                borderColor: '#8b8b8b',
              }}
            >
              −
            </Button>
            <Text style={{ minWidth: 96, textAlign: 'center' }}>
              {count} {packageLabel(count)}
            </Text>
            <Button
              variant="Secondary"
              disabled={sending}
              aria-label={`${item.name} eine Packung mehr`}
              onClick={() => setPackageCount(item, count + 1)}
              style={{
                minWidth: 44,
                minHeight: 44,
                padding: 0,
                backgroundColor: '#ffffff',
                color: '#111111',
                borderColor: '#8b8b8b',
              }}
            >
              +
            </Button>
          </div>
          {showLimit && (
            <span
              role="status"
              style={{
                color: '#8b2737',
                background: '#fff0ee',
                fontSize: 14,
                fontWeight: 700,
                lineHeight: 1.3,
                padding: '4px 8px',
                borderRadius: 8,
                textAlign: 'center',
              }}
            >
              {MAX_PACKAGES_NOTICE}
            </span>
          )}
        </div>
        {currentMax <= 1 && !showLimit && (
          <Text size="T200">Für dieses Medikament ist aktuell nur 1 Packung auswählbar.</Text>
        )}
        {confirmRemove && (
          <Box
            direction="Column"
            gap="100"
            style={{ padding: 10, border: '1px solid #922536', borderRadius: 8 }}
          >
            <Text>Medikament aus der Anforderungsliste entfernen?</Text>
            <Box gap="200" justifyContent="End">
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => setConfirmRemoveId(undefined)}
                style={{ backgroundColor: '#ffffff', color: '#111111' }}
              >
                Abbrechen
              </Button>
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => removeMedication(item.id)}
                style={{ backgroundColor: '#ffffff', color: '#111111', borderColor: '#922536' }}
              >
                Entfernen
              </Button>
            </Box>
          </Box>
        )}
      </Box>
    );
  };

  const cancelSelection = async () => {
    if (await sendAction('cancel')) onCancel?.();
  };

  const submitSelection = async () => {
    setSubmitting(true);
    if (!(await sendAction('submit'))) {
      setSubmitting(false);
    }
  };

  const chooseBeneficiary = async (medicationFor: 'self' | 'relative') => {
    await sendAction('set_beneficiary', { medication_for: medicationFor });
  };

  const submitRelativeDetails = async () => {
    await sendAction('set_relative_details', {
      first_name: relativeFirstName,
      last_name: relativeLastName,
      social_insurance_number: relativeSvnr,
    });
  };

  const chooseInputMethod = async (method: 'photo' | 'report' | 'list') => {
    if (method !== 'list') setLocallySubmitted(true);
    if (!(await sendAction('choose_method', { method })) && method !== 'list') {
      setLocallySubmitted(false);
    }
  };

  useEffect(() => {
    if (!pending || query === lastSentQuery.current) return undefined;
    if (inline && (activeList !== 'search' || query.trim().length < 2)) return undefined;
    const timeout = window.setTimeout(() => {
      lastSentQuery.current = query;
      void sendAction('search', { query });
    }, 400);
    return () => window.clearTimeout(timeout);
    // sendAction intentionally uses the current Matrix client and session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, query, sessionId, inline, activeList]);

  if (!pending) return null;

  const baseDialogStyle = {
    width: 'min(560px, calc(100vw - 24px))',
    maxHeight: 'calc(100dvh - 24px)',
    overflowY: 'auto' as const,
    backgroundColor: '#ffffff',
    color: '#111111',
  };

  const formButtonStyle = {
    width: '100%',
    minHeight: 56,
    height: 'auto',
    flexShrink: 0,
    overflowWrap: 'anywhere' as const,
    lineHeight: 1.35,
    justifyContent: 'flex-start',
    whiteSpace: 'normal' as const,
    textAlign: 'left' as const,
    padding: '12px 16px',
    backgroundColor: '#ffffff',
    color: '#111111',
    border: '2px solid #1e7f93',
    borderRadius: 10,
  };

  const textInputStyle = {
    width: '100%',
    minHeight: 44,
    border: '2px solid rgba(127, 127, 127, 0.55)',
    borderRadius: 8,
    padding: '8px 12px',
    font: 'inherit',
    background: '#ffffff',
    color: '#111111',
    boxSizing: 'border-box' as const,
  };

  if (content.stage === 'beneficiary') {
    return (
      <MedicationFrame
        inline={inline}
        title="medication-beneficiary-dialog-title"
        style={baseDialogStyle}
      >
        <Box
          direction="Column"
          gap="300"
          style={{ padding: 20, backgroundColor: '#ffffff', color: '#111111' }}
        >
          <Box direction="Column" gap="100">
            <Text id="medication-beneficiary-dialog-title" size="H4">
              Für wen ist das Rezept?
            </Text>
            <Text>Bitte wählen Sie aus, für wen die Medikamente benötigt werden.</Text>
          </Box>
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={() => void chooseBeneficiary('self')}
            style={formButtonStyle}
          >
            Für mich selbst
          </Button>
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={() => void chooseBeneficiary('relative')}
            style={formButtonStyle}
          >
            Für eine angehörige Person
          </Button>
          {(localError || content.error) && (
            <Text style={{ color: '#922536' }}>{localError ?? content.error}</Text>
          )}
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={cancelSelection}
            style={{
              width: '100%',
              minHeight: 48,
              backgroundColor: '#ffffff',
              color: '#111111',
              border: '2px solid #6f6f6f',
              borderRadius: 8,
            }}
          >
            Abbrechen
          </Button>
        </Box>
      </MedicationFrame>
    );
  }

  if (content.stage === 'relative_details') {
    const svnrValid = relativeSvnr.replace(/\D/g, '').length === 10;
    return (
      <MedicationFrame
        inline={inline}
        title="medication-relative-dialog-title"
        style={baseDialogStyle}
      >
        <Box
          direction="Column"
          gap="300"
          style={{ padding: 20, backgroundColor: '#ffffff', color: '#111111' }}
        >
          <Box direction="Column" gap="100">
            <Text id="medication-relative-dialog-title" size="H4">
              Daten der Person
            </Text>
            <Text>Bitte geben Sie die Daten der Person ein, für die das Rezept benötigt wird.</Text>
          </Box>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Text>Vorname</Text>
            <input
              value={relativeFirstName}
              onChange={(evt) => setRelativeFirstName(evt.currentTarget.value)}
              autoComplete="given-name"
              style={textInputStyle}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Text>Familienname</Text>
            <input
              value={relativeLastName}
              onChange={(evt) => setRelativeLastName(evt.currentTarget.value)}
              autoComplete="family-name"
              style={textInputStyle}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Text>SV-Nummer</Text>
            <input
              value={relativeSvnr}
              onChange={(evt) => setRelativeSvnr(evt.currentTarget.value)}
              inputMode="numeric"
              autoComplete="off"
              placeholder="10-stellig"
              style={textInputStyle}
            />
          </label>
          {(localError || content.error) && (
            <Text style={{ color: '#922536' }}>{localError ?? content.error}</Text>
          )}
          <Button
            variant="Primary"
            disabled={
              sending || !relativeFirstName.trim() || !relativeLastName.trim() || !svnrValid
            }
            onClick={() => void submitRelativeDetails()}
            style={{
              width: '100%',
              minHeight: 48,
              backgroundColor: '#ffffff',
              border: '2px solid #1e7f93',
              borderRadius: 8,
              color: '#111111',
            }}
          >
            Weiter
          </Button>
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={cancelSelection}
            style={{
              width: '100%',
              minHeight: 48,
              backgroundColor: '#ffffff',
              color: '#111111',
              border: '2px solid #6f6f6f',
              borderRadius: 8,
            }}
          >
            Abbrechen
          </Button>
        </Box>
      </MedicationFrame>
    );
  }

  if (content.stage !== 'selection') {
    const methodButtonStyle = {
      width: '100%',
      minHeight: 64,
      justifyContent: 'flex-start',
      whiteSpace: 'normal' as const,
      textAlign: 'left' as const,
      padding: '12px 16px',
      backgroundColor: '#ffffff',
      color: '#111111',
      border: '2px solid #1e7f93',
      borderRadius: 10,
    };
    const renderUploadIcon = () => (
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          flex: '0 0 auto',
          width: 28,
          height: 28,
          marginRight: 12,
          alignItems: 'center',
          justifyContent: 'center',
          border: '2px solid #1e7f93',
          borderRadius: '50%',
          color: '#1e7f93',
          fontSize: 24,
          lineHeight: 1,
        }}
      >
        +
      </span>
    );

    return (
      <MedicationFrame
        inline={inline}
        title="medication-method-dialog-title"
        style={baseDialogStyle}
      >
        <Box
          direction="Column"
          gap="300"
          style={{ padding: 20, backgroundColor: '#ffffff', color: '#111111' }}
        >
          <Box direction="Column" gap="100">
            <Text id="medication-method-dialog-title" size="H4">
              Medikamente angeben
            </Text>
            <Text>
              {inline
                ? 'Suchen Sie im Katalog oder wählen Sie aus Ihren bisherigen Medikamenten.'
                : 'Wie möchten Sie Ihre Medikamente angeben?'}
            </Text>
          </Box>

          {!inline && (
            <>
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => void chooseInputMethod('photo')}
                style={methodButtonStyle}
              >
                {renderUploadIcon()}
                Foto der Medikamentenliste machen oder hochladen
              </Button>
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => void chooseInputMethod('report')}
                style={methodButtonStyle}
              >
                {renderUploadIcon()}
                Befund mit den Medikamenten hochladen
              </Button>
            </>
          )}
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={() => void chooseInputMethod('list')}
            style={methodButtonStyle}
          >
            Medikamente aus einer Liste auswählen
          </Button>

          {(localError || content.error) && (
            <Text style={{ color: '#922536' }}>{localError ?? content.error}</Text>
          )}

          <Button
            variant="Secondary"
            disabled={sending}
            onClick={cancelSelection}
            style={{
              width: '100%',
              minHeight: 48,
              backgroundColor: '#ffffff',
              color: '#111111',
              border: '2px solid #6f6f6f',
              borderRadius: 8,
            }}
          >
            Abbrechen
          </Button>
        </Box>
      </MedicationFrame>
    );
  }

  const results = Array.isArray(content.results) ? content.results : [];
  const selected = Array.isArray(content.selected) ? content.selected : [];
  const previous = Array.isArray(content.previous) ? content.previous : [];
  const hiddenPrevious = Array.isArray(content.hidden_previous) ? content.hidden_previous : [];
  const selectedIds = new Set(selected.map((item) => item.id));

  const pickerTitle = selected.length ? 'Ihre Rezeptanfrage' : 'Medikamente hinzufügen';
  const submitLabel = inline ? 'Auswahl im Chat senden' : 'Bestellung im Chat abschließen';
  const emptyHistoryMessage =
    hiddenPrevious.length > 0
      ? 'Alle bisherigen Medikamente sind ausgeblendet.'
      : 'Hier sind noch keine Medikamente gespeichert.';
  const visiblePrevious = previous.filter((item) => !selectedIds.has(item.id));
  const visibleResults = results.filter((item) => !selectedIds.has(item.id));
  const enoughLetters = query.trim().length >= 2;
  const currentResults =
    !inline || (content.query ?? '').trim().toLowerCase() === query.trim().toLowerCase();
  let searchHint = '';
  if (!enoughLetters) searchHint = 'Geben Sie mindestens zwei Zeichen ein.';
  else if (!currentResults && !content.error && !localError)
    searchHint = 'Medikamente werden gesucht …';
  else if (currentResults && !visibleResults.length && !sending)
    searchHint = results.length
      ? 'Bereits in Ihrer Anfrage.'
      : 'Kein passendes Medikament gefunden.';
  const formatDate = (timestamp: number | undefined) => {
    if (!timestamp) return '';
    return new Intl.DateTimeFormat('de-AT').format(new Date(timestamp * 1000));
  };

  const tabStyle = (active: boolean) => ({
    flex: '1 1 120px',
    minHeight: 44,
    backgroundColor: '#ffffff',
    color: '#111111',
    border: `2px solid ${active ? '#1e7f93' : '#8b8b8b'}`,
    borderRadius: 8,
  });

  return (
    <MedicationFrame
      inline={inline}
      title="medication-dialog-title"
      style={{
        width: 'min(680px, calc(100vw - 24px))',
        height: 'min(720px, calc(100dvh - 24px))',
        overflow: 'hidden',
        backgroundColor: '#ffffff',
        color: '#111111',
      }}
    >
      <Box
        direction="Column"
        gap="300"
        style={{
          padding: 20,
          height: inline ? 'auto' : '100%',
          minHeight: 0,
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          color: '#111111',
        }}
      >
        {inline && (
          <>
            <Text id="medication-dialog-title" size="H4">
              {pickerTitle}
            </Text>
            {selected.length > 0 && (
              <div
                style={{
                  border: '1px solid #92c9cc',
                  borderRadius: 12,
                  padding: '4px 14px',
                  background: '#f4fbfb',
                }}
              >
                {selected.map((item) => renderSelectedItem(item))}
              </div>
            )}
            <Button
              variant="Secondary"
              aria-expanded={activeList === 'previous'}
              onClick={() => {
                setHideCandidate(undefined);
                setActiveList(activeList === 'previous' ? 'search' : 'previous');
              }}
              style={{
                ...formButtonStyle,
                justifyContent: 'space-between',
                gap: 12,
                color: '#095c65',
                backgroundColor: activeList === 'previous' ? '#e5f6f5' : '#f5fbfb',
                minHeight: 50,
              }}
            >
              Bisher bestellte Medikamente
              <Icon
                size="50"
                src={activeList === 'previous' ? Icons.ChevronTop : Icons.ChevronBottom}
              />
            </Button>
          </>
        )}
        {!inline && (
          <>
            <Box direction="Column" gap="100" style={{ flexShrink: 0 }}>
              <Text id="medication-dialog-title" size="H4">
                Medikamente auswählen
              </Text>
            </Box>

            <Box gap="100" style={{ flexWrap: 'wrap', flexShrink: 0 }}>
              <Button
                style={tabStyle(activeList === 'previous')}
                onClick={() => setActiveList('previous')}
              >
                Bisherige ({previous.length})
              </Button>
              <Button
                style={tabStyle(activeList === 'search')}
                onClick={() => setActiveList('search')}
              >
                Neu suchen
              </Button>
              <Button
                style={tabStyle(activeList === 'selected')}
                onClick={() => setActiveList('selected')}
              >
                Ausgewählt ({selected.length})
              </Button>
            </Box>

            {activeList === 'search' && (
              <input
                type="search"
                value={query}
                onChange={(evt: ChangeEvent<HTMLInputElement>) => setQuery(evt.currentTarget.value)}
                placeholder="Medikament suchen"
                autoComplete="off"
                autoFocus
                style={{
                  width: '100%',
                  minHeight: 44,
                  border: '2px solid rgba(127, 127, 127, 0.55)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  font: 'inherit',
                  background: '#ffffff',
                  color: '#111111',
                }}
              />
            )}
          </>
        )}
        {(localError || content.error) && (
          <Text style={{ color: '#922536' }}>{localError ?? content.error}</Text>
        )}
        {hideCandidate && (
          <Box
            direction="Column"
            gap="200"
            style={{
              flexShrink: 0,
              padding: 12,
              border: '1px solid #922536',
              borderRadius: 8,
            }}
          >
            <Text>
              {hideCandidate.name} aus der Liste ausblenden? Frühere Anforderungen bleiben
              dokumentiert.
            </Text>
            <Box gap="200" justifyContent="End">
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => setHideCandidate(undefined)}
              >
                Abbrechen
              </Button>
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={async () => {
                  if (await sendAction('hide_previous', { medication_id: hideCandidate.id }))
                    setHideCandidate(undefined);
                }}
              >
                Entfernen
              </Button>
            </Box>
          </Box>
        )}
        {notice && (
          <Box
            gap="200"
            alignItems="Center"
            style={{ padding: 10, border: '1px solid #6b7280', borderRadius: 8 }}
          >
            <Text style={{ flex: 1 }}>{notice}</Text>
            <Button
              variant="Secondary"
              disabled={sending}
              onClick={() => setNotice(undefined)}
              style={{ backgroundColor: '#ffffff', color: '#111111' }}
            >
              OK
            </Button>
          </Box>
        )}

        <Box
          direction="Column"
          gap="300"
          style={{
            overflowY: 'auto',
            scrollbarGutter: inline ? 'auto' : 'stable',
            maxHeight: !inline && activeList === 'previous' ? 320 : undefined,
            flex: inline ? 'none' : '1 1 auto',
            minHeight: 0,
            paddingRight: 2,
          }}
        >
          {activeList === 'previous' && (
            <Box direction="Column" gap="100" style={{ flex: '0 0 auto', padding: 0 }}>
              {!inline && <Text size="L400">Bisher angeforderte Medikamente</Text>}
              {visiblePrevious.length > 0 ? (
                <Text>Tippen Sie auf ein Medikament, um es hinzuzufügen.</Text>
              ) : (
                <Text>
                  {previous.length
                    ? 'Alle angezeigten Medikamente sind bereits in Ihrer Anfrage.'
                    : emptyHistoryMessage}
                </Text>
              )}
              {visiblePrevious.map((item) => (
                <Box key={item.id} gap="100" alignItems="Center" style={{ flexShrink: 0 }}>
                  <Button
                    variant="Secondary"
                    disabled={sending}
                    onClick={() => addMedication(item, 'previous')}
                    style={{
                      flex: '1 1 0',
                      minWidth: 0,
                      justifyContent: 'flex-start',
                      flexShrink: 0,
                      minHeight: 74,
                      height: 'auto',
                      padding: '12px',
                      lineHeight: '20px',
                      whiteSpace: 'normal',
                      textAlign: 'left',
                      overflowWrap: 'anywhere',
                      backgroundColor: '#ffffff',
                      color: '#111111',
                      borderColor: '#8b8b8b',
                    }}
                  >
                    {renderMedicationButtonContent(
                      item,
                      item.last_requested_at
                        ? `· zuletzt ${formatDate(item.last_requested_at)}`
                        : ''
                    )}
                  </Button>
                  {inline ? (
                    renderRemoveButton(item, 'previous')
                  ) : (
                    <Button
                      variant="Secondary"
                      disabled={sending}
                      aria-label={`${item.name} aus der Liste ausblenden`}
                      title="Aus der Liste ausblenden"
                      onClick={() => setHideCandidate(item)}
                      style={{ minWidth: 44, backgroundColor: '#ffffff', color: '#111111' }}
                    >
                      <Icon size="50" src={Icons.Delete} />
                    </Button>
                  )}
                </Box>
              ))}
              {hiddenPrevious.length > 0 && (
                <Button
                  variant="Secondary"
                  onClick={() => setShowHidden((value) => !value)}
                  style={{ backgroundColor: '#ffffff', color: '#111111' }}
                >
                  {showHidden
                    ? 'Ausgeblendete schließen'
                    : `Ausgeblendete anzeigen (${hiddenPrevious.length})`}
                </Button>
              )}
              {showHidden &&
                hiddenPrevious.map((item) => (
                  <Button
                    key={item.id}
                    variant="Secondary"
                    disabled={sending}
                    onClick={() => sendAction('unhide_previous', { medication_id: item.id })}
                    style={{
                      flexShrink: 0,
                      minHeight: 44,
                      height: 'auto',
                      padding: '10px 12px',
                      lineHeight: 1.35,
                      backgroundColor: '#ffffff',
                      color: '#111111',
                      textAlign: 'left',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.name} wieder anzeigen
                  </Button>
                ))}
            </Box>
          )}

          {inline && (
            <label
              htmlFor="wc-medication-search"
              style={{ display: 'grid', gap: 8, fontWeight: 600, fontSize: 16, color: '#142d40' }}
            >
              Medikamentensuche
              <span style={{ position: 'relative', display: 'block' }}>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 13,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#156b74',
                    display: 'flex',
                    pointerEvents: 'none',
                  }}
                >
                  <Icon size="50" src={Icons.Search} />
                </span>
                <input
                  id="wc-medication-search"
                  type="search"
                  value={query}
                  autoComplete="off"
                  placeholder="Name eingeben"
                  onChange={(event) => {
                    setActiveList('search');
                    setHideCandidate(undefined);
                    setQuery(event.currentTarget.value);
                  }}
                  style={{
                    ...textInputStyle,
                    fontWeight: 400,
                    fontSize: 16,
                    paddingLeft: 42,
                    borderColor: '#729697',
                    minHeight: 50,
                  }}
                />
              </span>
            </label>
          )}
          {activeList === 'search' && (!inline || query.trim().length > 0) && (
            <Box
              direction="Column"
              gap="100"
              style={{ flex: '0 0 auto', padding: 0 }}
              aria-live="polite"
            >
              {!inline && <Text size="L400">Suchergebnisse</Text>}
              {searchHint && <Text>{searchHint}</Text>}
              {(!inline || (enoughLetters && currentResults)) &&
                visibleResults.map((item) => (
                  <Button
                    key={item.id}
                    variant="Secondary"
                    disabled={sending}
                    onClick={() => addMedication(item, 'search')}
                    style={{
                      justifyContent: 'flex-start',
                      flexShrink: 0,
                      minHeight: 74,
                      height: 'auto',
                      padding: '12px',
                      lineHeight: '20px',
                      textAlign: 'left',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      backgroundColor: '#ffffff',
                      color: '#111111',
                      borderColor: '#8b8b8b',
                    }}
                  >
                    {renderMedicationButtonContent(item, 'hinzufügen')}
                  </Button>
                ))}
            </Box>
          )}

          {!inline && activeList === 'selected' && (
            <Box
              direction="Column"
              gap="100"
              style={{
                flex: '0 0 auto',
                padding: 12,
                border: '2px solid #1e7f93',
                borderRadius: 10,
                backgroundColor: '#ffffff',
                color: '#111111',
              }}
            >
              <Text size="L400">Anforderungsliste</Text>
              {selected.length === 0 && <Text>Noch kein Medikament ausgewählt.</Text>}
              {selected.map((item) => renderSelectedItem(item))}
            </Box>
          )}
        </Box>

        {!inline && activeList !== 'selected' && selected.length > 0 && (
          <Box
            direction="Column"
            gap="100"
            style={{
              flex: '0 1 auto',
              maxHeight: '22vh',
              overflowY: 'auto',
              padding: 12,
              border: '2px solid #1e7f93',
              borderRadius: 10,
              backgroundColor: '#ffffff',
              color: '#111111',
            }}
          >
            <Text size="L400">Ausgewählte Medikamente ({selected.length})</Text>
            {selected.map((item) => renderSelectedItem(item))}
          </Box>
        )}

        <Box direction="Column" gap="200" style={{ flex: '0 0 auto' }}>
          {!inline && (
            <Text size="T200">
              Ihre Medikamentenauswahl ist vollständig? Im Chat geht es mit der Zusammenfassung und
              gegebenenfalls einer Rückfrage weiter.
            </Text>
          )}
          {(!inline || selected.length > 0) && (
            <Button
              variant="Primary"
              disabled={sending || selected.length === 0}
              onClick={submitSelection}
              style={{
                width: '100%',
                minHeight: 48,
                backgroundColor: inline ? '#096e73' : '#ffffff',
                border: '2px solid #1e7f93',
                borderRadius: 8,
                color: inline ? '#ffffff' : '#111111',
              }}
            >
              {submitting ? 'Auswahl wird gesendet …' : submitLabel}
            </Button>
          )}
          <Button
            variant="Secondary"
            disabled={sending}
            onClick={cancelSelection}
            style={{
              width: '100%',
              minHeight: 48,
              backgroundColor: '#ffffff',
              color: '#111111',
              border: '2px solid #6f6f6f',
              borderRadius: 8,
            }}
          >
            Abbrechen
          </Button>
        </Box>
      </Box>
    </MedicationFrame>
  );
}
