'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

const { markRead } = require('./alerts');
const {
  initMessage,
  metricsMessage,
  hostsResponse,
  metricsResponse,
  historyResponse,
  alertsResponse,
  parseClientMessage,
} = require('./messages');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Cria o app Express, o servidor HTTP e o servidor WebSocket para um monitor.
 * Não inicia o `listen` nem o loop de métricas (ver server.js).
 */
function createServer(monitor, { logger = console } = {}) {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json());
  app.use(express.static(PUBLIC_DIR));

  // GET /api/hosts — configuração dos hosts + métrica atual
  app.get('/api/hosts', (_req, res) => {
    res.json(hostsResponse(monitor));
  });

  // GET /api/metrics — snapshot atual de todas as métricas
  app.get('/api/metrics', (_req, res) => {
    res.json(metricsResponse(monitor));
  });

  // GET /api/history?hostId=X — histórico de um host (ou todos)
  app.get('/api/history', (req, res) => {
    const body = historyResponse(monitor, req.query.hostId);
    if (!body) {
      return res.status(404).json({ success: false, message: 'Host não encontrado.' });
    }
    return res.json(body);
  });

  // GET /api/alerts?unread=true — lista alertas (opcionalmente apenas não lidos)
  app.get('/api/alerts', (req, res) => {
    res.json(
      alertsResponse(monitor.alerts, {
        unreadOnly: req.query.unread === 'true',
        limit: monitor.config.apiAlertsLimit,
      }),
    );
  });

  // POST /api/alerts/read — marca alertas como lidos ({ ids: [...] } ou { ids: "all" })
  app.post('/api/alerts/read', (req, res) => {
    markRead(monitor.alerts, req.body && req.body.ids);
    res.json({ success: true });
  });

  // Catch-all → index.html (SPA)
  app.get('*', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  const wss = new WebSocket.Server({ server });

  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress;
    logger.log(`[WS] Cliente conectado: ${ip}`);

    // Estado completo imediatamente ao conectar
    ws.send(JSON.stringify(initMessage(monitor)));

    ws.on('message', (raw) => {
      const msg = parseClientMessage(raw);
      // Cliente pode marcar alertas como lidos via WS
      if (msg && msg.type === 'mark_read') {
        markRead(monitor.alerts, msg.ids);
        ws.send(JSON.stringify({ type: 'ack', action: 'mark_read' }));
      }
    });

    ws.on('error', (err) => {
      logger.error(`[WS] Erro no cliente ${ip}: ${err.message}`);
    });

    ws.on('close', () => {
      logger.log(`[WS] Cliente desconectado: ${ip}`);
    });
  });

  function broadcast(data) {
    const payload = JSON.stringify(data);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload, (err) => {
          if (err) logger.error('[WS] Erro ao enviar:', err.message);
        });
      }
    });
  }

  /** Gera uma nova amostra e envia a todos os clientes conectados. */
  function tickAndBroadcast() {
    const snapshot = monitor.tick();
    broadcast(metricsMessage(snapshot, monitor.alerts, monitor.config.broadcastAlerts));
    return snapshot;
  }

  return { app, server, wss, broadcast, tickAndBroadcast };
}

module.exports = { createServer };
