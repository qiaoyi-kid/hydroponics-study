import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {resolve} from 'node:path';
import {createStudyHandler} from './server.mjs';

const publicDirectory = process.env.STUDY_PUBLIC_DIRECTORY || resolve(import.meta.dirname, '../public');

async function invoke(handler, path, {method = 'GET', headers = {}, body = ''} = {}) {
  const request = Readable.from(body ? [Buffer.from(body)] : []);
  Object.assign(request, {url: path, method, headers: {host: 'study-test.onrender.com', ...headers}});
  const response = {
    status: undefined,
    headers: {},
    body: Buffer.alloc(0),
    headersSent: false,
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
      this.headersSent = true;
    },
    end(body) {
      this.body = Buffer.from(body || '');
    },
    destroy() {
      this.destroyed = true;
    }
  };
  await handler(request, response);
  return response;
}

function fixture(fetcher) {
  return createStudyHandler({
    publicDirectory,
    serviceToken: 'server-only-test-secret',
    publicOrigin: 'https://study-test.onrender.com',
    fetcher
  });
}

test('The participant page and config use a same-origin API', async () => {
  const handler = fixture();
  const index = await invoke(handler, '/');
  assert.equal(index.status, 200);
  assert.ok(index.body.toString().includes('client-api') || index.body.toString().includes('app.js'));
  const config = await invoke(handler, '/config.js');
  assert.ok(config.body.toString().includes("apiBase: ''"));
  assert.ok(!config.body.toString().includes('server-only-test-secret'));
});

test('The gateway forwards participant state and keeps service credentials server-side', async () => {
  let target;
  let sent;
  const handler = fixture(async (url, options) => {
    target = url;
    sent = options;
    return new Response('{"status":"ready"}', {
      headers: {
        'content-type': 'application/json',
        'set-cookie': 'study_session=trial-session; Path=/; HttpOnly; Secure; SameSite=Strict'
      }
    });
  });
  const response = await invoke(handler, '/api/assign', {
    method: 'POST',
    headers: {origin: 'https://study-test.onrender.com', 'content-type': 'application/json'},
    body: '{"id":"TRIAL01","consent":true}'
  });
  assert.equal(response.status, 200);
  assert.equal(target.origin, 'https://hydroponics-listening-study-1208.kkkkid.chatgpt.site');
  assert.equal(sent.headers.get('OAI-Sites-Authorization'), 'Bearer server-only-test-secret');
  assert.equal(sent.headers.get('origin'), target.origin);
  assert.ok(response.headers['set-cookie'][0].includes('trial-session'));
  assert.equal(response.headers['OAI-Sites-Authorization'], undefined);
  assert.ok(!response.body.toString().includes('server-only-test-secret'));
});

test('Requests preserve study cookies and authenticated CSV exports', async () => {
  const csv = '\ufeff"id","agreement"\r\n"TRIAL01","7"';
  const handler = fixture(async (url, options) => {
    assert.equal(options.headers.get('cookie'), 'study_admin=admin-token; study_session=participant-token');
    return new Response(csv, {
      headers: {'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="study-results.csv"'}
    });
  });
  const response = await invoke(handler, '/api/admin/export', {
    headers: {cookie: 'study_admin=admin-token; unrelated=value; study_session=participant-token'}
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.toString(), csv);
  assert.ok(response.headers['content-disposition'].includes('study-results.csv'));
});

test('Audio remains binary and the gateway rejects cross-origin writes', async () => {
  const bytes = new Uint8Array([0, 1, 2, 254, 255]);
  let calls = 0;
  const handler = fixture(async () => {
    calls++;
    return new Response(bytes, {headers: {'content-type': 'audio/mp4'}});
  });
  const audio = await invoke(handler, '/api/audio');
  assert.deepEqual(audio.body, Buffer.from(bytes));
  const forbidden = await invoke(handler, '/api/submit', {
    method: 'POST', headers: {origin: 'https://another-site.example'}, body: '{}'
  });
  assert.equal(forbidden.status, 403);
  assert.equal(calls, 1);
});

test('Missing configuration, unapproved paths and upstream login redirects fail explicitly', async () => {
  const missing = createStudyHandler({publicDirectory});
  assert.equal((await invoke(missing, '/api/state')).status, 503);
  const handler = fixture(async () => new Response(null, {status: 302, headers: {location: '/signin'}}));
  assert.equal((await invoke(handler, '/api/state')).status, 502);
  assert.equal((await invoke(handler, '/api/unknown')).status, 404);
  assert.equal((await invoke(handler, '/.local/admin-key.txt')).status, 404);
});

test('Oversized requests and HTML challenge responses do not produce false success', async () => {
  let calls = 0;
  const handler = fixture(async () => {
    calls++;
    return new Response('<html>Challenge</html>', {headers: {'content-type': 'text/html'}});
  });
  assert.equal((await invoke(handler, '/api/submit', {method: 'POST', body: 'x'.repeat(8193)})).status, 413);
  assert.equal(calls, 0);
  assert.equal((await invoke(handler, '/api/state')).status, 502);
  const blocked = fixture(async () => new Response('Access denied', {
    status: 403, headers: {'content-type': 'text/html'}
  }));
  assert.equal((await invoke(blocked, '/api/state')).status, 502);
});
