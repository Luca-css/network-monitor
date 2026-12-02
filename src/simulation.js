'use strict';

/**
 * Simulação de métricas de rede. Todas as funções recebem o gerador de
 * números aleatórios (`rng`, padrão Math.random) para serem determinísticas
 * nos testes.
 */

function rand(min, max, rng = Math.random) {
  return rng() * (max - min) + min;
}

function roundTo(val, dec) {
  const m = Math.pow(10, dec);
  return Math.round(val * m) / m;
}

function createHostState() {
  return { degraded: false, degradedAt: null, offline: false, offlineAt: null };
}

/**
 * Avança a máquina de estados de um host (online → degradado → offline → online).
 * Muta e retorna `st`.
 */
function advanceHostState(st, now, rng = Math.random) {
  // ~2% de chance de entrar em modo degradado
  if (!st.degraded && !st.offline && rng() < 0.02) {
    st.degraded = true;
    st.degradedAt = now;
  }
  // Degradado por ~15–35s; então ~5% de chance de ficar offline
  if (st.degraded && now - st.degradedAt > rand(15000, 35000, rng)) {
    if (rng() < 0.05) {
      st.offline = true;
      st.offlineAt = now;
    }
    st.degraded = false;
  }
  // Volta do offline após ~8–20s
  if (st.offline && now - st.offlineAt > rand(8000, 20000, rng)) {
    st.offline = false;
  }
  return st;
}

/**
 * Gera latência, perda e banda para um host conforme seu estado atual.
 * @returns {{status: string, latency: number|null, loss: number, bwIn: number, bwOut: number}}
 */
function sampleHostMetrics(host, st, alertLossPct, rng = Math.random) {
  if (st.offline) {
    return { status: 'offline', latency: null, loss: 100, bwIn: 0, bwOut: 0 };
  }

  if (st.degraded) {
    return {
      status: 'degraded',
      latency: roundTo(host.baseLatency * rand(3, 8, rng) + rand(0, host.jitter * 10, rng), 2),
      loss: roundTo(rand(alertLossPct + 1, 30, rng), 2),
      bwIn: roundTo(rand(50, 800, rng), 2),
      bwOut: roundTo(rand(10, 200, rng), 2),
    };
  }

  const latency = roundTo(host.baseLatency + rand(-host.jitter, host.jitter * 2, rng), 2);
  return {
    status: 'online',
    latency: Math.max(0.5, latency),
    loss: roundTo(Math.max(0, host.lossPct + rand(-host.lossPct, host.lossPct * 0.5, rng)), 3),
    bwIn: roundTo(rand(100, 950, rng), 2),
    bwOut: roundTo(rand(20, 400, rng), 2),
  };
}

/** Insere um ponto no histórico circular, descartando os mais antigos. */
function pushHistory(list, entry, maxPoints) {
  list.push(entry);
  while (list.length > maxPoints) list.shift();
  return list;
}

module.exports = {
  rand,
  roundTo,
  createHostState,
  advanceHostState,
  sampleHostMetrics,
  pushHistory,
};
