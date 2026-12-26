import * as L from "./logic.js";

const KEY = "clock-in-data";
const $ = (id) => document.getElementById(id);
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

let data = { sessions: [], goal: null };
let undoId = null;
let lastPress = 0;
let editing = null; // { id, start, end, isNew }

// ---------- Storage ----------

function load() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    if (text) data = L.parseData(text);
  } catch (error) {
    // Keep the unreadable copy instead of overwriting it on the next save.
    try { if (text) localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, text); } catch {}
    showError("Your saved hours could not be read. Import a backup if you have one.");
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    $("error").hidden = true;
  } catch {
    showError("Your last change could not be saved on this phone.");
  }
  render();
}

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = false;
}

// ---------- Clock ----------

const active = () => data.sessions.find((s) => s.end === null);

$("punch").addEventListener("click", () => {
  const now = Date.now();
  if (now - lastPress < 800) return; // an accidental double tap
  lastPress = now;
  const running = active();
  if (running) {
    running.end = Math.max(now, running.start);
    undoId = running.id;
  } else {
    data.sessions.push({ id: crypto.randomUUID(), start: now, end: null });
    undoId = null;
  }
  save();
});

$("undo").addEventListener("click", () => {
  const session = data.sessions.find((s) => s.id === undoId);
  undoId = null;
  if (session && !active()) session.end = null;
  save();
});

$("since").addEventListener("click", () => openEditor(active()));

// ---------- Drawing ----------

function tick() {
  const now = Date.now();
  const running = active();
  const status = L.goalStatus(data.goal, data.sessions, now);

  $("timer").textContent = L.clockText(running ? L.duration(running, now) : 0);
  $("today").textContent = L.shortText(L.workedToday(data.sessions, now));
  $("ring").style.strokeDasharray = `${status ? status.progress * 100 : 0} 100`;
  $("ringBox").toggleAttribute("data-empty", !status || status.progress === 0);
  $("goalFigure").hidden = !status;
  $("progress").hidden = !status;
  $("summary").textContent = status
    ? L.goalText(status) : "Set your dates and hours in the Goal tab.";
  if (status) {
    $("goalShort").textContent = `${L.shortText(status.done)} / ${L.shortText(status.target)}`;
    $("goalDone").textContent = L.shortText(status.done);
    $("goalTarget").textContent = `of ${L.shortText(status.target)}`;
    $("goalBar").value = status.progress;
    $("goalText").textContent = L.goalText(status);
  }
  for (const el of document.querySelectorAll("[data-live]")) {
    const ids = el.dataset.live.split(" ");
    const total = data.sessions.filter((s) => ids.includes(s.id))
      .reduce((sum, s) => sum + L.duration(s, now), 0);
    el.textContent = L.shortText(total);
  }
}

function render() {
  const running = active();
  document.body.classList.toggle("working", !!running);
  $("punchText").textContent = running ? "Clock out" : "Clock in";
  $("since").hidden = !running;
  $("idle").hidden = !!running;
  if (running) $("sinceText").textContent = `Since ${time(running.start)}`;
  $("undo").classList.toggle("off", !undoId);
  $("undo").disabled = !undoId;
  $("removeGoal").hidden = !data.goal;
  renderHistory();
  tick();
}

