"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM } = require("jsdom");
const acorn = require("acorn");
const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const published = process.argv.includes("--published");
const app = {
  domain: {},
  data: {
    calendars: { schedules: {} },
    struggleDays: [],
    majorFestivals: { years: {} },
    languages: [],
  },
  services: {},
  ui: {},
  i18n: {
    language: "en",
    t: (key) => key,
    date: String,
    number: String,
    plural: String,
  },
};
const context = vm.createContext({
  WorkTimeApp: app,
  crypto: require("node:crypto"),
  URL,
  structuredClone,
});
for (const file of [
  "domain/time",
  "domain/state",
  "domain/calendar",
  "domain/records",
  "domain/schedule",
  "domain/preferences",
  "domain/agenda",
  "domain/validation",
  "archive",
  "services/application",
])
  vm.runInContext(
    read((published ? "_site/" : "") + "assets/js/" + file + ".js"),
    context,
    {
      filename: file,
    },
  );
const source = read((published ? "_site/" : "") + "assets/js/ui/agenda.js");
vm.runInContext(
  published ? read("_site/assets/js/ui/agenda-feature.min.js") : source,
  context,
);
const rules = app.domain.agenda;
const repeat = {
  mode: "daily",
  interval: 1,
  count: 3,
  days: [1],
  nth: 1,
  weekday: 1,
  until: "",
};
const work = (date) =>
  ["2026-12-12", "2026-12-15", "2026-12-16"].includes(date);
const dates = (start, patch) =>
  Array.from(rules.datesFor(start, { ...repeat, ...patch }, work));
assert.deepEqual(dates("2026-12-30", { interval: 2 }), [
  "2026-12-30",
  "2027-01-01",
  "2027-01-03",
]);
assert.deepEqual(dates("2026-12-11", { mode: "workday" }), [
  "2026-12-12",
  "2026-12-15",
  "2026-12-16",
]);
assert.deepEqual(
  dates("2026-12-11", { mode: "workday", interval: 2, until: "2026-12-16" }),
  ["2026-12-12", "2026-12-16"],
);
assert.deepEqual(
  dates("2026-12-08", { mode: "weekly", days: [1, 3], interval: 2 }),
  ["2026-12-09", "2026-12-21", "2026-12-23"],
);
assert.deepEqual(dates("2026-01-31", { mode: "monthly" }), [
  "2026-01-31",
  "2026-03-31",
  "2026-05-31",
]);
assert.deepEqual(dates("2026-12-01", { mode: "ordinal", nth: 2, weekday: 1 }), [
  "2026-12-14",
  "2027-01-11",
  "2027-02-08",
]);
assert.deepEqual(dates("2024-02-29", { mode: "yearly" }), [
  "2024-02-29",
  "2028-02-29",
  "2032-02-29",
]);
assert.equal(dates("2026-01-01", { count: 2000 }).length, 2000);
for (const invalid of [
  { mode: "weekly", days: [] },
  { interval: 0 },
  { count: 2001 },
  { count: 0 },
  { until: "2026-01-01" },
  { until: "2050-01-01" },
])
  assert.throws(() => dates("2026-12-01", invalid));
const now = "2026-12-10T00:00:00Z";
const seed = {
  id: "seed",
  title: "Review",
  note: "Meeting notes",
  date: "2026-12-11",
  endDate: "2026-12-12",
  start: "22:00",
  end: "00:00",
  allDay: false,
  status: "pending",
  createdAt: now,
  updatedAt: now,
};
const item = { ...seed, category: "Team", color: "#4080aa", priority: "high" };
let id = 0;
const uuid = () => String(++id);
const series = rules.plan([], null, item, "one", repeat, work, uuid).upsert;
assert.equal(new Set(series.map((entry) => entry.id)).size, 3);
assert.equal(series[2].endDate, "2026-12-14");
assert.equal(series[0].id, "seed");
series[2] = rules.validate({ ...series[2], status: "completed" });
const state = app.domain.state.defaultState();
state.agenda = series;
const encoded = JSON.stringify(app.services.archive.encode(state));
const restored = app.services.archive.decode(JSON.parse(encoded)).agenda;
assert.equal(restored[0].color, "#4080aa");
assert.equal(restored[0].category, "Team");
assert.equal(restored[0].priority, "high");
assert.equal(restored[2].series.id, restored[0].series.id);
assert.equal(restored[2].completed, true);
assert.equal(rules.validate(seed).completed, false);
assert.throws(() => rules.validate({ ...item, color: "red;display:none" }));
assert.throws(() => rules.validate({ ...item, priority: "other" }));
assert.throws(() =>
  rules.validate({
    ...item,
    series: { id: "x", index: 0, rule: { ...repeat, interval: 0 } },
  }),
);
assert.equal(
  rules.search(series, {
    text: " REVIEW ",
    category: "Team",
    status: "pending",
    priority: "high",
  }).length,
  2,
);
assert.equal(
  rules.search(series, {
    text: "NOTES",
    from: "2026-12-12",
    to: "2026-12-12",
  })[0].id,
  series[1].id,
);
assert.equal(rules.search(series, { from: "2026-12-14" }).length, 0);
assert.equal(
  rules.search([seed], { priority: "normal", category: " " }).length,
  1,
);
const old = series[1];
const moved = { ...rules.moveTo(old, "2026-12-31"), title: "Moved" };
const plan = (scope, rule = repeat) =>
  rules.plan(series, old, moved, scope, rule, work, uuid);
