// Emberfall Tactics — grid: terrain lookup, movement (BFS with terrain costs),
// attack ranges and line-of-sight helpers. Pure functions over the level map.

import { COLS, ROWS, TERRAIN } from './data.js';

export function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

export function terrainAt(map, x, y) {
  if (!inBounds(x, y)) return null;
  return TERRAIN[map[y][x]] ?? TERRAIN['.'];
}

export function passable(map, x, y) {
  const t = terrainAt(map, x, y);
  return t !== null && t.cost !== Infinity;
}

export function key(x, y) {
  return `${x},${y}`;
}

// Deterministic 0..1 hash of a tile, so the renderer can speckle grass
// without Math.random (same board every load).
export function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// BFS from (sx, sy) with `move` points. `blocked` is a Set of "x,y" keys that
// hold a unit. Returns a Map key -> {x, y, cost, from} (from = previous key,
// so a path can be walked back). The start tile itself is included at cost 0.
export function reachableTiles(map, sx, sy, move, blocked) {
  const best = new Map();
  best.set(key(sx, sy), { x: sx, y: sy, cost: 0, from: null });
  const queue = [{ x: sx, y: sy, cost: 0 }];
  while (queue.length > 0) {
    // Cheapest-first: the queue is tiny (12x9), a linear pick is fine.
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[bi].cost) bi = i;
    const cur = queue.splice(bi, 1)[0];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(map, nx, ny);
      if (t.cost === Infinity) continue;
      const nk = key(nx, ny);
      if (blocked.has(nk)) continue;
      const nc = cur.cost + t.cost;
      if (nc > move) continue;
      const prev = best.get(nk);
      if (prev && prev.cost <= nc) continue;
      best.set(nk, { x: nx, y: ny, cost: nc, from: key(cur.x, cur.y) });
      queue.push({ x: nx, y: ny, cost: nc });
    }
  }
  return best;
}

// Walk a reachable-tiles map back from `targetKey` to the start.
export function pathFrom(reachable, targetKey) {
  const path = [];
  let k = targetKey;
  while (k) {
    const node = reachable.get(k);
    if (!node) break;
    path.unshift({ x: node.x, y: node.y });
    k = node.from;
  }
  return path;
}

// Manhattan distance.
export function dist(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

// Tiles within `range` of (x, y), straight-line (no diagonal) distance.
// Melee range 1 is the four neighbours; ranged uses Manhattan distance.
export function tilesInRange(x, y, range) {
  const out = [];
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = dist(x, y, tx, ty);
      if (d >= 1 && d <= range) out.push({ x: tx, y: ty });
    }
  }
  return out;
}

// Hit chance: 90 base, -15 if the defender stands in forest, +10 if the
// attacker stands on a hill, -10 per tile of range past 2 for ranged shots.
export function hitChance(map, attacker, defender) {
  let chance = 90;
  const dTerrain = terrainAt(map, defender.x, defender.y);
  if (dTerrain && dTerrain.def > 0) chance -= 15;
  const aTerrain = terrainAt(map, attacker.x, attacker.y);
  if (aTerrain && aTerrain.dmg > 0) chance += 10;
  const d = dist(attacker.x, attacker.y, defender.x, defender.y);
  if (d > 2) chance -= (d - 2) * 10;
  return Math.max(40, Math.min(99, chance));
}

// Damage before the hit roll: attack minus defence, terrain modifiers,
// minimum 1. `pierce` ignores the defender's defence entirely.
export function calcDamage(map, attacker, defender, baseAtk, pierce) {
  const aTerrain = terrainAt(map, attacker.x, attacker.y);
  const dTerrain = terrainAt(map, defender.x, defender.y);
  let dmg = baseAtk + (aTerrain ? aTerrain.dmg : 0);
  if (!pierce) dmg -= (defender.def + (dTerrain ? dTerrain.def : 0));
  return Math.max(1, dmg);
}
