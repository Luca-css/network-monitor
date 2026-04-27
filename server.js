/**
 * server.js — Network Monitor — Servidor Node.js
 * Express + WebSocket (ws) com simulação realista de métricas de rede
 * Porta padrão: 3000
 */

'use strict';

const express   = require('express');
const http      = require('http');
const path      = require('path');
const WebSocket = require('ws');

// ============================================================
// CONFIGURAÇÃO
// ============================================================
const PORT              = process.env.PORT || 3000;
const WS_BROADCAST_MS   = 2000;   // intervalo de broadcast de métricas
const HISTORY_POINTS    = 60;     // pontos no histórico circular
const ALERT_LATENCY_MS  = 100;    // alerta se latência > Xms
const ALERT_LOSS_PCT    = 5;      // alerta se packet loss > X%
const MAX_ALERTS        = 200;    // máximo de alertas mantidos em memória

// ============================================================
// DEFINIÇÃO DOS HOSTS MONITORADOS
// ============================================================
const HOSTS = [
  { id: 'gw-core',   ip: '10.10.0.1',    hostname: 'CORE-GW-01',    role: 'Gateway',       baseLatency: 2,   jitter: 1,   lossPct: 0.1 },
  { id: 'sw-core-1', ip: '10.10.0.2',    hostname: 'CORE-SW-01',    role: 'Switch Core',   baseLatency: 1,   jitter: 0.5, lossPct: 0.0 },
  { id: 'fw-01',     ip: '10.10.0.10',   hostname: 'FW-01',         role: 'Firewall',      baseLatency: 3,   jitter: 1,   lossPct: 0.2 },
  { id: 'app-01',    ip: '10.10.1.11',   hostname: 'APP-SRV-01',    role: 'Servidor App',  baseLatency: 5,   jitter: 3,   lossPct: 0.5 },
  { id: 'app-02',    ip: '10.10.1.12',   hostname: 'APP-SRV-02',    role: 'Servidor App',  baseLatency: 5,   jitter: 3,   lossPct: 0.5 },
  { id: 'db-01',     ip: '10.10.2.11',   hostname: 'DB-SRV-01',     role: 'Banco de Dados',baseLatency: 4,   jitter: 2,   lossPct: 0.3 },
  { id: 'db-02',     ip: '10.10.2.12',   hostname: 'DB-SRV-02',     role: 'Banco de Dados',baseLatency: 4,   jitter: 2,   lossPct: 0.3 },
  { id: 'dns-01',    ip: '10.10.0.53',   hostname: 'DNS-01',        role: 'DNS Primário',  baseLatency: 1,   jitter: 0.5, lossPct: 0.0 },
  { id: 'internet',  ip: '8.8.8.8',      hostname: 'Google DNS',    role: 'Internet',      baseLatency: 18,  jitter: 8,   lossPct: 0.5 },
  { id: 'wan-link',  ip: '200.100.50.1', hostname: 'WAN-PROVIDER',  role: 'Link WAN',      baseLatency: 12,  jitter: 5,   lossPct: 1.0 },
];

// ============================================================
// ESTADO EM MEMÓRIA
// ============================================================
// Histórico circular por host: { latency, loss, bwIn, bwOut, timestamp }[]
const history = {};
// Métricas atuais por host
const metrics = {};
// Lista de alertas
const alerts  = [];
// Contadores para simular oscilações graduais
const hostState = {};

HOSTS.forEach(h => {
  history[h.id]   = [];
  hostState[h.id] = { degraded: false, degradedAt: null, offlineAt: null, offline: false };
  metrics[h.id]   = { ...h, status: 'online', latency: h.baseLatency, loss: 0, bwIn: 0, bwOut: 0 };
});

// ============================================================
// GERAÇÃO DE MÉTRICAS REALISTAS
// ============================================================
function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function roundTo(val, dec) {
  const m = Math.pow(10, dec);
  return Math.round(val * m) / m;
}

