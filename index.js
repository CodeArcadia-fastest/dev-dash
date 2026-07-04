#!/usr/bin/env node
'use strict';

const os = require('os');
const net = require('net');
const { exec } = require('child_process');
const blessed = require('blessed');
const contrib = require('blessed-contrib');

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const REFRESH_MS = 2000;
const PING_TARGETS = ['github.com', 'google.com', '1.1.1.1'];
const PING_HISTORY_LEN = 20;
const TODO_FILE = require('path').join(__dirname, 'todos.json');

const NEON = {
  cyan: 'cyan',
  magenta: 'magenta',
  green: 'green',
  yellow: 'yellow',
  red: 'red',
};

// ---------------------------------------------------------------------------
// Screen & Grid
// ---------------------------------------------------------------------------
const screen = blessed.screen({
  smartCSR: true,
  title: 'dev-dash // terminal control room',
  fullUnicode: true,
});

const grid = new contrib.grid({ rows: 12, cols: 12, screen });

// Header banner --------------------------------------------------------------
const header = grid.set(0, 0, 1, 12, blessed.box, {
  tags: true,
  content:
    '{center}{bold}{cyan-fg}▓▓▓ D E V - D A S H {/cyan-fg}{/bold}  {white-fg}// live terminal control room{/white-fg}{/center}',
  style: { fg: 'white' },
});

// CPU gauge -------------------------------------------------------------------
const cpuGauge = grid.set(1, 0, 3, 4, contrib.gauge, {
  label: ' CPU LOAD ',
  stroke: NEON.cyan,
  fill: 'white',
  border: { type: 'line', fg: NEON.cyan },
});

// Memory gauge ------------------------------------------------------------------
const memGauge = grid.set(1, 4, 3, 4, contrib.gauge, {
  label: ' MEMORY ',
  stroke: NEON.magenta,
  fill: 'white',
  border: { type: 'line', fg: NEON.magenta },
});

// Ping line chart ---------------------------------------------------------------
const pingLine = grid.set(1, 8, 3, 4, contrib.line, {
  label: ' PING (ms) ',
  showLegend: true,
  legend: { width: 14 },
  style: { line: 'yellow', text: 'green', baseline: 'black' },
  border: { type: 'line', fg: NEON.yellow },
});

// Docker table ------------------------------------------------------------------
const dockerTable = grid.set(4, 0, 7, 7, contrib.table, {
  label: ' DOCKER CONTAINERS ',
  keys: false,
  fg: 'green',
  selectedFg: 'black',
  selectedBg: 'green',
  interactive: false,
  columnSpacing: 2,
  columnWidth: [20, 22, 12, 10],
  border: { type: 'line', fg: NEON.green },
});
dockerTable.setData({
  headers: ['NAME', 'IMAGE', 'STATUS', 'CPU%'],
  data: [['loading...', '', '', '']],
});

// Todo list -----------------------------------------------------------------
const todoBox = grid.set(4, 7, 7, 5, blessed.box, {
  label: ' TODO ',
  tags: true,
  scrollable: true,
  alwaysScroll: true,
  border: { type: 'line', fg: NEON.magenta },
  style: { fg: 'white' },
});

// Footer status bar -----------------------------------------------------------
const footer = grid.set(11, 0, 1, 12, blessed.box, {
  tags: true,
  content:
    '{center}{grey-fg}[q] quit   [r] refresh now   updates every ' +
    REFRESH_MS / 1000 +
    's{/grey-fg}{/center}',
});

screen.key(['q', 'C-c', 'escape'], () => process.exit(0));
screen.key(['r'], () => tick());

// ---------------------------------------------------------------------------
// Data sources
// ---------------------------------------------------------------------------

// --- CPU usage (delta sample over ~150ms) -----------------------------------
function cpuAverage() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type in cpu.times) total += cpu.times[type];
    idle += cpu.times.idle;
  }
  return { idle, total };
}

function getCpuLoadPercent() {
  return new Promise((resolve) => {
    const start = cpuAverage();
    setTimeout(() => {
      const end = cpuAverage();
      const idleDelta = end.idle - start.idle;
      const totalDelta = end.total - start.total;
      const usage = totalDelta === 0 ? 0 : 100 - Math.round((idleDelta / totalDelta) * 100);
      resolve(Math.max(0, Math.min(100, usage)));
    }, 150);
  });
}

