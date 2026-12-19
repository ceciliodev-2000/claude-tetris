'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeBtn = document.getElementById('theme-toggle');
const skinSelect = document.getElementById('skin-select');

let gridColor, highlightColor;
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let combo, maxCombo;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.max(gameStartLevel, Math.floor(lines / 10) + 1);
    dropInterval = dropIntervalFor(level);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

/* ---- Skins ---- */

// Cada skin aporta su paleta (índices paralelos a PIECES) y su drawBlock(context, px, py, size, color).
// `background` y `grid` son opcionales: si faltan, mandan las variables CSS del tema.
const SKIN_STORAGE_KEY = 'tetris.skin';
const DEFAULT_SKIN = 'retro';

// Textura de la skin pixel: 1 = píxel claro, -1 = píxel oscuro. Fija para que no parpadee.
const PIXEL_PATTERN = [
  [ 1,  1,  0,  0],
  [ 1,  0,  0, -1],
  [ 0,  0, -1,  0],
  [ 0, -1,  0, -1],
];

const SKINS = {
  retro: {
    colors: COLORS,
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = highlightColor;
      context.fillRect(px + 1, py + 1, size - 2, 4);
    },
  },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d200ff', '#39ff14', '#ff1744', '#2979ff', '#ff9100'],
    background: '#000000',
    grid: '#141414',
    drawBlock(context, px, py, size, color) {
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fillStyle = color;
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.shadowBlur = 0;
      context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      context.lineWidth = 1;
      context.strokeRect(px + 5.5, py + 5.5, size - 11, size - 11);
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fdeaa7', '#d7bde8', '#bfe3c0', '#f5b7b1', '#bcd4f6', '#fcd5b0'],
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      fillRoundedRect(context, px + 1, py + 1, size - 2, size - 2, 8);
      // Pieza fantasma: un pastel translúcido casi no se ve sobre blanco, así que se contornea
      if (context.globalAlpha < 1) {
        context.globalAlpha = 0.6;
        context.strokeStyle = '#777';
        context.lineWidth = 1;
        context.stroke();
        return;
      }
      context.fillStyle = highlightColor;
      fillRoundedRect(context, px + 5, py + 4, size - 10, 6, 3);
    },
  },
  pixel: {
    colors: [null, '#26c6da', '#fbc02d', '#9c4dcc', '#4caf50', '#e53935', '#5c8fe0', '#fb8c00'],
    drawBlock(context, px, py, size, color) {
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      const dot = (size - 2) / PIXEL_PATTERN.length;
      PIXEL_PATTERN.forEach((row, r) => row.forEach((shade, c) => {
        if (!shade) return;
        context.fillStyle = shade > 0 ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.25)';
        context.fillRect(px + 1 + c * dot, py + 1 + r * dot, dot, dot);
      }));
    },
  },
};

let skin = SKINS[DEFAULT_SKIN];

function fillRoundedRect(context, x, y, w, h, radius) {
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(x, y, w, h, radius);
  } else {
    context.moveTo(x + radius, y);
    context.arcTo(x + w, y, x + w, y + h, radius);
    context.arcTo(x + w, y + h, x, y + h, radius);
    context.arcTo(x, y + h, x, y, radius);
    context.arcTo(x, y, x + w, y, radius);
    context.closePath();
  }
  context.fill();
}

function paintSkinBackground(context) {
  if (!skin.background) return;
  context.fillStyle = skin.background;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

function isSkinName(name) {
  return Object.prototype.hasOwnProperty.call(SKINS, name);
}

function loadSkinName() {
  try {
    const saved = localStorage.getItem(SKIN_STORAGE_KEY);
    return isSkinName(saved) ? saved : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

function saveSkinName(name) {
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, name);
  } catch {
    // Sin almacenamiento disponible: la skin solo dura esta sesión
  }
}

function setSkin(name) {
  const valid = isSkinName(name) ? name : DEFAULT_SKIN;
  skin = SKINS[valid];
  skinSelect.value = valid;
  // El bucle está cancelado en pausa/game over: repintar a mano
  if (current && next) { draw(); drawNext(); }
}

skinSelect.addEventListener('change', () => {
  setSkin(skinSelect.value);
  saveSkinName(skinSelect.value);
  // Evita que las teclas de juego actúen sobre el selector. En pausa/game over se
  // conserva el foco para poder recorrer las skins con el teclado
  if (!paused && !gameOver) skinSelect.blur();
});

// Si el selector conserva el foco (se abrió sin cambiar nada), las teclas de juego
// no deben alterar su valor (flechas, ni la búsqueda por letra con P)
skinSelect.addEventListener('keydown', e => {
  if (e.altKey) return; // Alt+↓ abre el desplegable
  if ((paused || gameOver) && e.code !== 'KeyP') return; // sin partida en marcha, uso normal
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyP', 'KeyX'].includes(e.code)) {
    e.preventDefault();
    skinSelect.blur();
  }
});

