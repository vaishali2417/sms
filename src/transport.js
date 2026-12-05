export function sendRequest(path, { body, ...options }) {
  return fetch(`/api${path}`, {
    ...options,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
