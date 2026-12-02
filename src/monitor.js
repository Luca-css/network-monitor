'use strict';

const { DEFAULTS, HOSTS } = require('./config');
const {
  createHostState,
  advanceHostState,
  sampleHostMetrics,
  pushHistory,
} = require('./simulation');
const { evaluateAlerts, createAlert, pushAlert } = require('./alerts');

/**
 * Estado em memória do monitor (métricas atuais, histórico circular e alertas).
 *
 * @param {object} [options]
 * @param {object[]} [options.hosts] hosts monitorados
 * @param {object} [options.config] sobrescreve valores de DEFAULTS
 * @param {() => number} [options.rng] gerador aleatório (0 ≤ x < 1)
 * @param {() => number} [options.clock] relógio em ms
 */
function createMonitor({ hosts = HOSTS, config = {}, rng = Math.random, clock = Date.now } = {}) {
  const cfg = { ...DEFAULTS, ...config };
  const history = {};
  const metrics = {};
  const hostState = {};
  const alerts = [];

  for (const h of hosts) {
    history[h.id] = [];
    hostState[h.id] = createHostState();
    metrics[h.id] = { ...h, status: 'online', latency: h.baseLatency, loss: 0, bwIn: 0, bwOut: 0 };
  }

  /** Gera uma nova amostra para todos os hosts e retorna o snapshot. */
  function tick() {
    const now = clock();
    const snapshot = [];

    for (const h of hosts) {
      const st = advanceHostState(hostState[h.id], now, rng);
      const sample = sampleHostMetrics(h, st, cfg.alertLossPct, rng);
      const prevStatus = metrics[h.id].status;

      metrics[h.id] = { ...h, ...sample, updatedAt: now };
      pushHistory(
        history[h.id],
        { ts: now, latency: sample.latency, loss: sample.loss, bwIn: sample.bwIn, bwOut: sample.bwOut },
        cfg.historyPoints,
      );
      snapshot.push(metrics[h.id]);

      for (const a of evaluateAlerts({ prevStatus, sample, thresholds: cfg })) {
        pushAlert(
          alerts,
          createAlert({ ...a, hostId: h.id, hostname: h.hostname }, now, rng),
          cfg.maxAlerts,
        );
      }
    }
    return snapshot;
  }

  return {
    config: cfg,
    hosts,
    history,
    metrics,
    alerts,
    tick,
    currentMetrics: () => Object.values(metrics),
  };
}

module.exports = { createMonitor };
