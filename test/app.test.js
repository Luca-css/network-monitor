'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');

const { createMonitor } = require('../src/monitor');
const { createServer } = require('../src/app');

const silent = { log() {}, error() {} };

async function start() {
  let t = 1_000_000;
  let n = 0;
  // Valores baixos (< 0.02) forçam hosts degradados; variam para gerar ids únicos.
  const rng = () => 0.005 + (n++ % 5000) * 1e-6;
  const monitor = createMonitor({ rng, clock: () => (t += 2000) });
  const srv = createServer(monitor, { logger: silent });
  await new Promise((resolve) => srv.server.listen(0, '127.0.0.1', resolve));
  const { port } = srv.server.address();
  return { monitor, srv, base: `http://127.0.0.1:${port}`, wsUrl: `ws://127.0.0.1:${port}` };
}

async function stop(srv) {
  for (const client of srv.wss.clients) client.terminate();
  await new Promise((resolve) => srv.wss.close(resolve));
  await new Promise((resolve) => srv.server.close(resolve));
}

test('API REST', async (t) => {
  const { monitor, srv, base } = await start();
  t.after(() => stop(srv));
  monitor.tick(); // gera alertas (rng baixo → hosts degradados)

  await t.test('GET /api/metrics', async () => {
    const res = await fetch(`${base}/api/metrics`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.length, monitor.hosts.length);
    assert.equal(typeof body.ts, 'number');
  });

  await t.test('GET /api/hosts', async () => {
    const body = await (await fetch(`${base}/api/hosts`)).json();
    assert.equal(body.data.length, monitor.hosts.length);
    assert.ok(body.data.every((h) => h.current && h.current.id === h.id));
  });

  await t.test('GET /api/history', async () => {
    const all = await (await fetch(`${base}/api/history`)).json();
    assert.deepEqual(Object.keys(all.data).sort(), monitor.hosts.map((h) => h.id).sort());

    const one = await (await fetch(`${base}/api/history?hostId=fw-01`)).json();
    assert.equal(one.hostId, 'fw-01');
    assert.equal(one.data.length, 1);

    const missing = await fetch(`${base}/api/history?hostId=inexistente`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).success, false);
  });

  await t.test('GET /api/alerts e POST /api/alerts/read', async () => {
    const before = await (await fetch(`${base}/api/alerts?unread=true`)).json();
    assert.ok(before.unread > 0);
    const firstId = before.data[0].id;

    const res = await fetch(`${base}/api/alerts/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [firstId] }),
    });
    assert.deepEqual(await res.json(), { success: true });

    const after = await (await fetch(`${base}/api/alerts`)).json();
    assert.equal(after.unread, before.unread - 1);

    await fetch(`${base}/api/alerts/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: 'all' }),
    });
    const none = await (await fetch(`${base}/api/alerts?unread=true`)).json();
    assert.equal(none.unread, 0);
    assert.deepEqual(none.data, []);
  });

  await t.test('rotas desconhecidas servem o dashboard', async () => {
    const res = await fetch(`${base}/qualquer/rota`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
  });
});

test('WebSocket: init, broadcast e mark_read', async (t) => {
  const { monitor, srv, wsUrl } = await start();
  t.after(() => stop(srv));
  monitor.tick();

  const ws = new WebSocket(wsUrl);
  const queue = [];
  const waiters = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    const w = waiters.shift();
    if (w) w(msg);
    else queue.push(msg);
  });
  const next = () =>
    queue.length ? Promise.resolve(queue.shift()) : new Promise((resolve) => waiters.push(resolve));

  const init = await next();
  assert.equal(init.type, 'init');
  assert.equal(init.hosts.length, monitor.hosts.length);
  assert.ok(init.alerts.length > 0);

  srv.tickAndBroadcast();
  const update = await next();
  assert.equal(update.type, 'metrics');
  assert.equal(update.metrics.length, monitor.hosts.length);
  assert.ok(update.alerts.length <= monitor.config.broadcastAlerts);

  ws.send(JSON.stringify({ type: 'mark_read', ids: [init.alerts[0].id] }));
  const ack = await next();
  assert.deepEqual(ack, { type: 'ack', action: 'mark_read' });
  assert.equal(monitor.alerts.find((a) => a.id === init.alerts[0].id).read, true);

  ws.close();
});
