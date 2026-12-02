/**
 * server.js — Network Monitor
 * Express + WebSocket (ws) com simulação de métricas de rede.
 * Porta padrão: 3000 (variável de ambiente PORT)
 */

'use strict';

const { DEFAULTS } = require('./src/config');
const { createMonitor } = require('./src/monitor');
const { createServer } = require('./src/app');

const PORT = Number(process.env.PORT) || DEFAULTS.port;

const monitor = createMonitor();
const { server, tickAndBroadcast } = createServer(monitor);

// Loop de métricas: gera uma amostra e faz broadcast a cada 2s
setInterval(tickAndBroadcast, monitor.config.broadcastMs);

server.listen(PORT, () => {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║      Network Monitor — TrustIT           ║');
  console.log(`║  HTTP  → http://localhost:${PORT}           ║`);
  console.log(`║  WS    → ws://localhost:${PORT}             ║`);
  console.log(`║  Hosts monitorados: ${monitor.hosts.length}                   ║`);
  console.log('╚══════════════════════════════════════════╝');
  // Gera métricas iniciais
  monitor.tick();
});

server.on('error', (err) => {
  console.error('[HTTP] Erro no servidor:', err.message);
  if (err.code === 'EADDRINUSE') {
    console.error(`Porta ${PORT} já está em uso. Defina PORT= como variável de ambiente.`);
    process.exit(1);
  }
});
