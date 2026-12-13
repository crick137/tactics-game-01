// Emberfall Tactics — game: state machine, input, combat, turns and the HUD.
// One unit acts at a time in speed order; the player moves, then acts, then
// the turn passes. Enemies play themselves with a short pause per step.

import { COLS, ROWS, TILE, LEVELS, PLAYER_TYPES, ENEMY_TYPES, PLAYER_NAMES, ENEMY_NAMES } from './data.js';
import { inBounds, reachableTiles, pathFrom, tilesInRange, hitChance, calcDamage, dist, key, terrainAt } from './grid.js';
import { planEnemyTurn, attackTargets } from './ai.js';
import { renderBoard, BOARD_W, BOARD_H } from './render.js';
import { sfx, toggleMute, isMuted } from './audio.js';

let uid = 1;

function makeUnit(type, side, x, y) {
  const def = side === 'player' ? PLAYER_TYPES[type] : ENEMY_TYPES[type];
  const names = side === 'player' ? PLAYER_NAMES : ENEMY_NAMES;
  return {
    id: uid++, type, side, name: `${names[type]}`, x, y,
    glyph: def.glyph, color: def.color, dark: def.dark,
    hp: def.hp, maxHp: def.hp, move: def.move, range: def.range,
    atk: def.atk, def: def.def, speed: def.speed,
    ability: def.ability ? { ...def.ability } : null,
    abilityCd: 0, alive: true, hasMoved: false, hasActed: false, stunned: 0,
    blurb: def.blurb,
  };
}

