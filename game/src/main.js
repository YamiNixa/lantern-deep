// Lantern Deep — game state and rules. Rendering (render.js), maze maths
// (maze-gen.js), input (input.js) and sound (audio.js) are separate; this
// file owns the loop: move the keeper, run the Wardens, count the clock
// and the steps, and decide what a wrong turn costs.

import { LEVELS, PLAYER_SPEED, WARDEN_SPEED, WARDEN_SIGHT, TOUCH_PENALTY_SEC,
         REVEAL_RADIUS, GEM_SCORE, KEY_SCORE } from "./config.js";
import { buildHall, bfsPath, bfsDistances, neighbours, key } from "./maze-gen.js";
import { drawHall, drawChart, origin } from "./render.js";
import { attachInput } from "./input.js";
import { sfx } from "./audio.js";

const $ = (id) => document.getElementById(id);
const canvas = $("maze"), chart = $("minimap");
const ctx = canvas.getContext("2d"), chartCtx = chart.getContext("2d");

const state = {
  mode: "start",            // start | playing | paused | win
  levelIndex: 0,
  hall: null,
  player: { x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, face: 1, moving: false },
  route: [],                // queued click-to-walk cells
  heldDir: null,
  explored: new Set(),
  keysHeld: 0, gemsGot: 0, gemsTotal: 0,
  steps: 0, elapsed: 0, score: 0, scoreAtHallStart: 0,
  particles: [], shake: 0, flash: 0,
  toastUntil: 0,
};

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  state.toastUntil = performance.now() + 2400;
}

function lockedCells() {
  return new Set(state.hall.doors.filter((d) => !d.open).map((d) => key(d.x, d.y)));
}

function loadHall(index, keepScore) {
  state.levelIndex = index;
  state.hall = buildHall(LEVELS[index]);
  const [sx, sy] = state.hall.start;
  Object.assign(state.player, { x: sx, y: sy, px: sx, py: sy, tx: sx, ty: sy, face: 1, moving: false });
  state.route = [];
  state.explored = new Set();
  state.keysHeld = 0;
  state.gemsGot = 0;
  state.gemsTotal = state.hall.gems.length;
  state.steps = 0;
  state.elapsed = 0;
  if (!keepScore) state.score = 0;
  state.scoreAtHallStart = state.score;
  state.particles = [];
  reveal();
  $("levelName").textContent = LEVELS[index].name;
  updateHud();
}

function reveal() {
  const { maze } = state.hall;
  const { px, py } = state.player;
  const r = Math.ceil(REVEAL_RADIUS);
  for (let y = Math.floor(py) - r; y <= Math.floor(py) + r; y++) {
    for (let x = Math.floor(px) - r; x <= Math.floor(px) + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.hypot(x - px, y - py) <= REVEAL_RADIUS) state.explored.add(key(x, y));
    }
  }
}

function burst(cx, cy, color, n = 26, speed = 130) {
  const g = origin(canvas, state.hall.maze);
  const px = g.ox + (cx + 0.5) * g.s, py = g.oy + (cy + 0.5) * g.s;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    state.particles.push({
      x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      r: 2 + Math.random() * 3, color, life: 0.9, maxLife: 0.9,
    });
  }
}

// Can the keeper step into (x,y)? Walls say no; a barred door says
// "one brass key, please" and opens if you are carrying one.
function tryEnter(x, y) {
  const p = state.player;
  const open = neighbours(state.hall.maze, p.x, p.y, null).some(([nx, ny]) => nx === x && ny === y);
  if (!open) return false;
  const door = state.hall.doors.find((d) => !d.open && d.x === x && d.y === y);
  if (door) {
    if (state.keysHeld <= 0) {
      toast("Barred shut — find a brass key 🗝");
      sfx.bump();
      state.route = [];
      return false;
    }
    state.keysHeld--;
    door.open = true;
    state.shake = 0.7;
    sfx.door();
    burst(x, y, "#ffd98a", 22, 110);
    toast("The bars grind open…");
  }
  p.tx = x; p.ty = y;
  if (x !== p.x) p.face = x > p.x ? 1 : -1;
  return true;
}

