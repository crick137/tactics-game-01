// Emberfall Tactics — boot: wires the canvas and HUD, starts the loop.
// `?shot=start|play|attack|end` stages a fixed scene for screenshots:
// the game renders that exact state on load, with no animation running.

import { createGame } from './game.js';

const canvas = document.getElementById('board');
const hud = {
  levelName: document.getElementById('level-name'),
  roundNum: document.getElementById('round-num'),
  turnOrder: document.getElementById('turn-order'),
  unitCard: document.getElementById('unit-card'),
  abilityBtn: document.getElementById('ability-btn'),
  endTurnBtn: document.getElementById('end-turn-btn'),
  waitBtn: document.getElementById('wait-btn'),
  log: document.getElementById('log'),
  previewBox: document.getElementById('preview-box'),
  starsBox: document.getElementById('stars-box'),
  titleScreen: document.getElementById('title-screen'),
  endScreen: document.getElementById('end-screen'),
  battleHud: document.getElementById('battle-hud'),
  startBtn: document.getElementById('start-btn'),
  muteBtn: document.getElementById('mute-btn'),
};

const game = createGame(canvas, hud);
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  game.setupShot(shot);
} else {
  game.startLoop();
}
window.__emberfall = game;
