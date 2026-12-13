// Emberfall Tactics — render: everything drawn on the board canvas.
// Terrain, range overlays, units (one silhouette per class), floating
// damage numbers and particles. All art is drawn code, no image files.

import { COLS, ROWS, TILE, TERRAIN } from './data.js';
import { tileHash, terrainAt, key } from './grid.js';

export const BOARD_W = COLS * TILE; // 864
export const BOARD_H = ROWS * TILE; // 648

function px(x) {
  return x * TILE;
}

function cx(x) {
  return x * TILE + TILE / 2;
}

function cy(y) {
  return y * TILE + TILE / 2;
}

// --- terrain ---------------------------------------------------------------

function drawTerrain(ctx, map) {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = TERRAIN[map[y][x]] ?? TERRAIN['.'];
      ctx.fillStyle = t.color;
      ctx.fillRect(px(x), px(y), TILE, TILE);
      // Deterministic speckles so grass reads as grass, not flat paint.
      const h = tileHash(x, y);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      if (h > 0.6) ctx.fillRect(px(x) + 10 + h * 30, px(y) + 12 + (1 - h) * 30, 5, 5);
      if (h < 0.25) ctx.fillRect(px(x) + 40, px(y) + 44, 6, 4);
      ctx.strokeStyle = t.edge;
      ctx.lineWidth = 1;
      ctx.strokeRect(px(x) + 0.5, px(y) + 0.5, TILE - 1, TILE - 1);
      if (map[y][x] === 'f') drawTree(ctx, cx(x), cy(y));
      if (map[y][x] === 'r') drawRock(ctx, cx(x), cy(y));
      if (map[y][x] === '~') drawWave(ctx, x, y);
      if (map[y][x] === 'h') drawHill(ctx, cx(x), cy(y));
      if (map[y][x] === '=') {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(px(x), cy(y) - 3, TILE, 6);
      }
    }
  }
}

