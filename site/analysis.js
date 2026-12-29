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
  // min: sotto questa variazione non c'è giudizio (vedi typical).
  function verdict(a, b, ind, min = 0) {
    const t = trend(a, b, ind);
    if (t === "n.d.") return t;
    if (ind.good === "neutral") return "Non valutato";
    if (t !== "Stabile" && Math.abs(change(a, b, ind)) < min) return "Variazione minima";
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

  // Quanto si muove di solito l'indicatore da un anno all'altro: mediana delle variazioni annue.
  function typical(ind, geo) {
    const known = new Map(points(ind, geo).map(p => [p[0], p[1]]));
    const steps = [...known].map(([p, v]) => change(known.get(`${p.slice(0, 4) - 1}${p.slice(4)}`), v, ind))
      .filter(d => !missing(d)).map(Math.abs).sort((x, y) => x - y);
    return steps.length < 5 ? 0 : steps[Math.floor(steps.length / 2)];
  }

  // Ritmo annuo medio negli ultimi `window` anni; se l'anno di partenza manca vale il precedente più vicino.
  function pace(ind, geo, window) {
    const now = last(ind, geo); if (!now) return null;
    const start = points(ind, geo).filter(p => p[0] <= String(now[0] - window)).at(-1);
    return start ? { from: start[0], perYear: (now[1] - start[1]) / (now[0] - start[0]) } : null;
  }
  // A che punto è un obiettivo. Due ritmi, a 5 e 10 anni: se non sono d'accordo l'esito resta incerto.
  function outlook(ind, geo, { goal, better, by, strict }) {
    const now = last(ind, geo); if (!now || missing(goal)) return null;
    const side = better === "up" ? 1 : -1, short = v => (goal - v) * side; // quanto manca, sempre positivo
    const value = round(now[1], ind.decimals), done = strict ? short(value) < 0 : short(value) <= 0;
    const paces = [5, 10].map(w => pace(ind, geo, w)).filter((p, i, l) => p && l.findIndex(o => o && o.from === p.from) === i);
    const out = { year: now[0], value: now[1], goal, by, missing: done ? 0 : short(now[1]), done, paces };
    if (done) return { ...out, status: by ? "Raggiunto" : "Rispettato" };
    if (!by) return { ...out, status: "Non rispettato" };
    if (by <= +now[0]) return { ...out, status: "Scaduto" };
    out.needed = (goal - now[1]) / (by - now[0]);
    for (const p of paces) { p.at = now[1] + p.perYear * (by - now[0]); p.arrives = short(p.at) <= 1e-9; p.year = p.perYear * side > 0 ? Math.ceil(+now[0] + short(now[1]) / Math.abs(p.perYear) - 1e-9) : null; }
    const yes = paces.filter(p => p.arrives).length;
    out.status = !paces.length ? "n.d." : yes === paces.length ? "In linea" : yes ? "Incerto" : paces.every(p => p.perYear * side <= 0) ? "Si allontana" : "In ritardo";
    return out;
  }

  // Prima data di verifica dopo l'ultima fatta. days: ["mese-giorno"].
  function nextReview(checked, days) {
    const year = +checked.slice(0, 4);
    return [year, year + 1].flatMap(y => days.map(d => `${y}-${d}`)).filter(d => d > checked).sort()[0];
  }

  // Euro al netto dell'inflazione, ai prezzi dell'anno scelto (di norma l'ultimo disponibile). Per i territori vale l'indice nazionale.
  function real(series, prices, base = points(prices, "IT").at(-1)[0]) {
    const last = points(prices, "IT").at(-1)[0], out = {};
    for (const g of Object.keys(series)) {
      const index = new Map((prices.series[g] || prices.series.IT).map(p => [p[0], p[1]])), year = p => p.slice(0, 4);
      // Dopo l'ultimo indice disponibile (mesi recenti) vale quello dell'ultimo anno.
      const at = p => index.get(year(p)) ?? (year(p) > last ? index.get(last) : undefined);
      if (!index.has(base)) continue; // Paese senza indice in quell'anno
      const pts = series[g].filter(p => at(p[0])).map(([p, v, f]) => f ? [p, v * index.get(base) / at(p), f] : [p, v * index.get(base) / at(p)]);
      if (pts.length) out[g] = pts;
    }
    return out;
  }

  // Distanza da un termine di paragone, nei due periodi: in % per gli importi, altrimenti nell'unità.
  function gap(ind, geo, ref, from, to) {
    const at = y => change(valueAt(ind, ref, y), valueAt(ind, geo, y), ind), x = at(from), y = at(to);
    if (missing(y)) return null;
    const near = v => round(Math.abs(v), changeDecimals(ind));
    return { value: y, before: x, trend: missing(x) ? "" : near(y) === near(x) ? "invariato" : near(y) > near(x) ? "si allarga" : "si riduce" };
  }

  // Coefficiente di correlazione lineare (Pearson).
  function correlation(pairs) {
    const n = pairs.length; if (n < 3) return null;
    const mean = k => pairs.reduce((s, p) => s + p[k], 0) / n, mx = mean(0), my = mean(1);
    let xy = 0, xx = 0, yy = 0;
    for (const [x, y] of pairs) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }
    return xx && yy ? xy / Math.sqrt(xx * yy) : null;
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

  // Importo ricavato da una percentuale del PIL.
  function amount(share, gdp) {
    const series = {};
    for (const g of Object.keys(share.series)) {
      const pts = share.series[g].map(([y, v]) => [y, v, valueAt(gdp, g, y)]).filter(p => !missing(p[2])).map(([y, v, all]) => [y, v * all / 100]);
      if (pts.length) series[g] = pts;
    }
    return series;
  }

  // Primo e ultimo anno, da `from` in poi, con un valore per tutti i territori.
  function commonYears(ind, geos, from) {
    if (!geos.length) return [];
    return points(ind, geos[0]).map(p => p[0]).filter(y => y >= from && geos.every(g => valueAt(ind, g, y) !== null));
  }

  const api = { missing, number, withUnit, change, changeUnit, changeText, changeDecimals, trend, verdict, difference, criterion, points, valueAt, last, span, typical, pace, outlook, nextReview, real, gap, correlation, breaks, yearlyChange, averageGrowth, ratio, amount, sum, commonYears };
  if (typeof module !== "undefined") module.exports = api; else root.A = api;
})(this);