function renderHistory() {
  const days = new Map();
  for (const s of [...data.sessions].sort((a, b) => b.start - a.start)) {
    const day = L.startOfDay(s.start);
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  $("empty").hidden = days.size > 0;
  $("days").replaceChildren(...[...days].map(([day, sessions]) => {
    const section = document.createElement("section");
    const head = document.createElement("h2");
    const label = document.createElement("span");
    label.textContent = new Date(day)
      .toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    const total = document.createElement("span");
    total.dataset.live = sessions.map((s) => s.id).join(" ");
    head.append(label, total);
    const list = document.createElement("div");
    list.className = "card";
    for (const s of sessions) {
      const row = document.createElement("button");
      row.className = "row";
      const range = document.createElement("span");
      range.textContent = `${time(s.start)} – ${s.end === null ? "now" : time(s.end)}`;
      const length = document.createElement("span");
      length.className = "muted";
      length.dataset.live = s.id;
      row.append(range, length);
      row.addEventListener("click", () => openEditor(s));
      list.append(row);
    }
    section.append(head, list);
    return section;
  }));
}

// ---------- Editing hours ----------

function openEditor(session) {
  if (!session && session !== null) return;
  const now = Date.now();
  editing = session
    ? { ...session, isNew: false }
    : { id: crypto.randomUUID(), start: now - L.HOUR, end: now, isNew: true };
  $("editorTitle").textContent = editing.isNew ? "Add hours" : "Edit hours";
  $("startInput").value = L.dateTimeValue(editing.start);
  $("endRow").hidden = editing.end === null;
  $("endInput").value = editing.end === null ? "" : L.dateTimeValue(editing.end);
  $("deleteButton").hidden = editing.isNew;
  checkEditor();
  $("editor").showModal();
}

function editedSession() {
  // Keep the exact seconds when a time was not touched.
  const read = (input, original) =>
    input.value === L.dateTimeValue(original) ? original : new Date(input.value).getTime();
  return {
    id: editing.id,
    start: read($("startInput"), editing.start),
    end: editing.end === null ? null : read($("endInput"), editing.end),
  };
}

function checkEditor() {
  const edited = editedSession();
  const problem = L.sessionProblem(edited, data.sessions, Date.now());
  $("editorNote").textContent = problem
    ?? (edited.end === null ? "" : `Total ${L.shortText(edited.end - edited.start)}`);
  $("editorNote").classList.toggle("bad", !!problem);
  $("saveButton").disabled = !!problem;
  return problem ? null : edited;
}

$("startInput").addEventListener("input", checkEditor);
$("endInput").addEventListener("input", checkEditor);
$("addButton").addEventListener("click", () => openEditor(null));
$("cancelButton").addEventListener("click", () => $("editor").close());

$("editorForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const edited = checkEditor();
  if (!edited) return;
  data.sessions = [...data.sessions.filter((s) => s.id !== edited.id), edited];
  undoId = null;
  $("editor").close();
  save();
});

$("deleteButton").addEventListener("click", () => {
  if (!confirm("Delete these hours?")) return;
  data.sessions = data.sessions.filter((s) => s.id !== editing.id);
  undoId = null;
  $("editor").close();
  save();
});

// ---------- Goal ----------

function fillGoal() {
  const now = Date.now();
  $("goalStart").value = data.goal?.start ?? L.dateValue(now);
  $("goalEnd").value = data.goal?.end ?? L.dateValue(L.addDays(now, 29));
  $("goalHours").value = data.goal?.hours ?? "";
  checkGoal();
}

function checkGoal() {
  const start = $("goalStart").value;
  const end = $("goalEnd").value;
  const hours = Number($("goalHours").value.replace(",", "."));
  const backwards = start && end && end < start;
  const saved = data.goal && data.goal.start === start && data.goal.end === end
    && data.goal.hours === hours;
  $("goalNote").textContent = backwards ? "The end date is before the start date."
    : "Hours from the start date to the end date count, with both days included.";
  $("goalNote").classList.toggle("bad", !!backwards);
  const valid = start && end && !backwards && hours > 0 && hours < 1e5;
  $("saveGoal").disabled = !valid || !!saved;
  $("saveGoal").textContent = saved ? "Saved" : "Save goal";
  return valid ? { start, end, hours } : null;
}

for (const id of ["goalStart", "goalEnd", "goalHours"]) $(id).addEventListener("input", checkGoal);

$("goalForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const goal = checkGoal();
  if (!goal) return;
  data.goal = goal;
  document.activeElement?.blur();
  save();
  fillGoal();
});

$("removeGoal").addEventListener("click", () => {
  if (!confirm("Remove this goal? Your hours stay.")) return;
  data.goal = null;
  save();
  fillGoal();
});

// ---------- Backup ----------

$("exportButton").addEventListener("click", async () => {
  const name = `clock-in-backup-${L.dateValue(Date.now())}.json`;
  const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
});

$("importInput").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  let imported;
  try {
    imported = L.parseData(await file.text());
  } catch {
    alert("That file isn't a Clock In backup.");
    return;
  }
  const count = data.sessions.length;
  if (count && !confirm(`Replace the ${count} saved entries on this phone with the backup?`)) return;
  data = imported;
  undoId = null;
  save();
  fillGoal();
});

// ---------- Tabs and start-up ----------

for (const tab of document.querySelectorAll("nav button")) {
  tab.addEventListener("click", () => {
    for (const other of document.querySelectorAll("nav button")) {
      const on = other === tab;
      if (on) other.setAttribute("aria-current", "page");
      else other.removeAttribute("aria-current");
      $(other.dataset.tab).hidden = !on;
    }
    scrollTo(0, 0);
  });
}

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
$("install").hidden = !isIPhone || navigator.standalone === true;

addEventListener("storage", (event) => {
  if (event.key === KEY) { load(); render(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register("sw.js").catch(() => {});

load();
render();
fillGoal();
setInterval(tick, 1000);
