'use strict';

/**
 * Configuração do monitor: intervalos, limiares de alerta e hosts simulados.
 * Os endereços abaixo são fictícios (faixas privadas e de documentação).
 */

const DEFAULTS = Object.freeze({
  port: 3000,
  broadcastMs: 2000, // intervalo de broadcast de métricas
  historyPoints: 60, // pontos no histórico circular
  alertLatencyMs: 100, // alerta se latência > X ms
  alertLossPct: 5, // alerta se packet loss > X %
  maxAlerts: 200, // máximo de alertas mantidos em memória
  initAlerts: 50, // alertas enviados na mensagem "init"
  broadcastAlerts: 10, // alertas enviados em cada broadcast
  apiAlertsLimit: 100, // alertas retornados por GET /api/alerts
});

const HOSTS = Object.freeze([
  { id: 'gw-core',   ip: '10.10.0.1',   hostname: 'CORE-GW-01',   role: 'Gateway',        baseLatency: 2,  jitter: 1,   lossPct: 0.1 },
  { id: 'sw-core-1', ip: '10.10.0.2',   hostname: 'CORE-SW-01',   role: 'Switch Core',    baseLatency: 1,  jitter: 0.5, lossPct: 0.0 },
  { id: 'fw-01',     ip: '10.10.0.10',  hostname: 'FW-01',        role: 'Firewall',       baseLatency: 3,  jitter: 1,   lossPct: 0.2 },
  { id: 'app-01',    ip: '10.10.1.11',  hostname: 'APP-SRV-01',   role: 'Servidor App',   baseLatency: 5,  jitter: 3,   lossPct: 0.5 },
  { id: 'app-02',    ip: '10.10.1.12',  hostname: 'APP-SRV-02',   role: 'Servidor App',   baseLatency: 5,  jitter: 3,   lossPct: 0.5 },
  { id: 'db-01',     ip: '10.10.2.11',  hostname: 'DB-SRV-01',    role: 'Banco de Dados', baseLatency: 4,  jitter: 2,   lossPct: 0.3 },
  { id: 'db-02',     ip: '10.10.2.12',  hostname: 'DB-SRV-02',    role: 'Banco de Dados', baseLatency: 4,  jitter: 2,   lossPct: 0.3 },
  { id: 'dns-01',    ip: '10.10.0.53',  hostname: 'DNS-01',       role: 'DNS Primário',   baseLatency: 1,  jitter: 0.5, lossPct: 0.0 },
  { id: 'internet',  ip: '8.8.8.8',     hostname: 'Google DNS',   role: 'Internet',       baseLatency: 18, jitter: 8,   lossPct: 0.5 },
  { id: 'wan-link',  ip: '203.0.113.1', hostname: 'WAN-PROVIDER', role: 'Link WAN',       baseLatency: 12, jitter: 5,   lossPct: 1.0 },
].map((h) => Object.freeze(h)));

module.exports = { DEFAULTS, HOSTS };
