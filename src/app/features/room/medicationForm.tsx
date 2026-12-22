import React, { useState } from 'react';
import FocusTrap from 'focus-trap-react';
import { Box, Button, Dialog, Overlay, OverlayBackdrop, OverlayCenter, Text } from 'folds';

// Rezeptanforderung: Die Bausteine des Formulars sind fest eingebaut. Welche Schritte,
// Felder, Texte und Auswahlmöglichkeiten erscheinen, kann der Bot im Dialog-Ereignis
// unter „form“ beschreiben. Ohne Beschreibung gilt der eingebaute Stand.
// Die Beschreibung enthält nur Daten, keinen Code: Unbekanntes wird ausgelassen.
// Schnittstelle: siehe MEDICATION_FORM.md in diesem Ordner.

export const MEDICATION_FORM_VERSION = 1;

const MAX_ELEMENTS = 30;
const MAX_OPTIONS = 40;
const MAX_SCREENS = 20;
const MAX_TEXT = 600;
const MAX_LABEL = 160;
const MAX_ID = 64;

export type FormTone = 'normal' | 'small' | 'warning';
export type FormCheck = 'svnr' | 'digits' | 'date' | 'email' | 'phone';
export type FormValue = string | boolean;
export type FormValues = Record<string, FormValue>;

export type FormInfoElement = { type: 'info'; text: string; tone: FormTone };
export type FormChoiceElement = {
  type: 'choice';
  id: string;
  label: string;
  value: string;
  icon?: 'upload';
  action?: string;
  param?: string;
  close: boolean;
};
export type FormTextElement = {
  type: 'text';
  id: string;
  label: string;
  placeholder?: string;
  required: boolean;
  input: 'text' | 'numeric' | 'tel' | 'email';
  check?: FormCheck;
  min_length?: number;
  max_length?: number;
  autocomplete?: string;
  multiline: boolean;
  value: string;
};
export type FormSelectElement = {
  type: 'select';
  id: string;
  label: string;
  options: { value: string; label: string }[];
  required: boolean;
  value: string;
};
export type FormCheckboxElement = {
  type: 'checkbox';
  id: string;
  label: string;
  required: boolean;
  value: boolean;
};
export type FormDateElement = {
  type: 'date';
  id: string;
  label: string;
  required: boolean;
  value: string;
};
export type FormInputElement =
  | FormTextElement
  | FormSelectElement
  | FormCheckboxElement
  | FormDateElement;
export type FormElement = FormInfoElement | FormChoiceElement | FormInputElement;

export type FormScreen = {
  id: string;
  title: string;
  text?: string;
  elements: FormElement[];
  submit_label?: string;
  submit_action?: string;
  submit_flat: boolean;
  cancel: boolean;
  cancel_label?: string;
};

export type MedicationListName = 'previous' | 'search';

export type MedicationSelectionOptions = {
  extra: FormElement[];
  max_packages: number;
  unreimbursed: 'block' | 'allow';
  lists: MedicationListName[];
};

export type MedicationForm = {
  texts: Record<string, string>;
  screens: Record<string, FormScreen>;
  selection: MedicationSelectionOptions;
};

export type MedicationFormBeneficiary = {
  relative_first_name?: string;
  relative_last_name?: string;
  relative_social_insurance_number?: string;
};