function onArrive(x, y) {
  state.steps++;
  sfx.step();
  for (const k of state.hall.keys) {
    if (!k.taken && k.x === x && k.y === y) {
      k.taken = true; state.keysHeld++; state.score += KEY_SCORE;
      sfx.key(); burst(x, y, "#ffd98a", 16, 90);
      toast("Brass key pocketed 🗝");
    }
  }
  for (const gem of state.hall.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true; state.gemsGot++; state.score += GEM_SCORE;
      sfx.gem(); burst(x, y, "#8fd8ff", 16, 90);
    }
  }
  if (x === state.hall.exit[0] && y === state.hall.exit[1]) winHall();
}

function updatePlayer(dt) {
  const p = state.player;
  const speed = PLAYER_SPEED * dt;
  let budget = speed;
  let guard = 0;
  while (budget > 0 && guard++ < 4) {
    if (p.px === p.tx && p.py === p.ty) {
      // Idle at a cell centre: keyboard first, else follow the click route.
      let next = null;
      if (state.heldDir) {
        next = [p.x + state.heldDir[0], p.y + state.heldDir[1]];
        state.route = [];
      } else if (state.route.length) {
        next = state.route[0];
      }
      if (!next) break;
      if (!tryEnter(next[0], next[1])) {
        if (state.heldDir) sfx.bump();
        break;
      }
      if (state.route.length && state.route[0] === next) state.route.shift();
    }
    const dx = p.tx - p.px, dy = p.ty - p.py;
    const dist = Math.hypot(dx, dy);
    const step = Math.min(budget, dist);
    p.px += (dx / dist) * step;
    p.py += (dy / dist) * step;
    budget -= step;
    if (step === dist) {
      p.x = p.tx; p.y = p.ty;
      onArrive(p.x, p.y);
      if (state.mode !== "playing") return;
    }
  }
  p.moving = p.px !== p.tx || p.py !== p.ty || !!state.heldDir;
  reveal();
}

function updateWardens(dt) {
  const p = state.player;
  for (const w of state.hall.wardens) {
    w.repath -= dt;
    if (w.px === w.tx && w.py === w.ty) {
      w.x = w.tx; w.y = w.ty;
      if (w.repath <= 0) {
        w.repath = 0.35;
        const dist = bfsDistances(state.hall.maze, w.x, w.y, lockedCells());
        const pd = dist.get(key(p.x, p.y));
        w.hunting = pd !== undefined && pd <= WARDEN_SIGHT;
        let target;
        if (w.hunting) {
          target = [p.x, p.y];
        } else {
          // Patrol: drift toward a random far-ish cell, then pick another.
          const cells = [...dist.entries()].filter(([, d]) => d >= 6 && d <= 14);
          target = cells.length
            ? cells[(Math.random() * cells.length) | 0][0].split(",").map(Number)
            : [w.x, w.y];
        }
        w.path = bfsPath(state.hall.maze, w.x, w.y, target[0], target[1], lockedCells()) || [];
        w.path.shift();
      }
      const next = w.path.shift();
      if (next) { w.tx = next[0]; w.ty = next[1]; }
    }
    const dx = w.tx - w.px, dy = w.ty - w.py;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      const step = Math.min(WARDEN_SPEED * dt, dist);
      w.px += (dx / dist) * step;
      w.py += (dy / dist) * step;
    }
    // Caught: back to the entrance, clock docked, keys and gems kept —
    // a wrong turn costs, but the hall stays fair.
    if (Math.hypot(w.px - p.px, w.py - p.py) < 0.45) {
      const [sx, sy] = state.hall.start;
      Object.assign(p, { x: sx, y: sy, px: sx, py: sy, tx: sx, ty: sy });
      state.route = [];
      state.elapsed += TOUCH_PENALTY_SEC;
      state.shake = 1;
      state.flash = 1;
      sfx.caught();
      burst(sx, sy, "#c792ff", 30, 150);
      toast(`The Warden got you — back to the entrance, +${TOUCH_PENALTY_SEC}s`);
      reveal();
    }
  }
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

function updateHud() {
  $("hudTime").textContent = fmtTime(state.elapsed);
  $("hudSteps").textContent = state.steps;
  $("hudLevel").textContent = `${state.levelIndex + 1} / ${LEVELS.length}`;
  $("hudScore").textContent = state.score;
  $("hudKeys").textContent = `🗝 ${state.keysHeld}`;
  $("hudGems").textContent = `◆ ${state.gemsGot}/${state.gemsTotal}`;
}

