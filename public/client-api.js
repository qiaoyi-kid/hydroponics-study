const apiBase = (globalThis.STUDY_CONFIG?.apiBase || '').replace(/\/$/, '');
const crossOrigin = Boolean(apiBase) && new URL(apiBase).origin !== location.origin;
const storageKey = 'study-session:' + (apiBase || location.origin) + location.pathname;
let memoryToken = null;

function sessionToken() {
  try {
    return sessionStorage.getItem(storageKey) || memoryToken;
  } catch {
    return memoryToken;
  }
}

function newSessionToken() {
  const uuid = () => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  };
  memoryToken = uuid() + uuid();
  try {
    sessionStorage.setItem(storageKey, memoryToken);
  } catch {
    // The current page can continue when the browser denies session storage.
  }
  return memoryToken;
}

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  if (crossOrigin) {
    let token = sessionToken();
    if (path === 'assign' && !token) token = newSessionToken();
    if (token) headers.set('Authorization', 'Bearer ' + token);
  }
  try {
    return await fetch(apiBase + '/api/' + path, {
      ...options,
      headers,
      credentials: crossOrigin ? 'omit' : 'same-origin'
    });
  } catch {
    throw new Error('当前网络无法连接实验的数据服务器。请稍后重试，或将此情况反馈给研究成员。');
  }
}