export const DEFAULT_MEDICATION_TEXTS: Record<string, string> = {
  cancel: 'Abbrechen',
  ok: 'OK',
  'error.send': 'Die Medikamentenauswahl konnte nicht gesendet werden.',
  'error.timeout':
    'Noch keine Bestätigung erhalten. Bitte prüfen Sie den Chat, bevor Sie erneut fortfahren.',
  'package.one': 'Packung',
  'package.many': 'Packungen',
  'eko.missing': 'EKO-Info fehlt',
  'eko.none': 'nicht im EKO',
  'selection.title': 'Medikamente auswählen',
  'selection.tab.previous': 'Bisherige ({count})',
  'selection.tab.search': 'Neu suchen',
  'selection.tab.selected': 'Ausgewählt ({count})',
  'selection.search.placeholder': 'Medikament suchen',
  'selection.search.title': 'Suchergebnisse',
  'selection.search.min': 'Geben Sie mindestens zwei Zeichen ein.',
  'selection.search.empty': 'Kein passendes Medikament gefunden.',
  'selection.search.add': 'hinzufügen',
  'selection.previous.title': 'Bisher angeforderte Medikamente',
  'selection.previous.hint': 'Tippen Sie ein Medikament an, um es auszuwählen.',
  'selection.previous.empty': 'Noch keine bisherigen Medikamente vorhanden.',
  'selection.previous.last': '· zuletzt {date}',
  'selection.previous.hide_confirm':
    '{name} aus „Bisherige“ entfernen? Frühere Anforderungen bleiben dokumentiert.',
  'selection.previous.hide': 'Entfernen',
  'selection.previous.hide_title': 'Aus Bisherige entfernen',
  'selection.hidden.show': 'Ausgeblendete anzeigen ({count})',
  'selection.hidden.close': 'Ausgeblendete schließen',
  'selection.hidden.restore': '{name} wieder anzeigen',
  'selection.list.title': 'Anforderungsliste',
  'selection.list.empty': 'Noch kein Medikament ausgewählt.',
  'selection.summary.title': 'Ausgewählte Medikamente ({count})',
  'selection.closing':
    'Ihre Medikamentenauswahl ist vollständig? Im Chat geht es mit der Zusammenfassung und gegebenenfalls einer Rückfrage weiter.',
  'selection.submit': 'Bestellung im Chat abschließen',
  'selection.submitting': 'Auswahl wird übernommen …',
  'selection.max_reached': 'Maximum erreicht.',
  'selection.not_reimbursed': 'Dieses Medikament wird von der Krankenversicherung nicht erstattet.',
  'selection.single_package': 'Für dieses Medikament ist aktuell nur 1 Packung auswählbar.',
  'selection.remove_confirm': 'Medikament aus der Anforderungsliste entfernen?',
  'selection.remove': 'Entfernen',
};

const ALLOWED_AUTOCOMPLETE = [
  'off',
  'name',
  'given-name',
  'family-name',
  'tel',
  'email',
  'bday',
  'street-address',
  'postal-code',
  'address-level2',
];
const ALLOWED_CHECKS: FormCheck[] = ['svnr', 'digits', 'date', 'email', 'phone'];
const ALLOWED_INPUTS: FormTextElement['input'][] = ['text', 'numeric', 'tel', 'email'];
const ALLOWED_TONES: FormTone[] = ['normal', 'small', 'warning'];
const NAME_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readText = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.slice(0, max);
};

const readName = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > MAX_ID) return undefined;
  return NAME_PATTERN.test(value) ? value : undefined;
};

const readLength = (value: unknown): number | undefined => {
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.min(2000, Math.max(0, Math.trunc(number)));
};

