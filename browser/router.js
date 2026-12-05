const dispatch = Symbol('dispatch');
const segments = (path) => path.split('/').filter(Boolean);

function match(route, path, prefix) {
  if (route.length > path.length || (!prefix && route.length !== path.length)) return null;
  const params = {};
  for (let i = 0; i < route.length; i++) {
    if (route[i].startsWith(':')) params[route[i].slice(1)] = decodeURIComponent(path[i]);
    else if (route[i] !== path[i]) return null;
  }
  return params;
}

export function Router({ mergeParams = false } = {}) {
  const layers = [];
  const router = {
    use(path, ...handlers) {
      if (typeof path !== 'string') return router.use('/', path, ...handlers);
      layers.push({ path: segments(path), handlers });
      return router;
    },
    async [dispatch](req, res, path, inherited) {
      for (const layer of layers) {
        if (layer.method && layer.method !== req.method) continue;
        const params = match(layer.path, path, !layer.method);
        if (!params) continue;
        const previous = req.params;
        req.params = { ...(mergeParams ? inherited : {}), ...params };
        try {
          for (const handler of layer.handlers) {
            if (handler[dispatch]) {
              await handler[dispatch](req, res, path.slice(layer.path.length), req.params);
            } else {
              let continued = false;
              await handler(req, res, () => { continued = true; });
              if (!continued && !res.response) throw new Error('Demo route did not produce a response.');
            }
            if (res.response) return;
          }
        } finally {
          req.params = previous;
        }
      }
    },
  };
  for (const method of ['GET', 'POST', 'PUT', 'PATCH']) {
    router[method.toLowerCase()] = (path, ...handlers) => {
      layers.push({ path: segments(path), method, handlers });
      return router;
    };
  }
  return router;
}

export async function handle(router, url, { method = 'GET', body, headers = {} }) {
  const req = { method, body, query: Object.fromEntries(url.searchParams), get: (name) => new Headers(headers).get(name) };
  const responseHeaders = new Headers();
  let status = 200;
  const res = {
    status(code) { status = code; return res; },
    json(data) {
      responseHeaders.set('content-type', 'application/json');
      return res.end(JSON.stringify(data));
    },
    type(type) {
      responseHeaders.set('content-type', type === 'pdf' ? 'application/pdf' : type);
      return res;
    },
    attachment(filename) {
      responseHeaders.set('content-disposition', `attachment; filename="${filename}"`);
      return res;
    },
    end(data) {
      res.response = new Response(data, { status, headers: responseHeaders });
      return res;
    },
  };
  await router[dispatch](req, res, segments(url.pathname), {});
  return res.response ?? res.status(404).json({ error: 'API route not found.' }).response;
}
