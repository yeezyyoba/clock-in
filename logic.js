// Pure time calculations: no storage and no page access, so they can be tested alone.
// Sessions are { id, start, end } in milliseconds; end is null while clocked in.
// A goal is { start: "YYYY-MM-DD", end: "YYYY-MM-DD", hours }.

export const HOUR = 3600e3;

export function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(ms, days) {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function parseDate(text) {
  const [y, m, d] = text.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

const pad = (n) => String(n).padStart(2, "0");

export function dateValue(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dateTimeValue(ms) {
  const d = new Date(ms);
  return `${dateValue(ms)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const duration = (s, now) => Math.max(0, (s.end ?? now) - s.start);

export function worked(sessions, from, to, now) {
  return sessions.reduce(
    (sum, s) => sum + Math.max(0, Math.min(s.end ?? now, to) - Math.max(s.start, from)), 0);
}

export function workedToday(sessions, now) {
  const from = startOfDay(now);
  return worked(sessions, from, addDays(from, 1), now);
}

export function goalStatus(goal, sessions, now) {
  if (!goal) return null;
  const from = parseDate(goal.start);
  const to = addDays(parseDate(goal.end), 1);
  const target = goal.hours * HOUR;
  const done = worked(sessions, from, to, now);

  // The daily pace uses hours done before today, so it stays put while you work.
  const paceStart = Math.max(startOfDay(now), from);
  const doneBefore = worked(sessions, from, Math.min(paceStart, to), now);
  const daysLeft = Math.max(0, Math.round((to - paceStart) / (24 * HOUR)));
  return {
    done, target, daysLeft,
    remaining: Math.max(0, target - done),
    perDay: daysLeft ? Math.max(0, target - doneBefore) / daysLeft : 0,
    progress: Math.min(1, done / target),
    reached: done >= target,
    started: now >= from,
    ended: now >= to,
  };
}

/** Why this edited session can't be saved, or null if it is fine. */
export function sessionProblem(edited, sessions, now) {
  if (!Number.isFinite(edited.start) || (edited.end !== null && !Number.isFinite(edited.end))) {
    return "Fill in the date and time.";
  }
  if (edited.start > now || (edited.end ?? 0) > now) return "Times can't be in the future.";
  if (edited.end !== null && edited.end <= edited.start) {
    return "Clock out has to be after clock in.";
  }
  // Under a minute is ignored, because the pickers only show minutes.
  const others = sessions.filter((s) => s.id !== edited.id);
  const clash = others.some((s) => worked([s], edited.start, edited.end ?? now, now) >= 60e3);
  return clash ? "This overlaps hours you already have." : null;
}

export function clockText(ms) {
  const t = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
}

export function shortText(ms) {
  const m = Math.floor(Math.max(0, ms) / 60e3);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

export function goalText(s) {
  if (s.reached) return "Goal reached.";
  const left = shortText(Math.ceil(s.remaining / 60e3) * 60e3); // rounded up to a minute
  if (s.ended) return `The period has ended, ${left} short of the goal.`;
  const days = s.daysLeft === 1 ? "1 day" : `${s.daysLeft} days`;
  const pace = shortText(s.perDay);
  if (!s.started) return `Not started yet. ${pace} a day over ${days}.`;
  return `${left} to go. Aim for ${pace} a day, ${days} left with today.`;
}

/** Checks saved or imported data. Throws if it is not something this app wrote. */
export function parseData(text) {
  const raw = JSON.parse(text);
  if (!raw || !Array.isArray(raw.sessions)) throw new Error("Not a Clock In file");
  const isTime = (n) => Number.isFinite(n) && Math.abs(n) < 8e15;
  let running = 0;
  const sessions = raw.sessions.map((s, i) => {
    const end = s.end ?? null;
    if (!isTime(s.start) || (end !== null && (!isTime(end) || end < s.start))) {
      throw new Error("Unreadable hours");
    }
    if (end === null && ++running > 1) throw new Error("More than one running session");
    return { id: `s${i}-${s.start}`, start: s.start, end };
  });
  let goal = null;
  if (raw.goal) {
    const { start, end, hours } = raw.goal;
    const isDate = (d) => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d);
    if (!isDate(start) || !isDate(end) || end < start || !(hours > 0)) {
      throw new Error("Unreadable goal");
    }
    goal = { start, end, hours: Number(hours) };
  }
  return { sessions, goal };
}
