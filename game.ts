type Group = { p: number[]; a: number; r: number[][][] };
type State = { g: Group[]; t: number; prev?: State };
type Drag = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  p: number[];
  ignore?: boolean;
  stop?: boolean;
  moved?: boolean;
};
const $ = (id: string) => document.getElementById(id)!,
  cv = document.querySelector("canvas")!,
  c = cv.getContext("2d")!,
  img = new Image(),
  letters = "ABCDEF",
  copy = structuredClone;
const depots = [
    [750, 200],
    [990, 640],
  ],
  initial: State = {
    t: 0,
    g: [
      [240, 390],
      [520, 210],
      [840, 350],
      [600, 650],
      [355, 610],
      [1070, 390],
    ].map((p, i) => ({
      p,
      a: 0,
      r: [
        [
          [
            [405, 380, 120],
            [560, 410, 240],
            [750, 200, 420],
          ],
          [
            [440, 170, 180],
            [750, 200, 420],
          ],
          [
            [890, 500, 180],
            [990, 640, 300],
          ],
          [
            [710, 670, 120],
            [990, 640, 360],
          ],
          [],
          [],
        ][i],
        i
          ? []
          : [
              [440, 170, 240],
              [750, 200, 480],
            ],
      ],
    })),
  };
let s = copy(initial),
  sel = 0,
  node = -1,
  pen = false,
  z = 1,
  dx = 0,
  dy = 0,
  W: number,
  H: number,
  k: number,
  X: number,
  Y: number,
  drag: Drag | null,
  stack: State[] = [],
  mode = "Planning",
  running = false,
  time = 0,
  base = 0,
  end = 900,
  last = 0,
  errors: string[] = [];
const plan = () => mode === "Planning",
  route = (g: Group) => g.r[g.a],
  stamp = (t: number) =>
    new Date((29700 + Math.floor(t)) * 1000).toISOString().slice(11, 16),
  dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  arrived = (p: number[]) => depots.findIndex((q) => dist(p, q) <= 44);