assert.equal(plan("one").upsert.length, 1);
const future = plan("future").upsert;
assert.equal(future.length, 2);
assert.equal(future[1].endDate, "2027-01-02");
assert.equal(future[1].status, "completed");
assert.equal(plan("all").upsert[0].date, "2026-12-30");
const split = plan("future", { ...repeat, count: 1 });
assert.equal(split.remove[0], series[2].id);
assert.notEqual(split.focus.series.id, series[0].series.id);
assert.equal(rules.members(series, old, "future").length, 2);
assert.equal(rules.members(series, old, "all").length, 3);

const weekly = { ...repeat, mode: "weekly", days: [1, 3] };
const instances = rules.plan([], null, item, "one", weekly, work, uuid).upsert;
instances[1] = rules.move(instances[1], 1);
instances.pop();
const renamed = rules.plan(
  instances,
  instances[0],
  { ...instances[0], title: "Renamed" },
  "all",
  { ...weekly, days: [3, 1], nth: 2 },
  work,
  uuid,
);
assert.deepEqual(
  renamed.upsert.map((entry) => [entry.date, entry.series.id, entry.title]),
  instances.map((entry) => [entry.date, entry.series.id, "Renamed"]),
);

async function verify() {
  let fail = false,
    writes = 0;
  const owner = app.services.application.createState({
    state: { days: {}, agenda: [] },
    persistence: {
      commit(state, patch) {
        writes++;
        assert(patch.agenda);
        return { persisted: !fail };
      },
    },
  });
  await owner.changeAgenda({ upsert: series });
  assert.equal(writes, 1);
  const snapshot = owner.state;
  fail = true;
  assert.equal((await owner.changeAgenda(split)).persisted, false);
  assert.equal(owner.state, snapshot);
  fail = false;
  const remove = series.map((entry) => entry.id);
  await owner.changeAgenda({ remove });
  assert.equal(owner.state.agenda.length, 0);
  await owner.changeAgenda({ upsert: series, restore: true });
  assert.equal(owner.state.agenda.length, 3);
  assert.throws(() => owner.changeAgenda({ upsert: series, restore: true }));
  assert.throws(() => owner.changeAgenda({ upsert: [item, item] }));
  assert.equal(writes, 4);
  const ast = acorn.parse(source, { ecmaVersion: "latest" });
  const functions = ast.body.find(
    (node) => node.expression?.left?.property?.name === "createAgenda",
  ).expression.right.body.body;
  let selectedDate;
  Object.assign(context, {
    application: owner,
    model: {
      get state() {
        return owner.state;
      },
      today: "2026-12-11",
    },
    rules,
    busy: false,
    perform: async (fn) => (await fn()).persisted,
    select: (date) => {
      selectedDate = date;
    },
    itemMenu: { close() {} },
    isWorkday: work,
  });
  app.services.archive = { uuid };
  const commands = vm.runInContext(
    functions
      .filter((node) => ["quickAction", "applyAction"].includes(node.id?.name))
      .map((node) => source.slice(node.start, node.end))
      .join("\n") + "\n({quickAction,applyAction})",
    context,
  );
  await commands.quickAction(series[2].id, "duplicate");
  assert.equal(owner.state.agenda.at(-1).status, "pending");
  assert(!owner.state.agenda.at(-1).series);
  await commands.quickAction("seed", "nextWorkday");
  assert.equal(selectedDate, "2026-12-12");
  assert.equal(owner.state.agenda[0].endDate, "2026-12-13");
  await commands.applyAction(owner.state.agenda, { kind: "statusCompleted" });
  assert(owner.state.agenda.every((entry) => entry.completed));
  const dom = new JSDOM(
    '<section id="agendaDayDetails"><div id="agendaListActions"></div><div id="agendaCreate"></div><div id="agendaTools"></div><div id="agendaList"></div><span id="agendaListCount"></span></section>',
  );
  let tools, list, applied, toolbar;
  app.ui.workspaceViews = {
    AgendaToolbar(host, props) {
      toolbar = props;
      host.innerHTML =
        '<button data-agenda-tool="search"></button><button data-agenda-tool="multi"></button>';
    },
    AgendaTools(_host, props) {
      tools = props;
    },
    AgendaList(_host, props) {
      list = props;
    },
  };
  const controller = app.ui.createAgendaDayList({
    element: (id) => dom.window.document.getElementById(id),
    labelTime: (entry) => entry.start,
    statusLabel: String,
    categories: () => [],
    apply: async (entries) => {
      applied = entries;
      return true;
    },
  });
  const many = Array.from({ length: 100 }, (_, i) => ({
    ...item,
    id: String(i),
  }));
  controller.render(seed.date, [seed], false, many);
  controller.tool("search");
  assert(
    toolbar.searching &&
      dom.window.document.getElementById("agendaCreate").hidden,
  );
  assert.equal(list.items.length, 80);
  assert.equal(tools.matches, 100);
  list.more();
  assert.equal(list.items.length, 100);
  const last = list.items.at(-1);
  controller.begin("setPriority", last);
  assert.equal(list.items.at(-1).id, last.id);
  assert(list.selection.has(last.id));
  controller.tool("multi");
  tools.update({ text: "missing" });
  assert.equal(list.items.length, 0);
  tools.update({ text: "review" });
  controller.tool("multi");
  assert(toolbar.selecting && !tools.search);
  controller.escape({ key: "Escape", preventDefault() {} });
  assert(!toolbar.selecting && toolbar.searching);
  assert.equal(tools.search.text, "review");
  controller.tool("multi");
  tools.selectAll();
  await tools.apply();
  assert.equal(applied.length, 100);
  controller.tool("search");
  assert.equal(list.items.length, 1);
  dom.window.close();
  console.log(
    "Agenda recurrence, search, bulk selection, quick actions and atomic persistence passed.",
  );
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
