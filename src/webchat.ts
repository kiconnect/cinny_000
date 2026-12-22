// Only the embedded DEV client may use the SMS session and its logout handler.
export const webchat =
  __KICONNECT_DEV_DEPLOYMENT__ &&
  ['devwebchat.kiconnect.at', '127.0.0.1'].includes(location.hostname) &&
  document.body.dataset.webchat === 'dev';
export function webLogout() {
  window.dispatchEvent(new Event('webchat-logout'));
}
