const configured = (import.meta.env.VITE_SERVER_URL || '').trim();

function resolveWsUrl() {
  if (configured) return configured.replace(/\/+$/, '');
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.hostname}:2567`;
}

function toHttpUrl(wsUrl) {
  return wsUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
}

export const WS_SERVER_URL = resolveWsUrl();
export const HTTP_SERVER_URL = toHttpUrl(WS_SERVER_URL);
