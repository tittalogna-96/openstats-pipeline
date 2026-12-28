// La pagina: ogni vista è descritta dall'indirizzo (#confronto?i=debito_pil&a=2015&b=2025),
// quindi si può salvare o condividere così com'è.
(function () {
  const D = window.OPENSTATS || { indicators: [], names: {}, countries: [], regions: [] };
  const ready = D.indicators.filter(i => i.series.IT);
  const byId = Object.fromEntries(ready.map(i => [i.id, i]));
  const main = document.getElementById("main");
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const nome = g => D.names[g] || g;
  const scope = s => ready.filter(i => i.scope === s);
  const day = iso => iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "mai";
  const month = p => p.length > 4 ? `${p.slice(5)}/${p.slice(0, 4)}` : p;

  const PAGES = [["panoramica", "Panoramica", overview], ["confronto", "Confronto tra anni", compare], ["europa", "Italia ed Europa", europe],
    ["regioni", "Regioni", regions], ["mensili", "Dati mensili", monthly], ["dati", "Dati e fonti", data]];

  // ------------------------------------------------------------- indirizzo
  function route() {
    const [page, query] = location.hash.slice(1).split("?");
    return { page: PAGES.some(p => p[0] === page) ? page : "panoramica", q: new URLSearchParams(query || "") };
  }
  function set(changes) {
    const { page, q } = route();
    for (const [k, v] of Object.entries(changes)) q.set(k, v);
    history.replaceState(null, "", `#${page}?${q}`);
    render(false);
  }
  const link = (page, params) => `#${page}?${new URLSearchParams(params)}`;

  // ------------------------------------------------------------- componenti
  const options = (list, chosen) => list.map(([v, t]) => `<option value="${esc(v)}"${v === chosen ? " selected" : ""}>${esc(t)}</option>`).join("");
  const select = (key, label, list, chosen) => `<label>${label}<select data-key="${key}">${options(list, chosen)}</select></label>`;
  function indicatorSelect(items, chosen) {
    const themes = [...new Set(items.map(i => i.theme))];
    return `<label>Indicatore<select data-key="i">${themes.map(t =>
      `<optgroup label="${esc(t)}">${options(items.filter(i => i.theme === t).map(i => [i.id, i.name]), chosen)}</optgroup>`).join("")}</select></label>`;
  }
  const tone = (d, ind) => ({ Migliora: "good", Peggiora: "bad" })[A.verdict(d, ind)] || "flat";
  const card = (name, value, extra = "") => `<div class="card"><span class="name">${name}</span><span class="value">${value}</span>${extra}</div>`;
  const source = ind => `<p class="source">Fonte: ${esc(ind.source)}, dataset ${esc(ind.dataset)}, scaricato il ${day(ind.fetched)}. ${esc(ind.note)}</p>`;
  function breakNotice(ind, geos, from, to) {
    const found = geos.map(g => [g, A.breaks(ind, g, from, to)]).filter(x => x[1].length);
    return found.length ? `<p class="notice"><strong>Attenzione al confronto.</strong> La fonte segnala un cambio di metodo: ${found.map(([g, y]) => `${esc(nome(g))} ${y.join(", ")}`).join("; ")}.</p>` : "";
  }
  function table(ind, geos, from) {
    const periods = [...new Set(geos.flatMap(g => A.points(ind, g).map(p => p[0])))].filter(p => p >= from).sort().reverse();
    return `<details><summary>Vedi i dati in tabella</summary><div class="panel scroll"><table><thead><tr><th>Periodo</th>${geos.map(g => `<th class="num">${esc(nome(g))}</th>`).join("")}</tr></thead><tbody>${periods.map(p =>
      `<tr><td>${month(p)}</td>${geos.map(g => `<td class="num">${A.number(A.valueAt(ind, g, p), ind.decimals)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  }
  function spark(values) {
    if (values.length < 2) return "";
    const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
    const xy = values.map((v, i) => [(i / (values.length - 1) * 200).toFixed(1), (32 - (v - lo) / span * 30).toFixed(1)]);
    const [x, y] = xy.at(-1);
    return `<svg viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.join(" ")}" fill="none" stroke="var(--s1)" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="M${x} ${y}h0" stroke="var(--s1)" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }

  // ---------------------------------------------------------------- grafici
  const narrow = () => main.clientWidth < 600;
  function plot(id, traces, layout) {
    const axis = { gridcolor: css("--grid"), linecolor: css("--axis"), zerolinecolor: css("--axis"), automargin: true, fixedrange: true };
    const base = {
      paper_bgcolor: css("--surface"), plot_bgcolor: css("--surface"), separators: ",.", hovermode: "x unified", dragmode: false,
      font: { family: getComputedStyle(document.body).fontFamily, size: 13, color: css("--muted") },
      hoverlabel: { bgcolor: css("--surface"), bordercolor: css("--line"), font: { color: css("--ink") } },
      margin: { l: 8, r: 24, t: 24, b: 8 }, showlegend: false, legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0 }, ...layout,
      xaxis: { ...axis, showgrid: false, ...layout.xaxis }, yaxis: { ...axis, separatethousands: true, ...layout.yaxis },
    };
    Plotly.newPlot(id, traces, base, { responsive: true, displaylogo: false, locale: "it",
      modeBarButtonsToRemove: ["zoom2d", "pan2d", "select2d", "lasso2d", "zoomIn2d", "zoomOut2d", "autoScale2d", "resetScale2d"],
      toImageButtonOptions: { format: "png", scale: 2, filename: "italia-in-numeri" } });
  }
  function yearAxis(years) {
    const n = years.map(Number), span = Math.max(...n) - Math.min(...n) + 1;
    return { tickformat: "d", dtick: Math.max(1, Math.ceil(span / (narrow() ? 5 : 12))), tick0: Math.max(...n) };
  }
  // lines: [{geo, pts: [[periodo, valore]]}]; il colore dipende dal territorio, non dal filtro.
  function lineChart(id, lines, order, unit, decimals, marks = []) {
    const color = g => css(`--s${order.indexOf(g) % 5 + 1}`);
    const isMonth = lines[0].pts[0][0].length > 4;
    const traces = lines.map(({ geo, pts }) => ({ x: pts.map(p => isMonth ? p[0] + "-01" : +p[0]), y: pts.map(p => p[1]), name: nome(geo), mode: "lines",
      line: { color: color(geo), width: geo === "IT" ? 3 : 2 }, hovertemplate: `%{y:,.${decimals}f}${lines.length > 1 ? "" : "<extra></extra>"}` }));
    for (const p of lines[0].pts.filter(p => marks.includes(p[0]))) {
      traces.push({ x: [+p[0]], y: [p[1]], mode: "markers+text", text: [p[0]], textposition: "top center", textfont: { color: css("--ink") }, hoverinfo: "skip",
        showlegend: false, cliponaxis: false, marker: { size: 11, color: color("IT"), line: { color: css("--surface"), width: 2 } } });
    }
    const many = lines.length > 1, annotations = [];
    if (many && !narrow()) { // nome a fine linea, distanziando quelli che si toccherebbero
      const all = lines.flatMap(l => l.pts.map(p => p[1])), step = (Math.max(...all) - Math.min(...all) || 1) * 0.075;
      let previous = -Infinity;
      for (const l of [...lines].sort((a, b) => a.pts.at(-1)[1] - b.pts.at(-1)[1])) {
        previous = Math.max(l.pts.at(-1)[1], previous + step);
        annotations.push({ x: +l.pts.at(-1)[0], y: previous, text: nome(l.geo), showarrow: false, xanchor: "left", xshift: 8, font: { color: css("--ink"), size: 12 } });
      }
    }
    plot(id, traces, { height: 400, showlegend: many, annotations, margin: { l: 8, r: annotations.length ? 110 : 20, t: many ? 48 : 24, b: 8 },
      xaxis: isMonth ? { type: "date", hoverformat: "%m/%Y" } : yearAxis(lines.flatMap(l => l.pts.map(p => p[0]))), yaxis: { title: { text: unit } } });
  }
  function ranking(id, rows, unit, decimals) {
    rows = rows.filter(r => !A.missing(r[1])).sort((a, b) => a[1] - b[1]);
    plot(id, [{ type: "bar", orientation: "h", x: rows.map(r => r[1]), y: rows.map(r => nome(r[0])), cliponaxis: false, textposition: "outside",
      text: rows.map(r => A.number(r[1], decimals)), textfont: { color: css("--ink") }, hovertemplate: "%{y}: %{text}<extra></extra>",
      marker: { cornerradius: 4, color: rows.map(r => css(r[0] === "IT" ? "--s1" : "--rest")) } }],
    { height: Math.max(180, 26 * rows.length + 60), hovermode: "closest", bargap: 0.25, margin: { l: 8, r: 56, t: 12, b: 8 },
      xaxis: { showgrid: true, title: { text: unit }, separatethousands: true }, yaxis: { showgrid: false } });
  }

  // ------------------------------------------------------------------ viste
  function overview() {
    const items = scope("europa");
    const themes = [...new Set(items.map(i => i.theme))];
    main.innerHTML = `<h1>Come sta l'Italia</h1><p class="lead">L'ultimo dato ufficiale di ogni indicatore, la variazione sull'anno prima e l'andamento degli ultimi 15 anni. Scegline uno per confrontarlo con il passato.</p>` +
      themes.map(t => `<h2>${esc(t)}</h2><div class="cards">${items.filter(i => i.theme === t).map(ind => {
        const [year, value] = A.last(ind, "IT"), before = String(year - 1);
        const d = A.change(A.valueAt(ind, "IT", before), value, ind);
        const target = link("confronto", { i: ind.id, a: String(Math.max(+A.points(ind, "IT")[0][0], year - 10)), b: year });
        return `<a class="card" href="${target}"><span class="name">${esc(ind.name)}, ${year}</span><span class="value">${A.number(value, ind.decimals)}${ind.unit === "%" ? "%" : ` <small>${esc(ind.unit)}</small>`}</span>` +
          (d === null ? "" : `<span class="delta ${tone(d, ind)}">${A.changeText(d, ind)} sul ${before}</span>`) + spark(A.points(ind, "IT").slice(-15).map(p => p[1])) + `</a>`;
      }).join("")}</div>`).join("") + `<p class="source">Verde: miglioramento. Rosso: peggioramento. Grigio: stabile, oppure senza una direzione buona o cattiva, come la popolazione.</p>`;
  }

  function compare(q) {
    const items = scope("europa");
    const count = {};
    for (const i of items) for (const [y] of A.points(i, "IT")) count[y] = (count[y] || 0) + 1;
    const years = Object.keys(count).sort(), most = Math.max(...Object.values(count));
    // L'anno più recente con quasi tutti gli indicatori: alcuni escono in ritardo.
    const recent = years.filter(y => count[y] >= 0.8 * most).at(-1);
    const b = years.includes(q.get("b")) && q.get("b") > years[0] ? q.get("b") : recent;
    const before = years.filter(y => y < b);
    const a = before.includes(q.get("a")) ? q.get("a") : before.includes(String(b - 10)) ? String(b - 10) : before[0];
    const ind = items.find(i => i.id === q.get("i")) || byId.pil_reale || items[0];
    const va = A.valueAt(ind, "IT", a), vb = A.valueAt(ind, "IT", b), d = A.change(va, vb, ind);
    const pts = A.points(ind, "IT").filter(p => p[0] >= a && p[0] <= b), steps = A.yearlyChange(ind, "IT", a, b);
    const rows = items.map(i => { const x = A.valueAt(i, "IT", a), y = A.valueAt(i, "IT", b); return { i, x, y, d: A.change(x, y, i) }; });
    const tally = v => rows.filter(r => A.verdict(r.d, r.i) === v).length;
    const yearList = list => list.map(y => [y, y]).reverse();
    main.innerHTML = `<h1>${a} e ${b} a confronto</h1><p class="lead">Nel periodo ${tally("Migliora")} indicatori migliorano e ${tally("Peggiora")} peggiorano. Gli altri sono stabili, senza una direzione buona o cattiva, oppure privi del dato di uno dei due anni.</p>
      <div class="filters">${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}${indicatorSelect(items, ind.id)}</div>
      <h2>${esc(ind.name)}</h2>${breakNotice(ind, ["IT"], a, b)}
      <div class="cards stats">${card(a, A.withUnit(va, ind))}${card(b, A.withUnit(vb, ind))}${card("Variazione", `<span class="${tone(d, ind)}">${A.changeText(d, ind)}</span>`)}${ind.change === "percent"
        ? card("Media annua", A.missing(A.averageGrowth(va, vb, b - a)) ? "n.d." : A.number(A.averageGrowth(va, vb, b - a), 1, true) + "%") : card("Lettura", A.verdict(d, ind))}</div>
      ${pts.length > 1 ? `<div class="panel"><div id="c1"></div></div>` : `<p>Non ci sono abbastanza dati per questo periodo.</p>`}
      ${steps.length ? `<h2>Variazione anno su anno</h2><div class="panel"><div id="c2"></div></div>` : ""}${source(ind)}
      <h2>Tutti gli indicatori</h2><div class="panel scroll"><table><thead><tr><th>Indicatore</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Variazione</th><th>Lettura</th></tr></thead><tbody>${rows.map(r =>
        `<tr><td><a href="${link("confronto", { i: r.i.id, a, b })}">${esc(r.i.name)}</a>${A.breaks(r.i, "IT", a, b).length ? " *" : ""}</td><td class="num">${esc(A.withUnit(r.x, r.i))}</td><td class="num">${esc(A.withUnit(r.y, r.i))}</td><td class="num">${esc(A.changeText(r.d, r.i))}</td><td class="${tone(r.d, r.i)}">${A.verdict(r.d, r.i)}</td></tr>`).join("")}</tbody></table></div>
      <p class="source">* Metodo di rilevazione cambiato nel periodo: confronto meno preciso.</p>`;
    if (pts.length > 1) lineChart("c1", [{ geo: "IT", pts }], ["IT"], ind.unit, ind.decimals, [a, b]);
    if (steps.length) plot("c2", [{ type: "bar", x: steps.map(s => +s[0]), y: steps.map(s => s[1]), marker: { color: css("--s1"), cornerradius: 4 }, hovertemplate: `%{y:+,.${A.changeDecimals(ind)}f}<extra></extra>` }],
      { height: 260, bargap: 0.3, xaxis: yearAxis(steps.map(s => s[0])), yaxis: { title: { text: A.changeUnit(ind).trim() } } });
  }

  function europe(q) {
    const items = scope("europa"), ind = items.find(i => i.id === q.get("i")) || byId.pil_pro_capite || items[0];
    const have = D.countries.filter(g => ind.series[g]);
    const asked = q.has("t") ? q.get("t").split(",") : D.countries;
    const geos = have.filter(g => asked.includes(g)), shown = geos.length ? geos : ["IT"];
    const years = [...new Set(shown.flatMap(g => A.points(ind, g).map(p => p[0])))].sort();
    const from = years.slice(0, -1).includes(q.get("da")) ? q.get("da") : years[Math.max(0, years.length - 21)];
    const common = A.commonYears(ind, shown, from), index = ind.level && q.get("idx") !== "0" && common.length > 0;
    const lines = shown.map(geo => {
      const base = index ? A.valueAt(ind, geo, common[0]) : 0;
      return { geo, pts: A.points(ind, geo).filter(p => p[0] >= (index ? common[0] : from)).map(p => [p[0], index ? p[1] / base * 100 : p[1]]) };
    }).filter(l => l.pts.length);
    const unit = index ? `indice, ${common[0]} = 100` : ind.unit, dec = index ? 1 : ind.decimals, y = common.at(-1);
    main.innerHTML = `<h1>L'Italia in Europa</h1><p class="lead">Lo stesso indicatore, calcolato allo stesso modo in ogni Paese.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${select("da", "Dal", years.slice(0, -1).map(v => [v, v]).reverse(), from)}
      <fieldset><legend>Territori</legend>${have.map(g => `<label class="chip"><input type="checkbox" data-geo="${g}"${shown.includes(g) ? " checked" : ""}>${esc(nome(g))}</label>`).join("")}</fieldset>
      ${ind.level ? `<label class="chip"><input type="checkbox" data-index${index ? " checked" : ""}>Confronta la crescita (base 100)</label>` : ""}</div>
      ${breakNotice(ind, shown, from, years.at(-1))}<h2>${esc(ind.name)}</h2><div class="panel"><div id="c1"></div></div>
      ${shown.length > 1 && y ? `<h2>Classifica ${y}</h2><div class="panel"><div id="c2"></div></div>` : ""}${source(ind)}${table(ind, shown, from)}`;
    lineChart("c1", lines, D.countries, unit, dec);
    if (shown.length > 1 && y) ranking("c2", lines.map(l => [l.geo, l.pts.find(p => p[0] === y)?.[1]]), unit, dec);
    main.querySelectorAll("[data-geo]").forEach(e => e.onchange = () => {
      const t = [...main.querySelectorAll("[data-geo]:checked")].map(x => x.dataset.geo); set({ t: (t.length ? t : ["IT"]).join(",") });
    });
    const toggle = main.querySelector("[data-index]");
    if (toggle) toggle.onchange = () => set({ idx: toggle.checked ? "1" : "0" });
  }

  function regions(q) {
    const items = scope("regioni"), ind = items.find(i => i.id === q.get("i")) || byId.reg_occupazione || items[0];
    const years = A.points(ind, "IT").map(p => p[0]), b = years.includes(q.get("b")) ? q.get("b") : years.at(-1);
    const before = years.filter(y => y < b), a = before.includes(q.get("a")) ? q.get("a") : before[Math.max(0, before.length - 10)];
    const have = D.regions.filter(g => ind.series[g]), geos = ["IT", ...have];
    const pick = (k, fallback) => have.includes(q.get(k)) ? q.get(k) : have.includes(fallback) ? fallback : have[0];
    const r1 = pick("r1", "ITC4"), r2 = pick("r2", "ITF3"), order = ["IT", ...new Set([r1, r2])];
    const names = have.map(g => [g, nome(g)]).sort((x, y) => x[1].localeCompare(y[1], "it"));
    main.innerHTML = `<h1>Le regioni a confronto</h1><p class="lead">Dati ISTAT per regione e per le province autonome di Trento e Bolzano.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${select("b", "Anno", years.map(y => [y, y]).reverse(), b)}${a ? select("a", "Rispetto al", before.map(y => [y, y]).reverse(), a) : ""}</div>
      <h2>${esc(ind.name)}, ${b}</h2><div class="panel"><div id="c1"></div></div>
      ${a ? `<h2>Andamento nel tempo</h2><div class="filters">${select("r1", "Prima regione", names, r1)}${select("r2", "Seconda regione", names, r2)}</div><div class="panel"><div id="c2"></div></div>
      <h2>Cosa è cambiato dal ${a} al ${b}</h2><div class="panel scroll"><table><thead><tr><th>Territorio</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Variazione</th><th>Lettura</th></tr></thead><tbody>${geos.map(g => {
        const x = A.valueAt(ind, g, a), y = A.valueAt(ind, g, b), d = A.change(x, y, ind);
        return `<tr${g === "IT" ? ' class="italy"' : ""}><td>${esc(nome(g))}</td><td class="num">${A.number(x, ind.decimals)}</td><td class="num">${A.number(y, ind.decimals)}</td><td class="num">${esc(A.changeText(d, ind))}</td><td class="${tone(d, ind)}">${A.verdict(d, ind)}</td></tr>`;
      }).join("")}</tbody></table></div>` : ""}${source(ind)}`;
    ranking("c1", geos.map(g => [g, A.valueAt(ind, g, b)]), ind.unit, ind.decimals);
    if (a) lineChart("c2", order.map(geo => ({ geo, pts: A.points(ind, geo) })).filter(l => l.pts.length), order, ind.unit, ind.decimals);
  }

  function monthly(q) {
    const items = scope("mensile"), ind = items.find(i => i.id === q.get("i")) || items[0], all = A.points(ind, "IT");
    const n = ["5", "10", "20", "0"].includes(q.get("n")) ? q.get("n") : "10", pts = n === "0" ? all : all.slice(-n * 12);
    const [p, v] = all.at(-1), old = A.valueAt(ind, "IT", `${p.slice(0, 4) - 1}${p.slice(4)}`), d = A.change(old, v, ind);
    main.innerHTML = `<h1>Mese per mese</h1><p class="lead">Le serie più aggiornate, confrontate con lo stesso mese dell'anno prima.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${select("n", "Periodo", [["5", "Ultimi 5 anni"], ["10", "Ultimi 10 anni"], ["20", "Ultimi 20 anni"], ["0", "Tutta la serie"]], n)}</div>
      <h2>${esc(ind.name)}</h2><div class="cards stats">${card(month(p), esc(A.withUnit(v, ind)))}${card("Un anno prima", esc(A.withUnit(old, ind)))}${card("Variazione in 12 mesi", `<span class="${tone(d, ind)}">${esc(A.changeText(d, ind))}</span>`)}</div>
      <div class="panel"><div id="c1"></div></div>${source(ind)}${table(ind, ["IT"], pts[0][0])}`;
    lineChart("c1", [{ geo: "IT", pts }], ["IT"], ind.unit, ind.decimals);
  }

  function data() {
    main.innerHTML = `<h1>Dati e fonti</h1><p class="lead">Scarica tutti i dati della pagina, oppure controlla da dove arriva ogni indicatore e quando è stato aggiornato.</p>
      <p><button id="csv" type="button">Scarica tutto in CSV</button></p><p class="source">Il file si apre con Excel. Nella colonna Nota: b = cambio di metodo, p = provvisorio, e = stima, d = definizione diversa.</p>
      <div class="panel scroll"><table><thead><tr><th>Indicatore</th><th>Fonte</th><th>Dataset</th><th>Aggiornato</th></tr></thead><tbody>${D.indicators.map(i =>
        `<tr><td>${esc(i.name)}${i.scope === "europa" ? "" : i.scope === "regioni" ? " (regioni)" : " (mensile)"}</td><td>${esc(i.source)}</td><td>${esc(i.dataset)}</td><td>${day(i.fetched)}${i.error ? `<br><span class="bad">Ultimo tentativo non riuscito: ${esc(i.error)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
    document.getElementById("csv").onclick = () => {
      const cell = v => /[";\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
      const rows = [["Tema", "Indicatore", "Territorio", "Periodo", "Valore", "Unità", "Nota", "Fonte", "Dataset"]];
      for (const i of ready) for (const [g, pts] of Object.entries(i.series)) for (const [p, v, f] of pts) rows.push([i.theme, i.name, nome(g), p, String(v).replace(".", ","), i.unit, f || "", i.source, i.dataset]);
      const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(";")).join("\r\n")], { type: "text/csv" }));
      Object.assign(document.createElement("a"), { href: url, download: "italia-in-numeri.csv" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  // ---------------------------------------------------------------- disegno
  const needs = { panoramica: "europa", confronto: "europa", europa: "europa", regioni: "regioni", mensili: "mensile" };
  function render(moved) {
    const { page, q } = route(), [, title, view] = PAGES.find(p => p[0] === page);
    const focused = document.activeElement?.dataset || {};
    const again = ["key", "geo", "index"].filter(k => k in focused).map(k => `[data-${k}="${focused[k]}"]`)[0];
    document.title = `${title} | Italia in numeri`;
    document.getElementById("nav").innerHTML = PAGES.map(([id, t]) => `<a href="#${id}"${id === page ? ' aria-current="page"' : ""}>${t}</a>`).join("");
    if (needs[page] && !scope(needs[page]).length) {
      main.innerHTML = `<h1>${title}</h1><p class="lead">Questi dati non sono ancora stati scaricati. Compariranno dopo il prossimo aggiornamento.</p>`;
    } else view(q);
    main.querySelectorAll("select[data-key]").forEach(e => e.onchange = () => set({ [e.dataset.key]: e.value }));
    if (moved) { scrollTo(0, 0); main.focus({ preventScroll: true }); } else if (again) main.querySelector(again)?.focus({ preventScroll: true });
  }
  Plotly.register({ moduleType: "locale", name: "it", dictionary: { "Download plot as a PNG": "Scarica come immagine", "Download plot as a png": "Scarica come immagine" },
    format: { shortMonths: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"], date: "%d/%m/%Y", decimal: ",", thousands: "." } });
  document.getElementById("footer").innerHTML = `Dati ufficiali di ISTAT, Banca d'Italia ed Eurostat${D.generated ? `, aggiornati il ${day(D.generated)}` : ""}. <a href="https://github.com/tittalogna-96/openstats-pipeline">Codice e metodo su GitHub</a>`;
  addEventListener("hashchange", () => render(true));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render(false));
  render(false);
})();
