const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../site/analysis.js");

const debt = { unit: "% del PIL", decimals: 1, change: "points", good: "down",
  series: { IT: [["2022", 138.4], ["2023", 134, "b"], ["2025", 136.7]], DE: [["2023", 61.8], ["2025", 62.8]] } };
const births = { unit: "migliaia", decimals: 1, change: "percent", good: "neutral", series: {} };

test("numeri all'italiana", () => {
  assert.equal(A.number(1234567.891, 2), "1.234.567,89");
  assert.equal(A.number(1960.4, 0), "1.960");
  assert.equal(A.number(-0.04, 1, true), "0,0");
  assert.equal(A.number(-2.4, 1, true), "−2,4");
  assert.equal(A.number(null), "n.d.");
  assert.equal(A.withUnit(136.7, debt), "136,7% del PIL");
});
test("variazioni e giudizio", () => {
  assert.equal(A.change(400, 300, births), -25);
  assert.equal(A.changeText(136.7 - 134.3, debt), "+2,4 p.p.");
  assert.equal(A.verdict(134.3, 136.7, debt), "Peggiora");
  assert.equal(A.trend(134.3, 136.7, debt), "In crescita");
  assert.equal(A.verdict(134.3, 134.34, debt), "Stabile");
  assert.equal(A.verdict(400, 300, births), "Non valutato");
  assert.equal(A.trend(400, 300, births), "In diminuzione");
  assert.equal(A.verdict(null, 3, debt), "n.d.");
  assert.equal(A.change(null, 3, debt), null);
});
test("gli anni mancanti non producono variazioni", () => {
  const rows = A.yearlyChange(debt, "IT", "2021", "2025");
  assert.deepEqual(rows.map(r => r[0]), ["2023"]);
});
test("interruzioni solo dentro il periodo", () => {
  assert.deepEqual(A.breaks(debt, "IT", "2022", "2025"), ["2023"]);
  assert.deepEqual(A.breaks(debt, "IT", "2023", "2025"), []);
});
test("crescita media e anni in comune", () => {
  assert.ok(Math.abs(A.averageGrowth(100, 121, 2) - 10) < 1e-9);
  assert.deepEqual(A.commonYears(debt, ["IT", "DE"], "2000"), ["2023", "2025"]);
});
test("obiettivo: conta la distanza, non la direzione", () => {
  const inflation = { unit: "%", decimals: 1, change: "points", good: 2 };
  assert.equal(A.verdict(8.7, 5.9, inflation), "Migliora");
  assert.equal(A.verdict(0.2, 1.6, inflation), "Migliora");
  assert.equal(A.verdict(1.1, 3.5, inflation), "Peggiora");
  assert.equal(A.verdict(1.6, 2.4, inflation), "Stabile");
});
test("differenza assoluta e percentuale", () => {
  assert.equal(A.difference(485.8, 355.4, births), "−130,4 migliaia (−26,8%)");
  assert.equal(A.difference(134.3, 136.7, debt), "+2,4 p.p.");
});
test("le differenze tornano con i valori mostrati", () => {
  const rate = { unit: "%", decimals: 1, change: "points", good: "up" };
  assert.equal(A.difference(74.64, 78.46, rate), "+3,9 p.p."); // 74,6 -> 78,5
});
test("se manca un anno si usa il più vicino dentro il periodo", () => {
  assert.deepEqual(A.span(debt, "IT", "2020", "2024"), { from: "2022", to: "2023", x: 138.4, y: 134 });
  assert.equal(A.span(debt, "DE", "2024", "2025").x, null);
});
test("rapporto tra due serie", () => {
  const num = { series: { IT: [["2022", 30], ["2023", 40, "b"], ["2024", 50]], FR: [["2024", 9]] } };
  const den = { series: { IT: [["2022", 200], ["2023", 200, "p"], ["2025", 1]] } };
  assert.deepEqual(A.ratio(num, den), { IT: [["2022", 15], ["2023", 20, "bp"]] });
  assert.deepEqual(A.ratio(num, den, 1000).IT[0], ["2022", 150]);
});
test("ogni criterio ha una spiegazione", () => {
  const text = good => A.criterion({ unit: "%", decimals: 1, good });
  assert.match(text("up"), /più alto/);
  assert.match(text("down"), /più basso/);
  assert.match(text(5), /si avvicina a 5,0%/);
  assert.match(text("neutral"), /^Non valutato/);
});
test("somma di serie senza buchi", () => {
  const a = { series: { IT: [["2022", 1], ["2023", 2]], FR: [["2023", 9]] } }, b = { series: { IT: [["2023", 5]] } };
  assert.deepEqual(A.sum([a, b]), { IT: [["2023", 7]] });
});
test("variazione minima rispetto a quelle abituali", () => {
  const ind = { unit: "%", decimals: 1, change: "points", good: "up", series: { IT: [10, 12, 14, 16, 18, 20].map((v, i) => [String(2010 + i), v]) } };
  assert.equal(A.typical(ind, "IT"), 2);
  assert.equal(A.verdict(20, 20.5, ind, 1), "Variazione minima");
  assert.equal(A.verdict(20, 21.5, ind, 1), "Migliora");
  assert.equal(A.typical({ ...ind, series: { IT: ind.series.IT.slice(0, 3) } }, "IT"), 0);
});
test("euro al netto dell'inflazione", () => {
  const prices = { series: { IT: [["2020", 80], ["2025", 100]] } };
  const real = A.real({ IT: [["2020", 40], ["2025", 45]], ITC4: [["1990", 1], ["2020", 8, "b"]] }, prices);
  assert.deepEqual(real, { IT: [["2020", 50], ["2025", 45]], ITC4: [["2020", 10, "b"]] });
  assert.deepEqual(A.real({ IT: [["2026-10", 7]] }, prices), { IT: [["2026-10", 7]] });
  // Ai prezzi di un anno passato: i valori cambiano, la variazione in % no.
  assert.deepEqual(A.real({ IT: [["2020", 40], ["2025", 45], ["2026-10", 45]] }, prices, "2020"), { IT: [["2020", 40], ["2025", 36], ["2026-10", 36]] });
  assert.deepEqual(A.real({ FR: [["2025", 5]] }, { series: { ...prices.series, FR: [["2025", 100]] } }, "2020"), {});
});
test("divario e correlazione", () => {
  const ind = { unit: "%", decimals: 1, change: "points", series: { IT: [["2015", 50], ["2025", 60]], EU: [["2015", 60], ["2025", 66]] } };
  assert.deepEqual(A.gap(ind, "IT", "EU", "2015", "2025"), { value: -6, before: -10, trend: "si riduce" });
  assert.equal(A.gap(ind, "IT", "FR", "2015", "2025"), null);
  assert.ok(Math.abs(A.correlation([[1, 2], [2, 4], [3, 6]]) - 1) < 1e-12);
  assert.equal(A.correlation([[1, 1], [1, 2], [1, 3]]), null);
});

