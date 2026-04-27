# Network Monitor — Monitor de Rede em Tempo Real

Monitor de rede com WebSocket desenvolvido com Node.js (Express + ws) e JavaScript puro (sem frameworks).

## Funcionalidades

- **10 hosts simulados** com métricas realistas: latência, packet loss, bandwidth in/out
- **WebSocket** para atualização em tempo real a cada 2 segundos
- **Gráfico de linha** com Canvas API puro (sem Chart.js) — latência, loss, BW por host
- **Cards de status** por host com sparklines individuais e badges coloridos
- **Sistema de alertas** automático: latência > 100ms ou packet loss > 5%
- **Simulação de falhas**: hosts degradam e ficam offline aleatoriamente para demonstração
- **Dark theme** (#020c1b / #00d4ff) responsivo
- **REST API** para integração com outros sistemas

## Instalação e Uso

```bash
cd network-monitor
npm install
npm start
```

Acesse: `http://localhost:3000`

Para alterar a porta:
```bash
PORT=8080 npm start
```

## Estrutura

```
network-monitor/
├── server.js          — Servidor Node.js (Express + WebSocket)
├── package.json       — Dependências
├── public/
│   └── index.html     — Dashboard (HTML/CSS/JS puro)
└── README.md
```

## API REST

| Endpoint                      | Descrição                           |
|-------------------------------|-------------------------------------|
| `GET /api/hosts`              | Lista hosts com configuração        |
| `GET /api/metrics`            | Snapshot atual de métricas          |
| `GET /api/history`            | Histórico completo (60 pontos)      |
| `GET /api/history?hostId=X`   | Histórico de um host específico     |
| `GET /api/alerts`             | Lista todos os alertas              |
| `GET /api/alerts?unread=true` | Apenas alertas não lidos            |
| `POST /api/alerts/read`       | Marcar alertas como lidos           |

## WebSocket

Conecte em `ws://localhost:3000`. O servidor envia:

- `type: "init"` — estado completo ao conectar (hosts, métricas, histórico, alertas)
- `type: "metrics"` — snapshot de métricas + novos alertas a cada 2s

O cliente pode enviar:
- `{"type": "mark_read", "ids": ["id1", "id2"]}` — marcar alertas como lidos

## Limiares de Alerta

| Métrica      | Limite    | Severidade |
|--------------|-----------|------------|
| Latência     | > 100 ms  | Warning    |
| Packet loss  | > 5%      | Warning    |
| Host offline | —         | Critical   |

## Personalização

Para monitorar hosts reais (em Linux), substitua a simulação em `server.js` por chamadas reais ao sistema:

```js
const { execFile } = require('child_process');
// ping real:
execFile('ping', ['-c', '4', '-W', '2', host.ip], (err, stdout) => { ... });
```