function drawTree(ctx, x, y) {
  ctx.fillStyle = '#2f5c28';
  ctx.beginPath();
  ctx.moveTo(x, y - 22); ctx.lineTo(x - 16, y + 8); ctx.lineTo(x + 16, y + 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3d7a33';
  ctx.beginPath();
  ctx.moveTo(x, y - 28); ctx.lineTo(x - 12, y - 2); ctx.lineTo(x + 12, y - 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a3d24';
  ctx.fillRect(x - 3, y + 8, 6, 12);
}

function drawRock(ctx, x, y) {
  ctx.fillStyle = '#6f6f76';
  ctx.beginPath();
  ctx.moveTo(x - 20, y + 14); ctx.lineTo(x - 12, y - 14); ctx.lineTo(x + 8, y - 18);
  ctx.lineTo(x + 20, y + 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 14); ctx.lineTo(x + 8, y - 18); ctx.lineTo(x + 2, y - 2);
  ctx.closePath(); ctx.fill();
}

function drawWave(ctx, x, y) {
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  for (const row of [18, 38, 56]) {
    ctx.beginPath();
    ctx.moveTo(px(x) + 10, px(y) + row);
    ctx.quadraticCurveTo(px(x) + 24, px(y) + row - 7, px(x) + 38, px(y) + row);
    ctx.quadraticCurveTo(px(x) + 52, px(y) + row + 7, px(x) + 62, px(y) + row);
    ctx.stroke();
  }
}

function drawHill(ctx, x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.arc(x, y + 8, 24, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.arc(x - 6, y - 2, 12, Math.PI, 0);
  ctx.fill();
}

// --- unit silhouettes ------------------------------------------------------

function drawGlyph(ctx, glyph, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  if (glyph === 'shield') {
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.8, y - s * 0.6);
    ctx.lineTo(x + s * 0.8, y + s * 0.2); ctx.quadraticCurveTo(x + s * 0.8, y + s, x, y + s * 1.1);
    ctx.quadraticCurveTo(x - s * 0.8, y + s, x - s * 0.8, y + s * 0.2);
    ctx.lineTo(x - s * 0.8, y - s * 0.6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - s * 0.5); ctx.lineTo(x, y + s * 0.7); ctx.stroke();
  } else if (glyph === 'bow') {
    ctx.beginPath(); ctx.arc(x, y, s, -1.1, 1.1); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(-1.1) * s, y + Math.sin(-1.1) * s);
    ctx.lineTo(x + Math.cos(1.1) * s, y + Math.sin(1.1) * s);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - s * 0.4, y); ctx.lineTo(x + s * 1.2, y); ctx.stroke();
  } else if (glyph === 'hat') {
    ctx.beginPath();
    ctx.moveTo(x - s, y + s * 0.4); ctx.lineTo(x + s, y + s * 0.4);
    ctx.lineTo(x + s * 0.2, y - s); ctx.lineTo(x - s * 0.1, y - s * 0.6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x - s * 1.1, y + s * 0.4, s * 2.2, 4);
  } else if (glyph === 'cross') {
    ctx.fillRect(x - 4, y - s, 8, s * 2);
    ctx.fillRect(x - s * 0.7, y - s * 0.5, s * 1.4, 8);
  } else if (glyph === 'grunt') {
    ctx.beginPath(); ctx.arc(x, y, s * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - s * 0.8, y - s * 0.4); ctx.lineTo(x - s * 1.2, y - s); ctx.lineTo(x - s * 0.3, y - s * 0.7);
    ctx.moveTo(x + s * 0.8, y - s * 0.4); ctx.lineTo(x + s * 1.2, y - s); ctx.lineTo(x + s * 0.3, y - s * 0.7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x - s * 0.45, y - 2, s * 0.9, 4);
  } else if (glyph === 'wolf') {
    ctx.beginPath();
    ctx.moveTo(x - s, y + s * 0.5); ctx.lineTo(x - s * 0.7, y - s); ctx.lineTo(x - s * 0.2, y - s * 0.3);
    ctx.lineTo(x + s * 0.2, y - s * 0.3); ctx.lineTo(x + s * 0.7, y - s); ctx.lineTo(x + s, y + s * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath(); ctx.arc(x - 6, y - 2, 2.5, 0, Math.PI * 2); ctx.arc(x + 6, y - 2, 2.5, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'skull') {
    ctx.beginPath(); ctx.arc(x, y - 2, s * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x - s * 0.5, y + s * 0.4, s, s * 0.45);
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath(); ctx.arc(x - 7, y - 4, 3.5, 0, Math.PI * 2); ctx.arc(x + 7, y - 4, 3.5, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'brute') {
    ctx.fillRect(x - s * 0.9, y - s * 0.8, s * 1.8, s * 1.6);
    ctx.beginPath();
    ctx.moveTo(x - s * 0.9, y + s * 0.3); ctx.quadraticCurveTo(x - s * 1.3, y + s, x - s * 0.5, y + s * 0.8);
    ctx.moveTo(x + s * 0.9, y + s * 0.3); ctx.quadraticCurveTo(x + s * 1.3, y + s, x + s * 0.5, y + s * 0.8);
    ctx.strokeStyle = '#f5f0e1'; ctx.lineWidth = 4; ctx.stroke();
  }
}

function drawUnit(ctx, u, state) {
  const tween = state.tweens.find((t) => t.unitId === u.id);
  let x = cx(u.x), y = cy(u.y);
  if (tween) {
    const t = Math.min(1, (performance.now() - tween.start) / tween.dur);
    const e = 1 - Math.pow(1 - t, 3);
    x = tween.fromX + (tween.toX - tween.fromX) * e;
    y = tween.fromY + (tween.toY - tween.fromY) * e;
  }
  const acted = u.hasActed && u.hasMoved;
  ctx.globalAlpha = acted ? 0.55 : 1;
  // Side ring + shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y + 24, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = u.side === 'player' ? '#eaf2ff' : '#ffd9d0';
  ctx.stroke();
  drawGlyph(ctx, u.glyph, x, y, 15, '#ffffff');
  // Active-unit marker.
  if (state.activeUnit === u) {
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 31, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 40); ctx.lineTo(x + 8, y - 40); ctx.lineTo(x, y - 30);
    ctx.closePath(); ctx.fill();
  }
  // Stun stars.
  if (u.stunned > 0) {
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ stunned', x, y - 44);
  }
  // HP bar.
  const w = 48;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - w / 2, y + 30, w, 7);
  ctx.fillStyle = u.hp / u.maxHp > 0.5 ? '#58d158' : u.hp / u.maxHp > 0.25 ? '#f2b234' : '#e0483e';
  ctx.fillRect(x - w / 2, y + 30, w * Math.max(0, u.hp / u.maxHp), 7);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - w / 2, y + 30, w, 7);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.max(0, u.hp)}/${u.maxHp}`, x, y + 48);
  ctx.globalAlpha = 1;
}

// --- overlays --------------------------------------------------------------

function drawOverlays(ctx, state) {
  if (!state.activeUnit || state.screen !== 'battle') return;
  const active = state.activeUnit;
  // Move tiles.
  if (state.moveTiles && !active.hasMoved) {
    ctx.fillStyle = 'rgba(70,130,255,0.35)';
    for (const node of state.moveTiles.values()) {
      if (node.x === active.x && node.y === active.y) continue;
      ctx.fillRect(px(node.x) + 2, px(node.y) + 2, TILE - 4, TILE - 4);
    }
  }
  // Attack tiles.
  if (state.attackTiles) {
    ctx.fillStyle = 'rgba(230,60,40,0.35)';
    for (const t of state.attackTiles) {
      ctx.fillRect(px(t.x) + 2, px(t.y) + 2, TILE - 4, TILE - 4);
    }
    ctx.strokeStyle = 'rgba(230,60,40,0.9)';
    ctx.lineWidth = 2;
    for (const t of state.attackTiles) {
      ctx.strokeRect(px(t.x) + 2.5, px(t.y) + 2.5, TILE - 5, TILE - 5);
    }
  }
  // Path preview to the hovered move tile.
  if (state.hoverPath && state.hoverPath.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(cx(state.hoverPath[0].x), cy(state.hoverPath[0].y));
    for (const p of state.hoverPath.slice(1)) ctx.lineTo(cx(p.x), cy(p.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Cursor / hover tile.
  if (state.cursor) {
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.strokeRect(px(state.cursor.x) + 2, px(state.cursor.y) + 2, TILE - 4, TILE - 4);
  }
  // Hovered enemy: damage preview ring.
  if (state.hoverTarget && state.preview) {
    ctx.strokeStyle = '#ff5a3c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx(state.hoverTarget.x), cy(state.hoverTarget.y), 32, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const t = 1 - f.life / f.maxLife;
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.font = `bold ${f.big ? 26 : 20}px sans-serif`;
    ctx.fillStyle = f.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 4;
    const y = f.y - t * 46;
    ctx.strokeText(f.text, f.x, y);
    ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

// --- main entry ------------------------------------------------------------

export function renderBoard(ctx, state) {
  ctx.clearRect(0, 0, BOARD_W, BOARD_H);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawTerrain(ctx, state.map);
  drawOverlays(ctx, state);
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(ctx, u, state);
  drawParticles(ctx, state);
  drawFloaters(ctx, state);
  ctx.restore();
}