function winHall() {
  state.mode = "win";
  const par = state.hall.solution.length - 1;
  const ratio = state.steps / Math.max(1, par);
  const stars = ratio <= 1.45 ? 3 : ratio <= 2.3 ? 2 : 1;
  const timeBonus = Math.max(0, Math.round(600 - state.elapsed * 2));
  const hallScore = 500 + timeBonus + stars * 200;
  state.score += hallScore;
  sfx.win();
  burst(state.hall.exit[0], state.hall.exit[1], "#57e6a9", 46, 190);
  burst(state.hall.exit[0], state.hall.exit[1], "#ffd98a", 30, 140);
  const last = state.levelIndex === LEVELS.length - 1;
  $("winTitle").innerHTML = last ? "THE DEEP, <span>LIT</span>" : "HALL CLEARED";
  $("stars").innerHTML = "★★★".split("").map((s, i) =>
    i < stars ? s : `<span class="off">${s}</span>`).join("");
  $("winStats").innerHTML =
    `${LEVELS[state.levelIndex].name}<br>` +
    `Time <b>${fmtTime(state.elapsed)}</b> · Steps <b>${state.steps}</b> (par ${par})<br>` +
    `Gems <b>${state.gemsGot}/${state.gemsTotal}</b> · Hall bonus <b>+${hallScore}</b><br>` +
    `Total score <b>${state.score}</b>`;
  $("nextBtn").textContent = last ? "Play again from Hall I" : "Descend deeper";
  $("startScreen").classList.add("hidden");
  $("pauseScreen").classList.add("hidden");
  $("winScreen").classList.remove("hidden");
  updateHud();
}

function setMode(mode) {
  state.mode = mode;
  $("startScreen").classList.toggle("hidden", mode !== "start");
  $("pauseScreen").classList.toggle("hidden", mode !== "paused");
  if (mode !== "win") $("winScreen").classList.add("hidden");
}

const input = attachInput(canvas, {
  onDirection(dir) {
    state.heldDir = dir;
    if (dir && state.mode === "playing") state.route = [];
  },
  onClick(px, py) {
    if (state.mode !== "playing") return;
    const g = origin(canvas, state.hall.maze);
    const cx = Math.floor((px - g.ox) / g.s), cy = Math.floor((py - g.oy) / g.s);
    const { maze } = state.hall;
    if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return;
    // Clicking a locked door with no key: path to its doorstep and say why.
    const blocked = state.keysHeld > 0 ? new Set() : lockedCells();
    let path = bfsPath(maze, state.player.x, state.player.y, cx, cy, blocked);
    if (!path && blocked.has(key(cx, cy))) {
      toast("Barred shut — find a brass key 🗝");
      sfx.bump();
      const near = neighbours(maze, cx, cy, blocked)
        .map(([x, y]) => bfsPath(maze, state.player.x, state.player.y, x, y, blocked))
        .filter(Boolean).sort((a, b) => a.length - b.length)[0];
      path = near;
    }
    if (path && path.length > 1) {
      state.route = path.slice(1);
    } else if (!path) {
      toast("No way through from here");
      sfx.bump();
    }
  },
  onPause() {
    if (state.mode === "playing") setMode("paused");
    else if (state.mode === "paused") setMode("playing");
  },
  onRestart() {
    if (state.mode === "playing" || state.mode === "paused") {
      state.score = state.scoreAtHallStart;
      loadHall(state.levelIndex, true);
      setMode("playing");
      toast("Hall reset — lantern relit");
    }
  },
  onMute() {
    $("muteBtn").textContent = sfx.toggleMute() ? "Sound off" : "Sound on";
  },
  onConfirm() {
    if (state.mode === "start") startGame();
    else if (state.mode === "win") nextHall();
    else if (state.mode === "paused") setMode("playing");
  },
});
void input;

function startGame() {
  loadHall(0, false);
  setMode("playing");
  toast("Find the green EXIT gate");
}
function nextHall() {
  const next = state.levelIndex + 1;
  if (next >= LEVELS.length) { startGame(); return; }
  loadHall(next, true);
  setMode("playing");
  toast(LEVELS[next].name);
}

