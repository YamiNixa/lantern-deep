// Maze generation and graph queries. A maze is a grid of cells; each cell
// carries a wall bitmask (N=1, E=2, S=4, W=8). Carving is the classic
// recursive backtracker, then a few walls are "braided" away so the maze
// has loops — a wrong turn then costs time instead of forcing a full
// backtrack, and Wardens get more than one way to reach you.

import { BRAID } from "./config.js";

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4, name: "N" },
  { dx: 1, dy: 0, bit: 2, opp: 8, name: "E" },
  { dx: 0, dy: 1, bit: 4, opp: 1, name: "S" },
  { dx: -1, dy: 0, bit: 8, opp: 2, name: "W" },
];

// Small deterministic PRNG (mulberry32): same seed, same hall, every visit,
// so a hall can be learned and a star rating actually means something.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + "," + y;

export function generateMaze(cols, rows, seed) {
  const rand = rng(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const seen = new Uint8Array(cols * rows);
  const idx = (x, y) => y * cols + x;
  const stack = [[0, rows - 1]];
  seen[idx(0, rows - 1)] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[idx(nx, ny)];
    });
    if (!options.length) { stack.pop(); continue; }
    const d = options[(rand() * options.length) | 0];
    const nx = x + d.dx, ny = y + d.dy;
    walls[idx(x, y)] &= ~d.bit;
    walls[idx(nx, ny)] &= ~d.opp;
    seen[idx(nx, ny)] = 1;
    stack.push([nx, ny]);
  }
  // Braid: knock through a few interior walls to create loops/shortcuts.
  const knock = Math.floor(cols * rows * BRAID);
  for (let i = 0; i < knock; i++) {
    const x = (rand() * cols) | 0, y = (rand() * rows) | 0;
    const d = DIRS[(rand() * 4) | 0];
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    walls[idx(x, y)] &= ~d.bit;
    walls[idx(nx, ny)] &= ~d.opp;
  }
  return { cols, rows, walls, rand };
}

// Open neighbours of a cell. `blocked` is a Set of "x,y" cells that cannot be
// entered (locked doors, for whoever lacks the key).
export function neighbours(maze, x, y, blocked) {
  const out = [];
  const w = maze.walls[y * maze.cols + x];
  for (const d of DIRS) {
    if (w & d.bit) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    if (blocked && blocked.has(key(nx, ny))) continue;
    out.push([nx, ny]);
  }
  return out;
}

// Breadth-first shortest path, inclusive of both ends, or null.
export function bfsPath(maze, sx, sy, tx, ty, blocked) {
  if (sx === tx && sy === ty) return [[sx, sy]];
  const prev = new Map([[key(sx, sy), null]]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [nx, ny] of neighbours(maze, x, y, blocked)) {
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      prev.set(k, [x, y]);
      if (nx === tx && ny === ty) {
        const path = [[nx, ny]];
        let cur = [x, y];
        while (cur) { path.push(cur); cur = prev.get(key(cur[0], cur[1])); }
        return path.reverse();
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

// BFS distance field from one cell — used for placement and Warden sight.
export function bfsDistances(maze, sx, sy, blocked) {
  const dist = new Map([[key(sx, sy), 0]]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    const d = dist.get(key(x, y));
    for (const [nx, ny] of neighbours(maze, x, y, blocked)) {
      const k = key(nx, ny);
      if (!dist.has(k)) { dist.set(k, d + 1); queue.push([nx, ny]); }
    }
  }
  return dist;
}

// Build one playable hall: maze + start/exit + doors with reachable keys +
// gems in the corners worth detouring for + Warden spawn points.
export function buildHall(level) {
  const maze = generateMaze(level.cols, level.rows, level.seed);
  const start = [0, level.rows - 1];
  const exit = [level.cols - 1, 0];
  const solution = bfsPath(maze, start[0], start[1], exit[0], exit[1], null);
  const rand = maze.rand;
  const taken = new Set([key(...start), key(...exit)]);

  // Doors sit ON the solution route, spread along it, so they truly gate
  // progress. Each key hides in a far dead-end that is reachable without
  // passing its own (or any later) door — the hall is always solvable.
  const doors = [];
  for (let i = 0; i < level.doors; i++) {
    const at = Math.floor(((i + 1) / (level.doors + 1)) * (solution.length - 2)) + 1;
    let cell = solution[at];
    let guard = 0;
    while (taken.has(key(...cell)) && guard++ < solution.length) cell = solution[(at + guard) % solution.length];
    doors.push({ x: cell[0], y: cell[1], open: false });
    taken.add(key(...cell));
  }
  const keys = [];
  doors.forEach((door, i) => {
    const blocked = new Set(doors.slice(i).map((d) => key(d.x, d.y)));
    const dist = bfsDistances(maze, start[0], start[1], blocked);
    const deadEnds = [];
    for (const [k, d] of dist) {
      if (taken.has(k) || d < 6) continue;
      const [x, y] = k.split(",").map(Number);
      if (neighbours(maze, x, y, null).length === 1) deadEnds.push({ x, y, d });
    }
    deadEnds.sort((a, b) => b.d - a.d);
    const pool = deadEnds.slice(0, Math.max(1, deadEnds.length >> 1));
    const pick = pool.length ? pool[(rand() * pool.length) | 0] : { x: start[0] + 1, y: start[1] };
    keys.push({ x: pick.x, y: pick.y, taken: false });
    taken.add(key(pick.x, pick.y));
  });

  // Gems favour dead ends and far cells: score for the scenic route.
  const distAll = bfsDistances(maze, start[0], start[1], null);
  const gemSpots = [];
  for (const [k, d] of distAll) {
    if (taken.has(k) || d < 5) continue;
    const [x, y] = k.split(",").map(Number);
    const dead = neighbours(maze, x, y, null).length === 1;
    gemSpots.push({ x, y, score: d + (dead ? 14 : 0) + rand() * 8 });
  }
  gemSpots.sort((a, b) => b.score - a.score);
  const gems = gemSpots.slice(0, level.gems).map((g) => ({ x: g.x, y: g.y, taken: false }));

  // Wardens start far from the entrance, near the middle of the hall.
  const wardens = [];
  const far = [...distAll.entries()]
    .filter(([k, d]) => d > (level.cols + level.rows) * 0.55 && !taken.has(k))
    .map(([k]) => k.split(",").map(Number));
  for (let i = 0; i < level.wardens && far.length; i++) {
    const [x, y] = far[(rand() * far.length) | 0];
    wardens.push({ x, y, px: x, py: y, tx: x, ty: y, path: [], repath: 0 });
  }

  return { maze, start, exit, solution, doors, keys, gems, wardens };
}
