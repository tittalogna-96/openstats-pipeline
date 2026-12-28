// Calcoli e formati, senza dipendere dalla pagina: si provano con `node --test`.
(function (root) {
  const missing = v => v === null || v === undefined || Number.isNaN(v);
  const changeDecimals = ind => ind.change === "percent" ? 1 : ind.decimals;
  const round = (v, d) => { const r = Math.round(Math.abs(v) * 10 ** d + 1e-9) / 10 ** d; return r === 0 ? 0 : Math.sign(v) * r; };

  function number(v, decimals = 1, sign = false) {
    if (missing(v)) return "n.d.";
    const r = round(v, decimals);
    const text = Math.abs(r).toLocaleString("it-IT",
      { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: "always" });
    return (r < 0 ? "−" : sign && r > 0 ? "+" : "") + text;
  }
  const withUnit = (v, ind) => missing(v) ? "n.d." : number(v, ind.decimals) + (ind.unit.startsWith("%") ? "" : " ") + ind.unit;

  // Variazione in % oppure nell'unità dell'indicatore.
  function change(a, b, ind) {
    if (missing(a) || missing(b)) return null;
    if (ind.change === "percent") return a ? (b / a - 1) * 100 : null;
    return b - a;
  }
  const changeUnit = ind => ind.change === "percent" ? "%" : ind.unit.startsWith("%") ? " p.p." : " " + ind.unit;
  const changeText = (d, ind) => missing(d) ? "n.d." : number(d, changeDecimals(ind), true) + changeUnit(ind);

  // Giudizio sul valore arrotondato, cioè su quello che si legge a schermo.
  function verdict(d, ind) {
    if (missing(d)) return "n.d.";
    const r = round(d, changeDecimals(ind));
    if (r === 0) return "Stabile";
    if (ind.good === "neutral") return r > 0 ? "In aumento" : "In calo";
    return (r > 0) === (ind.good === "up") ? "Migliora" : "Peggiora";
  }

  const points = (ind, geo) => ind.series[geo] || [];
  const valueAt = (ind, geo, period) => { const p = points(ind, geo).find(x => x[0] === period); return p ? p[1] : null; };
  const last = (ind, geo) => points(ind, geo).at(-1);

  // Interruzioni dopo `from` e fino a `to`: rendono i valori meno confrontabili.
  const breaks = (ind, geo, from, to) =>
    points(ind, geo).filter(([p, , f]) => p > from && p <= to && (f || "").includes("b")).map(p => p[0]);

  function yearlyChange(ind, geo, from, to) {
    return points(ind, geo).filter(([p]) => p > from && p <= to)
      .map(([p, v]) => [p, change(valueAt(ind, geo, String(p - 1)), v, ind)]).filter(x => !missing(x[1]));
  }
  // Tasso medio annuo composto, in %.
  const averageGrowth = (a, b, years) => missing(a) || missing(b) || a <= 0 || b <= 0 || years <= 0 ? null : ((b / a) ** (1 / years) - 1) * 100;

  // Primo e ultimo anno, da `from` in poi, con un valore per tutti i territori.
  function commonYears(ind, geos, from) {
    if (!geos.length) return [];
    return points(ind, geos[0]).map(p => p[0]).filter(y => y >= from && geos.every(g => valueAt(ind, g, y) !== null));
  }

  const api = { missing, number, withUnit, change, changeUnit, changeText, changeDecimals, verdict, points, valueAt, last, breaks, yearlyChange, averageGrowth, commonYears };
  if (typeof module !== "undefined") module.exports = api; else root.A = api;
})(this);
