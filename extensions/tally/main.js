/*
 * Tally's main half. It adds one route, GET /extensions/tally/api/totals: for each person, how many
 * tasks they sent me and what my runs for them cost. It reads everything through spot.api, the
 * same desk API the screens use. Its tally, every task sent to me, is the count on its menu item;
 * whenever a task, a run or a person changes it counts again, and tells its own page the new
 * totals (its own event, "tally:totals").
 */

/** Each person who sent me something, or anyone on the hub but me; the most tasks first. */
async function totals(spot) {
  const state = await spot.api("GET", "/api/state");
  const me = state.me;
  if (!me) return [];
  const [tasks, runs] = await Promise.all([
    spot.api("GET", "/api/tasks"),
    spot.api("GET", "/api/runs"),
  ]);
  const rows = state.people.map((person) => ({
    person,
    // Me: the page names me "You", as Spot's screens do (unit S37).
    mine: person.id === me.id,
    // Sent to me and not taken back.
    tasks: tasks.filter(
      (task) => task.from === person.id && task.to === me.id && task.status !== "withdrawn",
    ).length,
    // What my agent's runs for them cost, in dollars.
    costUsd: runs
      .filter((run) => run.from === person.id)
      .reduce((sum, run) => sum + (run.costUsd ?? 0), 0),
  }));
  return rows
    .filter((row) => row.person.id !== me.id || row.tasks > 0 || row.costUsd > 0)
    .sort(
      (a, b) =>
        b.tasks - a.tasks || b.costUsd - a.costUsd || a.person.name.localeCompare(b.person.name),
    );
}

/** Counts again: the menu item's count, and the totals for its page. */
async function recount(spot) {
  const rows = await totals(spot);
  spot.badge(rows.reduce((sum, row) => sum + row.tasks, 0));
  spot.emit("totals", rows);
}

export function activate(spot) {
  spot.route("GET", "totals", () => totals(spot));
  let counting = Promise.resolve();
  const again = () => {
    counting = counting.then(() => recount(spot)).catch((error) => spot.log(error.message));
  };
  for (const event of ["task", "run", "state"]) spot.on(event, again);
  again();
}
