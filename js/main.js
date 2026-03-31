'use strict';

const TILE_SIZE = 100;

const sourceSpawner = document.querySelector('#source-spawner');
const gridZone = document.querySelector('[data-zone="grid"]');
const freeZone = document.querySelector('[data-zone="free"]');
const gridCellWidthInput = document.querySelector('#grid-cell-width');
const gridCellHeightInput = document.querySelector('#grid-cell-height');
const gridCellWidthValue = document.querySelector('#grid-cell-width-value');
const gridCellHeightValue = document.querySelector('#grid-cell-height-value');

const state = {
  drag: null,
};

sourceSpawner.addEventListener('pointerdown', handleSourcePointerDown);
document.addEventListener('pointerdown', handleTilePointerDown);
document.addEventListener('pointermove', handlePointerMove);
document.addEventListener('pointerup', handlePointerUp);
document.addEventListener('pointercancel', handlePointerCancel);
window.addEventListener('resize', clampPositionedTiles);
gridCellWidthInput.addEventListener('input', handleGridSettingsInput);
gridCellHeightInput.addEventListener('input', handleGridSettingsInput);

initializeGridControls();

function handleSourcePointerDown(event) {
  if (!isPrimaryPointer(event)) {
    return;
  }

  const tile = createTile();
  beginDrag(event, tile, getSourcePreviewRect());
}

function handleTilePointerDown(event) {
  const tile = event.target.closest('.tile');

  if (!tile || tile.classList.contains('tile--dragging') || !isPrimaryPointer(event)) {
    return;
  }

  beginDrag(event, tile, tile.getBoundingClientRect());
}

function handlePointerMove(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) {
    return;
  }

  event.preventDefault();
  moveDraggedTile(event.clientX, event.clientY);
  highlightZone(zoneFromPoint(event.clientX, event.clientY));
}

function handlePointerUp(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) {
    return;
  }

  const zone = zoneFromPoint(event.clientX, event.clientY);
  const tile = state.drag.tile;

  if (zone === gridZone) {
    dropIntoGrid(tile, zone, event.clientX, event.clientY);
  } else if (zone === freeZone) {
    dropIntoFree(tile, zone, event.clientX, event.clientY);
  } else {
    tile.remove();
  }

  finishDrag(event.pointerId);
}

function handlePointerCancel(event) {
  if (!state.drag || event.pointerId !== state.drag.pointerId) {
    return;
  }

  state.drag.tile.remove();
  finishDrag(event.pointerId);
}

function initializeGridControls() {
  const { cellWidth, cellHeight } = getZoneMetrics(gridZone);

  gridCellWidthInput.value = String(cellWidth);
  gridCellHeightInput.value = String(cellHeight);
  updateGridControlValues(cellWidth, cellHeight);
}

function handleGridSettingsInput() {
  const cellWidth = Math.max(TILE_SIZE, Number(gridCellWidthInput.value));
  const cellHeight = Math.max(TILE_SIZE, Number(gridCellHeightInput.value));

  gridZone.style.setProperty('--grid-cell-width', `${cellWidth}px`);
  gridZone.style.setProperty('--grid-cell-height', `${cellHeight}px`);
  updateGridControlValues(cellWidth, cellHeight);
  clampGridTiles();
}

function updateGridControlValues(cellWidth, cellHeight) {
  gridCellWidthValue.value = `${cellWidth} px`;
  gridCellHeightValue.value = `${cellHeight} px`;
  gridCellWidthValue.textContent = `${cellWidth} px`;
  gridCellHeightValue.textContent = `${cellHeight} px`;
}