function generateMetrics() {
  const now       = Date.now();
  const snapshot  = [];

  HOSTS.forEach(h => {
    const st = hostState[h.id];

    // Simular eventos aleatórios: ~2% chance de entrar em modo degradado
    if (!st.degraded && !st.offline && Math.random() < 0.02) {
      st.degraded   = true;
      st.degradedAt = now;
    }
    // Degradado por até ~30s, então ~5% chance de ficar offline por ~10s
    if (st.degraded && now - st.degradedAt > rand(15000, 35000)) {
      if (Math.random() < 0.05) {
        st.offline   = true;
        st.offlineAt = now;
        st.degraded  = false;
      } else {
        st.degraded = false;
      }
    }
    // Volta do offline após ~10–20s
    if (st.offline && now - st.offlineAt > rand(8000, 20000)) {
      st.offline = false;
    }

    let latency, loss, bwIn, bwOut, status;

    if (st.offline) {
      latency = null;
      loss    = 100;
      bwIn    = 0;
      bwOut   = 0;
      status  = 'offline';
    } else if (st.degraded) {
      latency = roundTo(h.baseLatency * rand(3, 8) + rand(0, h.jitter * 10), 2);
      loss    = roundTo(rand(ALERT_LOSS_PCT + 1, 30), 2);
      bwIn    = roundTo(rand(50, 800), 2);
      bwOut   = roundTo(rand(10, 200), 2);
      status  = 'degraded';
    } else {
      latency = roundTo(h.baseLatency + rand(-h.jitter, h.jitter * 2), 2);
      latency = Math.max(0.5, latency);
      loss    = roundTo(Math.max(0, h.lossPct + rand(-h.lossPct, h.lossPct * 0.5)), 3);
      bwIn    = roundTo(rand(100, 950), 2);
      bwOut   = roundTo(rand(20, 400), 2);
      status  = 'online';
    }

    const prev    = metrics[h.id];
    const changed = prev.status !== status;

    metrics[h.id] = { ...h, status, latency, loss, bwIn, bwOut, updatedAt: now };

    // Inserir ponto no histórico circular
    const histEntry = { ts: now, latency, loss, bwIn, bwOut };
    history[h.id].push(histEntry);
    if (history[h.id].length > HISTORY_POINTS) {
      history[h.id].shift();
    }

    snapshot.push(metrics[h.id]);

    // Gerar alertas
    if (!st.offline) {
      if (latency !== null && latency > ALERT_LATENCY_MS) {
        pushAlert('warning', h.id, h.hostname, `Latência alta: ${latency}ms (limite: ${ALERT_LATENCY_MS}ms)`);
      }
      if (loss > ALERT_LOSS_PCT) {
        pushAlert('warning', h.id, h.hostname, `Packet loss alto: ${loss}% (limite: ${ALERT_LOSS_PCT}%)`);
      }
    }
    if (changed && status === 'offline') {
      pushAlert('critical', h.id, h.hostname, `Host ficou OFFLINE`);
    }
    if (changed && status === 'online' && prev.status !== 'online') {
      pushAlert('info', h.id, h.hostname, `Host voltou a responder (${status})`);
    }
  });

  return snapshot;
}

