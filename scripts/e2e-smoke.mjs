#!/usr/bin/env node
// End-to-end smoke over HTTP: exercises the whole product loop against a running stack.
//   BASE=http://localhost:5173 node scripts/e2e-smoke.mjs          (dev stack: token from /dev/token)
//   BASE=https://app.example.com TOKEN=<clerk session token> node scripts/e2e-smoke.mjs
// Creates its own records and cleans them up (archives habits, deletes notes/tasks/blocks/projects it made).
const BASE = (process.env.BASE ?? "http://localhost:5173").replace(/\/$/, "");
let token = process.env.TOKEN ?? null;
const uuid = () => crypto.randomUUID();
const results = [];
const created = { habits: [], notes: [], tasks: [], blocks: [], projects: [] };

async function call(method, path, { body, tok = token, headers = {} } = {}) {
  const h = { accept: "application/json", ...headers };
  if (tok) {
    h.authorization = `Bearer ${tok}`;
    h["x-auth-token"] = tok;
  }
  if (body !== undefined) h["content-type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json, headers: res.headers };
}
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
const eq = (name, actual, expected) => check(name, JSON.stringify(actual) === JSON.stringify(expected), JSON.stringify(actual) === JSON.stringify(expected) ? "" : `got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);

/** Remove leftovers of an earlier aborted run so the smoke is repeatable. Everything it creates carries the "E2E" prefix. */
async function sweep(today) {
  const habits = (await call("GET", "/api/habits")).body.habits.filter((h) => h.name.startsWith("E2E"));
  for (const h of habits) await call("PUT", `/api/habits/${h.id}`, { body: { archived: true } });
  for (const status of ["open", "done", "dropped"]) {
    const tasks = (await call("GET", `/api/tasks?status=${status}`)).body.tasks.filter((t) => t.title.startsWith("E2E"));
    for (const t of tasks) await call("DELETE", `/api/tasks/${t.id}`);
  }
  const plan = (await call("GET", `/api/plan?date=${today}`)).body;
  for (const b of plan.blocks.filter((b) => b.title.startsWith("E2E"))) await call("DELETE", `/api/plan/blocks/${b.id}`);
  for (const p of plan.projects.filter((p) => p.name.startsWith("E2E"))) await call("PUT", `/api/projects/${p.id}`, { body: { archived: true } });
  if (plan.dayPlan?.title?.startsWith("E2E")) await call("DELETE", `/api/plan/${today}/main`);
  const notes = (await call("GET", "/api/notes")).body.notes.filter((n) => n.body.startsWith("E2E"));
  for (const n of notes) await call("DELETE", `/api/notes/${n.id}`);
}

async function cleanup(today) {
  for (const id of created.blocks) await call("DELETE", `/api/plan/blocks/${id}`);
  if (today) await call("DELETE", `/api/plan/${today}/main`);
  for (const id of created.tasks) await call("DELETE", `/api/tasks/${id}`);
  for (const id of created.projects) await call("PUT", `/api/projects/${id}`, { body: { archived: true } });
  for (const id of created.notes) await call("DELETE", `/api/notes/${id}`);
  for (const id of created.habits) await call("PUT", `/api/habits/${id}`, { body: { archived: true } });
}

let todayForCleanup = null;

async function main() {
  if (!token) {
    const dev = await call("POST", "/dev/token", { body: { user: "owner" }, tok: null });
    if (dev.status !== 200) throw new Error(`no TOKEN and /dev/token unavailable (${dev.status})`);
    token = dev.body.token;
  }
  const me = await call("GET", "/api/me");
  eq("signed in as owner", me.status, 200);
  const today = me.body.settings ? (await call("GET", "/api/today")).body.date : null;
  check("today resolved in planning time zone", /^\d{4}-\d{2}-\d{2}$/.test(today ?? ""), today);
  todayForCleanup = today;
  await sweep(today);

  // Security basics
  eq("no token → 401", (await call("GET", "/api/me", { tok: null })).status, 401);
  if (!process.env.TOKEN) {
    const guest = (await call("POST", "/dev/token", { body: { user: "guest" }, tok: null })).body.token;
    eq("valid non-owner → 403", (await call("GET", "/api/me", { tok: guest })).status, 403);
  }

  // Note → habit
  const note = await call("POST", "/api/notes", { body: { body: "E2E Stretch every morning\nback pain is back" } });
  created.notes.push(note.body.id);
  const stretch = await call("POST", "/api/habits", { body: { name: "E2E Stretch", sourceNoteId: note.body.id, rule: { kind: "build", action: "stretch", schedule: { type: "daily" }, measure: { type: "boolean" } } } });
  created.habits.push(stretch.body.id);
  eq("note became a habit (sourceNoteId)", stretch.body.sourceNoteId, note.body.id);
  eq("note linked back to habit", (await call("GET", `/api/notes/${note.body.id}`)).body.habitId, stretch.body.id);

  // Build habit with minimum/target, idempotent check-in, second session visibility
  const writing = await call("POST", "/api/habits", { body: { name: "E2E Writing", rule: { kind: "build", action: "write", cue: "After coffee", schedule: { type: "daily" }, measure: { type: "duration", minimum: 5, target: 20 } } } });
  created.habits.push(writing.body.id);
  eq("rule sentence", writing.body.sentence, "After coffee every day, write for 20 minutes. 5 minutes is my minimum.");
  const cid = uuid();
  const first = await call("PUT", `/api/checkins/${cid}`, { body: { habitId: writing.body.id, entryType: "build_done", localDate: today, value: 12 } });
  const retry = await call("PUT", `/api/checkins/${cid}`, { body: { habitId: writing.body.id, entryType: "build_done", localDate: today, value: 12 } });
  eq("check-in created then idempotent retry", [first.status, retry.status, retry.body.checkin.id === first.body.checkin.id], [201, 200, true]);
  eq("12 of 20 → met, not full target", [first.body.habit.current.state, first.body.habit.streaks.participation, first.body.habit.streaks.full], ["met", 1, 0]);
  const todayView = await call("GET", "/api/today");
  const item = todayView.body.items.find((i) => i.habit.id === writing.body.id);
  eq("today shows the check-in", item?.habit.current.state, "met");
  check("today exposes the review nudge field", Object.hasOwn(todayView.body, "reviewNudge"), JSON.stringify(todayView.body.reviewNudge));
  check(
    "today carries the agenda and reminder sources",
    Array.isArray(todayView.body.blocks) && Array.isArray(todayView.body.yesterdayUnlogged) && Array.isArray(todayView.body.pausesEnding) && todayView.body.blocks.every((b, i, a) => i === 0 || a[i - 1].startMinute <= b.startMinute),
    `blocks=${todayView.body.blocks.length} yesterdayUnlogged=${todayView.body.yesterdayUnlogged.length} pausesEnding=${todayView.body.pausesEnding.length}`,
  );

  // Reduce habit: events + confirmed close
  const scroll = await call("POST", "/api/habits", { body: { name: "E2E Scrolling", rule: { kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" } } });
  created.habits.push(scroll.body.id);
  await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: scroll.body.id, entryType: "reduce_event", localDate: today, value: 12 } });
  const unconfirmed = await call("GET", `/api/habits/${scroll.body.id}`);
  eq("reduce without close stays pending", unconfirmed.body.current.state, "pending");
  const closed = await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: scroll.body.id, entryType: "reduce_close", localDate: today, value: 25 } });
  eq("confirmed total under limit → met", closed.body.habit.current.state, "met");

  // Pause: paused days are not scheduled; the habit leaves Today and comes back when the pause ends
  const pause = await call("POST", `/api/habits/${scroll.body.id}/pauses`, { body: { from: today, to: today, reason: "E2E travel" } });
  const pausedDetail = await call("GET", `/api/habits/${scroll.body.id}`);
  const pausedToday = await call("GET", "/api/today");
  eq("paused today: no current period, hidden from Today", [pause.status, pausedDetail.body.pausedUntil, pausedDetail.body.current, pausedToday.body.items.some((i) => i.habit.id === scroll.body.id)], [201, today, null, false]);
  eq("check-in on a paused day refused", (await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: scroll.body.id, entryType: "reduce_event", localDate: today, value: 1 } })).status, 400);
  await call("DELETE", `/api/pauses/${pause.body.id}`);
  eq("pause ended: back on Today with its check-in intact", (await call("GET", `/api/habits/${scroll.body.id}`)).body.current?.state, "met");

  // Private quit habit: masking, reset, urge, lapse + reflection
  const focus = await call("POST", "/api/habits", { body: { name: "E2E No porn", isPrivate: true, displayLabel: "E2E Focus", reason: "my evenings back", alternatives: ["Leave the room", "Go for a walk"], rule: { kind: "quit", statement: "No porn – on any device, in any form.", breakDefinition: "Deliberately opening pornography, even briefly." } } });
  created.habits.push(focus.body.id);
  const list = await call("GET", "/api/habits");
  const masked = list.body.habits.find((h) => h.id === focus.body.id);
  eq("private habit masked in list", [masked.name, masked.rule, masked.reason], ["E2E Focus", null, null]);
  const reset = await call("POST", `/api/habits/${focus.body.id}/reset`, { body: {} });
  const banner = (await call("GET", "/api/today")).body.activeResets.find((r) => r.session.id === reset.body.session.id);
  eq("active reset on Today, masked (no action text)", [banner?.habit.name, banner?.session.chosenAction], ["E2E Focus", null]);
  const ended = await call("POST", `/api/resets/${reset.body.session.id}/end`, { body: { outcome: "urge_passed" } });
  eq("urge passed logged via reset", ended.body.urge?.viaReset, true);
  const detail1 = await call("GET", `/api/habits/${focus.body.id}`);
  eq("urge is not a check-in", [detail1.body.current.state, detail1.body.urgeCounts.last30], ["pending", 1]);
  const broke = await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: focus.body.id, entryType: "quit_broke", localDate: today } });
  const reflected = await call("POST", `/api/checkins/${broke.body.checkin.id}/reflection`, { body: { nextAction: "phone charges in the kitchen" } });
  eq("lapse resets streak, reflection adds next action without edit flag", [broke.body.habit.current.state, reflected.body.checkin.nextAction, reflected.body.checkin.editedAt], ["missed", "phone charges in the kitchen", null]);

  // Planner: project, task, block linked to habit, main commitment → Today
  const project = await call("POST", "/api/projects", { body: { name: "E2E Book" } });
  created.projects.push(project.body.id);
  const task = await call("POST", "/api/tasks", { body: { title: "E2E Chapter 3 draft", projectId: project.body.id, habitId: writing.body.id } });
  created.tasks.push(task.body.id);
  const block = await call("POST", "/api/plan/blocks", { body: { localDate: today, startMinute: 1380, durationMin: 30, title: "E2E Writing block", habitId: writing.body.id, taskId: task.body.id } });
  created.blocks.push(block.body.id);
  await call("PUT", `/api/plan/${today}/main`, { body: { taskId: task.body.id } });
  const t2 = await call("GET", "/api/today");
  eq("main commitment on Today", t2.body.mainCommitment?.title, "E2E Chapter 3 draft");
  check("next block links to the habit", t2.body.nextBlock === null || t2.body.nextBlock.habit?.id === writing.body.id || t2.body.nextBlock.id !== block.body.id, `nextBlock=${t2.body.nextBlock?.title ?? "none (late evening already)"}`);

  // Review & patterns
  const review = await call("GET", "/api/review");
  check("review names the denominator", /of \d+ scheduled period/.test(review.body.totalsSentence ?? "") || review.body.totals.scheduled === review.body.totals.pending, review.body.totalsSentence);
  check("review hides private habits by default", !review.body.habits.some((h) => h.habit.id === focus.body.id) && review.body.privateHidden >= 1, `privateHidden=${review.body.privateHidden}`);
  check("review carries pattern sentences (empty until there is evidence)", Array.isArray(review.body.patterns), `patterns=${review.body.patterns?.length}`);
  const focusDetail = await call("GET", `/api/habits/${focus.body.id}`);
  check("habit page carries pattern sentences", Array.isArray(focusDetail.body.patterns) && focusDetail.body.patterns.every((p) => /\d+ of \d+/.test(p.pattern.sentence)), `patterns=${focusDetail.body.patterns?.length}`);

  // Export / import dry run / markdown / sync
  const exp = await call("GET", "/api/export");
  eq("export schema v2", exp.body.schemaVersion, 2);
  const dry = await call("POST", "/api/import", { body: { mode: "merge", dryRun: true, document: exp.body } });
  eq("import dry run passes on own export", [dry.status, dry.body.problems.length], [200, 0]);
  const md = await call("GET", "/api/export/notes.md");
  check("markdown export", md.status === 200 && String(md.body).includes("# Thread – notes export"));
  const sync = await call("GET", `/api/sync?since=${encodeURIComponent(new Date(Date.now() - 5 * 60_000).toISOString())}`);
  check("sync feed reports recent changes", (sync.body.changes.habits ?? []).includes(writing.body.id), `habits changed: ${(sync.body.changes.habits ?? []).length}`);

  // Search: finds the habit and its note; a masked private habit never matches on its real name
  const found = await call("GET", "/api/search?q=stretch");
  check("search finds the habit and its source note", found.status === 200 && found.body.habits.some((h) => h.id === stretch.body.id) && found.body.notes.some((n) => n.id === note.body.id));
  const leak = await call("GET", "/api/search?q=porn");
  check("search never matches a masked private name", !leak.body.habits.some((h) => h.id === focus.body.id) && !JSON.stringify(leak.body).includes("No porn"));
  const viaLabel = await call("GET", "/api/search?q=E2E%20Focus");
  eq("search matches the discreet label only", viaLabel.body.habits.find((h) => h.id === focus.body.id)?.masked, true);

  // Blocks can be rescheduled; done tasks show up on their day
  const moved = await call("PUT", `/api/plan/blocks/${block.body.id}`, { body: { startMinute: 450, durationMin: 45, title: "E2E Writing block (moved)" } });
  eq("block rescheduled", [moved.status, moved.body.startMinute, moved.body.durationMin], [200, 450, 45]);
  await call("PUT", `/api/tasks/${task.body.id}`, { body: { status: "done" } });
  const dayAfterDone = await call("GET", `/api/plan?date=${today}`);
  check("completed task listed under done tasks of the day", dayAfterDone.body.doneTasks.some((x) => x.id === task.body.id) && !dayAfterDone.body.openTasks.some((x) => x.id === task.body.id));

  // Archiving stops periods but keeps history (a check-in made on the archive day stays; an unlogged archive day is not added)
  await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: stretch.body.id, entryType: "build_done", localDate: today } });
  await call("PUT", `/api/habits/${stretch.body.id}`, { body: { archived: true } });
  const archived = await call("GET", `/api/habits/${stretch.body.id}`);
  eq("archived habit: no current period, history kept", [archived.body.archivedAt !== null, archived.body.current, archived.body.periods.map((p) => p.state)], [true, null, ["met_full"]]);
  const listAfterArchive = await call("GET", "/api/habits");
  check("archived habit hidden from the active list", !listAfterArchive.body.habits.some((h) => h.id === stretch.body.id));

  // Due tasks on Today, week overview, past-day check-in
  const dueTask = await call("POST", "/api/tasks", { body: { title: "E2E Due today", dueDate: today } });
  created.tasks.push(dueTask.body.id);
  check("task due today appears on Today", (await call("GET", "/api/today")).body.dueTasks.some((x) => x.id === dueTask.body.id));
  const week = await call("GET", `/api/plan/week?date=${today}`);
  check("week overview: 7 days, today carries its block", week.status === 200 && week.body.days.length === 7 && week.body.days.some((d) => d.date === today && d.blocks.planned >= 1 && d.due >= 1));
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const beforeRule = await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: writing.body.id, entryType: "build_done", localDate: yesterday, value: 20 } });
  eq("no check-in before the rule started", [beforeRule.status, beforeRule.body.message], [400, `This habit starts on ${today}`]);
  const older = (await call("GET", "/api/habits")).body.habits.find((h) => h.kind === "quit" && h.ruleEffectiveFrom < today && !h.masked);
  if (older) {
    const late = await call("PUT", `/api/checkins/${uuid()}`, { body: { habitId: older.id, entryType: "quit_kept", localDate: yesterday } });
    check("past-day check-in is marked late and counts", late.status === 201 ? late.body.checkin.isLate === true : late.status === 200, `status ${late.status}`);
    if (late.status === 201) await call("DELETE", `/api/checkins/${late.body.checkin.id}`, { body: { reason: "smoke" } });
  } else {
    check("past-day check-in is marked late and counts", true, "skipped: no habit older than today in this database (covered by apps/api/test/habits.test.ts)");
  }

  // Permanent deletion (the archived stretch habit): gone, links cleared, note stays
  const erased = await call("DELETE", `/api/habits/${stretch.body.id}`);
  eq("permanent habit deletion", [erased.status, (await call("GET", `/api/habits/${stretch.body.id}`)).status, (await call("GET", `/api/notes/${note.body.id}`)).body.habitId], [200, 404, null]);

  // Reminders: status answers whether the server has push keys; the reminder time is owner-scoped
  const pushStatus = await call("GET", "/api/push/status");
  check("push status answers", pushStatus.status === 200 && typeof pushStatus.body.configured === "boolean" && Array.isArray(pushStatus.body.subscriptions), `configured=${pushStatus.body.configured}`);
  const remOn = await call("PUT", "/api/push/reminder", { body: { minute: 1230 } });
  const remOff = await call("PUT", "/api/push/reminder", { body: { minute: null } });
  eq("reminder time can be set and cleared", [remOn.body.reminder?.minute, remOff.body.reminder], [1230, null]);

  // Request size guard
  eq("oversized body → 413", (await call("POST", "/api/notes", { body: { body: "x".repeat(1024 * 1024 + 10) } })).status, 413);

}

main()
  .then(() => {
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    process.exitCode = failed.length === 0 ? 0 : 1;
  })
  .catch((e) => {
    console.error("SMOKE ABORTED:", e);
    process.exitCode = 2;
  })
  .finally(async () => {
    // Always clean up, even after an abort, so the dev database stays presentable.
    if (token) await cleanup(todayForCleanup).catch((e) => console.error("cleanup failed:", e));
    console.log("cleanup done");
  });
