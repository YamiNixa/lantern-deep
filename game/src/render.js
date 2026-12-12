// All drawing lives here: the hall itself (stone walls with a lit top face
// and a shadowed side, so corridors read instantly), the lantern glow, the
// actors, particles — and the chart in the sidebar, which fills in cell by
// cell as the lantern reveals it.

import { key } from "./maze-gen.js";

const WALL_TOP = "#5a71ab";
const WALL_SIDE = "#26335a";
const WALL_EDGE = "#93a9dd";

export function cellSize(canvas, maze) {
  return Math.min(canvas.width / maze.cols, canvas.height / maze.rows);
}
export function origin(canvas, maze) {
  const s = cellSize(canvas, maze);
  return { s, ox: (canvas.width - s * maze.cols) / 2, oy: (canvas.height - s * maze.rows) / 2 };
}

// Deterministic per-cell variation so floors look worn, not tiled flat.
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawFloor(ctx, g, maze) {
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const v = hash(x, y);
      const base = (x + y) % 2 === 0 ? [34, 46, 80] : [29, 40, 71];
      const lift = Math.floor(v * 10);
      ctx.fillStyle = `rgb(${base[0] + lift},${base[1] + lift},${base[2] + lift + 4})`;
      ctx.fillRect(g.ox + x * g.s, g.oy + y * g.s, g.s + 0.5, g.s + 0.5);
      if (v > 0.82) { // a worn flagstone crack
        ctx.strokeStyle = "rgba(10,14,28,.5)";
        ctx.lineWidth = 1;
        const px = g.ox + (x + 0.2 + v * 0.4) * g.s, py = g.oy + (y + 0.25) * g.s;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + g.s * 0.22, py + g.s * 0.4); ctx.stroke();
      }
    }
  }
}

function wallRect(ctx, x, y, w, h) {
  ctx.fillStyle = WALL_SIDE;
  ctx.fillRect(x, y + 3, w, h);           // shadowed side face, offset down
  ctx.fillStyle = WALL_TOP;
  ctx.fillRect(x, y, w, h);               // lit top face
  ctx.fillStyle = WALL_EDGE;
  ctx.fillRect(x, y, w, Math.min(2.5, h)); // bright rim catching the lantern
}

function drawWalls(ctx, g, maze) {
  const t = Math.max(3.5, g.s * 0.17); // wall thickness
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const w = maze.walls[y * maze.cols + x];
      const px = g.ox + x * g.s, py = g.oy + y * g.s;
      if (w & 1) wallRect(ctx, px - t / 2, py - t / 2, g.s + t, t);          // N
      if (w & 8) wallRect(ctx, px - t / 2, py - t / 2, t, g.s + t);          // W
      if (y === maze.rows - 1 && (w & 4)) wallRect(ctx, px - t / 2, py + g.s - t / 2, g.s + t, t);
      if (x === maze.cols - 1 && (w & 2)) wallRect(ctx, px + g.s - t / 2, py - t / 2, t, g.s + t);
    }
  }
}

function centre(g, x, y) { return [g.ox + (x + 0.5) * g.s, g.oy + (y + 0.5) * g.s]; }

