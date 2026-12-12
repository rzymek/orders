import {
  linden,
  route,
  crossing,
  branchAt,
  effectiveTime,
  issues,
  earliest,
  clock,
  depotAt,
  pos,
  resolveTurn,
  playbackGroup,
  type State,
  type Group,
  type Turn,
  type Point,
} from "./simulation.js";
type Snapshot = State & {
  seed?: number;
  prev?: State;
  events?: Turn["events"];
};
let pending: Turn | undefined;
let tracks: Group[] | undefined;
type Drag = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  p: Point;
  ignore?: boolean;
  stop?: boolean;
  moved?: boolean;
};
const $ = (id: string) => document.getElementById(id)!,
  cv = document.querySelector("canvas")!,
  c = cv.getContext("2d")!,
  img = new Image(),
  letters = "ABCDEFGHIJKLMNOPQRST",
  copy = structuredClone;
const { depots, initial } = linden;
let s: Snapshot = copy(initial),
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
  stack: Snapshot[] = [],
  mode = "Planning",
  running = false,
  time = 0,
  base = 0,
  end = linden.duration,
  last = 0,
  errors: string[] = [],
  invalid: ReturnType<typeof issues> = [];
const plan = () => mode === "Planning",
  stamp = (t: number) =>
    new Date((29700 + Math.floor(t)) * 1000).toISOString().slice(11, 16),
  dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  arrived = depotAt;