test("esito di un obiettivo", () => {
  const ind = v => ({ unit: "%", decimals: 1, change: "points", series: { IT: v } }), up = { goal: 73, better: "up", by: 2030 };
  const run = (v, o) => A.outlook(ind(v), "IT", o);
  // Con il ritmo a 5 anni si arriva, con quello a 10 no: incerto.
  const r = run([["2015", 60.5], ["2020", 61.9], ["2025", 67.6]], up);
  assert.equal(r.status, "Incerto");
  assert.ok(Math.abs(r.needed - 1.08) < 1e-9);
  assert.deepEqual(r.paces.map(p => [p.from, p.arrives, p.year]), [["2020", true, 2030], ["2015", false, 2033]]);
  assert.equal(run([["2015", 50], ["2020", 60], ["2025", 70]], up).status, "In linea");
  assert.equal(run([["2015", 60], ["2020", 61], ["2025", 62]], up).status, "In ritardo");
  assert.equal(run([["2015", 64], ["2020", 63], ["2025", 62]], up).status, "Si allontana");
  assert.equal(run([["2020", 60], ["2025", 73]], up).status, "Raggiunto");
  assert.equal(run([["2025", 8]], { goal: 8, strict: true, better: "down", by: 2030 }).status, "n.d.");
  assert.equal(run([["2025", 7.9]], { goal: 8, strict: true, better: "down", by: 2030 }).status, "Raggiunto");
  assert.equal(run([["2020", 50], ["2024", 60]], { goal: 65, better: "up", by: 2012 }).status, "Scaduto");
  assert.equal(run([["2025", -3.1]], { goal: -3, better: "up" }).status, "Non rispettato");
  assert.equal(run([["2025", -2.9]], { goal: -3, better: "up" }).status, "Rispettato");
});

test("importo da una percentuale del PIL", () => {
  assert.deepEqual(A.amount({ series: { IT: [["2020", 20], ["2021", 25]], FR: [["2020", 1]] } }, { series: { IT: [["2020", 1500]] } }), { IT: [["2020", 300]] });
});

test("promemoria dei traguardi", () => {
  const days = ["04-20", "10-15"];
  assert.equal(A.nextReview("2026-12-29", days), "2027-04-20");
  assert.equal(A.nextReview("2026-12-29", days.slice(-1)), "2027-10-15");
  assert.equal(A.nextReview("2027-04-20", days), "2027-10-15");
  global.window = {};
  require("../site/targets.js");
  const reminder = require("../scripts/reminder.js"), boxes = t => (t.body.match(/- \[ \]/g) || []).length;
  const april = reminder(window.TARGETS, "2027-04-20", "a/b"), october = reminder(window.TARGETS, "2027-10-15", "a/b");
  assert.equal(april.title, "Verifica i traguardi: aprile 2027");
  assert.equal(boxes(april), 2);
  assert.equal(boxes(october), window.TARGETS.list.length);
  assert.ok(!/undefined|NaN/.test(april.body + october.body));
  // I giorni nel workflow e nella pagina devono restare uguali.
  const workflow = require("node:fs").readFileSync(`${__dirname}/../.github/workflows/reminder.yml`, "utf8");
  for (const d of window.TARGETS.review) { const [m, g] = d.split("-").map(Number); assert.ok(workflow.includes(` ${g} ${m} *"`), d); }
});
