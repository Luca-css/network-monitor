'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  rand,
  roundTo,
  createHostState,
  advanceHostState,
  sampleHostMetrics,
  pushHistory,
} = require('../src/simulation');

const HOST = { id: 'h1', hostname: 'H1', baseLatency: 4, jitter: 2, lossPct: 0.5 };

/** Gerador que devolve sempre o mesmo valor. */
const fixed = (v) => () => v;

test('rand respeita o intervalo informado', () => {
  assert.equal(rand(10, 20, fixed(0)), 10);
  assert.equal(rand(10, 20, fixed(0.5)), 15);
  assert.ok(rand(10, 20, fixed(0.999999)) < 20);
});

test('roundTo arredonda para N casas', () => {
  assert.equal(roundTo(1.23456, 2), 1.23);
  assert.equal(roundTo(1.235, 1), 1.2);
  assert.equal(roundTo(7, 3), 7);
});

test('host online gera métricas dentro dos limites', () => {
  const st = createHostState();
  for (const v of [0, 0.25, 0.5, 0.75, 0.99]) {
    const s = sampleHostMetrics(HOST, st, 5, fixed(v));
    assert.equal(s.status, 'online');
    assert.ok(s.latency >= 0.5, `latency ${s.latency}`);
    assert.ok(s.latency <= HOST.baseLatency + HOST.jitter * 2);
    assert.ok(s.loss >= 0 && s.loss <= HOST.lossPct * 1.5);
    assert.ok(s.bwIn >= 100 && s.bwIn < 950);
    assert.ok(s.bwOut >= 20 && s.bwOut < 400);
  }
});

test('latência mínima de 0.5ms', () => {
  const s = sampleHostMetrics({ ...HOST, baseLatency: 0.1, jitter: 1 }, createHostState(), 5, fixed(0));
  assert.equal(s.latency, 0.5);
});

test('host degradado tem perda acima do limiar', () => {
  const st = { ...createHostState(), degraded: true };
  const s = sampleHostMetrics(HOST, st, 5, fixed(0));
  assert.equal(s.status, 'degraded');
  assert.ok(s.loss > 5);
  assert.ok(s.latency >= HOST.baseLatency * 3);
});

test('host offline não tem latência e perde 100%', () => {
  const s = sampleHostMetrics(HOST, { ...createHostState(), offline: true }, 5, fixed(0.5));
  assert.deepEqual(s, { status: 'offline', latency: null, loss: 100, bwIn: 0, bwOut: 0 });
});

test('máquina de estados: online → degradado', () => {
  const st = advanceHostState(createHostState(), 1000, fixed(0.01));
  assert.equal(st.degraded, true);
  assert.equal(st.degradedAt, 1000);
});

test('máquina de estados: permanece online com rng alto', () => {
  const st = advanceHostState(createHostState(), 1000, fixed(0.9));
  assert.deepEqual(st, createHostState());
});

test('máquina de estados: degradado → offline → online', () => {
  const st = { ...createHostState(), degraded: true, degradedAt: 0 };
  advanceHostState(st, 40_000, fixed(0.01)); // > 35s degradado e rng < 0.05
  assert.equal(st.degraded, false);
  assert.equal(st.offline, true);
  assert.equal(st.offlineAt, 40_000);

  advanceHostState(st, 50_000, fixed(0.9)); // 10s offline, limite sorteado ~18.8s
  assert.equal(st.offline, true);

  advanceHostState(st, 61_000, fixed(0.9)); // 21s > 20s
  assert.equal(st.offline, false);
});

test('máquina de estados: degradado volta a online sem ficar offline', () => {
  const st = { ...createHostState(), degraded: true, degradedAt: 0 };
  advanceHostState(st, 40_000, fixed(0.9));
  assert.equal(st.degraded, false);
  assert.equal(st.offline, false);
});

test('pushHistory mantém no máximo N pontos (FIFO)', () => {
  const list = [];
  for (let i = 1; i <= 5; i++) pushHistory(list, { ts: i }, 3);
  assert.deepEqual(list.map((e) => e.ts), [3, 4, 5]);
});
