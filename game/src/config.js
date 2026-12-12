// Lantern Deep — tuning knobs and the four halls, in one place so the
// difficulty curve can be read (and tweaked) without hunting through logic.

export const LEVELS = [
  { name: "Hall I — The Shallows",    cols: 15, rows: 11, doors: 0, gems: 4,  wardens: 0, seed: 1201 },
  { name: "Hall II — The Barred Way", cols: 21, rows: 15, doors: 1, gems: 6,  wardens: 0, seed: 2718 },
  { name: "Hall III — Warden's Walk", cols: 27, rows: 19, doors: 2, gems: 8,  wardens: 1, seed: 3141 },
  { name: "Hall IV — The Lantern Deep", cols: 33, rows: 23, doors: 3, gems: 10, wardens: 2, seed: 4242 },
];

// Player glides at this many cells per second; a Warden is deliberately
// slower so a chase is escapable, but it cuts corners you cannot.
export const PLAYER_SPEED = 6.4;
export const WARDEN_SPEED = 3.1;
export const WARDEN_SIGHT = 7;        // cells (BFS distance) at which it hunts
export const TOUCH_PENALTY_SEC = 10;  // added to the clock when caught
export const REVEAL_RADIUS = 3.6;     // chart/minimap reveal around the lantern
export const BRAID = 0.09;            // fraction of dead walls knocked through (loops)
export const GEM_SCORE = 150;
export const KEY_SCORE = 50;
