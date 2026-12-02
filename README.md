# network-monitor

Dashboard de monitoramento de rede em tempo real com Node.js, Express e WebSocket — métricas simuladas de latência, perda de pacotes e banda.

![CI](https://github.com/Luca-css/network-monitor/actions/workflows/ci.yml/badge.svg)
![Node.js](https://img.shields.io/badge/Node.js-20%20%7C%2022-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-00d4ff)

## Visão geral

O servidor mantém em memória o estado de 10 hosts simulados (gateway, switch core, firewall, servidores de aplicação e banco, DNS, Internet e link WAN), gera uma nova amostra de métricas a cada 2 segundos, avalia limiares de alerta e envia tudo ao navegador via WebSocket. O dashboard (`public/index.html`) é HTML/CSS/JavaScript puro, sem frameworks, com gráficos desenhados em Canvas.

> As métricas são **simuladas** — nenhum ping ou consulta real é feito aos endereços configurados.

## Funcionalidades

- 10 hosts simulados com latência, packet loss e banda de entrada/saída
- Simulação de falhas: hosts degradam (~2% por ciclo) e podem ficar offline temporariamente
- Atualização em tempo real via WebSocket a cada 2 s
- Histórico circular de 60 pontos por host
- Alertas automáticos: latência > 100 ms, packet loss > 5%, host offline e retorno ao ar
- Marcação de alertas como lidos via REST ou WebSocket
- Dashboard em tema escuro com gráfico de linha (Canvas API), cards por host e sparklines
- API REST para integração

## Arquitetura

```
public/index.html ──WebSocket/REST──► server.js
                                         │
                                         ├── src/app.js         Express (rotas REST) + servidor WebSocket
                                         ├── src/monitor.js     estado em memória e ciclo de amostragem (tick)
                                         ├── src/simulation.js  máquina de estados do host e geração de métricas
                                         ├── src/alerts.js      avaliação de limiares, criação e leitura de alertas
                                         ├── src/messages.js    payloads da API e mensagens WebSocket
                                         └── src/config.js      limiares, intervalos e hosts simulados
```

Toda a lógica de simulação e de alertas recebe o gerador de números aleatórios e o relógio por injeção, o que permite testes determinísticos. `server.js` apenas cria o monitor, sobe o servidor HTTP/WebSocket e agenda o loop de broadcast.

## Requisitos

- Node.js 20 ou superior
- npm

## Uso

```bash
npm install
npm start
```

Acesse `http://localhost:3000`. Para alterar a porta:

```bash
PORT=8080 npm start
```

Em desenvolvimento, `npm run dev` reinicia o servidor a cada alteração (`node --watch`).

### API REST

| Endpoint                      | Descrição                                            |
|-------------------------------|------------------------------------------------------|
| `GET /api/hosts`              | Hosts configurados com a métrica atual de cada um    |
| `GET /api/metrics`            | Snapshot atual de todas as métricas                  |
| `GET /api/history`            | Histórico de todos os hosts (até 60 pontos cada)     |
| `GET /api/history?hostId=X`   | Histórico de um host (404 se não existir)            |
| `GET /api/alerts`             | Alertas (até 100), com totais `total` e `unread`     |
| `GET /api/alerts?unread=true` | Apenas alertas não lidos                             |
| `POST /api/alerts/read`       | Marca como lidos: `{"ids": ["id1"]}` ou `{"ids": "all"}` |

### WebSocket

Conecte em `ws://localhost:3000`. O servidor envia:

- `{"type": "init", ...}` — estado completo ao conectar (hosts, métricas, histórico e últimos 50 alertas)
- `{"type": "metrics", ...}` — snapshot de métricas e os 10 alertas mais recentes a cada 2 s

O cliente pode enviar:

- `{"type": "mark_read", "ids": ["id1", "id2"]}` — responde com `{"type": "ack", "action": "mark_read"}`

### Limiares de alerta

| Condição                | Limite   | Severidade |
|-------------------------|----------|------------|
| Latência                | > 100 ms | warning    |
| Packet loss             | > 5%     | warning    |
| Host ficou offline      | —        | critical   |
| Host voltou a responder | —        | info       |

Os valores ficam em `src/config.js` (`DEFAULTS`).

## Exemplo de saída

```
$ npm start
╔══════════════════════════════════════════╗
║      Network Monitor — TrustIT           ║
║  HTTP  → http://localhost:3000           ║
║  WS    → ws://localhost:3000             ║
║  Hosts monitorados: 10                   ║
╚══════════════════════════════════════════╝
```

```bash
$ curl -s http://localhost:3000/api/metrics
{"success":true,"data":[{"id":"gw-core","ip":"10.10.0.1","hostname":"CORE-GW-01","role":"Gateway",
"baseLatency":2,"jitter":1,"lossPct":0.1,"status":"online","latency":3.61,"loss":0.037,
"bwIn":181,"bwOut":264.73,"updatedAt":1796239507076}, ...],"ts":1796239507080}
```

## Testes

```bash
npm run lint   # ESLint 9 (flat config)
npm test       # node --test (test runner nativo do Node.js)
```

Os testes usam apenas `node:test` e `node:assert` e cobrem:

- `test/simulation.test.js` — máquina de estados, limites das métricas e histórico circular
- `test/alerts.test.js` — avaliação de limiares, limite de alertas e marcação como lidos
- `test/monitor.test.js` — ciclo de amostragem e montagem das mensagens/payloads
- `test/app.test.js` — rotas REST e WebSocket com o servidor real em porta efêmera

O CI (GitHub Actions) executa `npm ci`, lint e testes em Node.js 20 e 22.

## Estrutura

```
network-monitor/
├── .github/workflows/ci.yml
├── public/
│   └── index.html        # dashboard (HTML/CSS/JS puro)
├── src/
│   ├── alerts.js
│   ├── app.js
│   ├── config.js
│   ├── messages.js
│   ├── monitor.js
│   └── simulation.js
├── test/
├── eslint.config.js
├── server.js             # ponto de entrada
├── package.json
├── package-lock.json
├── LICENSE
└── README.md
```

> O `.gitattributes` marca `public/*.html` como `linguist-detectable=false` para que o GitHub classifique o repositório como JavaScript em vez de HTML.

## Aviso legal

Projeto de demonstração: os hosts e endereços são fictícios e as métricas, simuladas. Caso adapte o código para monitorar hosts reais, faça isso apenas em redes sob sua administração ou com autorização.

## Licença

Distribuído sob a licença MIT. Consulte o arquivo [LICENSE](LICENSE).