/* ---- Dibujo ---- */

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.globalAlpha = alpha ?? 1;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = skin.grid ?? gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  paintSkinBackground(ctx);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  paintSkinBackground(nextCtx);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  showGameOverRecords();
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    closePauseMenu();
    ignoreRepeat = true;
    dropAccum = 0;
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    openPauseMenu();
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // endGame() se dispara desde dentro de este frame (gravedad → lockPiece → spawn),
  // así que cancelAnimationFrame no basta: no hay que reprogramar el siguiente.
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function setTheme(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const styles = getComputedStyle(root);
  gridColor = styles.getPropertyValue('--grid').trim();
  highlightColor = styles.getPropertyValue('--highlight').trim();
  const light = theme === 'light';
  themeBtn.textContent = light ? 'Modo oscuro' : 'Modo claro';
  themeBtn.setAttribute('aria-pressed', String(light));
  // El bucle está cancelado en pausa/game over: repintar a mano
  if (current && next) { draw(); drawNext(); }
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  gameStartLevel = startLevel;
  level = gameStartLevel;
  paused = false;
  gameOver = false;
  dropInterval = dropIntervalFor(level);
  ignoreRepeat = true;
  closePauseMenu();
  combo = 0;
  maxCombo = 0;
  pendingRecord = null;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

// ---- Records locales ----
const RECORDS_KEY = 'tetris.records';
const MAX_RECORDS = 5;
const MAX_NAME = 12;

const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const gameOverRecords = document.getElementById('gameover-records');
const recordForm = document.getElementById('record-form');
const recordName = document.getElementById('record-name');
const recordMsg = document.getElementById('record-msg');

// Copia en memoria: sigue funcionando en la sesión si localStorage falla
let records;
let storageFailed = false;
// Partida terminada que entra en el top y aún no tiene nombre
let pendingRecord = null;

function toCount(v) {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function emptyRecords() {
  return { top: [], bestCombo: 0, maxLines: 0 };
}

// Formato guardado: { top: [{name, score, lines, combo, date}], bestCombo, maxLines }
function loadRecords() {
  // Sin almacenamiento fiable manda la copia en memoria
  if (storageFailed) return records;
  let raw;
  try {
    raw = localStorage.getItem(RECORDS_KEY);
  } catch {
    storageFailed = true;
    return records ?? emptyRecords();
  }
  try {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.top)) return emptyRecords();
    const top = data.top
      .filter(e => e && typeof e.name === 'string' && Number.isFinite(e.score))
      .map(e => ({
        name: e.name.slice(0, MAX_NAME),
        score: toCount(e.score),
        lines: toCount(e.lines),
        combo: toCount(e.combo),
        date: typeof e.date === 'string' ? e.date : '',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECORDS);
    return { top, bestCombo: toCount(data.bestCombo), maxLines: toCount(data.maxLines) };
  } catch {
    return emptyRecords();
  }
}

function saveRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // sin almacenamiento (modo privado, cuota...): solo en memoria
    storageFailed = true;
  }
}

// Posición que ocuparía la puntuación (los empates quedan detrás), o -1 si no entra
function rankFor(points) {
  if (points <= 0) return -1;
  let i = records.top.findIndex(e => points > e.score);
  if (i === -1) i = records.top.length;
  return i < MAX_RECORDS ? i : -1;
}

function renderRecords(highlight) {
  const rows = [...records.top];
  let mark = highlight;
  if (pendingRecord) {
    mark = rankFor(pendingRecord.score);
    rows.splice(mark, 0, { ...pendingRecord, name: '???' });
    rows.length = Math.min(rows.length, MAX_RECORDS);
  }
  document.querySelectorAll('.records').forEach(box => {
    const body = box.querySelector('tbody');
    body.replaceChildren(...rows.map((e, i) => {
      const tr = document.createElement('tr');
      if (box.dataset.highlight && i === mark) tr.className = 'current-record';
      [i + 1, e.name, e.score.toLocaleString(), e.lines, e.combo].forEach(value => {
        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      });
      return tr;
    }));
    box.querySelector('.records-empty').classList.toggle('hidden', rows.length > 0);
    box.querySelector('.records-best').textContent =
      `Mejor combo: ${records.bestCombo} · Líneas máximas: ${records.maxLines}`;
  });
}

