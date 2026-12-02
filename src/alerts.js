'use strict';

/**
 * Avaliação de limiares e gerenciamento da lista de alertas em memória.
 */

/**
 * Decide quais alertas uma nova amostra deve gerar.
 * @param {object} params
 * @param {string} params.prevStatus status anterior do host
 * @param {{status: string, latency: number|null, loss: number}} params.sample amostra atual
 * @param {{alertLatencyMs: number, alertLossPct: number}} params.thresholds
 * @returns {{severity: 'info'|'warning'|'critical', message: string}[]}
 */
function evaluateAlerts({ prevStatus, sample, thresholds }) {
  const out = [];
  const { alertLatencyMs, alertLossPct } = thresholds;
  const changed = prevStatus !== sample.status;

  if (sample.status !== 'offline') {
    if (sample.latency !== null && sample.latency > alertLatencyMs) {
      out.push({
        severity: 'warning',
        message: `Latência alta: ${sample.latency}ms (limite: ${alertLatencyMs}ms)`,
      });
    }
    if (sample.loss > alertLossPct) {
      out.push({
        severity: 'warning',
        message: `Packet loss alto: ${sample.loss}% (limite: ${alertLossPct}%)`,
      });
    }
  }
  if (changed && sample.status === 'offline') {
    out.push({ severity: 'critical', message: 'Host ficou OFFLINE' });
  }
  if (changed && sample.status === 'online') {
    out.push({ severity: 'info', message: `Host voltou a responder (${sample.status})` });
  }
  return out;
}

/** Cria o objeto de alerta exposto pela API e pelo WebSocket. */
function createAlert({ severity, hostId, hostname, message }, now = Date.now(), rng = Math.random) {
  return {
    id: `${now}-${rng().toString(36).slice(2, 7)}`,
    severity,
    hostId,
    hostname,
    message,
    timestamp: new Date(now).toISOString(),
    read: false,
  };
}

/** Insere o alerta no início da lista e limita o tamanho a `max`. */
function pushAlert(alerts, alert, max) {
  alerts.unshift(alert);
  if (alerts.length > max) alerts.length = max;
  return alerts;
}

/**
 * Marca alertas como lidos. `ids` pode ser `'all'` ou um array de ids.
 * @returns {number} quantidade de alertas alterados
 */
function markRead(alerts, ids) {
  let changed = 0;
  const all = ids === 'all';
  const set = Array.isArray(ids) ? new Set(ids) : null;
  if (!all && !set) return 0;

  for (const a of alerts) {
    if (!a.read && (all || set.has(a.id))) {
      a.read = true;
      changed += 1;
    }
  }
  return changed;
}

function countUnread(alerts) {
  return alerts.filter((a) => !a.read).length;
}

module.exports = { evaluateAlerts, createAlert, pushAlert, markRead, countUnread };
