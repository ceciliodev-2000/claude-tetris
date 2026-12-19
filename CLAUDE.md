# CLAUDE.md

Este archivo orienta a Claude Code (claude.ai/code) al trabajar con el código de este repositorio.

## Proyecto

Tetris en JavaScript vanilla con HTML5 Canvas y CSS. Sin dependencias, `package.json`, bundler ni transpilador; mantenlo así salvo que se pida lo contrario. El README, los textos de la interfaz y el atributo `lang` están en español (las etiquetas del HUD como `SCORE` / `LINES` están en inglés).

## Comandos

No hay paso de build, linter ni tests. Los cambios se verifican jugando en el navegador.

```powershell
start index.html               # abrir directamente
python -m http.server 8000     # o servir en local (npx serve . también vale)
node --check game.js           # solo comprueba la sintaxis
```

## Arquitectura

Toda la lógica está en `game.js`, un único script clásico (sin módulos) que guarda el estado en variables globales. Al cargar muestra `#start-screen` y es el botón "Jugar" el que llama a `init()` (antes de eso `current` no existe). `init()` es también la vía de reinicio, así que cualquier estado nuevo debe reiniciarse ahí.

- **Los valores de las celdas son índices de color.** `board` es una matriz `ROWS × COLS` con `0` (vacía) o `1–7`. Las matrices de `PIECES` están rellenas con su propio número de tipo, así que `PIECES`, `COLORS` y la paleta `colors` de cada skin son arrays paralelos. `randomPiece()` tiene el 7 escrito a mano.
- **El aspecto de los bloques lo decide la skin activa.** `SKINS` (`retro`, `neon`, `pastel`, `pixel`) define por skin `colors`, `drawBlock` y, opcionalmente, `background` / `grid` (si faltan, mandan las variables CSS del tema). `drawBlock()` aplica `alpha` y delega en `skin.drawBlock`; una skin que use `shadowBlur` debe devolverlo a `0`. `COLORS` es la paleta de `retro`. `setSkin()` repinta a mano y la preferencia (`localStorage`, clave `tetris.skin`) no se reinicia en `init()`.
- **Todo movimiento se valida con `collide(shape, x, y)`**, incluidos los wall kicks (`tryRotate`), la pieza fantasma (`ghostY`) y la detección de game over (`spawn`).
- **Ciclo de vida de una pieza:** `lockPiece()` → `merge()` → `clearLines()` → `spawn()` → `endGame()` si la pieza nueva colisiona. Se llega desde tres sitios: la gravedad en `loop`, `softDrop` y `hardDrop`.
- **`draw()` no actualiza el HUD.** Hay que llamar a `updateHUD()` después de cambiar `score`, `lines` o `level`.
- **Control del bucle:** la pausa y el game over detienen el juego con `cancelAnimationFrame(animId)`. `loop` no comprueba `paused` ni `gameOver` y siempre programa el siguiente frame, así que cancelar desde dentro de un frame (gravedad → `endGame()`) no lo detiene.

## Valores acoplados

- Si cambias `COLS`, `ROWS` o `BLOCK`, actualiza `width`/`height` de `<canvas id="board">` en `index.html` (`COLS × BLOCK` por `ROWS × BLOCK`).
- `drawNext()` asume una vista previa de 4×4 celdas de 30px, que coincide con el `#next-canvas` de 120×120.
- La fórmula de `dropInterval` por nivel está en `dropIntervalFor()`; la usan `init()` y `clearLines()`.
- `startLevel` (selector del menú de pausa) no se reinicia en `init()`: es un ajuste que `init()` copia a `gameStartLevel` para la partida nueva.
- La lista de controles del menú de pausa se copia en tiempo de carga del panel lateral de `index.html`.
- Los controles aparecen en el handler de `keydown` de `game.js`, en el panel de `index.html` y en la tabla de `README.md`.
