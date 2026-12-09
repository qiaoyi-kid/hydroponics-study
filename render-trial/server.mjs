import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import {pathToFileURL} from 'node:url';

const upstreamDefault = 'https://hydroponics-listening-study-1208.kkkkid.chatgpt.site';
const apiPaths = new Set([
  '/api/state', '/api/assign', '/api/audio', '/api/start', '/api/event',
  '/api/end', '/api/submit', '/api/exit', '/api/admin/login',
  '/api/admin/logout', '/api/admin/results', '/api/admin/export', '/api/admin/rows'
]);
const staticFiles = new Set([
  '/index.html', '/admin.html', '/app.js', '/admin.js', '/client-api.js',
  '/style.css', '/hero.webp', '/test.wav'
]);
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.wav': 'audio/wav'
};

function sendJSON(response, status, body) {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'});
  response.end(JSON.stringify(body));
}

export function createStudyHandler({publicDirectory, serviceToken, publicOrigin, upstream = upstreamDefault, fetcher = fetch}) {
  const upstreamURL = new URL(upstream);
  if (upstreamURL.protocol !== 'https:' || upstreamURL.username || upstreamURL.password) {
    throw new Error('The upstream must be an HTTPS origin without embedded credentials.');
  }
  const configuredOrigin = publicOrigin ? new URL(publicOrigin).origin : undefined;

  return async (request, response) => {
    try {
      const origin = configuredOrigin || 'http://' + request.headers.host;
      const url = new URL(request.url, origin);
      if (url.pathname === '/healthz') {
        sendJSON(response, serviceToken ? 200 : 503, {ok: Boolean(serviceToken)});
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        if (!apiPaths.has(url.pathname)) {
          sendJSON(response, 404, {error: '接口不存在。'});
          return;
        }
        if (request.headers.origin && request.headers.origin !== origin) {
          sendJSON(response, 403, {error: '请求来源有误。'});
          return;
        }
        if (!['GET', 'POST'].includes(request.method)) {
          sendJSON(response, 405, {error: '请求方法有误。'});
          return;
        }
        if (!serviceToken) {
          sendJSON(response, 503, {error: '收数服务尚未完成配置。'});
          return;
        }

        const chunks = [];
        let size = 0;
        for await (const chunk of request) {
          size += chunk.length;
          if (size > 8192) {
            sendJSON(response, 413, {error: '请求过大。'});
            return;
          }
          chunks.push(chunk);
        }
        const headers = new Headers({
          'OAI-Sites-Authorization': 'Bearer ' + serviceToken,
          'Origin': upstreamURL.origin
        });
        for (const name of ['content-type', 'authorization']) {
          if (request.headers[name]) headers.set(name, request.headers[name]);
        }
        const cookies = (request.headers.cookie || '').split(';')
          .map(value => value.trim())
          .filter(value => /^(study_session|study_admin)=/.test(value));
        if (cookies.length) headers.set('Cookie', cookies.join('; '));

        const target = new URL(url.pathname + url.search, upstreamURL.origin);
        const result = await fetcher(target, {
          method: request.method,
          headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
          redirect: 'manual',
          signal: AbortSignal.timeout(25000)
        });
        const contentType = result.headers.get('content-type') || '';
        let expectedType = 'application/json';
        if (url.pathname === '/api/audio') expectedType = 'audio/';
        if (url.pathname === '/api/admin/export') expectedType = 'text/csv';
        const redirected = result.status >= 300 && result.status < 400;
        const validSuccess = result.ok && contentType.startsWith(expectedType);
        const validError = !result.ok && contentType.startsWith('application/json');
        if (redirected || (!validSuccess && !validError)) {
          sendJSON(response, 502, {error: '收数服务暂时无法连接，请稍后重试。'});
          return;
        }

        const outputHeaders = {'content-type': contentType, 'cache-control': 'no-store'};
        const disposition = result.headers.get('content-disposition');
        if (disposition) outputHeaders['content-disposition'] = disposition;
        const outputCookies = result.headers.getSetCookie()
          .filter(value => /^(study_session|study_admin)=/.test(value))
          .map(value => value.replace(/;\s*domain=[^;]+/ig, ''));
        if (outputCookies.length) outputHeaders['set-cookie'] = outputCookies;
        const body = Buffer.from(await result.arrayBuffer());
        response.writeHead(result.status, outputHeaders);
        response.end(body);
        return;
      }

      if (!['GET', 'HEAD'].includes(request.method)) {
        sendJSON(response, 405, {error: '请求方法有误。'});
        return;
      }
      if (url.pathname === '/config.js') {
        response.writeHead(200, {'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store'});
        response.end("globalThis.STUDY_CONFIG = {apiBase: ''};\n");
        return;
      }
      let file = url.pathname;
      if (file === '/') file = '/index.html';
      if (file === '/admin') file = '/admin.html';
      if (!staticFiles.has(file)) {
        sendJSON(response, 404, {error: '页面不存在。'});
        return;
      }
      const content = await readFile(resolve(publicDirectory, '.' + file));
      response.writeHead(200, {'content-type': mimeTypes[extname(file)], 'cache-control': 'no-store'});
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      console.error('Study gateway request failed:', error.name);
      if (!response.headersSent) sendJSON(response, 502, {error: '连接收数服务超时或中断，请稍后重试。'});
      else response.destroy();
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const publicDirectory = resolve(import.meta.dirname, '../public');
  const handler = createStudyHandler({
    publicDirectory,
    serviceToken: process.env.STUDY_UPSTREAM_SERVICE_TOKEN,
    publicOrigin: process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_ORIGIN
  });
  const port = Number(process.env.PORT || 10000);
  createServer(handler).listen(port, '0.0.0.0', () => console.log('Study gateway listening on port', port));
}
