// Die Ordination, bei der sich ein Patient registriert, kommt aus dem Link (QR-Code) der Ordination.
// Derselbe Link steht auf der Homepage der Ordination; die App merkt sich die Kennung bis zur Registrierung.
const OID_PATTERN = /^([0-9]{6}|[a-z][a-z0-9-]{1,30})$/;
const APP_LINK_PATTERN = /^at\.kiconnect\.app:\/\/ordination\/([^/?#]+)\/?(?:[?#].*)?$/i;
const WEB_LINK_HOSTS = ['webchat.kiconnect.at', 'devwebchat.kiconnect.at'];
const STORAGE_KEY = 'kiconnect.registration.oid';

export const ORDINATION_EVENT = 'kiconnect-registration-ordination';

export const isOrdinationId = (value: string): boolean => OID_PATTERN.test(value);

/** Liest die Kennung aus dem Link der Ordination, aus dem Link der App oder aus der getippten Kennung. */
export const readOrdinationLink = (input: string): string | undefined => {
  const value = input.trim();
  if (isOrdinationId(value)) return value;
  const appLink = APP_LINK_PATTERN.exec(value);
  if (appLink) {
    const oid = decodeURIComponent(appLink[1]).toLowerCase();
    return isOrdinationId(oid) ? oid : undefined;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !WEB_LINK_HOSTS.includes(url.hostname.toLowerCase())) {
      return undefined;
    }
    const [first, ...rest] = url.pathname.split('/').filter(Boolean);
    return rest.length === 0 && first && isOrdinationId(first) ? first : undefined;
  } catch {
    return undefined;
  }
};

export const getStoredOrdination = (): string | undefined => {
  const oid = localStorage.getItem(STORAGE_KEY) ?? '';
  return isOrdinationId(oid) ? oid : undefined;
};

export const storeOrdination = (oid: string | undefined): void => {
  if (oid && isOrdinationId(oid)) localStorage.setItem(STORAGE_KEY, oid);
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(ORDINATION_EVENT));
};