function pos(g: Group, t: number, start: number) {
  let [x, y] = g.p;
  for (let [u, v, b] of route(g)) {
    if (t < b) {
      let f = (t - start) / (b - start);
      return [x + (u - x) * f, y + (v - y) * f];
    }
    x = u;
    y = v;
    start = b;
  }
  return [x, y];
}
function view() {
  return mode === "Replay" ? s.prev! : s;
}
function score() {
  return depots.map((_, i) => s.g.filter((g) => arrived(g.p) == i).length);
}
function draw() {
  W = cv.clientWidth;
  H = cv.clientHeight;
  let d = devicePixelRatio;
  if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) {
    cv.width = Math.round(W * d);
    cv.height = Math.round(H * d);
  }
  c.setTransform(d, 0, 0, d, 0, 0);
  k = Math.max(W / 1600, H / 900) * z;
  let a = (1600 * k - W) / 2,
    b = (900 * k - H) / 2;
  dx = Math.max(-a, Math.min(a, dx));
  dy = Math.max(-b, Math.min(b, dy));
  X = dx - a;
  Y = dy - b;
  if (img.naturalWidth) c.drawImage(img, X, Y, 1600 * k, 900 * k);
  function dot([x, y]: number[], r: number, fill: string, stroke: string) {
    c.beginPath();
    c.arc(X + x * k, Y + y * k, r, 0, 7);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = stroke;
    c.lineWidth = 2;
    c.stroke();
  }
  function label(
    [x, y]: number[],
    str: string,
    color: string,
    off: number,
    w = 55,
  ) {
    x = X + x * k;
    y = Y + y * k + off;
    c.fillStyle = color;
    c.strokeStyle = "white";
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(x - w / 2, y - 14, w, 28, 5);
    c.fill();
    c.stroke();
    c.fillStyle = "white";
    c.textAlign = "center";
    c.font = "bold 13px Arial";
    c.fillText(str, x, y + 5);
  }
  depots.forEach((p, i) => {
    dot(p, k * 44, "#009e7e22", "#047966");
    label(p, i ? "SOUTH" : "NORTH", "#03695d", -44 * k - 14, 67);
  });
  let V = view();
  V.g.forEach((g, i) => {
    g.r.forEach((r, j) => {
      if (j != g.a && i != sel) return;
      let col = j != g.a ? "#7360a7" : i === sel ? "#045aff" : "#336ec5";
      c.beginPath();
      [g.p, ...r].forEach(([x, y]) => c.lineTo(X + x * k, Y + y * k));
      c.setLineDash(j != g.a ? [7, 6] : []);
      for (let [w, h] of [
        [6, "white"],
        [3, col],
      ] as const) {
        c.lineWidth = w;
        c.strokeStyle = h;
        c.stroke();
      }
      c.setLineDash([]);
      if (j == g.a)
        r.forEach((p, n) => {
          dot(p, 5, i == sel && n == node ? col : "white", col);
          if (i == sel && plan()) label(p, stamp(p[2]), "#172c4a", 25);
        });
    });
  });
  let displayed = V.g.map((g) => pos(g, time, V.t));
  V.g.forEach((g, i) => {
    let p = displayed[i],
      near = displayed
        .map((q, j) => (dist(p, q) * k < 18 ? j : -1))
        .filter((j) => j >= 0);
    p = [p[0] + ((near.indexOf(i) - (near.length - 1) / 2) * 36) / k, p[1]];
    if (i == sel) dot(p, 23, "#125eff25", "#185ef3");
    label(p, letters[i], "#125cef", 0, 33);
  });
  $("clock").textContent =
    stamp(time) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
  ($("slider") as HTMLInputElement).value = String(time);
}
function refresh() {
  if (plan()) {
    time = base = s.t;
    end = 900;
  }
  errors = [];
  s.g.forEach((g, i) => {
    let t = s.t;
    for (let p of route(g)) {
      if (!(p[2] > t && p[2] <= 900)) {
        errors.push(letters[i]);
        break;
      }
      t = p[2];
    }
  });
  let g = s.g[sel],
    r = route(g),
    p = r[node],
    scores = score();
  $("turn").textContent = "Turn " + Math.min(5, s.t / 180 + 1) + " / 5";
  $("phase").textContent = "● " + mode;
  $("goal").textContent =
    "North " + scores[0] + "/3   ·   South " + scores[1] + "/3";
  $("groups").innerHTML = view()
    .g.map(
      (h, i) =>
        '<button style="background:' +
        (i == sel ? "#e1edff" : "") +
        '" onclick="choose(' +
        i +
        ')"><i>' +
        letters[i] +
        "</i>" +
        (route(h).length
          ? "Scheduled"
          : arrived(h.p) >= 0
            ? "Arrived"
            : "Idle") +
        "<small>" +
        (h.a ? "Alt" : "") +
        "</small></button>",
    )
    .join("");
  $("edit").innerHTML =
    plan() && s.t < 900
      ? "<hr><p>Group " +
        letters[sel] +
        " · " +
        r.length +
        ' stops</p><button onclick="alternate()">⇄ Use ' +
        (g.a ? "primary" : "alternate") +
        "</button>" +
        (p
          ? "<p>Stop " +
            (node + 1) +
            ' arrival</p><input type=time value="' +
            stamp(p[2]) +
            '" onchange="retime(this.value)">'
          : "") +
        '<button class=blue onclick="tool(!pen)">' +
        (pen ? "Finish drawing" : "+ Draw route") +
        "</button>"
      : "";
  $("tip").textContent = !plan()
    ? "Scrub the timeline or press play"
    : errors.length
      ? "Check arrival times for " + errors.join(", ")
      : s.t == 900
        ? "Scenario complete · Reset to try again"
        : pen
          ? "Click to add stops · Drag to adjust · Esc to finish"
          : "Bring three groups to each depot by 08:30 · Select a group to edit";
  $("valid").textContent = plan()
    ? errors.length
      ? "⚠ Timing"
      : "✓ Plan valid"
    : "12×";
  $("play").textContent = plan()
    ? "▷ Rehearse"
    : running
      ? "Ⅱ Pause"
      : "▷ Play";
  $("commit").textContent = plan()
    ? s.t === 900
      ? "Results"
      : "Commit plan"
    : mode === "Execution"
      ? "Skip to end"
      : "Back to plan";
  ($("replay") as HTMLButtonElement).disabled = !plan() || !s.prev;
  ($("play") as HTMLButtonElement).disabled =
    plan() && (!!errors.length || s.t === 900);
  ($("commit") as HTMLButtonElement).disabled = plan() && !!errors.length;
  let bar = $("slider") as HTMLInputElement;
  bar.min = String(base);
  bar.max = String(end);
  bar.disabled =
    mode === "Execution" || (plan() && (!!errors.length || s.t === 900));
  let n = Math.max(1, (end - base) / 180);
  $("labels").innerHTML = Array.from(
    { length: n + 1 },
    (_, i) => "<span>" + stamp(base + ((end - base) * i) / n) + "</span>",
  ).join("");
  bar.style.background =
    "linear-gradient(to right,#73efcf " +
    100 / n +
    "%,#a2afc4 " +
    100 / n +
    "%)";
  document
    .querySelectorAll<HTMLButtonElement>("nav button")
    .forEach((el, i) => {
      el.disabled = !plan() || s.t === 900;
      el.classList.toggle("on", i === Number(pen));
    });
  draw();
}
function choose(i: number) {
  sel = i;
  node = -1;
  refresh();
}
function tool(v: boolean) {
  pen = v;
  node = -1;
  refresh();
}
function saveUndo() {
  stack.push(copy(s));
  if (stack.length > 60) stack.shift();
}
function undo() {
  if (stack.length && plan()) {
    s = stack.pop()!;
    choose(sel);
  }
}
function alternate() {
  saveUndo();
  s.g[sel].a ^= 1;
  choose(sel);
}
function retime(v: string) {
  if (v) {
    saveUndo();
    let [h, m] = v.split(":").map(Number);
    route(s.g[sel])[node][2] = (h * 60 + m - 495) * 60;
    refresh();
  }
}
function removeStop() {
  let r = route(s.g[sel]);
  if (r.length) {
    saveUndo();
    r.splice(node, 1);
    choose(sel);
  }
}
function zoom(f: number, x = W / 2, y = H / 2) {
  let old = z;
  z = Math.min(5, Math.max(1, z * f));
  dx += (x - X - 800 * k) * (1 - z / old);
  dy += (y - Y - 450 * k) * (1 - z / old);
  draw();
}
const point = (e: PointerEvent) => [(e.offsetX - X) / k, (e.offsetY - Y) / k];
cv.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
};
cv.onpointerdown = (e) => {
  cv.setPointerCapture(e.pointerId);
  let p = point(e);
  drag = { x: e.clientX, y: e.clientY, dx, dy, p };
  if (!plan() || s.t === 900) return;
  let i = s.g.findIndex((g, n) => {
    let near = s.g
      .map((h, j) => (dist(g.p, h.p) * k < 18 ? j : -1))
      .filter((j) => j >= 0);
    return (
      dist(
        [g.p[0] + ((near.indexOf(n) - (near.length - 1) / 2) * 36) / k, g.p[1]],
        p,
      ) *
        k <
      19
    );
  });
  if (i >= 0) {
    choose(i);
    drag.ignore = true;
    return;
  }
  let j = route(s.g[sel]).findIndex((q) => dist(q, p) * k < 11);
  if (j >= 0) {
    node = j;
    drag.stop = true;
    refresh();
  }
};
cv.onpointermove = (e) => {
  if (!drag || drag.ignore) return;
  let u = e.clientX - drag.x,
    v = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(u, v) < 4) return;
  if (drag.stop) {
    if (!drag.moved) saveUndo();
    let p = point(e);
    if (p[0] >= 0 && p[1] >= 0 && p[0] <= 1600 && p[1] <= 900)
      route(s.g[sel])[node].splice(0, 2, ...p);
  } else {
    dx = drag.dx + u;
    dy = drag.dy + v;
  }
  drag.moved = true;
  draw();
};
cv.onpointerup = (e) => {
  if (
    drag &&
    !drag.ignore &&
    !drag.moved &&
    !drag.stop &&
    pen &&
    plan() &&
    s.t < 900
  ) {
    let r = route(s.g[sel]);
    saveUndo();
    node = r.push([...drag.p, Math.min(900, (r.at(-1)?.[2] ?? s.t) + 120)]) - 1;
    refresh();
  }
  drag = null;
};
cv.onpointercancel = () => (drag = null);
onkeydown = (e) => {
  if (e.key === "Escape" && plan()) tool(false);
};
function start(m: string, run = true) {
  mode = m;
  pen = false;
  node = -1;
  base = view().t;
  end = m === "Rehearsal" ? 900 : base + 180;
  time = base;
  running = run;
  last = performance.now();
  refresh();
}
($("slider") as HTMLInputElement).oninput = (e) => {
  let v = +(e.target as HTMLInputElement).value;
  if (plan()) start("Rehearsal", false);
  time = v;
  running = false;
  refresh();
};
$("play").onclick = () => {
  if (plan()) return start("Rehearsal");
  if (time >= end) time = base;
  running = !running;
  last = performance.now();
  refresh();
};
$("replay").onclick = () => start("Replay");
function finish() {
  s.prev = copy({ t: s.t, g: s.g });
  s.g.forEach((g) => {
    g.p = pos(g, end, base);
    g.r = g.r.map((r) => r.filter((p) => p[2] > end));
  });
  s.t = end;
  stack = [];
  mode = "Planning";
  running = false;
  refresh();
  if (s.t === 900) results();
}
$("commit").onclick = () => {
  if (plan()) return s.t === 900 ? results() : start("Execution");
  if (mode === "Execution") return finish();
  running = false;
  mode = "Planning";
  refresh();
};
function frame(now: number) {
  if (running) {
    time = Math.min(end, time + Math.max(0, now - last) * 0.012);
    last = now;
    if (time >= end) {
      running = false;
      if (mode === "Execution") finish();
      else refresh();
    } else draw();
  }
  requestAnimationFrame(frame);
}
function show(html: string) {
  $("modal").innerHTML =
    html +
    "<br><button class=blue onclick=\"$('modal').close()\">Close</button>";
  ($("modal") as HTMLDialogElement).showModal();
}
function results() {
  show(
    "<h2>" +
      (score().every((x) => x === 3) ? "Delivery complete" : "Time is up") +
      "</h2>North and South received " +
      score().join(" and ") +
      " groups respectively.<p>Replay the last turn or reset for another attempt.</p>",
  );
}
function help() {
  show(
    "<h2>Linden Valley</h2>Bring exactly three courier groups into each green circle by 08:30. Five turns, no real-time deadline. Four routes are started. E and F need your help.<p>Select a letter, choose Draw route and click stops. Click a white stop to edit its arrival, drag to move it, or use ⌫ to delete. Times must increase. Scroll to zoom and drag to pan.</p><p>Use alternate switches to a separate route from the current position. Only the active route runs. Unused future stops remain available next turn.</p><p>Rehearse previews the schedule. Commit runs three minutes. Groups travel in straight lines at the speed set by arrival times. Terrain is illustrative. Save stores one planning snapshot in this browser.</p>",
  );
}
function restore(v: State) {
  s = v;
  mode = "Planning";
  running = pen = false;
  stack = [];
  choose(0);
}
function resetGame() {
  if (confirm("Reset this attempt? Your saved snapshot stays available."))
    restore(copy(initial));
}
function fileOp(write: number) {
  if (!plan()) return show("Return to planning first.");
  try {
    if (write) {
      localStorage.ordersLinden = JSON.stringify(s);
      show("Plan saved in this browser.");
    } else if (localStorage.ordersLinden) {
      if (confirm("Replace the current plan with the saved snapshot?"))
        restore(JSON.parse(localStorage.ordersLinden));
    } else show("No saved snapshot yet.");
  } catch {
    show("Browser storage unavailable.");
  }
}
onresize = draw;
img.onload = draw;
img.src = "data:image/jpeg;base64,IMAGE";
refresh();
requestAnimationFrame(frame);
