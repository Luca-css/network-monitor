'use strict';

/**
 * Montagem das mensagens WebSocket e dos payloads da API REST.
 */

const { countUnread } = require('./alerts');

function initMessage(monitor, now = Date.now()) {
  return {
    type: 'init',
    hosts: monitor.hosts,
    metrics: monitor.currentMetrics(),
    history: monitor.history,
    alerts: monitor.alerts.slice(0, monitor.config.initAlerts),
    ts: now,
  };
}

function metricsMessage(snapshot, alerts, limit, now = Date.now()) {
  return {
    type: 'metrics',
    metrics: snapshot,
    alerts: alerts.slice(0, limit),
    ts: now,
  };
}

function hostsResponse(monitor) {
  return {
    success: true,
    data: monitor.hosts.map((h) => ({ ...h, current: monitor.metrics[h.id] || null })),
  };
}

function metricsResponse(monitor, now = Date.now()) {
  return { success: true, data: monitor.currentMetrics(), ts: now };
}

/** Histórico de um host (ou de todos). Retorna `null` se o host não existir. */
function historyResponse(monitor, hostId) {
  if (!hostId) return { success: true, data: monitor.history };
  if (!Object.prototype.hasOwnProperty.call(monitor.history, hostId)) return null;
  return { success: true, hostId, data: monitor.history[hostId] };
}

function alertsResponse(alerts, { unreadOnly = false, limit = 100 } = {}) {
  const result = unreadOnly ? alerts.filter((a) => !a.read) : alerts;
  return {
    success: true,
    total: alerts.length,
    unread: countUnread(alerts),
    data: result.slice(0, limit),
  };
}

/** Faz o parsing seguro de uma mensagem recebida do cliente WebSocket. */
function parseClientMessage(raw) {
  try {
    const msg = JSON.parse(raw.toString());
    return msg && typeof msg === 'object' && !Array.isArray(msg) ? msg : null;
  } catch {
    return null;
  }
}

module.exports = {
  initMessage,
  metricsMessage,
  hostsResponse,
  metricsResponse,
  historyResponse,
  alertsResponse,
  parseClientMessage,
};