function showGameOverRecords() {
  // Los máximos históricos cuentan aunque la partida no entre en el top
  records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords();

  const qualifies = rankFor(score) !== -1;
  pendingRecord = qualifies
    ? { score, lines, combo: maxCombo, date: new Date().toISOString() }
    : null;
  recordMsg.textContent = qualifies ? '¡Entras en el top 5!' : '';
  recordForm.classList.toggle('hidden', !qualifies);
  gameOverRecords.classList.remove('hidden');
  renderRecords(-1);
  // Sin foco automático: las teclas de juego aún pulsadas se escribirían en el nombre
  recordName.value = '';
}

function savePendingRecord() {
  if (!pendingRecord) return;
  const name = recordName.value.trim().slice(0, MAX_NAME) || 'Anónimo';
  const entry = { name, ...pendingRecord };
  pendingRecord = null;
  // Releer por si otra pestaña guardó mientras tanto
  records = loadRecords();
  records.bestCombo = Math.max(records.bestCombo, entry.combo);
  records.maxLines = Math.max(records.maxLines, entry.lines);
  const rank = rankFor(entry.score);
  if (rank !== -1) {
    records.top.splice(rank, 0, entry);
    records.top.length = Math.min(records.top.length, MAX_RECORDS);
  }
  saveRecords();
  recordForm.classList.add('hidden');
  recordMsg.textContent = rank !== -1 ? 'Record guardado' : 'La puntuación ya no entra en el top 5';
  renderRecords(rank);
}

function resetRecords() {
  if (!confirm('¿Borrar todos los records?')) return;
  records = emptyRecords();
  pendingRecord = null;
  saveRecords();
  recordForm.classList.add('hidden');
  recordMsg.textContent = '';
  renderRecords(-1);
}

recordForm.addEventListener('submit', e => {
  e.preventDefault();
  savePendingRecord();
});

// No perder el record si se cierra o recarga sin pulsar Guardar
window.addEventListener('pagehide', savePendingRecord);

document.querySelectorAll('.records-reset').forEach(btn => {
  btn.addEventListener('click', () => {
    btn.blur();
    resetRecords();
  });
});

playBtn.addEventListener('click', () => {
  playBtn.blur();
  startScreen.classList.add('hidden');
  init();
});

document.addEventListener('keydown', e => {
  // Antes de la primera partida o escribiendo el nombre no hay controles de juego
  if (!current || e.target === recordName) return;
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  // Con el menú abierto no se toca nada más: Tab/Enter/flechas quedan para el menú
  if (paused || gameOver) return;
  if (isStaleRepeat(e)) { e.preventDefault(); return; }
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', () => {
  savePendingRecord(); // no perder el record si se reinicia sin pulsar Guardar
  restartBtn.blur();
  init();
});

themeBtn.addEventListener('click', () => {
  setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  themeBtn.blur(); // evita que Space/P activen el botón
});

// ---- Menú de pausa ----

const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('pause-controls-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level');

let startLevel = 1;   // elegido en el menú; persiste entre partidas
let gameStartLevel;   // el de la partida en curso
let ignoreRepeat;     // descarta teclas mantenidas desde antes de reanudar/reiniciar

function dropIntervalFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

// La autorrepetición se ignora hasta que haya una pulsación nueva
function isStaleRepeat(e) {
  if (!e.repeat) ignoreRepeat = false;
  return ignoreRepeat;
}

function setPauseControlsVisible(visible) {
  pauseControls.hidden = !visible;
  controlsBtn.textContent = visible ? 'Ocultar controles' : 'Ver controles';
  controlsBtn.setAttribute('aria-expanded', String(visible));
}

function openPauseMenu() {
  setPauseControlsVisible(false);
  startLevelSelect.value = String(startLevel);
  pauseMenu.classList.remove('hidden');
}

function closePauseMenu() {
  if (pauseMenu.contains(document.activeElement)) document.activeElement.blur();
  pauseMenu.classList.add('hidden');
}

// La lista se copia del panel lateral para no mantenerla dos veces
pauseControls.innerHTML = document.querySelector('.controls ul').innerHTML;

// blur() evita que Space/P actúen sobre el control que se acaba de usar
resumeBtn.addEventListener('click', () => {
  resumeBtn.blur();
  togglePause();
});

pauseRestartBtn.addEventListener('click', () => {
  pauseRestartBtn.blur();
  init();
});

controlsBtn.addEventListener('click', e => {
  setPauseControlsVisible(pauseControls.hidden);
  if (e.detail) controlsBtn.blur(); // con teclado (detail 0) se conserva el foco
});

startLevelSelect.addEventListener('change', () => {
  // Sin blur(): con flechas cada paso dispara change; closePauseMenu() quita el foco
  startLevel = Number(startLevelSelect.value);
});

setTheme('dark');
setSkin(loadSkinName());

records = loadRecords();
renderRecords(-1);
