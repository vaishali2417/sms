import { useEffect, useState } from 'react';
import { sendRequest } from './transport.js';

export const browserDemo = import.meta.env.MODE === 'pages';

const sessionKey = 'bloom.demo.token';
export const readToken = () => sessionStorage.getItem(sessionKey);
export const writeToken = (token) => token ? sessionStorage.setItem(sessionKey, token) : sessionStorage.removeItem(sessionKey);

export async function api(path, { method = 'GET', body, pdf = false, signal } = {}) {
  const token = readToken();
  const response = await sendRequest(path, {
    method, signal,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body,
  });
  if (response.ok && pdf) return response.blob();
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(browserDemo ? 'The browser demo returned an unexpected response.' : 'Could not reach the demo API. Check that the server is running.');
  }
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token && !path.startsWith('/auth/')) window.dispatchEvent(new Event('bloom-session-expired'));
    throw new Error(data.error ?? 'Request failed.');
  }
  return data;
}

export const branchPath = (branch, path) => `/branches/${branch}${path}`;

export function useResource(path) {
  const [state, setState] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ path, version, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ path, version, error: error.message });
    });
    return () => controller.abort();
  }, [path, version]);
  const current = path && state.path === path && state.version === version ? state : { loading: Boolean(path) };
  return { ...current, reload: () => setVersion((value) => value + 1) };
}