const readElement = (raw: unknown): FormElement | undefined => {
  if (!isRecord(raw)) return undefined;
  if (raw.type === 'info') {
    const text = readText(raw.text, MAX_TEXT);
    if (!text) return undefined;
    const tone = ALLOWED_TONES.find((item) => item === raw.tone) ?? 'normal';
    return { type: 'info', text, tone };
  }

  const id = readName(raw.id);
  const label = readText(raw.label, MAX_LABEL);
  if (!id || !label) return undefined;
  const required = raw.required === true;

  if (raw.type === 'choice') {
    const value = typeof raw.value === 'string' ? raw.value.slice(0, MAX_LABEL) : id;
    return {
      type: 'choice',
      id,
      label,
      value,
      icon: raw.icon === 'upload' ? 'upload' : undefined,
      action: readName(raw.action),
      param: readName(raw.param),
      close: raw.close === true,
    };
  }
  if (raw.type === 'text') {
    return {
      type: 'text',
      id,
      label,
      placeholder: readText(raw.placeholder, MAX_LABEL),
      required,
      input: ALLOWED_INPUTS.find((item) => item === raw.input) ?? 'text',
      check: ALLOWED_CHECKS.find((item) => item === raw.check),
      min_length: readLength(raw.min_length),
      max_length: readLength(raw.max_length),
      autocomplete: ALLOWED_AUTOCOMPLETE.find((item) => item === raw.autocomplete),
      multiline: raw.multiline === true,
      value: typeof raw.value === 'string' ? raw.value.slice(0, 2000) : '',
    };
  }
  if (raw.type === 'select') {
    if (!Array.isArray(raw.options)) return undefined;
    const options = raw.options
      .slice(0, MAX_OPTIONS)
      .map((option) => {
        if (!isRecord(option) || typeof option.value !== 'string') return undefined;
        const optionLabel = readText(option.label, MAX_LABEL);
        if (!optionLabel) return undefined;
        return { value: option.value.slice(0, MAX_LABEL), label: optionLabel };
      })
      .filter((option): option is { value: string; label: string } => option !== undefined);
    if (options.length === 0) return undefined;
    const value = options.some((option) => option.value === raw.value) ? String(raw.value) : '';
    return { type: 'select', id, label, options, required, value };
  }
  if (raw.type === 'checkbox') {
    return { type: 'checkbox', id, label, required, value: raw.value === true };
  }
  if (raw.type === 'date') {
    const value =
      typeof raw.value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.value) ? raw.value : '';
    return { type: 'date', id, label, required, value };
  }
  return undefined;
};

const readElements = (raw: unknown): FormElement[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw
    .slice(0, MAX_ELEMENTS)
    .map(readElement)
    .filter((element): element is FormElement => {
      if (!element) return false;
      if (element.type === 'info') return true;
      if (seen.has(element.id)) return false;
      seen.add(element.id);
      return true;
    });
};

const readScreen = (id: string, raw: unknown): FormScreen | undefined => {
  if (!isRecord(raw)) return undefined;
  const title = readText(raw.title, MAX_LABEL);
  const elements = readElements(raw.elements);
  if (!title || elements.length === 0) return undefined;
  return {
    id,
    title,
    text: readText(raw.text, MAX_TEXT),
    elements,
    submit_label: readText(raw.submit_label, MAX_LABEL),
    submit_action: readName(raw.submit_action),
    submit_flat: raw.submit_flat === true,
    cancel: raw.cancel !== false,
    cancel_label: readText(raw.cancel_label, MAX_LABEL),
  };
};

const defaultScreens = (beneficiary?: MedicationFormBeneficiary): Record<string, FormScreen> => ({
  beneficiary: {
    id: 'beneficiary',
    title: 'Für wen ist das Rezept?',
    text: 'Bitte wählen Sie aus, für wen die Medikamente benötigt werden.',
    elements: [
      {
        type: 'choice',
        id: 'self',
        label: 'Für mich selbst',
        value: 'self',
        action: 'set_beneficiary',
        param: 'medication_for',
        close: false,
      },
      {
        type: 'choice',
        id: 'relative',
        label: 'Für eine angehörige Person',
        value: 'relative',
        action: 'set_beneficiary',
        param: 'medication_for',
        close: false,
      },
    ],
    submit_flat: false,
    cancel: true,
  },
  relative_details: {
    id: 'relative_details',
    title: 'Daten der Person',
    text: 'Bitte geben Sie die Daten der Person ein, für die das Rezept benötigt wird.',
    elements: [
      {
        type: 'text',
        id: 'first_name',
        label: 'Vorname',
        required: true,
        input: 'text',
        autocomplete: 'given-name',
        multiline: false,
        value: beneficiary?.relative_first_name ?? '',
      },
      {
        type: 'text',
        id: 'last_name',
        label: 'Familienname',
        required: true,
        input: 'text',
        autocomplete: 'family-name',
        multiline: false,
        value: beneficiary?.relative_last_name ?? '',
      },
      {
        type: 'text',
        id: 'social_insurance_number',
        label: 'SV-Nummer',
        placeholder: '10-stellig',
        required: true,
        input: 'numeric',
        check: 'svnr',
        autocomplete: 'off',
        multiline: false,
        value: beneficiary?.relative_social_insurance_number ?? '',
      },
    ],
    submit_label: 'Weiter',
    submit_action: 'set_relative_details',
    submit_flat: true,
    cancel: true,
  },
  method: {
    id: 'method',
    title: 'Medikamente angeben',
    text: 'Wie möchten Sie Ihre Medikamente angeben?',
    elements: [
      {
        type: 'choice',
        id: 'photo',
        label: 'Foto der Medikamentenliste machen oder hochladen',
        value: 'photo',
        icon: 'upload',
        action: 'choose_method',
        param: 'method',
        close: true,
      },
      {
        type: 'choice',
        id: 'report',
        label: 'Befund mit den Medikamenten hochladen',
        value: 'report',
        icon: 'upload',
        action: 'choose_method',
        param: 'method',
        close: true,
      },
      {
        type: 'choice',
        id: 'list',
        label: 'Medikamente aus einer Liste auswählen',
        value: 'list',
        action: 'choose_method',
        param: 'method',
        close: false,
      },
    ],
    submit_flat: false,
    cancel: true,
  },
});