function view() {
  return mode === "Replay"
    ? (reviewing?.round.turn.start ?? s.prev!)
    : (pending?.start ?? s);
}
function score() {
  return depots.map(
    (_, i) =>
      s.g.filter(
        (g) =>
          (s.crossing
            ? (g.completeAt ?? 0) <= s.t
              ? g.docked
              : undefined
            : arrived(g.p)) == i,
      ).length,
  );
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
          const bad =
            plan() &&
            invalid.some((issue) => issue.id === g.id && issue.index === n);
          if (bad) dot(p, 9, "#cb283c", "white");
          else dot(p, 5, i == sel && n == node ? col : "white", col);
          if (i == sel && plan())
            label(p, stamp(p[2]), bad ? "#ae1a30" : "#172c4a", 25);
        });
    });
  });
  let displayed = (plan() ? V.g : (tracks ?? V.g)).map((g) =>
    mode === "Rehearsal"
      ? pos(g, Math.max(time, effectiveTime(V, g)), effectiveTime(V, g))
      : pos(g, time, V.t),
  );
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
function delayReport() {
  return s.events
    ?.filter((e) => e.delay)
    .map(
      (e) =>
        e.id +
        " unloading +1 min · " +
        clock(e.t + e.delay!) +
        (e.t + e.delay! > 900 ? " (late)" : ""),
    )
    .join(" / ");
}
function refresh() {
  if (plan()) {
    time = base = s.t;
    end = linden.duration;
  }
  invalid = issues(s);
  const idle = s.g
    .filter(
      (g) =>
        !route(g).length &&
        (s.crossing ? g.docked === undefined : arrived(g.p) < 0),
    )
    .map((g) => g.id);
  errors = invalid.map(
    (issue) => issue.id + " " + (issue.index + 1) + " · " + issue.message,
  );
  ($("puzzle") as HTMLSelectElement).disabled = !plan();
  let g = s.g[sel],
    r = route(g),
    p = r[node],
    scores = score();
  $("turn").textContent =
    "Turn " + Math.min(5, s.t / linden.turnLength + 1) + " / 5";
  $("phase").textContent = "● " + mode;
  $("goal").textContent =
    "North " +
    scores[0] +
    "/" +
    s.g.length / 2 +
    "   ·   South " +
    scores[1] +
    "/" +
    s.g.length / 2;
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
          : (h.completeAt ?? 0) > s.t
            ? "Unloading"
            : (s.crossing ? h.docked !== undefined : arrived(h.p) >= 0)
              ? "Arrived"
              : "Idle") +
        "<small>" +
        (h.a ? "Alt" : "") +
        "</small></button>",
    )
    .join("");
  $("edit").innerHTML =
    plan() && g.docked === undefined && s.t < linden.duration
      ? "<hr><p>Group " +
        letters[sel] +
        " · " +
        r.length +
        ' stops</p><button onclick="alternate()">⇄ Use ' +
        (g.a ? "primary" : "alternate") +
        "</button>" +
        (s.crossing && s.t
          ? "<p>Active " +
            clock(effectiveTime(s, g)) +
            " · Prepared " +
            clock(s.t) +
            " · New " +
            clock(s.t + 60) +
            "</p>"
          : "") +
        (s.crossing && p && depotAt(p) < 0
          ? '<button onclick="prepare()">Branch here</button>'
          : "") +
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
    ? (mode === "Replay" && delayReport()) || "Scrub the timeline or press play"
    : errors.length
      ? "⚠ " + (errors.find((e) => e.startsWith(g.id + " ")) ?? errors[0])
      : s.t == linden.duration
        ? "Scenario complete · Reset to try again"
        : pen
          ? "Click to add stops · Drag to adjust · Esc to finish"
          : "Bring " +
            s.g.length / 2 +
            " groups to each depot by 08:30 · Select a group to edit";
  $("valid").textContent = plan()
    ? errors.length
      ? "⚠ Timing"
      : idle.length && s.t < 900
        ? "⚠ Idle " + idle.join("")
        : "✓ Plan valid"
    : "12×";
  $("play").textContent = plan()
    ? "▷ Rehearse"
    : running
      ? "Ⅱ Pause"
      : "▷ Play";
  $("commit").textContent = plan()
    ? s.t === linden.duration
      ? "Results"
      : "Commit plan"
    : mode === "Execution"
      ? "Skip to end"
      : "Back to plan";
  ($("replay") as HTMLButtonElement).disabled = !plan() || !s.prev;
  ($("play") as HTMLButtonElement).disabled =
    plan() && (!!errors.length || s.t === linden.duration);
  ($("commit") as HTMLButtonElement).disabled = plan() && !!errors.length;
  let bar = $("slider") as HTMLInputElement;
  bar.min = String(base);
  bar.max = String(end);
  bar.disabled =
    mode === "Execution" ||
    (plan() && (!!errors.length || s.t === linden.duration));
  let n = Math.max(1, (end - base) / linden.turnLength);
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
      el.disabled = !plan() || s.t === linden.duration;
      el.classList.toggle("on", i === Number(pen));
    });
  onlineControls();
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
function prepare() {
  const g = s.g[sel];
  if (
    g.r[g.a ^ 1].length &&
    !confirm("Replace the other route with a branch at this stop?")
  )
    return;
  saveUndo();
  branchAt(g, node);
  tool(true);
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
const point = (e: PointerEvent): Point => [
  (e.offsetX - X) / k,
  (e.offsetY - Y) / k,
];
cv.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
};
cv.onpointerdown = (e) => {
  cv.setPointerCapture(e.pointerId);
  let p = point(e);
  drag = { x: e.clientX, y: e.clientY, dx, dy, p };
  if (!plan() || s.t === linden.duration) return;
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
  if (s.g[sel].docked !== undefined) {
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
  if (plan() && pen && s.crossing && !drag && !errors.length) {
    const g = s.g[sel],
      prev = route(g).at(-1);
    const min = earliest(
      prev ?? g.p,
      point(e),
      prev?.[2] ?? (s.t ? s.t + 60 : 0),
    );
    $("tip").textContent =
      min > 900 ? "Out of reach by 08:30" : "Earliest arrival · " + clock(min);
  }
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
  if (drag.stop) refresh();
  else draw();
};
cv.onpointerup = (e) => {
  if (
    drag &&
    !drag.ignore &&
    !drag.moved &&
    !drag.stop &&
    pen &&
    plan() &&
    s.t < linden.duration
  ) {
    let r = route(s.g[sel]);
    saveUndo();
    node =
      r.push([
        ...drag.p,
        Math.min(
          linden.duration,
          s.crossing
            ? earliest(
                r.at(-1) ?? s.g[sel].p,
                drag.p,
                r.at(-1)?.[2] ?? (s.t ? s.t + 60 : 0),
              )
            : (r.at(-1)?.[2] ?? s.t) + 120,
        ),
      ]) - 1;
    refresh();
  }
  drag = null;
};
cv.onpointercancel = () => (drag = null);
onkeydown = (e) => {
  if (e.key === "Escape" && plan()) tool(false);
};
function start(m: string, run = true) {
  pending = m === "Execution" ? resolveTurn(s, s.g, s.seed ?? 0) : undefined;
  mode = m;
  const events =
    pending?.events ??
    (m === "Replay" ? (reviewing?.round.turn.events ?? s.events) : undefined);
  tracks = events ? view().g.map((g) => playbackGroup(g, events)) : undefined;
  pen = false;
  node = -1;
  base = view().t;
  end = m === "Rehearsal" ? linden.duration : base + linden.turnLength;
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
  const turn = pending!;
  s = { ...turn.next, seed: turn.seed, prev: turn.start, events: turn.events };
  pending = undefined;
  stack = [];
  mode = "Planning";
  running = false;
  refresh();
  if (s.t === linden.duration) results();
}
$("commit").onclick = () => {
  if (syncing) return;
  if (online && plan() && !online.review) {
    mode = "Submitting";
    refresh();
    void syncMatch("commit");
    return;
  }
  if (mode === "Submitting" || mode === "Waiting") return;
  if (plan()) return s.t === linden.duration ? results() : start("Execution");
  if (mode === "Execution") return finish();
  if (reviewing) {
    reviewing = undefined;
    mode = "Planning";
    running = false;
    refresh();
    results();
    return;
  }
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
let reviewing: { round: PersonalRound; seat: number } | undefined;
function replayRound(index: number, seat: number) {
  const round = online!.review!.rounds[index][seat];
  reviewing = { round, seat };
  ($("modal") as HTMLDialogElement).close();
  start("Replay");
}
function reviewTimeline() {
  const { rounds } = online!.review!;
  return rounds
    .map((pair, index) => {
      const sections = pair
        .map(({ turn, denied }, seat) => {
          const orders = turn.start.g
            .map((g, i) => {
              const previous = rounds[index - 1]?.[seat].turn.next.g[i];
              const status = !previous
                ? "Original"
                : JSON.stringify(g.r) !== JSON.stringify(previous.r)
                  ? "Revised"
                  : g.a !== previous.a
                    ? "Switched"
                    : "Standing";
              const paths = g.r.map(
                (path, j) =>
                  (g.a === j ? "Active" : "Reserve") +
                  " · " +
                  (path
                    .map(
                      ([x, y, t]) =>
                        clock(t) +
                        " (" +
                        Math.round(x) +
                        ", " +
                        Math.round(y) +
                        ")",
                    )
                    .join(" → ") || "Idle"),
              );
              return (
                "<p><b>" +
                g.id +
                " · " +
                status +
                "</b><br>" +
                paths.join("<br>") +
                "</p>"
              );
            })
            .join("");
          const log = turn.events
            .filter((e) => e.kind !== "boundary")
            .map((e) => {
              const depot = depotAt(e.p);
              return (
                clock(e.t) +
                " · " +
                e.id +
                " " +
                (e.kind === "dispatch"
                  ? "orders received"
                  : depot < 0
                    ? "waypoint"
                    : (depot ? "South" : "North") +
                      (denied.includes(e.id) ? " refused" : " accepted"))
              );
            });
          const delivered = turn.next.g.filter((g) => g.docked !== undefined);
          const north = delivered.filter((g) => g.docked === 0).length;
          const pairs = Math.min(north, delivered.length - north);
          const total = seat
            ? delivered.length +
              " × 2 + " +
              pairs +
              " pairs × 2 = " +
              2 * (delivered.length + pairs)
            : delivered
                .map((g) => g.id + " +" + (6 - Math.ceil(g.completeAt! / 180)))
                .join(", ") || "0";
          return (
            "<h4>" +
            (seat ? "Blue" : "Amber") +
            ' <button onclick="replayRound(' +
            index +
            "," +
            seat +
            ')">Watch</button></h4>' +
            (log.join("<br>") || "No arrivals") +
            "<p>Score to date · " +
            total +
            "</p><details><summary>Orders and revisions</summary>" +
            orders +
            "</details>"
          );
        })
        .join("");
      return (
        '<details class="round"><summary>Turn ' +
        (index + 1) +
        " · " +
        clock(index * 180) +
        " – " +
        clock((index + 1) * 180) +
        "</summary>" +
        sections +
        "</details>"
      );
    })
    .join("");
}
function results() {
  if (online?.review) {
    const { briefs, scores, practice } = online.review;
    return show(
      "<h2>" +
        (scores[0] === scores[1]
          ? "Draw"
          : scores[0] > scores[1]
            ? "Amber wins"
            : "Blue wins") +
        "</h2>" +
        briefs
          .map((b, i) => "<p>" + b + " · " + scores[i] + " pts</p>")
          .join("") +
        (practice
          ? "<p>Seed " +
            practice.seed +
            (practice.previous
              ? " · Previous Amber / Blue " + practice.previous.join(" / ")
              : "") +
            '</p><button id="retry" onclick="practice()">Retry same schedule</button>'
          : "") +
        reviewTimeline(),
    );
  }
  show(
    "<h2>" +
      (score().every((x) => x === s.g.length / 2)
        ? "Delivery complete"
        : "Time is up") +
      "</h2>North and South received " +
      score().join(" and ") +
      " groups respectively.<p>" +
      (delayReport() ?? "") +
      "</p><p>Replay the last turn or reset for another attempt.</p>",
  );
}
function switchPuzzle() {
  const select = $("puzzle") as HTMLSelectElement;
  if (!plan() || !confirm("Start a new puzzle? Unsaved orders will be lost.")) {
    select.selectedIndex = s.crossing ? 1 : 0;
    return;
  }
  restore(select.selectedIndex ? crossing() : copy(initial));
  help();
}
function help() {
  if (online)
    return show(
      "<h2>Private briefing</h2>" +
        online.brief +
        "<p>" +
        online.rules +
        "</p><p>Save drafts before leaving. Commit locks orders. Bookmark your private link to return.</p>",
    );
  if (s.crossing)
    return show(
      "<h2>Mill Crossing</h2>Deliver three groups to each depot by 08:30. Each depot accepts one group per turn. An arrival exactly at the turn boundary counts toward the ending turn.<p>Draw a route ending inside a green circle. Deliveries are permanent. One in four unloads takes an extra minute. Arrival reserves the slot, but unloading must finish by 08:30. Rehearsal omits delays. Replay lists them. Travel covers up to 60 map units per minute. Point at the map while drawing to see the earliest arrival. Click a stop to schedule a later turn.</p><p>Select a waypoint and choose Branch here. Draw the new ending, then switch back to keep it in reserve. Both routes go out together. After turn one, an unchanged route starts immediately and edited orders take one minute to arrive.</p>",
    );
  show(
    "<h2>Linden Valley</h2>Bring exactly three courier groups into each green circle by 08:30. Five turns, no real-time deadline. Four routes are started. E and F need your help.<p>Select a letter, choose Draw route and click stops. Click a white stop to edit its arrival, drag to move it, or use ⌫ to delete. Times must increase. Scroll to zoom and drag to pan.</p><p>Use alternate switches to a separate route from the current position. Only the active route runs. Unused future stops remain available next turn.</p><p>Rehearse previews the schedule. Commit runs three minutes. Groups travel in straight lines at the speed set by arrival times. Terrain is illustrative. Save stores one planning snapshot in this browser.</p>",
  );
}
function restore(v: Snapshot) {
  // Original browser snapshots stored groups in letter order without IDs.
  for (const state of [v, v.prev])
    state?.g.forEach((g, i) => (g.id ??= letters[i]));
  pending = undefined;
  if (v.crossing) v.seed ??= crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  s = v;
  ($("puzzle") as HTMLSelectElement).selectedIndex = s.crossing ? 1 : 0;
  mode = "Planning";
  running = pen = false;
  stack = [];
  choose(0);
}
function resetGame() {
  if (confirm("Reset this attempt? Your saved snapshot stays available."))
    restore(s.crossing ? { ...crossing(), seed: s.seed } : copy(initial));
}
function fileOp(write: number) {
  if (!plan()) return show("Return to planning first.");
  if (online) {
    void syncMatch("draft");
    return;
  }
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
type PersonalRound = { turn: Turn; denied: string[] };
type MatchView = {
  seat: number;
  turn: number;
  locked: boolean;
  brief: string;
  rules: string;
  state: State;
  draft: Group[];
  score: number;
  history: PersonalRound[];
  practice?: boolean;
  review?: {
    practice?: { seed: number; previous?: number[] };
    scores: number[];
    briefs: string[];
    rounds: PersonalRound[][];
  };
};
let online: MatchView | undefined;
let syncing = false;
const token = location.hash.slice(1);
async function requestMatch(action: string) {
  const response = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({
      turn: online?.turn,
      plans: s.g.map(({ id, a, r }) => ({ id, a, r })),
    }),
  });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
async function practice() {
  try {
    const { links } = await requestMatch(online ? "retry" : "practice");
    location.hash = links[0].slice(1);
    location.reload();
  } catch {
    show("Unable to start practice. Try again.");
  }
}
async function createMatch() {
  try {
    const { links } = await requestMatch("create");
    show(
      "<h2>Private match</h2>Keep your own link private and send only the other link to your opponent. Anyone with a link can play that seat." +
        links
          .map(
            (link: string, i: number) =>
              '<p><a target="_blank" rel="noopener" href="' +
              link +
              '">' +
              (i ? "Blue" : "Amber") +
              '</a> <input readonly onclick="this.select()" value="' +
              location.origin +
              link +
              '"></p>',
          )
          .join(""),
    );
  } catch {
    show("Unable to create match. Please retry.");
  }
}
async function syncMatch(action: string, first = false) {
  if (syncing) return;
  syncing = true;
  try {
    const data: MatchView = await requestMatch(action);
    if (action === "draft") {
      show("Draft saved to your private link.");
      return;
    }
    const advanced = online && data.turn > online.turn;
    online = data;
    const previous = data.history.at(-1)?.turn;
    const snapshot: Snapshot = {
      ...data.state,
      prev: previous?.start,
      events: previous?.events,
    };
    snapshot.g = snapshot.g.map((g, i) => ({ ...g, ...data.draft[i] }));
    restore(snapshot);
    if (data.locked) {
      mode = "Waiting";
      refresh();
    } else if (advanced) start("Replay");
    else if (first) {
      if (data.review) results();
      else help();
    }
  } catch (error) {
    if (mode === "Submitting") {
      mode = "Planning";
      refresh();
    }
    if (online?.locked) $("tip").textContent = "Reconnecting…";
    else
      show(
        String(error).includes("409")
          ? "Turn changed or already locked. Reload your link."
          : "Unable to sync. Check the link or connection and retry.",
      );
  } finally {
    syncing = false;
    if (online?.locked) setTimeout(() => syncMatch("view"), 2000);
  }
}
function onlineControls() {
  if (mode === "Connecting" || mode === "Submitting") {
    for (const id of ["commit", "play", "slider"])
      ($(id) as HTMLButtonElement).disabled = true;
  }
  if (!online) return;
  $("goal").textContent =
    (online.seat ? "Blue" : "Amber") +
    (online.review
      ? " · " + online.score + " pts"
      : " · " + (online.locked ? "Locked" : "Private"));
  if (mode === "Waiting") {
    $("tip").textContent =
      "Plan locked · Waiting for the other service. Return with your private link.";
    $("commit").textContent = "Committed";
    for (const id of ["commit", "play", "slider"])
      ($(id) as HTMLButtonElement).disabled = true;
  } else if (mode === "Replay") {
    if (reviewing) {
      $("commit").textContent = "Back to review";
      $("turn").textContent = "Turn " + (base / 180 + 1) + " / 5";
      $("goal").textContent = reviewing.seat ? "Blue" : "Amber";
    }
    const denied = reviewing?.round.denied ?? online.history.at(-1)?.denied;
    $("tip").textContent = denied?.length
      ? "Depot full · Reschedule " + denied.join(", ")
      : "No deliveries refused";
  } else if (plan() && !errors.length && !pen)
    $("tip").textContent = online.review
      ? "Match complete · Open results"
      : online.practice
        ? "Practice · Blue follows a fixed schedule"
        : "Shared depots · Save your draft before leaving";
}

if ($("create") && token) {
  document
    .querySelectorAll<HTMLElement>(
      "header button:not([onclick='help()']):not([onclick='fileOp(1)']),#puzzle",
    )
    .forEach((el) => (el.hidden = true));
  mode = "Connecting";
  void syncMatch("view", true);
}
onresize = draw;
img.onload = draw;
img.src = "data:image/jpeg;base64,IMAGE";
refresh();
requestAnimationFrame(frame);