function beginDrag(event, tile, referenceRect) {
  if (state.drag) {
    return;
  }

  event.preventDefault();

  const captureElement = getCaptureElement(event);
  const offsetX = clamp(event.clientX - referenceRect.left, 0, TILE_SIZE);
  const offsetY = clamp(event.clientY - referenceRect.top, 0, TILE_SIZE);

  tile.style.position = 'fixed';
  tile.style.left = `${Math.round(referenceRect.left)}px`;
  tile.style.top = `${Math.round(referenceRect.top)}px`;
  document.body.append(tile);
  tile.classList.add('tile--dragging');

  state.drag = {
    pointerId: event.pointerId,
    tile,
    offsetX,
    offsetY,
    captureElement,
    activeZone: null,
  };

  if (captureElement && 'setPointerCapture' in captureElement) {
    try {
      captureElement.setPointerCapture(event.pointerId);
    } catch (error) {
      // Ignore browsers that deny pointer capture in this situation.
    }
  }

  document.body.classList.add('dragging');
  moveDraggedTile(event.clientX, event.clientY);
  highlightZone(zoneFromPoint(event.clientX, event.clientY));
}

function finishDrag(pointerId) {
  if (!state.drag) {
    return;
  }

  const { captureElement, activeZone } = state.drag;

  if (activeZone) {
    activeZone.classList.remove('zone--active');
  }

  if (captureElement && 'releasePointerCapture' in captureElement) {
    try {
      captureElement.releasePointerCapture(pointerId);
    } catch (error) {
      // Some browsers throw if capture was never acquired.
    }
  }

  document.body.classList.remove('dragging');
  state.drag = null;
}

function moveDraggedTile(clientX, clientY) {
  const { tile, offsetX, offsetY } = state.drag;

  tile.style.left = `${Math.round(clientX - offsetX)}px`;
  tile.style.top = `${Math.round(clientY - offsetY)}px`;
}

function highlightZone(zone) {
  if (!state.drag || state.drag.activeZone === zone) {
    return;
  }

  if (state.drag.activeZone) {
    state.drag.activeZone.classList.remove('zone--active');
  }

  if (zone) {
    zone.classList.add('zone--active');
  }

  state.drag.activeZone = zone;
}

function dropIntoGrid(tile, zone, clientX, clientY) {
  const { left, top } = getSnappedGridPosition(
    zone,
    clientX,
    clientY,
    state.drag.offsetX,
    state.drag.offsetY
  );

  resetTileStyles(tile);
  tile.style.position = 'absolute';
  tile.style.left = `${left}px`;
  tile.style.top = `${top}px`;
  zone.append(tile);
  tile.dataset.zone = 'grid';
}

function dropIntoFree(tile, zone, clientX, clientY) {
  const rect = zone.getBoundingClientRect();
  const left = clamp(
    clientX - rect.left - state.drag.offsetX,
    0,
    Math.max(zone.clientWidth - TILE_SIZE, 0)
  );
  const top = clamp(
    clientY - rect.top - state.drag.offsetY,
    0,
    Math.max(zone.clientHeight - TILE_SIZE, 0)
  );

  resetTileStyles(tile);
  tile.style.position = 'absolute';
  tile.style.left = `${Math.round(left)}px`;
  tile.style.top = `${Math.round(top)}px`;
  zone.append(tile);
  tile.dataset.zone = 'free';
}

function resetTileStyles(tile) {
  tile.classList.remove('tile--dragging');
  tile.style.position = '';
  tile.style.left = '';
  tile.style.top = '';
}

function zoneFromPoint(clientX, clientY) {
  const element = document.elementFromPoint(clientX, clientY);

  return element ? element.closest('.zone') : null;
}

function getSnappedGridPosition(zone, clientX, clientY, offsetX, offsetY) {
  const metrics = getZoneMetrics(zone);
  const rect = zone.getBoundingClientRect();
  const stepX = metrics.cellWidth;
  const stepY = metrics.cellHeight;
  const rawLeft = clientX - rect.left - offsetX;
  const rawTop = clientY - rect.top - offsetY;
  const maxLeft = getAlignedMax(
    zone.clientWidth - metrics.paddingRight - TILE_SIZE,
    metrics.paddingLeft,
    stepX
  );
  const maxTop = getAlignedMax(
    zone.clientHeight - metrics.paddingBottom - TILE_SIZE,
    metrics.paddingTop,
    stepY
  );

  return {
    left: snapToStep(rawLeft, metrics.paddingLeft, maxLeft, stepX),
    top: snapToStep(rawTop, metrics.paddingTop, maxTop, stepY),
  };
}