// Liest die Beschreibung des Bots und ergänzt sie um den eingebauten Stand.
export const resolveMedicationForm = (
  raw: unknown,
  beneficiary?: MedicationFormBeneficiary
): MedicationForm => {
  const form: MedicationForm = {
    texts: { ...DEFAULT_MEDICATION_TEXTS },
    screens: defaultScreens(beneficiary),
    selection: { extra: [], max_packages: 3, unreimbursed: 'block', lists: ['previous', 'search'] },
  };
  if (!isRecord(raw)) return form;
  if (Number(raw.version) > MEDICATION_FORM_VERSION) return form;

  if (isRecord(raw.texts)) {
    Object.keys(DEFAULT_MEDICATION_TEXTS).forEach((key) => {
      const text = readText((raw.texts as Record<string, unknown>)[key], MAX_TEXT);
      if (text) form.texts[key] = text;
    });
  }

  if (isRecord(raw.screens)) {
    Object.entries(raw.screens)
      .slice(0, MAX_SCREENS)
      .forEach(([key, value]) => {
        const id = readName(key);
        if (!id || id === 'selection') return;
        const screen = readScreen(id, value);
        if (screen) form.screens[id] = screen;
      });
  }

  if (isRecord(raw.selection)) {
    const { selection } = raw;
    form.selection.extra = readElements(selection.extra).filter(
      (element) => element.type !== 'choice'
    );
    const maxPackages = Number(selection.max_packages);
    if (Number.isFinite(maxPackages)) {
      form.selection.max_packages = Math.min(9, Math.max(1, Math.trunc(maxPackages)));
    }
    if (selection.unreimbursed === 'allow') form.selection.unreimbursed = 'allow';
    if (Array.isArray(selection.lists)) {
      const lists = (['previous', 'search'] as MedicationListName[]).filter((name) =>
        (selection.lists as unknown[]).includes(name)
      );
      if (lists.length > 0) form.selection.lists = lists;
    }
  }
  return form;
};