function getMemPercent() {
  const total = os.totalmem();
  const free = os.freemem();
  return Math.round(((total - free) / total) * 100);
}

// --- Docker containers -------------------------------------------------------
function getDockerRows() {
  return new Promise((resolve) => {
    exec(
      'docker ps --format "{{.Names}}|{{.Image}}|{{.Status}}"',
      { timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout || !stdout.trim()) {
          // Docker not available / no containers -> demo placeholder data
          resolve([
            ['api-gateway', 'node:20-alpine', 'Up 3 hours', '2.1%'],
            ['postgres-db', 'postgres:16', 'Up 3 hours', '0.8%'],
            ['redis-cache', 'redis:7-alpine', 'Up 3 hours', '0.3%'],
            ['(no docker daemon found — demo data)', '', '', ''],
          ]);
          return;
        }
        const rows = stdout
          .trim()
          .split('\n')
          .map((line) => {
            const [name, image, status] = line.split('|');
            return [name, image, status, '-'];
          });
        resolve(rows);
      }
    );
  });
}

// --- Ping (raw TCP connect timing, cross-platform, no shell ping needed) ----
const pingHistory = {};
PING_TARGETS.forEach((t) => (pingHistory[t] = []));

function pingHost(host, port = 443, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = net.createConnection({ host, port, timeout: timeoutMs });
    const finish = (ms) => {
      socket.destroy();
      resolve(ms);
    };
    socket.on('connect', () => finish(Date.now() - start));
    socket.on('timeout', () => finish(null));
    socket.on('error', () => finish(null));
  });
}

async function refreshPings() {
  const results = await Promise.all(PING_TARGETS.map((h) => pingHost(h)));
  PING_TARGETS.forEach((host, i) => {
    const ms = results[i];
    const hist = pingHistory[host];
    hist.push(ms === null ? 0 : ms);
    if (hist.length > PING_HISTORY_LEN) hist.shift();
  });
}

const PING_COLORS = ['yellow', 'cyan', 'magenta'];
function buildPingSeries() {
  const x = Array.from({ length: PING_HISTORY_LEN }, (_, i) => String(i));
  return PING_TARGETS.map((host, i) => ({
    title: host,
    x,
    y: (pingHistory[host].length
      ? pingHistory[host]
      : [0]
    ).concat(Array(PING_HISTORY_LEN - pingHistory[host].length).fill(0)),
    style: { line: PING_COLORS[i % PING_COLORS.length] },
  }));
}

// --- Todos -------------------------------------------------------------------
function loadTodos() {
  try {
    const raw = require('fs').readFileSync(TODO_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    const sample = [
      { text: 'Разобраться с багом в API', done: false },
      { text: 'Задеплоить staging', done: true },
      { text: 'Написать тесты для auth', done: false },
      { text: 'Ревью PR #142', done: false },
      { text: 'Обновить README', done: true },
    ];
    try {
      require('fs').writeFileSync(TODO_FILE, JSON.stringify(sample, null, 2));
    } catch (_) {}
    return sample;
  }
}

function renderTodos() {
  const todos = loadTodos();
  const lines = todos.map((t) => {
    const box = t.done ? '{green-fg}[x]{/green-fg}' : '{grey-fg}[ ]{/grey-fg}';
    const text = t.done ? `{grey-fg}${t.text}{/grey-fg}` : `{white-fg}${t.text}{/white-fg}`;
    return `${box} ${text}`;
  });
  todoBox.setContent(lines.join('\n') || '{grey-fg}(пусто — добавь задачи в todos.json){/grey-fg}');
}

// ---------------------------------------------------------------------------
// Main refresh loop
// ---------------------------------------------------------------------------
async function tick() {
  const [cpuPct, dockerRows] = await Promise.all([getCpuLoadPercent(), getDockerRows()]);
  const memPct = getMemPercent();

  cpuGauge.setPercent(cpuPct);
  memGauge.setPercent(memPct);
  dockerTable.setData({ headers: ['NAME', 'IMAGE', 'STATUS', 'CPU%'], data: dockerRows });

  await refreshPings();
  pingLine.setData(buildPingSeries());

  renderTodos();
  screen.render();
}

// initial paint + interval
tick();
setInterval(tick, REFRESH_MS);
screen.render();
