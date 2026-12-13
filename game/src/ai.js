// Emberfall Tactics — enemy AI: one turn per enemy unit, in three steps:
// 1. heal a wounded ally if a shaman, 2. attack if anyone is in range,
// 3. otherwise walk toward the nearest player unit and attack if that lands
// in range. Returns a list of plain actions the game executes in order.

import { dist, reachableTiles, tilesInRange, key } from './grid.js';

function aliveUnits(units, side) {
  return units.filter((u) => u.alive && u.side === side);
}

function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
}

// The reachable tile that gets closest (Manhattan) to `target`.
function bestApproach(map, unit, target, units) {
  const blocked = new Set(units.filter((u) => u.alive && u !== unit).map((u) => key(u.x, u.y)));
  const reach = reachableTiles(map, unit.x, unit.y, unit.move, blocked);
  let bestKey = null;
  let bestScore = Infinity;
  for (const [k, node] of reach) {
    if (k === key(unit.x, unit.y)) continue;
    const d = dist(node.x, node.y, target.x, target.y);
    const score = d * 10 + node.cost; // nearer first, cheaper tie-break
    if (score < bestScore) {
      bestScore = score;
      bestKey = k;
    }
  }
  return bestKey;
}

// Weakest target in range: lowest HP, then closest.
function pickTarget(unit, foes) {
  const inRange = foes.filter((f) => dist(unit.x, unit.y, f.x, f.y) <= unit.range && dist(unit.x, unit.y, f.x, f.y) >= 1);
  if (inRange.length === 0) return null;
  inRange.sort((a, b) => a.hp - b.hp || dist(unit.x, unit.y, a.x, a.y) - dist(unit.x, unit.y, b.x, b.y));
  return inRange[0];
}

export function planEnemyTurn(map, unit, units) {
  const actions = [];
  const foes = aliveUnits(units, 'player');
  if (foes.length === 0) return actions;

  // Shamans mend a wounded ally before anything else.
  if (unit.type === 'shaman' && unit.abilityCd <= 0) {
    const wounded = aliveUnits(units, 'enemy')
      .filter((a) => a !== unit && a.hp < a.maxHp && dist(unit.x, unit.y, a.x, a.y) <= 3)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (wounded) {
      actions.push({ kind: 'ability', targetId: wounded.id });
      actions.push({ kind: 'wait' });
      return actions;
    }
  }

  // Attack from where we stand if possible.
  let target = pickTarget(unit, foes);
  if (target) {
    actions.push({ kind: 'attack', targetId: target.id });
    actions.push({ kind: 'wait' });
    return actions;
  }

  // Walk toward the nearest foe, then attack if the move lands in range.
  foes.sort((a, b) => dist(unit.x, unit.y, a.x, a.y) - dist(unit.x, unit.y, b.x, b.y));
  const nearest = foes[0];
  const destKey = bestApproach(map, unit, nearest, units);
  if (destKey) {
    const [dx, dy] = destKey.split(',').map(Number);
    actions.push({ kind: 'move', x: dx, y: dy });
    // Re-check range from the destination.
    const after = { ...unit, x: dx, y: dy };
    const landed = pickTarget(after, foes);
    if (landed) actions.push({ kind: 'attack', targetId: landed.id });
  }
  actions.push({ kind: 'wait' });
  return actions;
}

// A player unit's legal attack targets from its current tile.
export function attackTargets(unit, units) {
  return units.filter(
    (u) => u.alive && u.side !== unit.side && dist(unit.x, unit.y, u.x, u.y) <= unit.range && dist(unit.x, unit.y, u.x, u.y) >= 1,
  );
}

export { tilesInRange, unitAt };