$("startBtn").addEventListener("click", startGame);
$("nextBtn").addEventListener("click", nextHall);
$("resumeBtn").addEventListener("click", () => setMode("playing"));
$("pauseBtn").addEventListener("click", () => {
  if (state.mode === "playing") setMode("paused");
  else if (state.mode === "paused") setMode("playing");
});
$("restartBtn").addEventListener("click", () => {
  if (state.mode === "playing" || state.mode === "paused") {
    state.score = state.scoreAtHallStart;
    loadHall(state.levelIndex, true);
    setMode("playing");
  }
});
$("muteBtn").addEventListener("click", () => {
  $("muteBtn").textContent = sfx.toggleMute() ? "Sound off" : "Sound on";
});

// Screenshot staging (?shot=cover|start|level|win): poses the game's own
// real state — a keeper mid-hall with the chart partly inked, a later hall
// with doors and a Warden, the cleared screen — so captures show the game
// as it truly renders, never a mock-up.
function stageShot(kind) {
  if (kind === "start") { loadHall(0, false); setMode("start"); return; }
  if (kind === "level") {
    loadHall(2, false);
    walkSolution(0.34);
    state.elapsed = 96.4; state.steps = 118; state.keysHeld = 1;
    state.gemsGot = 3; state.score = 1450;
    setMode("playing");
    return;
  }
  if (kind === "win") {
    loadHall(1, false);
    walkSolution(1);
    state.elapsed = 74.2; state.steps = Math.round((state.hall.solution.length - 1) * 1.3);
    state.gemsGot = 4; state.score = 900;
    winHall();
    return;
  }
  // cover: Hall II, well into the run, chart half-inked, key in pocket
  loadHall(1, false);
  walkSolution(0.52);
  state.elapsed = 58.7; state.steps = 86; state.keysHeld = 1;
  state.gemsGot = 3; state.score = 950;
  setMode("playing");
}

// Teleport along the solution route, revealing the chart as a real walk
// would, and collecting whatever lies on the way.
function walkSolution(fraction) {
  const sol = state.hall.solution;
  let upto = Math.min(sol.length - 1, Math.floor(sol.length * fraction));
  if (fraction < 1) {
    // Pose mid-hall rather than wherever the route happens to dip: pick the
    // solution cell nearest the requested progress whose row sits near the
    // vertical middle, so the keeper, lantern pool and half-inked chart
    // all read at a glance in a capture.
    const rows = state.hall.maze.rows;
    let best = upto, bestScore = Infinity;
    for (let i = Math.floor(sol.length * 0.25); i < sol.length * 0.8; i++) {
      const score = Math.abs(i / sol.length - fraction) + Math.abs(sol[i][1] / rows - 0.42) * 1.6;
      if (score < bestScore) { bestScore = score; best = i; }
    }
    upto = best;
  }
  for (let i = 0; i <= upto; i++) {
    const [x, y] = sol[i];
    state.player.x = x; state.player.y = y;
    state.player.px = x; state.player.py = y;
    state.player.tx = x; state.player.ty = y;
    reveal();
    for (const k of state.hall.keys) if (k.x === x && k.y === y) k.taken = true;
    for (const gem of state.hall.gems) if (gem.x === x && gem.y === y) gem.taken = true;
    for (const d of state.hall.doors) if (d.x === x && d.y === y) d.open = true;
  }
  updateHud();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.mode === "playing") {
    state.elapsed += dt;
    updatePlayer(dt);
    if (state.mode === "playing") updateWardens(dt);
    updateHud();
  }
  state.shake = Math.max(0, state.shake - dt * 2.2);
  state.flash = Math.max(0, state.flash - dt * 1.8);
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 260 * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  if (state.toastUntil && now > state.toastUntil) {
    $("toast").classList.remove("show");
    state.toastUntil = 0;
  }
  drawHall(ctx, canvas, state, now);
  drawChart(chartCtx, chart, state, now);
  requestAnimationFrame(frame);
}

const shot = new URLSearchParams(location.search).get("shot");
if (shot) stageShot(shot);
else { loadHall(0, false); setMode("start"); }
requestAnimationFrame(frame);