function drawExit(ctx, g, hall, now) {
  const [cx, cy] = centre(g, hall.exit[0], hall.exit[1]);
  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, g.s * (1.5 + pulse * 0.35));
  glow.addColorStop(0, "rgba(87,230,169,.55)");
  glow.addColorStop(1, "rgba(87,230,169,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(cx - g.s * 2, cy - g.s * 2, g.s * 4, g.s * 4);
  // Stone arch with a swirling green gate inside it.
  ctx.fillStyle = "#5b6fa3";
  ctx.beginPath();
  ctx.arc(cx, cy + g.s * 0.34, g.s * 0.42, Math.PI, 0);
  ctx.lineTo(cx + g.s * 0.42, cy + g.s * 0.42);
  ctx.lineTo(cx - g.s * 0.42, cy + g.s * 0.42);
  ctx.closePath(); ctx.fill();
  const gate = ctx.createLinearGradient(cx, cy - g.s * 0.4, cx, cy + g.s * 0.42);
  gate.addColorStop(0, "#a7ffd9"); gate.addColorStop(0.55, "#2fd68f"); gate.addColorStop(1, "#0d7a52");
  ctx.fillStyle = gate;
  ctx.beginPath();
  ctx.arc(cx, cy + g.s * 0.34, g.s * 0.3, Math.PI, 0);
  ctx.lineTo(cx + g.s * 0.3, cy + g.s * 0.42);
  ctx.lineTo(cx - g.s * 0.3, cy + g.s * 0.42);
  ctx.closePath(); ctx.fill();
  // A soft halo behind the EXIT label keeps it legible over bright stone.
  ctx.fillStyle = "rgba(6,20,14,.55)";
  const labelW = g.s * 1.15;
  ctx.beginPath();
  ctx.roundRect(cx - labelW / 2, hall.exit[1] === 0 ? cy + g.s * 0.5 : cy - g.s * 0.86, labelW, g.s * 0.42, g.s * 0.12);
  ctx.fill();
  ctx.fillStyle = "#d9ffef";
  ctx.font = `700 ${Math.max(9, g.s * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("EXIT", cx, hall.exit[1] === 0 ? cy + g.s * 0.78 : cy - g.s * 0.52);
}

function drawDoor(ctx, g, door) {
  const px = g.ox + door.x * g.s, py = g.oy + door.y * g.s;
  ctx.fillStyle = door.open ? "rgba(90,64,32,.35)" : "#6e4a22";
  ctx.fillRect(px + 2, py + 2, g.s - 4, g.s - 4);
  if (door.open) return;
  ctx.fillStyle = "#8a5f2c";
  for (let i = 0; i < 3; i++) ctx.fillRect(px + g.s * (0.16 + i * 0.3), py + 3, g.s * 0.13, g.s - 6);
  ctx.fillStyle = "#3d2c14";
  ctx.fillRect(px + 2, py + g.s * 0.42, g.s - 4, g.s * 0.16);
  const [cx, cy] = centre(g, door.x, door.y);
  ctx.fillStyle = "#ffd98a";
  ctx.beginPath(); ctx.arc(cx, cy, g.s * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3d2c14";
  ctx.beginPath(); ctx.arc(cx, cy - g.s * 0.03, g.s * 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(cx - g.s * 0.03, cy, g.s * 0.06, g.s * 0.1);
}

function drawKey(ctx, g, k, now) {
  const [cx, cy] = centre(g, k.x, k.y);
  const bob = Math.sin(now / 300 + k.x) * g.s * 0.05;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(-0.6);
  ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = Math.max(2, g.s * 0.09); ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(-g.s * 0.16, 0, g.s * 0.15, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-g.s * 0.03, 0); ctx.lineTo(g.s * 0.3, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(g.s * 0.2, 0); ctx.lineTo(g.s * 0.2, g.s * 0.14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(g.s * 0.3, 0); ctx.lineTo(g.s * 0.3, g.s * 0.18); ctx.stroke();
  ctx.restore();
}

function drawGem(ctx, g, gem, now) {
  const [cx, cy] = centre(g, gem.x, gem.y);
  const bob = Math.sin(now / 340 + gem.x * 2 + gem.y) * g.s * 0.06;
  const r = g.s * 0.24;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = "#8fd8ff";
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.75, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.85)";
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.lineTo(r * 0.38, -r * 0.1); ctx.lineTo(-r * 0.38, -r * 0.1);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, g, p, now) {
  const [cx, cy] = centre(g, p.px, p.py);
  const bob = p.moving ? Math.abs(Math.sin(now / 90)) * g.s * 0.05 : 0;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath(); ctx.ellipse(cx, cy + g.s * 0.34, g.s * 0.26, g.s * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  // Cloaked keeper: teal hood, warm face, lantern held out front.
  ctx.fillStyle = "#1f7a72";
  ctx.beginPath(); ctx.arc(cx, cy - bob, g.s * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f2c894";
  ctx.beginPath(); ctx.arc(cx, cy - bob - g.s * 0.04, g.s * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#14423e";
  ctx.beginPath(); ctx.arc(cx, cy - bob - g.s * 0.13, g.s * 0.19, Math.PI, 0); ctx.fill();
  const lx = cx + p.face * g.s * 0.34, ly = cy - bob + g.s * 0.12;
  ctx.strokeStyle = "#8a5f2c"; ctx.lineWidth = Math.max(1.6, g.s * 0.05);
  ctx.beginPath(); ctx.moveTo(cx + p.face * g.s * 0.14, cy - bob + g.s * 0.08); ctx.lineTo(lx, ly - g.s * 0.14); ctx.stroke();
  ctx.fillStyle = "#3d2c14";
  ctx.fillRect(lx - g.s * 0.11, ly - g.s * 0.14, g.s * 0.22, g.s * 0.3);
  const flame = 0.75 + 0.25 * Math.sin(now / 70) * Math.sin(now / 113);
  ctx.fillStyle = `rgba(255,${190 + Math.floor(flame * 40)},90,1)`;
  ctx.beginPath(); ctx.arc(lx, ly, g.s * 0.085 * flame + g.s * 0.03, 0, Math.PI * 2); ctx.fill();
}

function drawWarden(ctx, g, w, now) {
  const [cx, cy] = centre(g, w.px, w.py);
  const hover = Math.sin(now / 260 + w.x) * g.s * 0.06;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath(); ctx.ellipse(cx, cy + g.s * 0.36, g.s * 0.24, g.s * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = w.hunting ? "#a855f7" : "#7c5cbf";
  ctx.beginPath();
  ctx.arc(cx, cy + hover - g.s * 0.08, g.s * 0.3, Math.PI, 0);
  const baseY = cy + hover + g.s * 0.34;
  ctx.lineTo(cx + g.s * 0.3, baseY);
  for (let i = 0; i < 4; i++) { // tattered hem
    const x0 = cx + g.s * 0.3 - (i + 0.5) * g.s * 0.15;
    ctx.lineTo(x0, baseY - g.s * 0.13);
    ctx.lineTo(x0 - g.s * 0.075, baseY);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = w.hunting ? "#ffe08a" : "#e6dcff";
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + s * g.s * 0.12, cy + hover - g.s * 0.12, g.s * 0.055, 0, Math.PI * 2); ctx.fill();
  }
  if (w.hunting) {
    ctx.fillStyle = "#ffe08a";
    ctx.font = `700 ${Math.max(11, g.s * 0.42)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("!", cx, cy + hover - g.s * 0.52);
  }
}

