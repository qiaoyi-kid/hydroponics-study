const apiBase = (globalThis.STUDY_CONFIG?.apiBase || '').replace(/\/$/, '');
const crossOrigin = Boolean(apiBase) && new URL(apiBase).origin !== location.origin;
const storageKey = 'study-session:' + (apiBase || location.origin) + location.pathname;

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  if (crossOrigin) {
    let token = sessionStorage.getItem(storageKey);
    if (path === 'assign' && !token) {
      token = crypto.randomUUID() + crypto.randomUUID();
      sessionStorage.setItem(storageKey, token);
    }
    if (token) headers.set('Authorization', 'Bearer ' + token);
  }
  return fetch(apiBase + '/api/' + path, {
    ...options,
    headers,
    credentials: crossOrigin ? 'omit' : 'same-origin'
  });
}
