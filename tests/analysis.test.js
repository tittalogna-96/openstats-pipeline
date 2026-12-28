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
  assert.equal(A.verdict(2.4, debt), "Peggiora");
  assert.equal(A.verdict(0.04, debt), "Stabile");
  assert.equal(A.verdict(-3, births), "In calo");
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