function pushAlert(severity, hostId, hostname, message) {
  const alert = {
    id:        `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    severity,
    hostId,
    hostname,
    message,
    timestamp: new Date().toISOString(),
    read:      false,
  };
  alerts.unshift(alert);
  if (alerts.length > MAX_ALERTS) alerts.length = MAX_ALERTS;
}

// ============================================================
// EXPRESS
// ============================================================
const app    = express();
const server = http.createServer(app);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// GET /api/hosts — lista configuração dos hosts
app.get('/api/hosts', (_req, res) => {
  res.json({
    success: true,
    data: HOSTS.map(h => ({
      ...h,
      current: metrics[h.id] || null,
    })),
  });
});

// GET /api/metrics — snapshot atual de todas as métricas
app.get('/api/metrics', (_req, res) => {
  res.json({
    success: true,
    data:    Object.values(metrics),
    ts:      Date.now(),
  });
});

// GET /api/history?hostId=X — histórico de um host (ou todos)
app.get('/api/history', (req, res) => {
  const { hostId } = req.query;
  if (hostId) {
    if (!history[hostId]) {
      return res.status(404).json({ success: false, message: 'Host não encontrado.' });
    }
    return res.json({ success: true, hostId, data: history[hostId] });
  }
  // todos
  res.json({ success: true, data: history });
});

// GET /api/alerts?unread=true — lista alertas (opcionalmente apenas não lidos)
app.get('/api/alerts', (req, res) => {
  const unreadOnly = req.query.unread === 'true';
  const result     = unreadOnly ? alerts.filter(a => !a.read) : alerts;
  res.json({
    success:       true,
    total:         alerts.length,
    unread:        alerts.filter(a => !a.read).length,
    data:          result.slice(0, 100),
  });
});

// POST /api/alerts/read — marca alertas como lidos
app.post('/api/alerts/read', (req, res) => {
  const { ids } = req.body;
  if (ids === 'all') {
    alerts.forEach(a => { a.read = true; });
  } else if (Array.isArray(ids)) {
    const set = new Set(ids);
    alerts.forEach(a => { if (set.has(a.id)) a.read = true; });
  }
  res.json({ success: true });
});

// Catch-all → serve index.html (SPA)
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ============================================================
// WEBSOCKET SERVER
// ============================================================
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  console.log(`[WS] Cliente conectado: ${ip}`);

  // Envia estado completo imediatamente ao conectar
  const initialPayload = {
    type:    'init',
    hosts:   HOSTS,
    metrics: Object.values(metrics),
    history: history,
    alerts:  alerts.slice(0, 50),
    ts:      Date.now(),
  };
  ws.send(JSON.stringify(initialPayload));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      // Cliente pode pedir para marcar alertas como lidos via WS
      if (msg.type === 'mark_read') {
        const set = new Set(msg.ids);
        alerts.forEach(a => { if (set.has(a.id)) a.read = true; });
        ws.send(JSON.stringify({ type: 'ack', action: 'mark_read' }));
      }
    } catch (_) { /* ignora mensagens malformadas */ }
  });

  ws.on('error', (err) => {
    console.error(`[WS] Erro no cliente ${ip}: ${err.message}`);
  });

  ws.on('close', () => {
    console.log(`[WS] Cliente desconectado: ${ip}`);
  });
});

function broadcast(data) {
  const payload = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload, (err) => {
        if (err) console.error('[WS] Erro ao enviar:', err.message);
      });
    }
  });
}

// ============================================================
// LOOP DE MÉTRICAS
// ============================================================
setInterval(() => {
  const snapshot     = generateMetrics();
  const newAlerts    = alerts.slice(0, 10); // envia apenas os últimos alertas no broadcast
  broadcast({
    type:    'metrics',
    metrics: snapshot,
    alerts:  newAlerts,
    ts:      Date.now(),
  });
}, WS_BROADCAST_MS);

// ============================================================
// START
// ============================================================
server.listen(PORT, () => {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║      Network Monitor — TrustIT           ║');
  console.log(`║  HTTP  → http://localhost:${PORT}           ║`);
  console.log(`║  WS    → ws://localhost:${PORT}             ║`);
  console.log(`║  Hosts monitorados: ${HOSTS.length}                   ║`);
  console.log('╚══════════════════════════════════════════╝');
  // Gera métricas iniciais
  generateMetrics();
});

server.on('error', (err) => {
  console.error('[HTTP] Erro no servidor:', err.message);
  if (err.code === 'EADDRINUSE') {
    console.error(`Porta ${PORT} já está em uso. Defina PORT= como variável de ambiente.`);
    process.exit(1);
  }
});