export const fillText = (text: string, values: Record<string, string | number> = {}): string =>
  text.replace(/\{([a-z_]+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match
  );

export const isInputElement = (element: FormElement): element is FormInputElement =>
  element.type !== 'info' && element.type !== 'choice';

export const initialFormValues = (elements: FormElement[]): FormValues => {
  const values: FormValues = {};
  elements.filter(isInputElement).forEach((element) => {
    values[element.id] = element.value;
  });
  return values;
};

const CHECK_PATTERNS: Record<Exclude<FormCheck, 'svnr'>, RegExp> = {
  digits: /^\d+$/,
  date: /^\d{1,2}\.\d{1,2}\.\d{4}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^[+\d][\d\s/()-]{4,}$/,
};

const inputValid = (element: FormInputElement, value: FormValue | undefined): boolean => {
  if (element.type === 'checkbox') return !element.required || value === true;
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return !element.required;
  if (element.type === 'select') return element.options.some((option) => option.value === text);
  if (element.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(text);
  if (element.min_length !== undefined && text.length < element.min_length) return false;
  if (element.max_length !== undefined && text.length > element.max_length) return false;
  if (element.check === 'svnr') return text.replace(/\D/g, '').length === 10;
  if (element.check) return CHECK_PATTERNS[element.check].test(text);
  return true;
};

export const formValuesValid = (elements: FormElement[], values: FormValues): boolean =>
  elements.filter(isInputElement).every((element) => inputValid(element, values[element.id]));

const dialogStyle = {
  width: 'min(560px, calc(100vw - 24px))',
  maxHeight: 'calc(100dvh - 24px)',
  overflowY: 'auto' as const,
  backgroundColor: '#ffffff',
  color: '#111111',
};

const choiceStyle = {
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

const inputStyle = {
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

const submitStyle = {
  width: '100%',
  minHeight: 48,
  backgroundColor: '#ffffff',
  border: '2px solid #1e7f93',
  borderRadius: 8,
  color: '#111111',
};

const cancelStyle = {
  width: '100%',
  minHeight: 48,
  backgroundColor: '#ffffff',
  color: '#111111',
  border: '2px solid #6f6f6f',
  borderRadius: 8,
};

const labelStyle = { display: 'flex', flexDirection: 'column' as const, gap: 6 };

function UploadIcon() {
  return (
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
}

type MedicationFormFieldsProps = {
  elements: FormElement[];
  values: FormValues;
  disabled: boolean;
  onChange: (id: string, value: FormValue) => void;
  onChoice?: (choice: FormChoiceElement) => void;
};

// Zeichnet die Bausteine einer Beschreibung: Hinweise, Auswahlknöpfe und Eingabefelder.
export function MedicationFormFields({
  elements,
  values,
  disabled,
  onChange,
  onChoice,
}: MedicationFormFieldsProps) {
  const tall = elements.some((element) => element.type === 'choice' && element.icon);
  return (
    <>
      {elements.map((element, index) => {
        if (element.type === 'info') {
          return (
            <Text
              // eslint-disable-next-line react/no-array-index-key
              key={`info-${index}`}
              size={element.tone === 'small' ? 'T200' : undefined}
              style={{
                color: element.tone === 'warning' ? '#922536' : undefined,
                whiteSpace: 'pre-line',
                overflowWrap: 'anywhere',
              }}
            >
              {element.text}
            </Text>
          );
        }
        if (element.type === 'choice') {
          if (!onChoice) return null;
          return (
            <Button
              key={element.id}
              variant="Secondary"
              disabled={disabled}
              onClick={() => onChoice(element)}
              style={{ ...choiceStyle, minHeight: tall ? 64 : 56 }}
            >
              {element.icon === 'upload' && <UploadIcon />}
              {element.label}
            </Button>
          );
        }
        const value = values[element.id];
        if (element.type === 'checkbox') {
          return (
            <label
              key={element.id}
              style={{ display: 'flex', gap: 10, alignItems: 'flex-start', minHeight: 44 }}
            >
              <input
                type="checkbox"
                checked={value === true}
                disabled={disabled}
                onChange={(evt) => onChange(element.id, evt.currentTarget.checked)}
                style={{ width: 22, height: 22, flex: '0 0 auto', marginTop: 2 }}
              />
              <Text style={{ overflowWrap: 'anywhere' }}>{element.label}</Text>
            </label>
          );
        }
        const text = typeof value === 'string' ? value : '';
        if (element.type === 'select') {
          return (
            <Box key={element.id} direction="Column" gap="100" role="radiogroup">
              <Text>{element.label}</Text>
              {element.options.map((option) => (
                <label
                  key={option.value}
                  style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}
                >
                  <input
                    type="radio"
                    name={`medication-form-${element.id}`}
                    checked={text === option.value}
                    disabled={disabled}
                    onChange={() => onChange(element.id, option.value)}
                    style={{ width: 22, height: 22, flex: '0 0 auto' }}
                  />
                  <Text style={{ overflowWrap: 'anywhere' }}>{option.label}</Text>
                </label>
              ))}
            </Box>
          );
        }
        if (element.type === 'date') {
          return (
            <label key={element.id} style={labelStyle}>
              <Text>{element.label}</Text>
              <input
                type="date"
                value={text}
                disabled={disabled}
                onChange={(evt) => onChange(element.id, evt.currentTarget.value)}
                style={inputStyle}
              />
            </label>
          );
        }
        return (
          <label key={element.id} style={labelStyle}>
            <Text>{element.label}</Text>
            {element.multiline ? (
              <textarea
                value={text}
                rows={3}
                maxLength={element.max_length}
                placeholder={element.placeholder}
                onChange={(evt) => onChange(element.id, evt.currentTarget.value)}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            ) : (
              <input
                value={text}
                inputMode={element.input}
                maxLength={element.max_length}
                autoComplete={element.autocomplete ?? 'off'}
                placeholder={element.placeholder}
                onChange={(evt) => onChange(element.id, evt.currentTarget.value)}
                style={inputStyle}
              />
            )}
          </label>
        );
      })}
    </>
  );
}

type MedicationFormScreenProps = {
  screen: FormScreen;
  disabled: boolean;
  error?: string;
  cancelLabel: string;
  onAction: (action: string, payload: Record<string, unknown>, close: boolean) => void;
  onCancel: () => void;
};

// Ein Schritt der Rezeptanforderung, gezeichnet aus einer Beschreibung.
export function MedicationFormScreen({
  screen,
  disabled,
  error,
  cancelLabel,
  onAction,
  onCancel,
}: MedicationFormScreenProps) {
  const [values, setValues] = useState<FormValues>(() => initialFormValues(screen.elements));
  const titleId = `medication-form-${screen.id}-title`;
  const hasInputs = screen.elements.some(isInputElement);
  const showSubmit = hasInputs || Boolean(screen.submit_label);

  const handleChoice = (choice: FormChoiceElement) => {
    if (choice.action) {
      onAction(choice.action, { [choice.param ?? 'choice']: choice.value }, choice.close);
      return;
    }
    onAction('form_choice', { screen_id: screen.id, choice: choice.value, values }, choice.close);
  };

  const handleSubmit = () => {
    if (screen.submit_action) {
      onAction(screen.submit_action, screen.submit_flat ? { ...values } : { values }, false);
      return;
    }
    onAction('form_submit', { screen_id: screen.id, values }, false);
  };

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
            aria-labelledby={titleId}
            style={dialogStyle}
          >
            <Box
              direction="Column"
              gap="300"
              style={{ padding: 20, backgroundColor: '#ffffff', color: '#111111' }}
            >
              <Box direction="Column" gap="100">
                <Text id={titleId} size="H4">
                  {screen.title}
                </Text>
                {screen.text && <Text style={{ whiteSpace: 'pre-line' }}>{screen.text}</Text>}
              </Box>
              <MedicationFormFields
                elements={screen.elements}
                values={values}
                disabled={disabled}
                onChange={(id, value) => setValues((current) => ({ ...current, [id]: value }))}
                onChoice={handleChoice}
              />
              {error && <Text style={{ color: '#922536' }}>{error}</Text>}
              {showSubmit && (
                <Button
                  variant="Primary"
                  disabled={disabled || !formValuesValid(screen.elements, values)}
                  onClick={handleSubmit}
                  style={submitStyle}
                >
                  {screen.submit_label ?? 'Weiter'}
                </Button>
              )}
              {screen.cancel && (
                <Button
                  variant="Secondary"
                  disabled={disabled}
                  onClick={onCancel}
                  style={cancelStyle}
                >
                  {screen.cancel_label ?? cancelLabel}
                </Button>
              )}
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
