// Emberfall Tactics — data: unit types, terrain and the three campaign maps.
// All names, numbers and maps are original to this game.

export const TILE = 72;
export const COLS = 12;
export const ROWS = 9;

// Terrain legend (one char per tile in the level maps):
//  . plain grass   f forest (+2 defence, costs 2 to enter)
//  r rock (blocks) ~ water (blocks)  = road (cost 1)  h hill (+2 damage dealt)
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, dmg: 0, color: '#7da65c', edge: '#6b9150' },
  f: { name: 'Forest', cost: 2, def: 2, dmg: 0, color: '#4d7a3f', edge: '#3d6332' },
  r: { name: 'Rock', cost: Infinity, def: 0, dmg: 0, color: '#8d8d94', edge: '#6f6f76' },
  '~': { name: 'River', cost: Infinity, def: 0, dmg: 0, color: '#4a7fb5', edge: '#3a6a99' },
  '=': { name: 'Road', cost: 1, def: 0, dmg: 0, color: '#b09a6a', edge: '#9a855a' },
  h: { name: 'Hill', cost: 2, def: 0, dmg: 2, color: '#a8894f', edge: '#8f733f' },
};

// Player classes. `glyph` picks the silhouette the renderer draws.
export const PLAYER_TYPES = {
  knight: {
    name: 'Knight', glyph: 'shield', color: '#3f6fd8', dark: '#2c4f9e',
    hp: 34, move: 4, range: 1, atk: 9, def: 3, speed: 7,
    ability: { name: 'Shield Bash', cd: 3, desc: '6 damage and stuns the target for 1 turn.', dmg: 6, stun: 1 },
    blurb: 'A wall of steel. Holds the line and bashes foes senseless.',
  },
  archer: {
    name: 'Archer', glyph: 'bow', color: '#2f9e6e', dark: '#20714e',
    hp: 22, move: 4, range: 4, atk: 8, def: 1, speed: 9,
    ability: { name: 'Piercing Shot', cd: 3, desc: '12 damage that ignores defence.', dmg: 12, pierce: true },
    blurb: 'Long reach, sharp eyes. Picks off targets behind cover.',
  },
  mage: {
    name: 'Mage', glyph: 'hat', color: '#8a4fd0', dark: '#6a35a8',
    hp: 18, move: 3, range: 3, atk: 11, def: 0, speed: 8,
    ability: { name: 'Fireball', cd: 4, desc: '8 damage to the target and every unit next to it.', dmg: 8, aoe: 1 },
    blurb: 'Glass cannon. One fireball can end a whole clump of enemies.',
  },
  cleric: {
    name: 'Cleric', glyph: 'cross', color: '#d8b13f', dark: '#a8872a',
    hp: 20, move: 4, range: 3, atk: 5, def: 1, speed: 6,
    ability: { name: 'Mend', cd: 2, desc: 'Restores 12 HP to an ally in range.', heal: 12 },
    blurb: 'Keeps the squad standing. Her staff mends as well as it smites.',
  },
};

export const ENEMY_TYPES = {
  grunt: {
    name: 'Grunt', glyph: 'grunt', color: '#c0392b', dark: '#922b21',
    hp: 16, move: 3, range: 1, atk: 6, def: 1, speed: 5,
    blurb: 'A raider with a rusted blade.',
  },
  wolf: {
    name: 'Wolf', glyph: 'wolf', color: '#7d5a3c', dark: '#5d422c',
    hp: 14, move: 5, range: 1, atk: 7, def: 0, speed: 10,
    blurb: 'Fast, hungry, and always circling for the softest target.',
  },
  shaman: {
    name: 'Shaman', glyph: 'skull', color: '#16a085', dark: '#0f7a66',
    hp: 16, move: 3, range: 3, atk: 7, def: 0, speed: 6,
    ability: { name: 'Hex Mend', cd: 3, desc: 'Restores 8 HP to a wounded ally.', heal: 8 },
    blurb: 'Chants over the fallen and drags them back into the fight.',
  },
  brute: {
    name: 'Brute', glyph: 'brute', color: '#5d3a8a', dark: '#452a68',
    hp: 30, move: 3, range: 1, atk: 10, def: 2, speed: 4,
    blurb: 'A wall of muscle and bad temper.',
  },
};

// Campaign levels. `map` is 9 rows of 12 chars. `squad`/`foes` are [type, x, y].
export const LEVELS = [
  {
    name: 'Meadow Ambush',
    sub: 'Level 1 · Defeat all raiders',
    map: [
      '............',
      '..f....f....',
      '....==......',
      '....==..f...',
      '....==......',
      '..f.==...f..',
      '....==......',
      '......f.....',
      '............',
    ],
    squad: [['knight', 2, 7], ['archer', 4, 7], ['mage', 6, 7], ['cleric', 8, 7]],
    foes: [['grunt', 3, 1], ['grunt', 8, 1], ['wolf', 5, 2], ['shaman', 6, 0]],
    tip: 'Forest gives +2 defence. Hills give +2 damage. Use the road to close distance fast.',
  },
  {
    name: 'Burning Bridge',
    sub: 'Level 2 · Hold the crossing',
    map: [
      '....~~~~....',
      '..f.~~~~.f..',
      '....~~~~....',
      '====~~~~====',
      '====~~~~====',
      '....~~~~....',
      '..f.~~~~.f..',
      '....~~~~....',
      '....~~~~....',
    ],
    squad: [['knight', 2, 7], ['archer', 4, 8], ['mage', 6, 7], ['cleric', 8, 8]],
    foes: [['grunt', 2, 1], ['grunt', 9, 1], ['wolf', 4, 2], ['wolf', 7, 2], ['brute', 5, 0]],
    tip: 'The river can only be crossed on the bridge. Bottle the brutes up there.',
  },
  {
    name: 'Ember Keep',
    sub: 'Level 3 · Break the keep',
    map: [
      '..rrrrrrrr..',
      '..r......r..',
      '..r..hh..r..',
      '..r.f..f.r..',
      '..r......r..',
      '....f..f....',
      '..f.........',
      '............',
      '............',
    ],
    squad: [['knight', 2, 7], ['archer', 4, 8], ['mage', 6, 7], ['cleric', 8, 8]],
    foes: [['grunt', 4, 3], ['grunt', 7, 3], ['wolf', 5, 4], ['shaman', 4, 1], ['shaman', 7, 1], ['brute', 5, 2]],
    tip: 'Two shamans keep healing the keep guard. Focus one shaman down first.',
  },
];

export const PLAYER_NAMES = { knight: 'Bram', archer: 'Lyra', mage: 'Ember', cleric: 'Wren' };
export const ENEMY_NAMES = { grunt: 'Raider', wolf: 'Greyfang', shaman: 'Hexer', brute: 'Goretusk' };
