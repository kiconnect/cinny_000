import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  FormValues,
  MedicationFormFields,
  MedicationFormScreen,
  fillText,
  formValuesValid,
  initialFormValues,
  resolveMedicationForm,
} from './medicationForm';

const DIALOG_EVENT = 'io.kiconnect.medication_dialog';
const ACTION_EVENT = 'io.kiconnect.medication_action';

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
  stage?: 'beneficiary' | 'relative_details' | 'method' | 'selection' | string;
  session_id?: string;
  initial_query?: string;
  query?: string;
  results?: MedicationItem[];
  selected?: MedicationItem[];
  previous?: MedicationItem[];
  hidden_previous?: MedicationItem[];
  beneficiary?: MedicationBeneficiary;
  error?: string;
  // Optionale Beschreibung des Formulars, siehe medicationForm.tsx.
  form?: unknown;
};

type MedicationDialogProps = {
  room: Room;
};

export function MedicationDialogView({ room }: MedicationDialogProps) {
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
  const [activeList, setActiveList] = useState<'previous' | 'search' | 'selected'>('previous');
  const [showHidden, setShowHidden] = useState(false);
  const [localError, setLocalError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [confirmRemoveId, setConfirmRemoveId] = useState<string>();
  const [extraValues, setExtraValues] = useState<FormValues>({});
  const lastSentQuery = useRef('');
  const form = useMemo(
    () => resolveMedicationForm(content.form, content.beneficiary),
    [content.form, content.beneficiary]
  );
  const t = (key: string, values?: Record<string, string | number>) =>
    fillText(form.texts[key] ?? key, values);
  const maxNotice = t('selection.max_reached');
  const pending =
    !locallySubmitted &&
    isPatientRoom(room) &&
    getRoomOwner(room) === mx.getUserId() &&
    (content.protocol === 1 || content.protocol === 2) &&
    content.status === 'pending' &&
    sessionId.length > 0;

  useEffect(() => {
    const nextQuery = content.query ?? content.initial_query ?? '';
    setQuery(nextQuery);
    lastSentQuery.current = nextQuery;
    setLocalError(undefined);
    setNotice(undefined);
    setConfirmRemoveId(undefined);
  }, [room.roomId, sessionId, dialogEventId, content.beneficiary]);

  useEffect(() => {
    setSubmitting(false);
    setHideCandidate(undefined);
    setActiveList('previous');
    setShowHidden(false);
    setLocallySubmitted(false);
    setNotice(undefined);
    setConfirmRemoveId(undefined);
    setExtraValues(initialFormValues(form.selection.extra));
    // Die Zusatzfelder werden je Sitzung einmal vorbelegt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.roomId, sessionId]);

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
      setLocalError(t('error.timeout'));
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
      setLocalError(error instanceof Error ? error.message : t('error.send'));
      return false;
    } finally {
      setSending(false);
    }
  };

  const maxPackages = (item: MedicationItem) => {
    const raw = item.max_request_packages ?? item.eko?.max_request_packages ?? 1;
    const value = Number.isFinite(Number(raw)) ? Number(raw) : 1;
    return Math.min(form.selection.max_packages, Math.max(1, Math.trunc(value)));
  };

  const packageCount = (item: MedicationItem) => {
    const value = Number.isFinite(Number(item.package_count)) ? Number(item.package_count) : 1;
    return Math.min(maxPackages(item), Math.max(1, Math.trunc(value)));
  };

  const packageLabel = (count: number) => (count === 1 ? t('package.one') : t('package.many'));

  const hasEkoInfo = (item: MedicationItem) =>
    item.eko !== undefined || Boolean(item.box || item.package_text || item.preferred_package);

  const ekoMatched = (item: MedicationItem) =>
    item.eko?.matched === true || item.box === 'G' || item.box === 'Y';

  const addMedication = (item: MedicationItem, source: 'previous' | 'search') => {
    if (form.selection.unreimbursed === 'block' && hasEkoInfo(item) && !ekoMatched(item)) {
      setNotice(t('selection.not_reimbursed'));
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
      setNotice(maxNotice);
      return;
    }
    void sendAction('set_package_count', {
      medication_id: item.id,
      package_count: Math.min(currentMax, Math.max(1, nextCount)),
    });
  };

  const decrementMedication = (item: MedicationItem) => {
    const current = packageCount(item);
    if (current <= 1) {
      setConfirmRemoveId(item.id);
      setNotice(undefined);
      return;
    }
    setPackageCount(item, current - 1);
  };

  const removeMedication = (medicationId: string) => {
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
      ? t('eko.missing')
      : matched
      ? [box, rule, packageText].filter(Boolean).join(' · ')
      : t('eko.none');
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

  const renderSelectedItem = (item: MedicationItem) => {
    const count = packageCount(item);
    const currentMax = maxPackages(item);
    const confirmRemove = confirmRemoveId === item.id;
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
        <Text style={{ overflowWrap: 'anywhere' }}>{item.name}</Text>
        {renderEkoBadge(item)}
        <Box gap="200" alignItems="Center" style={{ flexWrap: 'wrap' }}>
          <Button
            variant="Secondary"
            disabled={sending}
            aria-label={count <= 1 ? `${item.name} entfernen` : `${item.name} eine Packung weniger`}
            onClick={() => decrementMedication(item)}
            style={{
              minWidth: 44,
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
              backgroundColor: '#ffffff',
              color: '#111111',
              borderColor: '#8b8b8b',
            }}
          >
            +
          </Button>
        </Box>
        {currentMax <= 1 && <Text size="T200">{t('selection.single_package')}</Text>}
        {confirmRemove && (
          <Box
            direction="Column"
            gap="100"
            style={{ padding: 10, border: '1px solid #922536', borderRadius: 8 }}
          >
            <Text>{t('selection.remove_confirm')}</Text>
            <Box gap="200" justifyContent="End">
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => setConfirmRemoveId(undefined)}
                style={{ backgroundColor: '#ffffff', color: '#111111' }}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="Secondary"
                disabled={sending}
                onClick={() => removeMedication(item.id)}
                style={{ backgroundColor: '#ffffff', color: '#111111', borderColor: '#922536' }}
              >
                {t('selection.remove')}
              </Button>
            </Box>
          </Box>
        )}
      </Box>
    );
  };

  const submitSelection = async () => {
    setSubmitting(true);
    const extra = form.selection.extra.length > 0 ? { values: extraValues } : {};
    if (!(await sendAction('submit', extra))) {
      setSubmitting(false);
    }
  };

  // Aktion aus einem beschriebenen Schritt; „close“ schließt den Dialog, weil es im Chat weitergeht.
  const runFormAction = async (
    action: string,
    payload: Record<string, unknown>,
    close: boolean
  ) => {
    if (close) setLocallySubmitted(true);
    if (!(await sendAction(action, payload)) && close) {
      setLocallySubmitted(false);
    }
  };

  useEffect(() => {
    if (!pending || query === lastSentQuery.current) return undefined;
    const timeout = window.setTimeout(() => {
      lastSentQuery.current = query;
      void sendAction('search', { query });
    }, 400);
    return () => window.clearTimeout(timeout);
    // sendAction intentionally uses the current Matrix client and session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, query, sessionId]);

  if (!pending) return null;

  if (content.stage !== 'selection') {
    const screen = (content.stage && form.screens[content.stage]) || form.screens.method;
    return (
      <MedicationFormScreen
        key={`${sessionId}:${screen.id}`}
        screen={screen}
        disabled={sending}
        error={localError ?? content.error}
        cancelLabel={t('cancel')}
        onAction={(action, payload, close) => {
          runFormAction(action, payload, close);
        }}
        onCancel={() => {
          sendAction('cancel');
        }}
      />
    );
  }

  const results = Array.isArray(content.results) ? content.results : [];
  const selected = Array.isArray(content.selected) ? content.selected : [];
  const previous = Array.isArray(content.previous) ? content.previous : [];
  const hiddenPrevious = Array.isArray(content.hidden_previous) ? content.hidden_previous : [];
  const selectedIds = new Set(selected.map((item) => item.id));

  const formatDate = (timestamp: number | undefined) => {
    if (!timestamp) return '';
    return new Intl.DateTimeFormat('de-AT').format(new Date(timestamp * 1000));
  };

  const showPrevious = form.selection.lists.includes('previous');
  const showSearch = form.selection.lists.includes('search');
  const fallbackList = showPrevious ? 'previous' : 'search';
  const currentList =
    (activeList === 'previous' && !showPrevious) || (activeList === 'search' && !showSearch)
      ? fallbackList
      : activeList;
  const extraValid = formValuesValid(form.selection.extra, extraValues);

  const tabStyle = (active: boolean) => ({
    flex: '1 1 120px',
    minHeight: 44,
    backgroundColor: '#ffffff',
    color: '#111111',
    border: `2px solid ${active ? '#1e7f93' : '#8b8b8b'}`,
    borderRadius: 8,
  });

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
            aria-labelledby="medication-dialog-title"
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
                height: '100%',
                minHeight: 0,
                boxSizing: 'border-box',
                backgroundColor: '#ffffff',
                color: '#111111',
              }}
            >
              <Box direction="Column" gap="100" style={{ flexShrink: 0 }}>
                <Text id="medication-dialog-title" size="H4">
                  {t('selection.title')}
                </Text>
              </Box>

              <Box gap="100" style={{ flexWrap: 'wrap', flexShrink: 0 }}>
                {showPrevious && (
                  <Button
                    style={tabStyle(currentList === 'previous')}
                    onClick={() => setActiveList('previous')}
                  >
                    {t('selection.tab.previous', { count: previous.length })}
                  </Button>
                )}
                {showSearch && (
                  <Button
                    style={tabStyle(currentList === 'search')}
                    onClick={() => setActiveList('search')}
                  >
                    {t('selection.tab.search')}
                  </Button>
                )}
                <Button
                  style={tabStyle(currentList === 'selected')}
                  onClick={() => setActiveList('selected')}
                >
                  {t('selection.tab.selected', { count: selected.length })}
                </Button>
              </Box>

              {currentList === 'search' && (
                <input
                  type="search"
                  value={query}
                  onChange={(evt: ChangeEvent<HTMLInputElement>) =>
                    setQuery(evt.currentTarget.value)
                  }
                  placeholder={t('selection.search.placeholder')}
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
                  <Text>{t('selection.previous.hide_confirm', { name: hideCandidate.name })}</Text>
                  <Box gap="200" justifyContent="End">
                    <Button
                      variant="Secondary"
                      disabled={sending}
                      onClick={() => setHideCandidate(undefined)}
                    >
                      {t('cancel')}
                    </Button>
                    <Button
                      variant="Secondary"
                      disabled={sending}
                      onClick={async () => {
                        if (await sendAction('hide_previous', { medication_id: hideCandidate.id }))
                          setHideCandidate(undefined);
                      }}
                    >
                      {t('selection.previous.hide')}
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
                  <Text
                    style={{
                      flex: 1,
                      color: notice === maxNotice ? '#922536' : undefined,
                      fontWeight: notice === maxNotice ? 700 : undefined,
                    }}
                  >
                    {notice}
                  </Text>
                  <Button
                    variant="Secondary"
                    disabled={sending}
                    onClick={() => setNotice(undefined)}
                    style={{ backgroundColor: '#ffffff', color: '#111111' }}
                  >
                    {t('ok')}
                  </Button>
                </Box>
              )}

              <Box
                direction="Column"
                gap="300"
                style={{
                  overflowY: 'auto',
                  scrollbarGutter: 'stable',
                  maxHeight: currentList === 'previous' ? 320 : undefined,
                  flex: '1 1 auto',
                  minHeight: 0,
                  paddingRight: 2,
                }}
              >
                {currentList === 'previous' && (
                  <Box direction="Column" gap="100" style={{ flex: '0 0 auto', padding: 0 }}>
                    <Text size="L400">{t('selection.previous.title')}</Text>
                    <Text>{t('selection.previous.hint')}</Text>
                    {previous.length === 0 && <Text>{t('selection.previous.empty')}</Text>}
                    {previous
                      .filter((item) => !selectedIds.has(item.id))
                      .map((item) => (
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
                              t('selection.previous.last', {
                                date: formatDate(item.last_requested_at),
                              })
                            )}
                          </Button>
                          <Button
                            variant="Secondary"
                            disabled={sending}
                            aria-label={`${item.name} aus Bisherige entfernen`}
                            title={t('selection.previous.hide_title')}
                            onClick={() => setHideCandidate(item)}
                            style={{ minWidth: 44, backgroundColor: '#ffffff', color: '#111111' }}
                          >
                            <Icon size="50" src={Icons.Delete} />
                          </Button>
                        </Box>
                      ))}
                    {hiddenPrevious.length > 0 && (
                      <Button
                        variant="Secondary"
                        onClick={() => setShowHidden((value) => !value)}
                        style={{ backgroundColor: '#ffffff', color: '#111111' }}
                      >
                        {showHidden
                          ? t('selection.hidden.close')
                          : t('selection.hidden.show', { count: hiddenPrevious.length })}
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
                          {t('selection.hidden.restore', { name: item.name })}
                        </Button>
                      ))}
                  </Box>
                )}

                {currentList === 'search' && (
                  <Box direction="Column" gap="100" style={{ flex: '0 0 auto', padding: 0 }}>
                    <Text size="L400">{t('selection.search.title')}</Text>
                    {query.trim().length < 2 && <Text>{t('selection.search.min')}</Text>}
                    {query.trim().length >= 2 && results.length === 0 && !sending && (
                      <Text>{t('selection.search.empty')}</Text>
                    )}
                    {results
                      .filter((item) => !selectedIds.has(item.id))
                      .map((item) => (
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
                          {renderMedicationButtonContent(item, t('selection.search.add'))}
                        </Button>
                      ))}
                  </Box>
                )}

                {currentList === 'selected' && (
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
                    <Text size="L400">{t('selection.list.title')}</Text>
                    {selected.length === 0 && <Text>{t('selection.list.empty')}</Text>}
                    {selected.map((item) => renderSelectedItem(item))}
                  </Box>
                )}
              </Box>

              {currentList !== 'selected' && selected.length > 0 && (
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
                  <Text size="L400">
                    {t('selection.summary.title', { count: selected.length })}
                  </Text>
                  {selected.map((item) => renderSelectedItem(item))}
                </Box>
              )}

              <Box direction="Column" gap="200" style={{ flex: '0 0 auto' }}>
                {form.selection.extra.length > 0 && (
                  <MedicationFormFields
                    elements={form.selection.extra}
                    values={extraValues}
                    disabled={sending}
                    onChange={(id, value) =>
                      setExtraValues((current) => ({ ...current, [id]: value }))
                    }
                  />
                )}
                <Text size="T200">{t('selection.closing')}</Text>
                <Button
                  variant="Primary"
                  disabled={sending || selected.length === 0 || !extraValid}
                  onClick={() => void submitSelection()}
                  style={{
                    width: '100%',
                    minHeight: 48,
                    backgroundColor: '#ffffff',
                    border: '2px solid #1e7f93',
                    borderRadius: 8,
                    color: '#111111',
                  }}
                >
                  {submitting ? t('selection.submitting') : t('selection.submit')}
                </Button>
                <Button
                  variant="Secondary"
                  disabled={sending}
                  onClick={() => sendAction('cancel')}
                  style={{
                    width: '100%',
                    minHeight: 48,
                    backgroundColor: '#ffffff',
                    color: '#111111',
                    border: '2px solid #6f6f6f',
                    borderRadius: 8,
                  }}
                >
                  {t('cancel')}
                </Button>
              </Box>
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
