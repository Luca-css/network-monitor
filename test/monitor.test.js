'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createMonitor } = require('../src/monitor');
const { HOSTS } = require('../src/config');
const {
  initMessage,
  metricsMessage,
  hostsResponse,
  historyResponse,
  alertsResponse,
  parseClientMessage,
} = require('../src/messages');

const HOST = { id: 'h1', ip: '192.0.2.1', hostname: 'H1', role: 'Teste', baseLatency: 4, jitter: 2, lossPct: 0.5 };

function makeClock(start = 1_000_000, step = 2000) {
  let t = start - step;
  return () => (t += step);
}

test('estado inicial: todos os hosts online e histórico vazio', () => {
  const m = createMonitor();
  assert.equal(m.currentMetrics().length, HOSTS.length);
  for (const h of HOSTS) {
    assert.equal(m.metrics[h.id].status, 'online');
    assert.deepEqual(m.history[h.id], []);
  }
  assert.deepEqual(m.alerts, []);
});

test('tick gera snapshot e alimenta o histórico circular', () => {
  const m = createMonitor({ hosts: [HOST], config: { historyPoints: 3 }, rng: () => 0.5, clock: makeClock() });
  for (let i = 0; i < 5; i++) m.tick();
  const snap = m.tick();
  assert.equal(snap.length, 1);
  assert.equal(snap[0].id, 'h1');
  assert.equal(snap[0].status, 'online');
  assert.equal(m.history.h1.length, 3);
  assert.deepEqual(Object.keys(m.history.h1[0]).sort(), ['bwIn', 'bwOut', 'latency', 'loss', 'ts']);
  assert.equal(m.alerts.length, 0);
});

test('host degradado gera alertas de perda/latência', () => {
  // rng baixo: entra em degradado no primeiro tick
  const m = createMonitor({ hosts: [{ ...HOST, baseLatency: 40 }], rng: () => 0.01, clock: makeClock() });
  m.tick();
  assert.equal(m.metrics.h1.status, 'degraded');
  const messages = m.alerts.map((a) => a.message);
  assert.ok(messages.some((msg) => msg.startsWith('Packet loss alto')));
  assert.ok(messages.some((msg) => msg.startsWith('Latência alta')));
  assert.ok(m.alerts.every((a) => a.hostId === 'h1' && a.hostname === 'H1' && a.read === false));
});

test('respeita o limite máximo de alertas', () => {
  const m = createMonitor({ hosts: [HOST], config: { maxAlerts: 3 }, rng: () => 0.01, clock: makeClock() });
  for (let i = 0; i < 10; i++) m.tick();
  assert.equal(m.alerts.length, 3);
});

test('mensagens init e metrics', () => {
  const m = createMonitor({ hosts: [HOST], config: { initAlerts: 1 }, rng: () => 0.01, clock: makeClock() });
  m.tick();
  const init = initMessage(m, 42);
  assert.equal(init.type, 'init');
  assert.equal(init.ts, 42);
  assert.deepEqual(init.hosts, [HOST]);
  assert.equal(init.metrics.length, 1);
  assert.equal(init.alerts.length, 1);
  assert.ok(Array.isArray(init.history.h1));

  const msg = metricsMessage([m.metrics.h1], [1, 2, 3], 2, 7);
  assert.deepEqual(msg, { type: 'metrics', metrics: [m.metrics.h1], alerts: [1, 2], ts: 7 });
});

test('payloads REST', () => {
  const m = createMonitor({ hosts: [HOST], rng: () => 0.5, clock: makeClock() });
  m.tick();

  const hosts = hostsResponse(m);
  assert.equal(hosts.success, true);
  assert.equal(hosts.data[0].current.id, 'h1');

  assert.deepEqual(historyResponse(m).data, m.history);
  assert.equal(historyResponse(m, 'h1').hostId, 'h1');
  assert.equal(historyResponse(m, 'nope'), null);
  assert.equal(historyResponse(m, '__proto__'), null);

  const alerts = [{ id: 'a', read: false }, { id: 'b', read: true }, { id: 'c', read: false }];
  assert.deepEqual(alertsResponse(alerts, { unreadOnly: true }), {
    success: true,
    total: 3,
    unread: 2,
    data: [alerts[0], alerts[2]],
  });
  assert.equal(alertsResponse(alerts, { limit: 1 }).data.length, 1);
});

test('parseClientMessage aceita apenas objetos JSON', () => {
  assert.deepEqual(parseClientMessage(Buffer.from('{"type":"mark_read","ids":["x"]}')), {
    type: 'mark_read',
    ids: ['x'],
  });
  assert.equal(parseClientMessage('not json'), null);
  assert.equal(parseClientMessage('[1,2]'), null);
  assert.equal(parseClientMessage('null'), null);
});