export function drawHall(ctx, canvas, state, now) {
  const { hall, player } = state;
  const maze = hall.maze;
  const g = origin(canvas, maze);
  ctx.save();
  if (state.shake > 0) {
    const m = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  ctx.fillStyle = "#0d1428";
  ctx.fillRect(-10, -10, canvas.width + 20, canvas.height + 20);
  drawFloor(ctx, g, maze);
  // Entrance marker, so "sent back to start" reads clearly.
  const [sx, sy] = centre(g, hall.start[0], hall.start[1]);
  ctx.strokeStyle = "rgba(143,216,255,.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(sx, sy, g.s * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(143,216,255,.8)";
  ctx.font = `700 ${Math.max(8, g.s * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("IN", sx, sy + g.s * 0.1);
  for (const d of hall.doors) drawDoor(ctx, g, d);
  drawWalls(ctx, g, maze);
  drawExit(ctx, g, hall, now);
  for (const k of hall.keys) if (!k.taken) drawKey(ctx, g, k, now);
  for (const gem of hall.gems) if (!gem.taken) drawGem(ctx, g, gem, now);
  // Planned click-route, dotted, so mouse play feels deliberate.
  if (state.route && state.route.length > 1) {
    ctx.fillStyle = "rgba(255,217,138,.75)";
    for (const [x, y] of state.route.slice(1)) {
      const [cx, cy] = centre(g, x, y);
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, g.s * 0.07), 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const w of hall.wardens) drawWarden(ctx, g, w, now);
  drawPlayer(ctx, g, player, now);
  // Particles (win burst, key sparkle, caught flash motes).
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Lantern light: a warm pool around the keeper, edges fall to dusk —
  // moody, but the maze never disappears entirely.
  const [lx, ly] = centre(g, player.px, player.py);
  const light = ctx.createRadialGradient(lx, ly, g.s * 1.2, lx, ly, g.s * 7.5);
  light.addColorStop(0, "rgba(255,190,90,.13)");
  light.addColorStop(0.45, "rgba(8,10,24,0)");
  light.addColorStop(1, "rgba(4,6,16,.36)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(199,146,255,${state.flash * 0.35})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.restore();
  return g;
}

// The chart: only revealed cells are inked; the rest is blank parchment
// darkness. Player dot always shows; the exit appears once seen (with a
// faint edge hint before that, so the goal is never a total mystery).
export function drawChart(ctx, canvas, state, now) {
  const { hall, player, explored } = state;
  const maze = hall.maze;
  const s = Math.min(canvas.width / maze.cols, canvas.height / maze.rows);
  const ox = (canvas.width - s * maze.cols) / 2, oy = (canvas.height - s * maze.rows) / 2;
  ctx.fillStyle = "#0a0f20";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!explored.has(key(x, y))) continue;
      ctx.fillStyle = "#2a3a66";
      ctx.fillRect(ox + x * s, oy + y * s, s + 0.5, s + 0.5);
      const w = maze.walls[y * maze.cols + x];
      ctx.fillStyle = "#8fa5d6";
      const t = Math.max(1, s * 0.18);
      if (w & 1) ctx.fillRect(ox + x * s, oy + y * s - t / 2, s, t);
      if (w & 8) ctx.fillRect(ox + x * s - t / 2, oy + y * s, t, s);
      if (w & 4) ctx.fillRect(ox + x * s, oy + (y + 1) * s - t / 2, s, t);
      if (w & 2) ctx.fillRect(ox + (x + 1) * s - t / 2, oy + y * s, t, s);
    }
  }
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ox + (x + 0.5) * s, oy + (y + 0.5) * s, r, 0, Math.PI * 2); ctx.fill();
  };
  for (const d of hall.doors) if (!d.open && explored.has(key(d.x, d.y))) dot(d.x, d.y, "#f2b64f", s * 0.3);
  for (const k of hall.keys) if (!k.taken && explored.has(key(k.x, k.y))) dot(k.x, k.y, "#ffd98a", s * 0.26);
  for (const gem of hall.gems) if (!gem.taken && explored.has(key(gem.x, gem.y))) dot(gem.x, gem.y, "#8fd8ff", s * 0.22);
  for (const w of hall.wardens) if (explored.has(key(Math.round(w.px), Math.round(w.py)))) dot(w.px, w.py, "#c792ff", s * 0.3);
  if (explored.has(key(hall.exit[0], hall.exit[1]))) {
    const pulse = 0.32 + 0.1 * Math.sin(now / 300);
    dot(hall.exit[0], hall.exit[1], "#57e6a9", s * pulse);
  } else {
    ctx.globalAlpha = 0.45;
    dot(hall.exit[0], hall.exit[1], "#57e6a9", s * 0.2);
    ctx.globalAlpha = 1;
  }
  dot(player.px, player.py, "#ffd98a", Math.max(2.4, s * 0.34));
  ctx.strokeStyle = "#fff2d5"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(ox + (player.px + 0.5) * s, oy + (player.py + 0.5) * s, Math.max(2.4, s * 0.34), 0, Math.PI * 2); ctx.stroke();
}
