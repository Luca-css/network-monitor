'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateAlerts, createAlert, pushAlert, markRead, countUnread } = require('../src/alerts');

const thresholds = { alertLatencyMs: 100, alertLossPct: 5 };

test('sem alertas para amostra saudável', () => {
  const sample = { status: 'online', latency: 12, loss: 0.2 };
  assert.deepEqual(evaluateAlerts({ prevStatus: 'online', sample, thresholds }), []);
});

test('alerta de latência e perda acima do limite (estritamente maior)', () => {
  const sample = { status: 'degraded', latency: 150.5, loss: 12 };
  const out = evaluateAlerts({ prevStatus: 'degraded', sample, thresholds });
  assert.deepEqual(out, [
    { severity: 'warning', message: 'Latência alta: 150.5ms (limite: 100ms)' },
    { severity: 'warning', message: 'Packet loss alto: 12% (limite: 5%)' },
  ]);

  const atLimit = { status: 'online', latency: 100, loss: 5 };
  assert.deepEqual(evaluateAlerts({ prevStatus: 'online', sample: atLimit, thresholds }), []);
});

test('alerta crítico quando o host fica offline (somente na transição)', () => {
  const sample = { status: 'offline', latency: null, loss: 100 };
  assert.deepEqual(evaluateAlerts({ prevStatus: 'degraded', sample, thresholds }), [
    { severity: 'critical', message: 'Host ficou OFFLINE' },
  ]);
  assert.deepEqual(evaluateAlerts({ prevStatus: 'offline', sample, thresholds }), []);
});

test('alerta informativo quando o host volta a responder', () => {
  const sample = { status: 'online', latency: 3, loss: 0 };
  assert.deepEqual(evaluateAlerts({ prevStatus: 'offline', sample, thresholds }), [
    { severity: 'info', message: 'Host voltou a responder (online)' },
  ]);
});

test('createAlert monta o objeto exposto pela API', () => {
  const now = Date.UTC(2026, 0, 2, 3, 4, 5);
  const a = createAlert(
    { severity: 'warning', hostId: 'fw-01', hostname: 'FW-01', message: 'x' },
    now,
    () => 0.123456789,
  );
  assert.match(a.id, new RegExp(`^${now}-[0-9a-z]{1,5}$`));
  assert.equal(a.timestamp, '2026-01-02T03:04:05.000Z');
  assert.equal(a.read, false);
  assert.equal(a.hostId, 'fw-01');
  assert.equal(a.hostname, 'FW-01');
});

test('pushAlert insere no início e respeita o limite', () => {
  const list = [];
  for (let i = 1; i <= 4; i++) pushAlert(list, { id: String(i) }, 3);
  assert.deepEqual(list.map((a) => a.id), ['4', '3', '2']);
});

test('markRead com lista de ids e com "all"', () => {
  const list = [{ id: 'a', read: false }, { id: 'b', read: false }, { id: 'c', read: true }];
  assert.equal(markRead(list, ['a', 'zzz']), 1);
  assert.equal(countUnread(list), 1);
  assert.equal(markRead(list, 'all'), 1);
  assert.equal(countUnread(list), 0);
});

test('markRead ignora entradas inválidas', () => {
  const list = [{ id: 'a', read: false }];
  assert.equal(markRead(list, undefined), 0);
  assert.equal(markRead(list, 'a'), 0);
  assert.equal(markRead(list, { a: true }), 0);
  assert.equal(countUnread(list), 1);
});