export function createGame(canvas, hud) {
  const ctx = canvas.getContext('2d');
  canvas.width = BOARD_W;
  canvas.height = BOARD_H;

  const state = {
    screen: 'title', // title | battle | victory | defeat
    levelIndex: 0, level: null, map: LEVELS[0].map,
    units: [], turnOrder: [], activeIndex: 0, activeUnit: null,
    round: 1, selected: null, cursor: null, hover: null,
    moveTiles: null, attackTiles: null, hoverPath: null,
    hoverTarget: null, preview: null, mode: 'select', // select | ability
    log: [], floaters: [], particles: [], tweens: [],
    shake: 0, aiBusy: false, shotMode: false,
    kills: 0, damageDealt: 0, stars: 0, campaignStars: [0, 0, 0],
  };

  let raf = 0;
  let lastTick = performance.now();

  // --- helpers ---------------------------------------------------------------

  function log(text) {
    state.log.unshift(text);
    if (state.log.length > 40) state.log.pop();
    updateLog();
  }

  function addFloater(x, y, text, color, big = false) {
    state.floaters.push({ x, y, text, color, big, life: 60, maxLife: 60 });
  }

  function burst(x, y, color, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2.5;
      state.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5,
        life: 30, maxLife: 30, color, size: 3 + Math.random() * 4,
      });
    }
  }

  function tileCenter(u) {
    return { x: u.x * TILE + TILE / 2, y: u.y * TILE + TILE / 2 };
  }

  function unitAt(x, y) {
    return state.units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
  }

  function alive(side) {
    return state.units.filter((u) => u.alive && u.side === side);
  }

  // --- levels -----------------------------------------------------------------

  function startLevel(index) {
    const level = LEVELS[index];
    state.levelIndex = index;
    state.level = level;
    state.map = level.map;
    state.units = [];
    state.floaters = [];
    state.particles = [];
    state.tweens = [];
    state.round = 1;
    state.kills = 0;
    state.damageDealt = 0;
    state.selected = null;
    state.mode = 'select';
    state.screen = 'battle';
    state.aiBusy = false;
    for (const [type, x, y] of level.squad) state.units.push(makeUnit(type, 'player', x, y));
    for (const [type, x, y] of level.foes) state.units.push(makeUnit(type, 'enemy', x, y));
    log(`⚔ ${level.name} — ${level.sub}`);
    log(`💡 ${level.tip}`);
    beginRound();
    showBattleHud();
    updateHud();
  }

  function beginRound() {
    state.turnOrder = alive('player').concat(alive('enemy'))
      .sort((a, b) => b.speed - a.speed || (a.side === 'player' ? -1 : 1));
    state.activeIndex = 0;
    for (const u of state.units) {
      u.hasMoved = false;
      u.hasActed = false;
    }
    activateCurrent();
  }

  function activateCurrent() {
    state.selected = null;
    state.moveTiles = null;
    state.attackTiles = null;
    state.hoverPath = null;
    state.preview = null;
    state.hoverTarget = null;
    state.mode = 'select';
    const u = state.turnOrder[state.activeIndex];
    if (!u || !u.alive) {
      advanceTurn();
      return;
    }
    state.activeUnit = u;
    if (u.stunned > 0) {
      u.stunned -= 1;
      log(`💫 ${u.name} is stunned and loses the turn.`);
      setTimeout(advanceTurn, 500);
      updateHud();
      return;
    }
    if (u.side === 'enemy') {
      updateHud();
      // In a staged screenshot state the enemy never plays itself.
      if (!state.shotMode) runEnemyTurn(u);
    } else {
      sfx.turn();
      updateHud();
    }
  }

  function advanceTurn() {
    state.activeIndex += 1;
    if (state.activeIndex >= state.turnOrder.length) {
      state.round += 1;
      beginRound();
      return;
    }
    activateCurrent();
  }

  function endUnitTurn() {
    if (state.screen !== 'battle' || state.aiBusy) return;
    const u = state.activeUnit;
    if (!u || u.side !== 'player') return;
    u.hasMoved = true;
    u.hasActed = true;
    state.selected = null;
    state.moveTiles = null;
    state.attackTiles = null;
    advanceTurn();
  }

  // --- selection & overlays -----------------------------------------------------

  function selectUnit(u) {
    state.selected = u;
    state.mode = 'select';
    if (u.side === 'player' && u === state.activeUnit && !u.hasMoved) {
      const blocked = new Set(state.units.filter((o) => o.alive && o !== u).map((o) => key(o.x, o.y)));
      state.moveTiles = reachableTiles(state.map, u.x, u.y, u.move, blocked);
    } else {
      state.moveTiles = null;
    }
    computeAttackTiles();
    sfx.select();
    updateHud();
  }

  function computeAttackTiles() {
    const u = state.selected;
    if (!u || u.side !== 'player' || u !== state.activeUnit || u.hasActed) {
      state.attackTiles = null;
      return;
    }
    state.attackTiles = tilesInRange(u.x, u.y, u.range);
  }

  // --- combat -------------------------------------------------------------------

  function resolveAttack(attacker, defender, baseAtk, opts = {}) {
    const chance = opts.alwaysHit ? 100 : hitChance(state.map, attacker, defender);
    const roll = Math.random() * 100;
    const c = tileCenter(defender);
    if (roll >= chance) {
      addFloater(c.x, c.y - 20, 'MISS', '#e8e8e8');
      const why = terrainAt(state.map, defender.x, defender.y).def > 0 ? ' — forest cover!' : ' — the shot goes wide.';
      log(`✖ ${attacker.name} misses ${defender.name}${why}`);
      sfx.miss();
      burst(c.x, c.y, '#cccccc', 4);
      return { hit: false, damage: 0 };
    }
    const dmg = calcDamage(state.map, attacker, defender, baseAtk, opts.pierce);
    defender.hp -= dmg;
    if (attacker.side === 'player') state.damageDealt += dmg;
    addFloater(c.x, c.y - 20, `-${dmg}`, '#ff6b4a', true);
    state.shake = 7;
    burst(c.x, c.y, '#ffb347', 12);
    sfx.hit();
    log(`⚔ ${attacker.name} hits ${defender.name} for ${dmg} (${chance}% to hit).`);
    if (defender.hp <= 0) killUnit(defender, attacker);
    return { hit: true, damage: dmg };
  }

  function killUnit(u, by) {
    u.alive = false;
    u.hp = 0;
    const c = tileCenter(u);
    burst(c.x, c.y, u.color, 18);
    sfx.die();
    log(`💀 ${u.name} falls.`);
    if (u.side === 'enemy') state.kills += 1;
    if (state.selected === u) state.selected = null;
    state.turnOrder = state.turnOrder.filter((t) => t !== u);
    checkEnd();
  }

  function doAttack(attacker, defender) {
    resolveAttack(attacker, defender, attacker.atk);
    attacker.hasActed = true;
    attacker.hasMoved = true;
    state.attackTiles = null;
    state.moveTiles = null;
    state.selected = null;
    updateHud();
    if (state.screen === 'battle') setTimeout(advanceTurn, 650);
  }

  function doAbility(unit, target) {
    const ab = unit.ability;
    if (!ab || unit.abilityCd > 0) return;
    unit.abilityCd = ab.cd;
    if (ab.heal) {
      const c = tileCenter(target);
      const healed = Math.min(ab.heal, target.maxHp - target.hp);
      target.hp += healed;
      addFloater(c.x, c.y - 20, `+${healed}`, '#58d158', true);
      burst(c.x, c.y, '#7dff9a', 10);
      sfx.heal();
      log(`✚ ${unit.name} uses ${ab.name} on ${target.name}, restoring ${healed} HP.`);
    } else if (ab.aoe) {
      sfx.fire();
      const c = tileCenter(target);
      burst(c.x, c.y, '#ff8c3b', 20);
      state.shake = 9;
      const victims = state.units.filter(
        (u) => u.alive && u.side !== unit.side && dist(u.x, u.y, target.x, target.y) <= ab.aoe,
      );
      for (const v of victims) {
        const dmg = calcDamage(state.map, unit, v, ab.dmg, false);
        v.hp -= dmg;
        const vc = tileCenter(v);
        addFloater(vc.x, vc.y - 20, `-${dmg}`, '#ff8c3b', true);
        log(`🔥 Fireball scorches ${v.name} for ${dmg}.`);
        if (v.hp <= 0) killUnit(v, unit);
      }
      if (unit.side === 'player') state.damageDealt += ab.dmg * victims.length;
    } else if (ab.stun) {
      const res = resolveAttack(unit, target, ab.dmg, { alwaysHit: true });
      if (res.hit && target.alive) {
        target.stunned = ab.stun;
        log(`💫 ${target.name} is stunned for ${ab.stun} turn.`);
      }
    } else {
      resolveAttack(unit, target, ab.dmg, { pierce: !!ab.pierce });
    }
    unit.hasActed = true;
    unit.hasMoved = true;
    state.attackTiles = null;
    state.moveTiles = null;
    state.selected = null;
    state.mode = 'select';
    updateHud();
    if (state.screen === 'battle') setTimeout(advanceTurn, 650);
  }

  function doMove(unit, tx, ty) {
    const from = { x: unit.x, y: unit.y };
    const blocked = new Set(state.units.filter((o) => o.alive && o !== unit).map((o) => key(o.x, o.y)));
    const reach = reachableTiles(state.map, from.x, from.y, unit.move, blocked);
    const dest = reach.get(key(tx, ty));
    if (!dest) return false;
    const path = pathFrom(reach, key(tx, ty));
    unit.x = tx;
    unit.y = ty;
    unit.hasMoved = true;
    state.tweens.push({
      unitId: unit.id, start: performance.now(), dur: 140 * Math.max(1, path.length - 1),
      fromX: from.x * TILE + TILE / 2, fromY: from.y * TILE + TILE / 2,
      toX: tx * TILE + TILE / 2, toY: ty * TILE + TILE / 2,
    });
    state.moveTiles = null;
    state.hoverPath = null;
    sfx.move();
    computeAttackTiles();
    updateHud();
    return true;
  }

  // --- enemy turns ----------------------------------------------------------------

  function runEnemyTurn(unit) {
    state.aiBusy = true;
    const actions = planEnemyTurn(state.map, unit, state.units);
    let i = 0;
    const step = () => {
      if (state.screen !== 'battle' || !unit.alive) {
        state.aiBusy = false;
        if (state.screen === 'battle') advanceTurn();
        return;
      }
      if (i >= actions.length) {
        state.aiBusy = false;
        advanceTurn();
        return;
      }
      const a = actions[i++];
      if (a.kind === 'move') {
        doMove(unit, a.x, a.y);
        setTimeout(step, 500);
      } else if (a.kind === 'attack') {
        const t = state.units.find((u) => u.id === a.targetId);
        if (t && t.alive) doAttack(unit, t);
        setTimeout(step, 700);
      } else if (a.kind === 'ability') {
        const t = state.units.find((u) => u.id === a.targetId);
        if (t && t.alive) doAbility(unit, t);
        setTimeout(step, 700);
      } else {
        setTimeout(step, 250);
      }
    };
    setTimeout(step, 550);
  }

  // --- win / lose ---------------------------------------------------------------------

  function checkEnd() {
    if (state.screen !== 'battle') return;
    if (alive('enemy').length === 0) {
      const deaths = state.units.filter((u) => u.side === 'player' && !u.alive).length;
      state.stars = deaths === 0 && state.round <= 4 ? 3 : deaths === 0 ? 2 : 1;
      state.campaignStars[state.levelIndex] = state.stars;
      state.screen = 'victory';
      sfx.victory();
      log(`🏆 Victory! ${state.level.name} cleared in ${state.round} rounds.`);
      showEndScreen(true);
    } else if (alive('player').length === 0) {
      state.screen = 'defeat';
      sfx.defeat();
      log('💀 Your squad has fallen.');
      showEndScreen(false);
    }
    updateHud();
  }

  // --- input ----------------------------------------------------------------------------

  function tileFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * COLS);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * ROWS);
    return inBounds(x, y) ? { x, y } : null;
  }

  function handleClick(e) {
    if (state.screen !== 'battle' || state.aiBusy) return;
    const t = tileFromEvent(e);
    if (!t) return;
    const active = state.activeUnit;
    if (!active || active.side !== 'player') return;
    const clicked = unitAt(t.x, t.y);

    // Ability targeting.
    if (state.mode === 'ability' && state.selected) {
      const ab = state.selected.ability;
      if (ab && ab.heal) {
        if (clicked && clicked.side === 'player' && dist(state.selected.x, state.selected.y, clicked.x, clicked.y) <= state.selected.range) {
          doAbility(state.selected, clicked);
        }
        return;
      }
      if (clicked && clicked.side === 'enemy' && dist(state.selected.x, state.selected.y, clicked.x, clicked.y) <= state.selected.range) {
        doAbility(state.selected, clicked);
      }
      return;
    }

    // Attack a foe in range.
    if (clicked && clicked.side === 'enemy' && state.selected === active && !active.hasActed) {
      if (dist(active.x, active.y, clicked.x, clicked.y) <= active.range) {
        doAttack(active, clicked);
        return;
      }
    }
    // Move to a blue tile.
    if (state.selected === active && !active.hasMoved && state.moveTiles && state.moveTiles.has(key(t.x, t.y))) {
      doMove(active, t.x, t.y);
      return;
    }
    // Select a unit (own active unit, or any unit to inspect).
    if (clicked) {
      selectUnit(clicked);
      return;
    }
    state.selected = null;
    state.moveTiles = null;
    state.attackTiles = null;
    state.hoverPath = null;
    state.preview = null;
    state.hoverTarget = null;
    updateHud();
  }

  function handleHover(e) {
    const t = tileFromEvent(e);
    state.cursor = t;
    state.hover = t;
    state.hoverTarget = null;
    state.preview = null;
    state.hoverPath = null;
    if (!t || state.screen !== 'battle') return;
    const active = state.activeUnit;
    const u = unitAt(t.x, t.y);
    if (u && u.side === 'enemy' && state.selected === active && !active.hasActed &&
      dist(active.x, active.y, u.x, u.y) <= active.range) {
      state.hoverTarget = u;
      const chance = hitChance(state.map, active, u);
      const dmg = calcDamage(state.map, active, u, active.atk, false);
      state.preview = { chance, dmg };
    } else if (state.selected === active && !active.hasMoved && state.moveTiles && state.moveTiles.has(key(t.x, t.y))) {
      state.hoverPath = pathFrom(state.moveTiles, key(t.x, t.y));
    }
    if (u) updateUnitCard(u);
    else if (state.selected) updateUnitCard(state.selected);
  }

  function handleKey(e) {
    if (state.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
      startLevel(0);
      e.preventDefault();
      return;
    }
    if (state.screen === 'victory' && e.key === 'Enter') {
      nextLevel();
      return;
    }
    if (state.screen === 'defeat' && e.key === 'Enter') {
      startLevel(state.levelIndex);
      return;
    }
    if (state.screen !== 'battle') return;
    if (e.key === 'Tab') {
      e.preventDefault();
      cyclePlayerUnit(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      state.selected = null;
      state.moveTiles = null;
      state.attackTiles = null;
      state.mode = 'select';
      updateHud();
    } else if (e.key === ' ' || e.key.toLowerCase() === 'e') {
      e.preventDefault();
      endUnitTurn();
    } else if (e.key.toLowerCase() === 'a') {
      toggleAbilityMode();
    } else if (e.key.toLowerCase() === 'w') {
      endUnitTurn();
    } else if (e.key.startsWith('Arrow') && state.cursor) {
      e.preventDefault();
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      const nx = Math.max(0, Math.min(COLS - 1, state.cursor.x + dx));
      const ny = Math.max(0, Math.min(ROWS - 1, state.cursor.y + dy));
      state.cursor = { x: nx, y: ny };
    }
  }

  function cyclePlayerUnit(dir) {
    const mine = alive('player');
    if (mine.length === 0) return;
    const cur = state.selected && state.selected.side === 'player' ? state.selected : state.activeUnit;
    let i = mine.indexOf(cur);
    i = (i + dir + mine.length) % mine.length;
    selectUnit(mine[i]);
  }

  function toggleAbilityMode() {
    const u = state.selected;
    if (!u || u.side !== 'player' || u !== state.activeUnit || u.hasActed || !u.ability) return;
    if (u.abilityCd > 0) return;
    state.mode = state.mode === 'ability' ? 'select' : 'ability';
    sfx.click();
    updateHud();
  }

  // --- HUD (DOM) --------------------------------------------------------------------------

  function unitCardHtml(u) {
    const type = u.side === 'player' ? PLAYER_TYPES[u.type] : ENEMY_TYPES[u.type];
    const terrain = terrainAt(state.map, u.x, u.y);
    return `
      <div class="uc-head"><span class="uc-dot" style="background:${u.color}"></span>
      <b>${u.name}</b> <span class="uc-class">${type.name} · ${u.side === 'player' ? 'Ally' : 'Foe'}</span></div>
      <div class="uc-hp"><div class="uc-hpbar"><div style="width:${Math.max(0, u.hp / u.maxHp) * 100}%"></div></div>
      <span>${Math.max(0, u.hp)} / ${u.maxHp} HP</span></div>
      <div class="uc-stats">
        <span>⚔ ${u.atk}</span><span>🛡 ${u.def}</span><span>👢 ${u.move}</span>
        <span>🎯 ${u.range}</span><span>⚡ ${u.speed}</span>
      </div>
      <div class="uc-terrain">Standing on ${terrain.name}${terrain.def ? ` (+${terrain.def} defence)` : ''}${terrain.dmg ? ` (+${terrain.dmg} damage)` : ''}</div>
      <div class="uc-blurb">${u.blurb}</div>
      ${u.ability ? `<div class="uc-ability">✦ ${u.ability.name}${u.abilityCd > 0 ? ` — ready in ${u.abilityCd} turn${u.abilityCd > 1 ? 's' : ''}` : ' — ready'}<br><span>${u.ability.desc}</span></div>` : ''}
      ${u.stunned > 0 ? '<div class="uc-stun">💫 Stunned — loses next turn</div>' : ''}`;
  }

  function updateUnitCard(u) {
    if (hud.unitCard) hud.unitCard.innerHTML = unitCardHtml(u);
  }

  function updateLog() {
    if (hud.log) hud.log.innerHTML = state.log.slice(0, 8).map((l) => `<div>${l}</div>`).join('');
  }

  function updateHud() {
    if (hud.levelName) hud.levelName.textContent = state.level ? state.level.name : 'Emberfall Tactics';
    if (hud.roundNum) hud.roundNum.textContent = state.screen === 'battle' ? `Round ${state.round}` : '';
    if (hud.turnOrder) {
      hud.turnOrder.innerHTML = state.turnOrder.map((u) => {
        const cls = `to-chip ${u.side} ${state.activeUnit === u ? 'active' : ''} ${!u.alive ? 'dead' : ''}`;
        return `<span class="${cls}" title="${u.name} · ${u.type}">${u.name}</span>`;
      }).join('<span class="to-arrow">›</span>');
    }
    const active = state.activeUnit;
    const mine = active && active.side === 'player' && state.screen === 'battle';
    if (hud.abilityBtn) {
      const ab = state.selected && state.selected.ability ? state.selected.ability : null;
      const usable = !!(mine && state.selected === active && ab && state.selected.abilityCd <= 0 && !state.selected.hasActed);
      hud.abilityBtn.disabled = !usable;
      hud.abilityBtn.textContent = ab ? `✦ ${ab.name}${state.selected.abilityCd > 0 ? ` (${state.selected.abilityCd})` : ''}` : '✦ Ability';
      hud.abilityBtn.classList.toggle('armed', state.mode === 'ability');
    }
    if (hud.endTurnBtn) hud.endTurnBtn.disabled = !mine || state.aiBusy;
    if (hud.waitBtn) hud.waitBtn.disabled = !mine || state.aiBusy;
    if (hud.previewBox) {
      if (state.preview && state.hoverTarget) {
        hud.previewBox.innerHTML = `🎯 <b>${state.hoverTarget.name}</b> — ${state.preview.chance}% to hit, <b>${state.preview.dmg}</b> damage`;
        hud.previewBox.style.display = 'block';
      } else if (state.selected) {
        updateUnitCard(state.selected);
        hud.previewBox.style.display = 'none';
      } else if (active) {
        updateUnitCard(active);
        hud.previewBox.style.display = 'none';
      }
    }
    if (hud.starsBox) {
      hud.starsBox.innerHTML = state.campaignStars.map((s, i) =>
        `<span title="${LEVELS[i].name}">${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span>`).join(' ');
    }
  }

  function showBattleHud() {
    if (hud.titleScreen) hud.titleScreen.style.display = 'none';
    if (hud.endScreen) hud.endScreen.style.display = 'none';
    if (hud.battleHud) hud.battleHud.style.display = 'flex';
  }

  function showEndScreen(won) {
    if (!hud.endScreen) return;
    const next = state.levelIndex + 1 < LEVELS.length;
    hud.endScreen.style.display = 'flex';
    hud.endScreen.innerHTML = won ? `
      <div class="end-card">
        <h2>🏆 Victory!</h2>
        <div class="end-stars">${'★'.repeat(state.stars)}${'☆'.repeat(3 - state.stars)}</div>
        <p>${state.level.name} cleared in ${state.round} round${state.round > 1 ? 's' : ''} · ${state.kills} foes felled · ${state.damageDealt} damage dealt.</p>
        ${next ? '<button id="next-level-btn" class="big-btn">Next level ›</button>'
          : '<p class="campaign-done">🎉 Campaign complete! The Ember Keep is yours.</p><button id="next-level-btn" class="big-btn">Play again</button>'}
        <button id="retry-level-btn" class="ghost-btn">Replay this level</button>
      </div>` : `
      <div class="end-card">
        <h2>💀 Defeat</h2>
        <p>Your squad has fallen on ${state.level.name}. The ember fades… for now.</p>
        <button id="next-level-btn" class="big-btn">Try again</button>
      </div>`;
    const nextBtn = document.getElementById('next-level-btn');
    if (nextBtn) nextBtn.addEventListener('click', () => nextLevel());
    const retryBtn = document.getElementById('retry-level-btn');
    if (retryBtn) retryBtn.addEventListener('click', () => startLevel(state.levelIndex));
  }

  function nextLevel() {
    if (state.screen === 'victory' && state.levelIndex + 1 < LEVELS.length) startLevel(state.levelIndex + 1);
    else if (state.screen === 'victory') startLevel(0);
    else if (state.screen === 'defeat') startLevel(state.levelIndex);
  }

  // --- main loop ------------------------------------------------------------------------------

  function tick(now) {
    const dt = Math.min(50, now - lastTick);
    lastTick = now;
    for (const f of state.floaters) f.life -= dt / 16;
    state.floaters = state.floaters.filter((f) => f.life > 0);
    for (const p of state.particles) {
      p.life -= dt / 16;
      p.x += p.vx * (dt / 16);
      p.y += p.vy * (dt / 16);
      p.vy += 0.08;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    state.tweens = state.tweens.filter((t) => now - t.start < t.dur);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / 16);
    if (state.screen === 'battle') renderBoard(ctx, state);
    raf = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (raf) cancelAnimationFrame(raf);
    lastTick = performance.now();
    raf = requestAnimationFrame(tick);
  }

  // --- staged states for screenshots (?shot=...) -------------------------------------------------

  function setupShot(name) {
    state.shotMode = true;
    if (name === 'start') {
      state.screen = 'title';
      return;
    }
    if (name === 'end') {
      startLevel(0);
      state.units.filter((u) => u.side === 'enemy').forEach((u) => { u.alive = false; u.hp = 0; });
      state.kills = 4;
      state.damageDealt = 87;
      state.round = 3;
      state.screen = 'victory';
      state.stars = 3;
      state.campaignStars[0] = 3;
      const knight = state.units.find((u) => u.type === 'knight');
      state.activeUnit = knight;
      showEndScreen(true);
      updateHud();
      renderBoard(ctx, state);
      return;
    }
    // Battle shots: level 1, mid-fight, a few units already moved.
    // Rebuild the full turn order (speed order) so the bar matches the board.
    startLevel(0);
    const knight = state.units.find((u) => u.type === 'knight');
    const archer = state.units.find((u) => u.type === 'archer');
    const mage = state.units.find((u) => u.type === 'mage');
    const grunt = state.units.find((u) => u.type === 'grunt');
    const wolf = state.units.find((u) => u.type === 'wolf');
    state.turnOrder = [...state.units].filter((u) => u.alive).sort((a, b) => b.speed - a.speed);
    if (name === 'play') {
      knight.x = 5; knight.y = 4;
      archer.x = 4; archer.y = 5;
      mage.x = 6; mage.y = 5;
      grunt.x = 6; grunt.y = 4;
      wolf.x = 7; wolf.y = 4;
      state.activeUnit = knight;
      state.activeIndex = state.turnOrder.indexOf(knight);
      selectUnit(knight);
      state.cursor = { x: 6, y: 4 };
      state.hoverTarget = grunt;
      state.preview = { chance: 90, dmg: 8 };
      log('⚔ Bram moves to the road and raises his shield.');
      log('🎯 Lyra has a clear shot on the raider.');
    } else if (name === 'attack') {
      archer.x = 5; archer.y = 5;
      knight.x = 4; knight.y = 4;
      mage.x = 6; mage.y = 6;
      grunt.x = 5; grunt.y = 2;
      wolf.x = 8; wolf.y = 3;
      state.activeUnit = archer;
      state.activeIndex = state.turnOrder.indexOf(archer);
      selectUnit(archer);
      state.cursor = { x: 5, y: 2 };
      state.hoverTarget = grunt;
      state.preview = { chance: 80, dmg: 7 };
      grunt.hp = 9; // the floater shows the -7 that just landed
      const c = tileCenter(grunt);
      addFloater(c.x, c.y - 20, '-7', '#ff6b4a', true);
      burst(c.x, c.y, '#ffb347', 10);
      log('⚔ Lyra looses a piercing shot — 7 damage!');
    }
    updateHud();
    renderBoard(ctx, state);
  }

  // --- wiring -------------------------------------------------------------------------------------

  canvas.addEventListener('click', handleClick);
  canvas.addEventListener('mousemove', handleHover);
  window.addEventListener('keydown', handleKey);
  if (hud.abilityBtn) hud.abilityBtn.addEventListener('click', toggleAbilityMode);
  if (hud.endTurnBtn) hud.endTurnBtn.addEventListener('click', endUnitTurn);
  if (hud.waitBtn) hud.waitBtn.addEventListener('click', endUnitTurn);
  if (hud.startBtn) hud.startBtn.addEventListener('click', () => { sfx.click(); startLevel(0); });
  if (hud.muteBtn) hud.muteBtn.addEventListener('click', (e) => {
    const nowMuted = toggleMute();
    e.currentTarget.textContent = nowMuted ? '🔇 Sound off' : '🔊 Sound on';
  });

  return {
    state, startLevel, nextLevel, setupShot, startLoop, updateHud, selectUnit, endUnitTurn,
  };
}
