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

  // Variazione in % oppure nell'unità dell'indicatore. Le differenze partono dai valori
  // arrotondati, così tornano con quelli che si leggono nella pagina.
  function change(a, b, ind) {
    if (missing(a) || missing(b)) return null;
    if (ind.change === "percent") return a ? (b / a - 1) * 100 : null;
    return round(round(b, ind.decimals) - round(a, ind.decimals), ind.decimals);
  }
  const changeUnit = ind => ind.change === "percent" ? "%" : ind.unit.startsWith("%") ? " p.p." : " " + ind.unit;
  const changeText = (d, ind) => missing(d) ? "n.d." : number(d, changeDecimals(ind), true) + changeUnit(ind);

  // Tutti i giudizi usano i valori arrotondati, cioè quelli che si leggono a schermo.
  function trend(a, b, ind) {
    const d = change(a, b, ind);
    if (missing(d)) return "n.d.";
    const r = round(d, changeDecimals(ind));
    return r > 0 ? "In crescita" : r < 0 ? "In diminuzione" : "Stabile";
  }
  // `good`: up o down = direzione positiva; numero = obiettivo a cui avvicinarsi; neutral = nessun giudizio.
  function verdict(a, b, ind) {
    const t = trend(a, b, ind);
    if (t === "n.d.") return t;
    if (ind.good === "neutral") return "Non valutato";
    if (typeof ind.good === "number") {
      const gap = v => round(Math.abs(round(v, ind.decimals) - ind.good), ind.decimals);
      return gap(b) === gap(a) ? "Stabile" : gap(b) < gap(a) ? "Migliora" : "Peggiora";
    }
    if (t === "Stabile") return t;
    return (t === "In crescita") === (ind.good === "up") ? "Migliora" : "Peggiora";
  }
  // Differenza tra due periodi: assoluta e, per le quantità, anche in percentuale.
  function difference(a, b, ind) {
    const d = change(a, b, ind);
    if (missing(d)) return "n.d.";
    if (ind.change !== "percent") return changeText(d, ind);
    return `${number(round(b, ind.decimals) - round(a, ind.decimals), ind.decimals, true)} ${ind.unit} (${changeText(d, ind)})`;
  }
  function criterion(ind) {
    if (ind.why) return ind.why;
    if (ind.good === "up") return "Un valore più alto è considerato un miglioramento.";
    if (ind.good === "down") return "Un valore più basso è considerato un miglioramento.";
    if (typeof ind.good === "number") return `Migliora se si avvicina a ${withUnit(ind.good, ind)}.`;
    return "Non valutato: una crescita o una diminuzione non è di per sé positiva o negativa.";
  }

  const points = (ind, geo) => ind.series[geo] || [];
  const valueAt = (ind, geo, period) => { const p = points(ind, geo).find(x => x[0] === period); return p ? p[1] : null; };
  const last = (ind, geo) => points(ind, geo).at(-1);

  // Valori ai due estremi del periodo. Se un anno manca vale il più vicino dentro il periodo.
  function span(ind, geo, a, b) {
    const inside = points(ind, geo).filter(p => p[0] >= a && p[0] <= b);
    if (inside.length < 2) return { from: a, to: b, x: valueAt(ind, geo, a), y: valueAt(ind, geo, b) };
    const [from, x] = inside[0], [to, y] = inside.at(-1);
    return { from, to, x, y };
  }

  // Interruzioni dopo `from` e fino a `to`: rendono i valori meno confrontabili.
  const breaks = (ind, geo, from, to) =>
    points(ind, geo).filter(([p, , f]) => p > from && p <= to && (f || "").includes("b")).map(p => p[0]);

  function yearlyChange(ind, geo, from, to) {
    return points(ind, geo).filter(([p]) => p > from && p <= to)
      .map(([p, v]) => [p, change(valueAt(ind, geo, String(p - 1)), v, ind)]).filter(x => !missing(x[1]));
  }
  // Tasso medio annuo composto, in %.
  const averageGrowth = (a, b, years) => missing(a) || missing(b) || a <= 0 || b <= 0 || years <= 0 ? null : ((b / a) ** (1 / years) - 1) * 100;

  // Rapporto tra due serie, solo negli anni presenti in entrambe. factor: 100 = percentuale.
  function ratio(num, den, factor = 100) {
    const series = {};
    for (const g of Object.keys(num.series)) {
      const below = new Map(points(den, g).map(p => [p[0], p]));
      const pts = num.series[g].filter(p => below.get(p[0])?.[1]).map(([y, v, f]) => {
        const [, d, h] = below.get(y), flags = [...new Set((f || "") + (h || ""))].join("");
        return flags ? [y, v / d * factor, flags] : [y, v / d * factor];
      });
      if (pts.length) series[g] = pts;
    }
    return series;
  }

  // Somma di più serie, solo negli anni e nei territori presenti in tutte.
  function sum(list) {
    const series = {};
    for (const g of Object.keys(list[0].series)) {
      const pts = points(list[0], g).map(([y]) => [y, list.map(i => valueAt(i, g, y))])
        .filter(p => !p[1].some(missing)).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)]);
      if (pts.length) series[g] = pts;
    }
    return series;
  }

  // Primo e ultimo anno, da `from` in poi, con un valore per tutti i territori.
  function commonYears(ind, geos, from) {
    if (!geos.length) return [];
    return points(ind, geos[0]).map(p => p[0]).filter(y => y >= from && geos.every(g => valueAt(ind, g, y) !== null));
  }

  const api = { missing, number, withUnit, change, changeUnit, changeText, changeDecimals, trend, verdict, difference, criterion, points, valueAt, last, span, breaks, yearlyChange, averageGrowth, ratio, sum, commonYears };
  if (typeof module !== "undefined") module.exports = api; else root.A = api;
})(this);