function getZoneMetrics(zone) {
  const styles = getComputedStyle(zone);
  const cellWidth = Math.max(
    TILE_SIZE,
    parseFloat(styles.getPropertyValue('--grid-cell-width')) || TILE_SIZE
  );
  const cellHeight = Math.max(
    TILE_SIZE,
    parseFloat(styles.getPropertyValue('--grid-cell-height')) || TILE_SIZE
  );

  return {
    paddingLeft: parseFloat(styles.paddingLeft) || 0,
    paddingRight: parseFloat(styles.paddingRight) || 0,
    paddingTop: parseFloat(styles.paddingTop) || 0,
    paddingBottom: parseFloat(styles.paddingBottom) || 0,
    cellWidth,
    cellHeight,
  };
}

function clampPositionedTiles() {
  clampFreeTiles();
  clampGridTiles();
}

function clampFreeTiles() {
  const maxLeft = Math.max(freeZone.clientWidth - TILE_SIZE, 0);
  const maxTop = Math.max(freeZone.clientHeight - TILE_SIZE, 0);

  freeZone.querySelectorAll('.tile').forEach((tile) => {
    const left = parseFloat(tile.style.left) || 0;
    const top = parseFloat(tile.style.top) || 0;

    tile.style.left = `${clamp(left, 0, maxLeft)}px`;
    tile.style.top = `${clamp(top, 0, maxTop)}px`;
  });
}

function clampGridTiles() {
  const metrics = getZoneMetrics(gridZone);
  const stepX = metrics.cellWidth;
  const stepY = metrics.cellHeight;
  const maxLeft = getAlignedMax(
    gridZone.clientWidth - metrics.paddingRight - TILE_SIZE,
    metrics.paddingLeft,
    stepX
  );
  const maxTop = getAlignedMax(
    gridZone.clientHeight - metrics.paddingBottom - TILE_SIZE,
    metrics.paddingTop,
    stepY
  );

  gridZone.querySelectorAll('.tile').forEach((tile) => {
    const left = parseFloat(tile.style.left) || metrics.paddingLeft;
    const top = parseFloat(tile.style.top) || metrics.paddingTop;

    tile.style.left = `${snapToStep(left, metrics.paddingLeft, maxLeft, stepX)}px`;
    tile.style.top = `${snapToStep(top, metrics.paddingTop, maxTop, stepY)}px`;
  });
}

function createTile() {
  const tile = document.createElement('div');

  tile.className = 'tile';
  tile.dataset.zone = 'new';
  tile.style.background = randomColor();

  return tile;
}

function getSourcePreviewRect() {
  const rect = sourceSpawner.getBoundingClientRect();
  const styles = getComputedStyle(sourceSpawner);
  const offset = parseFloat(styles.getPropertyValue('--source-preview-offset')) || 20;

  return {
    left: rect.left + offset,
    top: rect.top + offset,
  };
}

function randomColor() {
  const hue = Math.floor(Math.random() * 360);
  const saturation = 72 + Math.floor(Math.random() * 12);
  const lightness = 46 + Math.floor(Math.random() * 10);

  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function isPrimaryPointer(event) {
  if (!event.isPrimary) {
    return false;
  }

  return event.pointerType !== 'mouse' || event.button === 0;
}

function getCaptureElement(event) {
  if (event.currentTarget instanceof Element) {
    return event.currentTarget;
  }

  if (event.target instanceof Element) {
    return event.target;
  }

  return null;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function snapToStep(value, min, max, step) {
  const safeMax = Math.max(min, max);
  const snapped = min + Math.round((value - min) / step) * step;

  return clamp(snapped, min, safeMax);
}

function getAlignedMax(limit, min, step) {
  if (limit <= min) {
    return min;
  }

  return min + Math.floor((limit - min) / step) * step;
}
