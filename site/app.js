// La pagina: ogni vista è descritta dall'indirizzo (#confronto?i=debito_pil&a=2015&b=2025),
// quindi si può salvare o condividere così com'è.
(function () {
  const D = window.OPENSTATS || { indicators: [], names: {}, countries: [], regions: [], provinces: {} };
  // Gli indicatori con ratio si calcolano qui, a partire dagli importi ufficiali.
  const raw = Object.fromEntries(D.indicators.map(i => [i.id, i]));
  for (const i of D.indicators) if (i.ratio?.length) {
    i.parts = i.ratio.map(id => raw[id]);
    i.series = A.ratio(...i.parts);
    i.fetched = i.parts.map(p => p.fetched).sort()[0];
  }
  const ready = D.indicators.filter(i => i.series.IT);
  // Criteri di valutazione: quelli del catalogo, con le eventuali modifiche salvate in questo browser.
  const RULES = "openstats.criteri";
  const standard = Object.fromEntries(D.indicators.map(i => [i.id, { good: i.good, why: i.why }]));
  const validRule = g => ["up", "down", "neutral"].includes(g) || (typeof g === "number" && Number.isFinite(g));
  let rules = {};
  try { rules = JSON.parse(localStorage.getItem(RULES) || "{}") || {}; } catch { /* memoria non disponibile */ }
  function applyRules() {
    for (const i of D.indicators) {
      i.custom = i.id in standard && validRule(rules[i.id]) && rules[i.id] !== standard[i.id].good;
      Object.assign(i, i.custom ? { good: rules[i.id], why: "" } : standard[i.id]);
    }
  }
  function saveRules() {
    for (const id of Object.keys(rules)) if (!validRule(rules[id]) || rules[id] === standard[id]?.good) delete rules[id];
    try { localStorage.setItem(RULES, JSON.stringify(rules)); } catch { /* vale solo per questa visita */ }
    applyRules();
    render(false);
  }
  applyRules();
  const byId = Object.fromEntries(ready.map(i => [i.id, i]));
  const main = document.getElementById("main");
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const nome = g => D.names[g] || g;
  const isProvince = g => g in D.provinces;
  const title = g => isProvince(g) ? `Provincia di ${nome(g)}` : nome(g);
  const byName = (x, y) => nome(x).localeCompare(nome(y), "it");
  const scope = s => ready.filter(i => i.scope === s);
  const day = iso => iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "mai";
  const month = p => p.length > 4 ? `${p.slice(5)}/${p.slice(0, 4)}` : p;

  const PAGES = [["panoramica", "Panoramica", overview], ["confronto", "Confronto tra anni", compare], ["territori", "Regioni e province", territories],
    ["spesa", "Spesa pubblica", spending], ["rapporti", "Rapporti", ratios], ["migrazioni", "Migrazioni", migration], ["europa", "Italia ed Europa", europe], ["mensili", "Dati mensili", monthly], ["criteri", "Criteri", criteria], ["dati", "Dati e fonti", data]];

  // ------------------------------------------------------------- indirizzo
  function route() {
    const [asked, query] = location.hash.slice(1).split("?");
    const page = asked === "regioni" ? "territori" : asked;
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
  function territorySelect(key, label, chosen, first) {
    const group = (name, list) => list.length ? `<optgroup label="${esc(name)}">${options(list.map(g => [g, nome(g)]), chosen)}</optgroup>` : "";
    return `<label>${label}<select data-key="${key}">${first || `<option value="IT"${chosen === "IT" ? " selected" : ""}>Italia intera</option>`}${group("Regioni", [...D.regions].sort(byName))}${[...D.regions].sort(byName).map(r =>
      group(`Province: ${nome(r)}`, Object.keys(D.provinces).filter(p => D.provinces[p] === r).sort(byName))).join("")}</select></label>`;
  }
  const TONES = { Migliora: "good", Peggiora: "bad" }, ARROWS = { "In crescita": "▲ ", "In diminuzione": "▼ " };
  const tone = (a, b, ind) => TONES[A.verdict(a, b, ind)] || "flat";
  const trend = (a, b, ind) => { const t = A.trend(a, b, ind); return (ARROWS[t] || "") + t; };
  const badge = (a, b, ind) => `<span class="${tone(a, b, ind)}">${A.verdict(a, b, ind)}</span>`;
  // Lo stesso fenomeno in euro, quando esiste: accompagna le percentuali.
  const money = ind => { const m = raw[ind.euro] || ind.parts?.[0]; return m && m.unit.includes("€") && m !== ind && ind.unit.startsWith("%") ? m : null; };
  const euro = (ind, g, y) => { const m = money(ind), v = m && y ? A.valueAt(m, g, y) : null; return v === null ? "" : `<small class="euro">${esc(A.withUnit(v, m))}</small>`; };
  const euroDiff = (ind, g, from, to) => { const m = money(ind); if (!m) return ""; const x = A.valueAt(m, g, from), y = A.valueAt(m, g, to); return x === null || y === null ? "" : `<small class="euro">${esc(A.difference(x, y, m))}</small>`; };
  const card = (name, value, extra = "") => `<div class="card"><span class="name">${name}</span><span class="value">${value}</span>${extra}</div>`;
  const ext = (href, text, label) => `<a href="${esc(href)}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ""}>${esc(text)}</a>`;
  // Un rapporto cita entrambi i dataset da cui è calcolato.
  const origins = ind => ind.parts || [ind];
  const datasets = ind => [...new Map(origins(ind).map(i => [i.source.dataset, i.source])).values()];
  const sourceLink = ind => { const s = origins(ind)[0].source; return ext(s.page, s.name, `Fonte di ${ind.name}: ${s.name}, dataset ${s.dataset}`); };
  const fullSource = ind => origins(ind).map(({ source: s, name }) => `${ext(s.page, `${s.name}, dataset ${s.dataset}`)} (${ext(s.data, "dati originali", `Dati originali: ${name}, dataset ${s.dataset}`)})`).join(" e ") + (ind.parts ? `. Rapporto calcolato da questa pagina: ${esc(ind.parts[0].name)} su ${esc(ind.parts[1].name)}` : "");
  const source = ind => `<p class="source"><strong>Fonte:</strong> ${fullSource(ind)}. ${ind.manual ? "Inserito a mano" : `Scaricato il ${day(ind.fetched)}`}.${ind.note ? " " + esc(ind.note) : ""}</p>`;
  const criterion = ind => `<p class="source"><strong>Valutazione:</strong> ${esc(A.criterion(ind))}${ind.custom ? " (criterio modificato da te)" : ""} <a href="#criteri">Come funziona</a></p>`;
  const customNotice = items => { const n = items.filter(i => i.custom).length; return n ? `<p class="notice">Qui ${n === 1 ? "un indicatore segue un criterio modificato" : `${n} indicatori seguono criteri modificati`} da te. <a href="#criteri">Rivedi i criteri</a></p>` : ""; };
  function breakNotice(ind, geos, from, to) {
    const found = geos.map(g => [g, A.breaks(ind, g, from, to)]).filter(x => x[1].length);
    if (!found.length) return "";
    const years = [...new Set(found.flatMap(x => x[1]))].sort();
    const text = found.length > 5 ? `${years.join(", ")}, per ${found.length} territori` : found.map(([g, y]) => `${esc(nome(g))} ${y.join(", ")}`).join("; ");
    return `<p class="notice"><strong>Attenzione al confronto.</strong> La fonte segnala un cambio di metodo: ${text}.</p>`;
  }
  // Indicatori da seguire: la scelta resta in questo browser.
  const MEMORY = "openstats.nascosti";
  let hidden = new Set();
  try { hidden = new Set(JSON.parse(localStorage.getItem(MEMORY) || "[]")); } catch { /* memoria non disponibile */ }
  const itemsFor = g => g === "IT" ? [...scope("europa"), ...scope("territori").filter(i => i.national)] : scope("territori").filter(i => i.series[g]);
  const followed = g => itemsFor(g).filter(i => !hidden.has(i.id));
  function chooser(g) {
    const items = itemsFor(g), on = items.filter(i => !hidden.has(i.id)).length;
    return `<details class="chooser"${chooser.open ? " open" : ""}><summary>Scegli gli indicatori da seguire (${on} su ${items.length})</summary><div class="panel">
      <p><button type="button" data-all="1">Tutti</button> <button type="button" data-all="0">Nessuno</button></p>${[...new Set(items.map(i => i.theme))].map(t =>
      `<fieldset><legend>${esc(t)}</legend>${items.filter(i => i.theme === t).map(i => `<label class="chip"><input type="checkbox" data-follow="${i.id}"${hidden.has(i.id) ? "" : " checked"}>${esc(i.name)}</label>`).join("")}</fieldset>`).join("")}</div></details>`;
  }
  function bindChooser(g) {
    const save = () => { try { localStorage.setItem(MEMORY, JSON.stringify([...hidden])); } catch { /* vale solo per questa visita */ } render(false); };
    main.querySelector(".chooser").ontoggle = e => { chooser.open = e.target.open; };
    main.querySelectorAll("[data-follow]").forEach(e => e.onchange = () => { e.checked ? hidden.delete(e.dataset.follow) : hidden.add(e.dataset.follow); save(); });
    main.querySelectorAll("[data-all]").forEach(e => e.onclick = () => { for (const i of itemsFor(g)) e.dataset.all === "1" ? hidden.delete(i.id) : hidden.add(i.id); save(); });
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
  // La fonte sta dentro al grafico, così resta anche nell'immagine salvata.
  const wrap = text => { const max = narrow() ? 42 : 110, out = [""]; for (const w of text.split(" ")) (out.at(-1) + w).length > max ? out.push(w + " ") : out[out.length - 1] += w + " "; return out.map(l => esc(l.trim())).join("<br>"); };
  const heading = (ind, name = ind.name) => ({ text: `<b>${wrap(name)}</b><br>${wrap(`Fonte: ${datasets(ind).map(s => `${s.name}, ${s.dataset}`).join(" e ")}${ind.parts ? " (elaborazione)" : ""}`)}`, x: 0, xref: "container", xanchor: "left", y: 1, yref: "container", yanchor: "top", pad: { t: 18, l: 4 }, font: { size: 12, color: css("--muted") } });
  function plot(id, traces, layout) {
    const axis = { gridcolor: css("--grid"), linecolor: css("--axis"), zerolinecolor: css("--axis"), automargin: true, fixedrange: true };
    const base = {
      paper_bgcolor: css("--surface"), plot_bgcolor: css("--surface"), separators: ",.", hovermode: "x unified", dragmode: false,
      font: { family: getComputedStyle(document.body).fontFamily, size: 13, color: css("--muted") },
      hoverlabel: { bgcolor: css("--surface"), bordercolor: css("--line"), font: { color: css("--ink") } },
      margin: { l: 8, r: 24, t: 24, b: 8 }, showlegend: false, legend: { orientation: "h", y: 1.02, yanchor: "bottom", x: 0 }, ...layout,
      xaxis: { ...axis, showgrid: false, ...layout.xaxis }, yaxis: { ...axis, separatethousands: true, exponentformat: "none", ...layout.yaxis },
    };
    Plotly.newPlot(id, traces, base, { responsive: true, displaylogo: false, locale: "it",
      modeBarButtonsToRemove: ["zoom2d", "pan2d", "select2d", "lasso2d", "zoomIn2d", "zoomOut2d", "autoScale2d", "resetScale2d"],
      toImageButtonOptions: { format: "png", scale: 2, filename: "italia-in-numeri" } });
  }
  function yearAxis(years) {
    const n = years.map(Number), span = Math.max(...n) - Math.min(...n) + 1;
    return { tickformat: "d", dtick: Math.max(1, Math.ceil(span / (narrow() ? 5 : 12))), tick0: Math.max(...n), range: [Math.min(...n) - 0.6, Math.max(...n) + 0.6] };
  }
  // lines: [{geo, pts: [[periodo, valore]]}]; il colore dipende dal territorio, non dal filtro.
  function lineChart(id, lines, order, unit, decimals, text, marks = []) {
    const color = g => css(`--s${order.indexOf(g) % 5 + 1}`);
    const isMonth = lines[0].pts[0][0].length > 4;
    const traces = lines.map(({ geo, pts }) => ({ x: pts.map(p => isMonth ? p[0] + "-01" : +p[0]), y: pts.map(p => p[1]), name: nome(geo), mode: "lines",
      line: { color: color(geo), width: geo === "IT" ? 3 : 2 }, hovertemplate: `%{y:,.${decimals}f}${lines.length > 1 ? "" : "<extra></extra>"}` }));
    for (const p of lines[0].pts.filter(p => marks.includes(p[0]))) {
      traces.push({ x: [+p[0]], y: [p[1]], mode: "markers+text", text: [p[0]], textposition: "top center", textfont: { color: css("--ink") }, hoverinfo: "skip",
        showlegend: false, cliponaxis: false, marker: { size: 11, color: color(lines[0].geo), line: { color: css("--surface"), width: 2 } } });
    }
    const many = lines.length > 1, annotations = [], longest = Math.max(...lines.map(l => nome(l.geo).length));
    if (many && !narrow()) { // nome a fine linea, distanziando quelli che si toccherebbero
      const all = lines.flatMap(l => l.pts.map(p => p[1])), step = (Math.max(...all) - Math.min(...all) || 1) * 0.075;
      let previous = -Infinity;
      for (const l of [...lines].sort((a, b) => a.pts.at(-1)[1] - b.pts.at(-1)[1])) {
        previous = Math.max(l.pts.at(-1)[1], previous + step);
        annotations.push({ x: +l.pts.at(-1)[0], y: previous, text: nome(l.geo), showarrow: false, xanchor: "left", xshift: 8, font: { color: css("--ink"), size: 12 } });
      }
    }
    plot(id, traces, { title: text, height: 440, showlegend: many, annotations, margin: { l: 8, r: annotations.length ? Math.min(230, 40 + 7 * longest) : 20, t: many ? (narrow() ? 90 + 15 * lines.length : longest > 16 ? 112 : 90) : 72, b: 8 },
      xaxis: isMonth ? { type: "date", hoverformat: "%m/%Y" } : yearAxis(lines.flatMap(l => l.pts.map(p => p[0]))), yaxis: { title: { text: unit } } });
  }
  // Sul telefono i nomi lunghi perdono la parentesi e vanno a capo.
  const tick = name => { if (!narrow() || name.length < 22) return esc(name); const out = [""]; for (const w of name.replace(/ \(.*/, "").split(" ")) (out.at(-1) + w).length > 20 ? out.push(w + " ") : out[out.length - 1] += w + " "; return out.map(l => esc(l.trim())).join("<br>"); };
  function ranking(id, rows, unit, decimals, text, signed = false) {
    rows = rows.filter(r => !A.missing(r[1])).sort((a, b) => a[1] - b[1]);
    plot(id, [{ type: "bar", orientation: "h", x: rows.map(r => r[1]), y: rows.map(r => tick(nome(r[0]))), cliponaxis: false, textposition: "outside",
      text: rows.map(r => A.number(r[1], decimals, signed)), textfont: { color: css("--ink") }, hovertemplate: "%{y}: %{text}<extra></extra>",
      marker: { cornerradius: 4, color: rows.map(r => css(r[0] === "IT" ? "--s1" : "--rest")) } }],
    { title: text, height: (narrow() && rows.some(r => nome(r[0]).length > 21) ? 40 : 26) * rows.length + 130, hovermode: "closest", bargap: 0.25, margin: { l: 8, r: 56, t: narrow() ? 72 : 56, b: 8 },
      xaxis: { showgrid: true, title: { text: unit }, separatethousands: true, exponentformat: "none", ...(rows.some(r => r[1] < 0) ? { range: [rows[0][1] * (narrow() ? 1.6 : 1.25), Math.max(0, rows.at(-1)[1]) * 1.15 - rows[0][1] * 0.05] } : {}) }, yaxis: { showgrid: false, type: "category" } });
  }

  // ------------------------------------------------------------------ viste
  const known = g => g === "IT" || D.regions.includes(g) || isProvince(g);
  const place = q => known(q.get("t")) ? q.get("t") : "IT";
  function yearsOf(items, g) {
    const count = {};
    for (const i of items) for (const [y] of A.points(i, g)) count[y] = (count[y] || 0) + 1;
    const years = Object.keys(count).sort(), most = Math.max(...Object.values(count));
    // L'anno più recente con quasi tutti gli indicatori: alcuni escono in ritardo.
    return { years, recent: years.filter(y => count[y] >= 0.75 * most).at(-1) };
  }
  // Coppia di anni valida: il secondo sempre dopo il primo, di norma a dieci anni di distanza.
  function pair(q, years, recent) {
    const b = years.includes(q.get("b")) && q.get("b") > years[0] ? q.get("b") : recent;
    const before = years.filter(y => y < b);
    return { b, before, a: before.includes(q.get("a")) ? q.get("a") : before.includes(String(b - 10)) ? String(b - 10) : before[0] };
  }
  const yearList = list => list.map(y => [y, y]).reverse();
  const tally = (rows, ind) => { // rows: [[valore a, valore b, indicatore]]
    const n = f => rows.filter(f).length, v = name => n(r => A.verdict(r[0], r[1], r[2] || ind) === name), t = name => n(r => A.trend(r[0], r[1], r[2] || ind) === name);
    return { better: v("Migliora"), worse: v("Peggiora"), up: t("In crescita"), down: t("In diminuzione"), flat: t("Stabile"), none: t("n.d.") };
  };
  const plural = (n, one, many) => `<strong>${n}</strong> ${n === 1 ? one : many}`;

  function overview(q) {
    const g = place(q), items = followed(g), all = itemsFor(g);
    // Il confronto è con la rilevazione precedente: di norma l'anno prima.
    const earlier = i => A.points(i, g).at(-2) || [null, null];
    const rows = items.map(i => [earlier(i)[1], A.last(i, g)[1], i]), n = tally(rows);
    main.innerHTML = `<h1>${g === "IT" ? "Come sta l'Italia" : `${esc(title(g))} in sintesi`}</h1>
      <p class="lead">Ultimo dato ufficiale di ogni indicatore a confronto con quello precedente: ${plural(n.better, "migliora", "migliorano")}, ${plural(n.worse, "peggiora", "peggiorano")}. Scegline uno per confrontarlo con il passato.</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}</div>${chooser(g)}${customNotice(items)}` +
      (items.length ? "" : `<p>${all.length ? "Nessun indicatore selezionato." : "Non ci sono ancora dati per questo territorio."}</p>`) +
      [...new Set(items.map(i => i.theme))].map(t => `<h2>${esc(t)}</h2><div class="cards">${items.filter(i => i.theme === t).map(ind => {
        const [year, value] = A.last(ind, g), [before, old] = earlier(ind), italy = A.valueAt(ind, "IT", year);
        const to = link("confronto", { t: g, i: ind.id, a: String(Math.max(+A.points(ind, g)[0][0], year - 10)), b: year });
        const average = g !== "IT" && italy !== null && !ind.level ? `<span class="delta flat">Italia: ${esc(A.withUnit(italy, ind))}</span>` : "";
        return `<div class="card link"><a class="name" href="${to}">${esc(ind.name)}, ${year}</a><span class="value">${A.number(value, ind.decimals)}${ind.unit === "%" ? "%" : ` <small>${esc(ind.unit)}</small>`}</span>${euro(ind, g, year)}` +
          (old === null ? "" : `<span class="delta ${tone(old, value, ind)}">${ARROWS[A.trend(old, value, ind)] || ""}${esc(A.changeText(A.change(old, value, ind), ind))} sul ${before}${ind.good === "neutral" ? "" : `, ${A.verdict(old, value, ind).toLowerCase()}`}</span>`) + average +
          spark(A.points(ind, g).slice(-15).map(p => p[1])) + `<span class="cite">Fonte: ${sourceLink(ind)}</span></div>`;
      }).join("")}</div>`).join("") + `<p class="source">Le frecce indicano crescita o diminuzione. Verde: la situazione migliora. Rosso: peggiora. Grigio: stabile o non valutata. <a href="#criteri">Criteri di valutazione</a></p>`;
    bindChooser(g);
  }

  function compare(q) {
    const g = place(q), all = itemsFor(g);
    if (!all.length) { main.innerHTML = `<h1>${esc(title(g))}</h1><div class="filters">${territorySelect("t", "Territorio", g)}</div><p>Non ci sono ancora dati per questo territorio.</p>`; return; }
    const { years, recent } = yearsOf(all, g), { a, b, before } = pair(q, years, recent);
    const ind = all.find(i => i.id === q.get("i")) || all.find(i => ["pil_reale", "t_occupazione"].includes(i.id)) || all[0];
    const { x: va, y: vb, from, to } = A.span(ind, g, a, b), growth = A.averageGrowth(va, vb, to - from);
    const cash = money(ind), shown = cash && q.get("v") === "euro" ? cash : ind;
    const pts = A.points(shown, g).filter(p => p[0] >= a && p[0] <= b), steps = A.yearlyChange(shown, g, a, b);
    const rows = followed(g).map(i => { const s = A.span(i, g, a, b); return [s.x, s.y, i, s]; }), n = tally(rows);
    const other = rows.some(r => r[3].from !== a || r[3].to !== b), year = (used, asked) => used === asked ? "" : ` <small class="flat">(${used})</small>`;
    main.innerHTML = `<h1>${esc(g === "IT" ? "Italia" : title(g))}: ${a} e ${b} a confronto</h1>
      <p class="lead">Tra i due anni ${plural(n.better, "indicatore migliora", "indicatori migliorano")} e ${plural(n.worse, "peggiora", "peggiorano")}. ${plural(n.up, "valore è in crescita", "valori sono in crescita")}, ${plural(n.down, "è in diminuzione", "sono in diminuzione")}.${n.none ? ` Per ${n.none} non ci sono dati sufficienti.` : ""}</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}</div>${chooser(g)}${customNotice(followed(g))}
      <h2>Tutti gli indicatori</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Indicatore</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th><th>Situazione</th><th>Fonte</th></tr></thead><tbody>${rows.map(([x, y, i, s]) =>
        `<tr><td><a href="${link("confronto", { t: g, i: i.id, a, b })}" data-detail>${esc(i.name)}</a>${A.breaks(i, g, a, b).length ? " *" : ""}</td><td class="num"><span>${esc(A.withUnit(x, i))}${year(s.from, a)}${euro(i, g, s.from)}</span></td><td class="num"><span>${esc(A.withUnit(y, i))}${year(s.to, b)}${euro(i, g, s.to)}</span></td><td class="num"><span>${esc(A.difference(x, y, i))}${euroDiff(i, g, s.from, s.to)}</span></td><td class="nowrap">${trend(x, y, i)}</td><td>${badge(x, y, i)}</td><td>${sourceLink(i)}</td></tr>`).join("")}</tbody></table></div>
      <p class="source">* Metodo di rilevazione cambiato nel periodo: confronto meno preciso.${other ? " Tra parentesi: anno usato al posto di quello scelto, perché il dato manca." : ""}</p>
      <h2 id="dettaglio" tabindex="-1">Dettaglio: ${esc(ind.name)}</h2><div class="filters">${indicatorSelect(all, ind.id)}${cash ? select("v", "Grafici in", [["", ind.unit], ["euro", cash.unit]], shown === cash ? "euro" : "") : ""}</div>${breakNotice(ind, [g], a, b)}
      <div class="cards stats">${card(from, esc(A.withUnit(va, ind)), euro(ind, g, from))}${card(to, esc(A.withUnit(vb, ind)), euro(ind, g, to))}${card("Differenza", esc(A.difference(va, vb, ind)), euroDiff(ind, g, from, to))}${card("Andamento", trend(va, vb, ind))}${card("Situazione", badge(va, vb, ind))}${ind.change === "percent" && growth !== null ? card("Media annua", A.number(growth, 1, true) + "%") : ""}</div>
      ${pts.length > 1 ? `<div class="panel"><div id="c1"></div></div>` : `<p>Non ci sono abbastanza dati per questo periodo.</p>`}
      ${steps.length ? `<div class="panel"><div id="c2"></div></div>` : ""}${criterion(ind)}${source(ind)}${cash ? `<p class="source">${cash.id === "pil_reale" ? "Importi al netto dell'inflazione (prezzi 2020)." : "Importi a prezzi correnti: la crescita in euro include l'inflazione."}${ind.parts ? "" : ` Fonte degli importi: ${fullSource(cash)}.`}</p>` : ""}`;
    if (pts.length > 1) lineChart("c1", [{ geo: g, pts }], [g], shown.unit, shown.decimals, heading(shown, `${ind.name}, ${title(g)}`), [from, to]);
    if (steps.length) plot("c2", [{ type: "bar", x: steps.map(s => +s[0]), y: steps.map(s => s[1]), marker: { color: css("--s1"), cornerradius: 4 }, hovertemplate: `%{y:+,.${A.changeDecimals(shown)}f}<extra></extra>` }],
      { title: heading(shown, "Variazione rispetto all'anno prima"), height: 300, bargap: 0.3, margin: { l: 8, r: 24, t: 60, b: 8 }, xaxis: yearAxis(steps.map(s => s[0])), yaxis: { title: { text: A.changeUnit(shown).trim() } } });
    bindChooser(g);
    main.querySelectorAll("[data-detail]").forEach(e => e.onclick = event => {
      event.preventDefault();
      history.replaceState(null, "", e.getAttribute("href"));
      render(false);
      document.getElementById("dettaglio").scrollIntoView();
      document.getElementById("dettaglio").focus({ preventScroll: true });
    });
  }

  const MODES = [["regioni", "Tutte le regioni"], ["province", "Tutte le province"], ["scelti", "Solo i territori che scelgo"]];
  function territories(q) {
    const mode = MODES.some(m => m[0] === q.get("liv")) ? q.get("liv") : "regioni";
    const region = D.regions.includes(q.get("reg")) ? q.get("reg") : "";
    const chosen = (q.get("s") || "ITC45,ITE43,ITF33").split(",").filter(g => known(g) && g !== "IT");
    const pool = mode === "regioni" ? D.regions : mode === "province" ? Object.keys(D.provinces).filter(p => !region || D.provinces[p] === region) : chosen;
    const items = scope("territori").filter(i => pool.some(g => i.series[g]));
    const lists = `<div class="filters">${select("liv", "Confronta", MODES, mode)}${mode === "province" ? select("reg", "Regione", [["", "Tutta Italia"], ...[...D.regions].sort(byName).map(r => [r, nome(r)])], region) : ""}
      ${mode === "scelti" ? `${territorySelect("aggiungi", "Aggiungi un territorio", "", `<option value="">Regione o provincia</option>`)}<fieldset><legend>Territori scelti</legend>${chosen.map(g => `<button type="button" class="chip" data-remove="${g}" aria-label="Togli ${esc(title(g))}">${esc(isProvince(g) ? nome(g) + " (prov.)" : nome(g))} ✕</button>`).join("") || "Nessuno"}</fieldset>` : ""}</div>`;
    const bind = () => {
      main.querySelectorAll("[data-remove]").forEach(e => e.onclick = () => set({ s: chosen.filter(g => g !== e.dataset.remove).join(",") || "-" }));
    };
    if (!items.length) { main.innerHTML = `<h1>Regioni e province a confronto</h1>${lists}<p>${mode === "scelti" ? "Aggiungi almeno una regione o una provincia." : "Dati non ancora disponibili."}</p>`; bind(); return; }
    const ind = items.find(i => i.id === q.get("i")) || items.find(i => i.id === "t_occupazione") || items[0];
    const geos = pool.filter(g => ind.series[g]), absent = pool.filter(g => !ind.series[g]);
    const { years, recent } = (() => { // anni coperti da quasi tutti i territori
      const count = {}; for (const g of geos) for (const [y] of A.points(ind, g)) count[y] = (count[y] || 0) + 1;
      const list = Object.keys(count).filter(y => count[y] >= 0.75 * geos.length).sort(); return { years: list, recent: list.at(-1) };
    })();
    const { a, b, before } = pair(q, years, recent), two = a !== undefined;
    const rows = geos.map(g => ({ g, x: two ? A.valueAt(ind, g, a) : null, y: A.valueAt(ind, g, b) })).map(r => ({ ...r, d: A.change(r.x, r.y, ind) }));
    const italy = { g: "IT", x: two ? A.valueAt(ind, "IT", a) : null, y: A.valueAt(ind, "IT", b) }; italy.d = A.change(italy.x, italy.y, ind);
    const n = tally(rows.map(r => [r.x, r.y]), ind), low = v => A.missing(v) ? -Infinity : v;
    const order = ["nome", "val", "diff"].includes(q.get("ord")) ? q.get("ord") : "val";
    rows.sort(order === "nome" ? (p, r) => byName(p.g, r.g) : order === "val" ? (p, r) => low(r.y) - low(p.y) : (p, r) => low(r.d) - low(p.d));
    // Con molte province il grafico mostra i dieci valori più alti e i dieci più bassi.
    const short = rows.length > 30 && q.get("tutte") !== "1";
    const pick = key => { const l = rows.filter(r => !A.missing(r[key])).sort((p, r) => r[key] - p[key]); return [...(short ? [...l.slice(0, 10), ...l.slice(-10)] : l), italy].filter(r => !A.missing(r[key])); };
    const showItaly = !ind.level, bars = key => pick(key).filter(r => r.g !== "IT" || showItaly || key === "d").map(r => [r.g, r[key]]);
    const moved = rows.filter(r => !A.missing(r.d)).sort((p, r) => r.d - p.d);
    const lineGeos = [...new Set(["IT", ...(mode === "scelti" ? geos : [moved[0]?.g, moved.at(-1)?.g])])].filter(g => g && ind.series[g]).slice(0, 5);
    const where = mode === "regioni" ? "regioni" : mode === "province" ? region ? `province, ${nome(region)}` : "province" : "territori scelti";
    const base = ind.level && lineGeos.length > 1 ? A.commonYears(ind, lineGeos, "0")[0] : null;
    const start = base || lineGeos.filter(g => g !== "IT").map(g => A.points(ind, g)[0][0]).sort()[0] || "0";
    const lines = lineGeos.map(geo => ({ geo, pts: A.points(ind, geo).filter(p => p[0] >= start).map(p => [p[0], base ? p[1] / A.valueAt(ind, geo, base) * 100 : p[1]]) }));
    const head = (key, text) => `<button type="button" class="sort" data-ord="${key}"${order === key ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${text}${order === key ? " ↓" : ""}</button>`;
    const row = r => `<tr${r.g === "IT" ? ' class="italy"' : ""}><td><a href="${link("confronto", { t: r.g, ...(r.g === "IT" ? {} : { i: ind.id }), ...(two ? { a, b } : {}) })}">${esc(nome(r.g))}</a></td>${mode === "regioni" ? "" : `<td>${isProvince(r.g) ? esc(nome(D.provinces[r.g])) : ""}</td>`}<td class="num">${A.number(r.x, ind.decimals)}${euro(ind, r.g, a)}</td><td class="num">${A.number(r.y, ind.decimals)}${euro(ind, r.g, b)}</td><td class="num">${esc(A.difference(r.x, r.y, ind))}${two ? euroDiff(ind, r.g, a, b) : ""}</td><td class="nowrap">${trend(r.x, r.y, ind)}</td><td>${badge(r.x, r.y, ind)}</td></tr>`;
    main.innerHTML = `<h1>Regioni e province a confronto</h1>
      <p class="lead">${esc(ind.name)}${two ? `, dal ${a} al ${b}: ${ind.good === "neutral" ? "" : `la situazione migliora in ${plural(n.better, "territorio", "territori")} e peggiora in <strong>${n.worse}</strong>. `}${ind.good === "neutral" ? "il" : "Il"} valore è in crescita in <strong>${n.up}</strong> e in diminuzione in <strong>${n.down}</strong>, su ${rows.length}.` : "."}</p>
      ${lists}<div class="filters">${indicatorSelect(items, ind.id)}${two ? select("a", "Dal", yearList(before), a) : ""}${select("b", "Al", yearList(two ? years.slice(1) : years), b)}</div>
      ${absent.length ? `<p class="notice">Dato non disponibile per: ${absent.length > 6 ? `${absent.length} territori` : absent.map(g => esc(title(g))).join(", ")}.${absent.some(isProvince) && !geos.some(isProvince) ? " Questo indicatore è pubblicato solo per regione." : ""}</p>` : ""}${two ? breakNotice(ind, geos, a, b) : ""}
      ${rows.length > 30 ? `<label class="chip wide"><input type="checkbox" data-full${short ? "" : " checked"}>Mostra tutti i ${rows.length} territori nei grafici (altrimenti i 10 valori più alti e i 10 più bassi)</label>` : ""}
      <div class="panel"><div id="c1"></div></div>${two && moved.length ? `<div class="panel"><div id="c2"></div></div>` : ""}
      ${two ? `<div class="panel"><div id="c3"></div></div>${mode === "scelti" ? (geos.length > 4 ? `<p class="source">Il grafico mostra l'Italia e i primi quattro territori scelti.</p>` : "") : `<p class="source">Il grafico mostra l'Italia e i due territori con la variazione più alta e più bassa.</p>`}` : ""}
      <h2>Tutti i valori</h2><div class="panel scroll"><table><thead><tr><th>${head("nome", "Territorio")}</th>${mode === "regioni" ? "" : "<th>Regione</th>"}<th class="num">${a || "Prima"}</th><th class="num">${head("val", b)}</th><th class="num">${head("diff", "Differenza")}</th><th>Andamento</th><th>Situazione</th></tr></thead><tbody>${row(italy)}${rows.map(row).join("")}</tbody></table></div>
      <p class="source">Valori in: ${esc(ind.unit)}. Le province autonome di Trento e Bolzano compaiono anche tra le regioni.</p>${criterion(ind)}${source(ind)}`;
    ranking("c1", bars("y"), ind.unit, ind.decimals, heading(ind, `${ind.name}, ${b} (${where})`));
    if (two && moved.length) ranking("c2", bars("d"), A.changeUnit(ind).trim(), A.changeDecimals(ind), heading(ind, `Variazione dal ${a} al ${b} (${where})`), true);
    if (two) lineChart("c3", lines, lineGeos, base ? `indice, ${base} = 100` : ind.unit, base ? 1 : ind.decimals, heading(ind, `${ind.name}, andamento nel tempo`));
    bind();
    main.querySelectorAll("[data-ord]").forEach(e => e.onclick = () => set({ ord: e.dataset.ord }));
    const full = main.querySelector("[data-full]");
    if (full) full.onchange = () => set({ tutte: full.checked ? "1" : "0" });
  }

  function europe(q) {
    const items = scope("europa"), ind = items.find(i => i.id === q.get("i")) || byId.pil_pro_capite || items[0];
    const cash = money(ind), inEuro = cash && q.get("v") === "euro", view = inEuro ? cash : ind;
    const have = D.countries.filter(g => view.series[g]);
    const asked = q.has("t") ? q.get("t").split(",") : D.countries;
    const geos = have.filter(g => asked.includes(g)), shown = geos.length ? geos : ["IT"];
    const years = [...new Set(shown.flatMap(g => A.points(view, g).map(p => p[0])))].sort();
    const from = years.slice(0, -1).includes(q.get("da")) ? q.get("da") : years[Math.max(0, years.length - 21)];
    const common = A.commonYears(view, shown, from), index = view.level && (inEuro ? q.get("idx") === "1" : q.get("idx") !== "0") && common.length > 0;
    const lines = shown.map(geo => {
      const base = index ? A.valueAt(view, geo, common[0]) : 0;
      return { geo, pts: A.points(view, geo).filter(p => p[0] >= (index ? common[0] : from)).map(p => [p[0], index ? p[1] / base * 100 : p[1]]) };
    }).filter(l => l.pts.length);
    const unit = index ? `indice, ${common[0]} = 100` : view.unit, dec = index ? 1 : view.decimals, y = common.at(-1);
    main.innerHTML = `<h1>L'Italia in Europa</h1><p class="lead">Lo stesso indicatore, calcolato allo stesso modo in ogni Paese.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${cash ? select("v", "Valori in", [["", ind.unit], ["euro", cash.unit]], inEuro ? "euro" : "") : ""}${select("da", "Dal", years.slice(0, -1).map(v => [v, v]).reverse(), from)}
      <fieldset><legend>Territori</legend>${have.map(g => `<label class="chip"><input type="checkbox" data-geo="${g}"${shown.includes(g) ? " checked" : ""}>${esc(nome(g))}</label>`).join("")}</fieldset>
      ${view.level ? `<label class="chip"><input type="checkbox" data-index${index ? " checked" : ""}>Confronta la crescita (base 100)</label>` : ""}</div>
      ${breakNotice(view, shown, from, years.at(-1))}<div class="panel"><div id="c1"></div></div>
      ${shown.length > 1 && y ? `<div class="panel"><div id="c2"></div></div>` : ""}${source(view)}${table(view, shown, from)}`;
    lineChart("c1", lines, D.countries, unit, dec, heading(view));
    if (shown.length > 1 && y) ranking("c2", lines.map(l => [l.geo, l.pts.find(p => p[0] === y)?.[1]]), unit, dec, heading(view, `${ind.name}, classifica ${y}`));
    main.querySelectorAll("[data-geo]").forEach(e => e.onchange = () => {
      const t = [...main.querySelectorAll("[data-geo]:checked")].map(x => x.dataset.geo); set({ t: (t.length ? t : ["IT"]).join(",") });
    });
    const toggle = main.querySelector("[data-index]");
    if (toggle) toggle.onchange = () => set({ idx: toggle.checked ? "1" : "0" });
  }

  // ------------------------------------------------- spesa pubblica e rapporti
  const amounts = (...groups) => scope("importi").filter(i => groups.includes(i.group));
  const sentence = (v, ind) => esc(A.withUnit(v, ind));
  const countriesOf = ind => D.countries.filter(g => ind.series[g]);
  const MEASURES = [["pil", "% del PIL"], ["quota", "Su 100 € di spesa pubblica"], ["euro", "Miliardi di euro"], ["testa", "Euro per abitante"]];
  // Un nuovo indicatore calcolato, che cita entrambe le fonti.
  function derived(num, den, name) {
    const people = den.id === "popolazione"; // miliardi di euro su milioni di persone: migliaia di euro a testa
    const same = D.indicators.find(i => i.ratio?.[0] === num.id && i.ratio?.[1] === den.id);
    return { id: `${num.id}:${den.id}`, name, parts: [num, den], series: A.ratio(num, den, people ? 1000 : 100), good: same?.good ?? "neutral", why: same?.why ?? "", custom: same?.custom, level: false,
      unit: people ? "€ per abitante" : den.id === "pil_nominale" ? "% del PIL" : "%", decimals: people ? 0 : 2, change: people ? "percent" : "points",
      note: people ? "A prezzi correnti: la crescita include l'inflazione." : "", fetched: [num.fetched, den.fetched].sort()[0] };
  }
  const measured = (i, m) => m === "euro" ? i : derived(i, { pil: byId.pil_nominale, quota: byId.imp_spesa, testa: byId.popolazione }[m], i.name);

  function spending(q) {
    const m = MEASURES.some(x => x[0] === q.get("m")) ? q.get("m") : "pil", total = byId.imp_spesa;
    const g = countriesOf(total).includes(q.get("p")) ? q.get("p") : "IT";
    const years = A.points(total, g).map(p => p[0]), { a, b, before } = pair(q, years, years.at(-1));
    const line = i => { const ind = measured(i, m); return { i, ind, x: A.valueAt(ind, g, a), y: A.valueAt(ind, g, b) }; };
    const main10 = amounts("funzione").map(line).sort((p, r) => (r.y ?? -1) - (p.y ?? -1)), details = amounts("dettaglio").map(line), all = line(total);
    const row = (r, kind = "") => `<tr class="${kind}"><td>${kind === "sub" ? "di cui " : ""}<a href="${link("rapporti", { n: r.i.id, p: g, a, b })}">${esc(kind === "sub" ? r.i.name.toLowerCase() : r.i.name)}</a></td><td class="num"><span>${A.number(r.x, r.ind.decimals)}${euro(r.ind, g, a)}</span></td><td class="num"><span>${A.number(r.y, r.ind.decimals)}${euro(r.ind, g, b)}</span></td><td class="num"><span>${esc(A.difference(r.x, r.y, r.ind))}${euroDiff(r.ind, g, a, b)}</span></td><td class="nowrap">${trend(r.x, r.y, r.ind)}</td></tr>`;
    const top = main10.slice(0, 3), where = nome(g), inflated = m === "euro" || m === "testa";
    const share = r => A.valueAt(derived(r.i, total, ""), g, b);
    main.innerHTML = `<h1>Come si divide la spesa pubblica</h1>
      <p class="lead">${esc(where)}, ${b}: su 100 € di spesa pubblica, ${top.map(r => `<strong>${A.number(share(r), 0)} €</strong> vanno a ${esc(r.i.name.replace(/ \(.*/, "").toLowerCase())}`).join(", ")}.</p>
      <div class="filters">${select("p", "Paese", countriesOf(total).map(c => [c, nome(c)]), g)}${select("m", "Misura", MEASURES, m)}${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}</div>
      ${inflated ? `<p class="notice">Importi a prezzi correnti: la crescita include l'inflazione. Per confrontare gli anni è più adatta la misura in % del PIL.</p>` : ""}
      <div class="panel"><div id="c1"></div></div><div class="panel"><div id="c2"></div></div>
      <h2>Voce per voce</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Voce</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th></tr></thead><tbody>${row(all, "italy")}${main10.map(r => row(r) + details.filter(d => d.i.parent === r.i.id && d.y !== null).sort((p, s) => s.y - p.y).map(d => row(d, "sub")).join("")).join("")}</tbody></table></div>
      <p class="source">Valori in: ${esc(all.ind.unit)}${money(all.ind) ? ", con l'importo in miliardi di euro (a prezzi correnti: la crescita include l'inflazione)" : ""}. Scegli una voce per vederne il peso nel tempo e negli altri Paesi. Le funzioni seguono la classificazione internazionale COFOG.</p>
      <p class="source"><strong>Valutazione:</strong> spendere di più o di meno non è di per sé un miglioramento, quindi qui c'è solo l'andamento. Il giudizio sulle voci principali in rapporto al PIL si imposta nei <a href="#criteri">criteri</a>.</p>${source(m === "quota" ? { ...line(main10[0].i).ind, parts: [main10[0].i, total] } : main10[0].ind)}`;
    const text = name => { const h = main10[0].ind; return heading({ ...h, parts: h.parts }, `${name} (${where})`); };
    ranking("c1", main10.map(r => [r.i.name, r.y]), all.ind.unit, all.ind.decimals, text(`Spesa pubblica per funzione, ${b}`));
    ranking("c2", main10.map(r => [r.i.name, A.change(r.x, r.y, r.ind)]), A.changeUnit(all.ind).trim(), A.changeDecimals(all.ind), text(`Variazione dal ${a} al ${b}`), true);
  }

  // --------------------------------------------------------------- migrazioni
  const BANDS = [["0-14 anni", ["0_14"]], ["15-24 anni", ["15_19", "20_24"]], ["25-34 anni", ["25_29", "30_34"]], ["35-44 anni", ["35_39", "40_44"]], ["45-64 anni", ["45_49", "50_54", "55_59", "60_64"]], ["65 anni e più", ["65"]]];
  function migration(q) {
    const g = D.countries.includes(q.get("p")) ? q.get("p") : "IT", who = q.get("c") === "tutti" ? "tutti" : "cittadini";
    const list = ids => ids.map(id => byId[id]).filter(i => i && i.series[g]);
    const flows = list(["emigrati_italiani", "rientri", "emigrati", "immigrati"]), status = list(["sbarchi", "irregolari", "respinti", "ordini_partenza", "rimpatri", "rimpatri_su_ordini", "asilo_domande", "asilo_accolte", "permessi", "cittadinanze"]);
    const all = [...flows, ...status], { years, recent } = yearsOf(all, g), { a, b, before } = pair(q, years, recent);
    const label = i => g === "IT" ? i.name.replace(/^Cittadini che/, "Italiani che") : i.name;
    const year = (used, asked) => used === asked ? "" : ` <small class="flat">(${used})</small>`;
    const rows = items => `<div class="panel scroll"><table class="stack"><thead><tr><th>Voce</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th>${items.some(i => i.good !== "neutral") ? "<th>Situazione</th>" : ""}<th>Fonte</th></tr></thead><tbody>${items.map(i => { const s = A.span(i, g, a, b);
      return `<tr><td>${g === "IT" ? `<a href="${link("confronto", { i: i.id, a, b })}">${esc(label(i))}</a>` : esc(label(i))}${A.breaks(i, g, a, b).length ? " *" : ""}</td><td class="num">${A.number(s.x, i.decimals)}${i.unit === "%" && s.x !== null ? "%" : ""}${s.x === null ? "" : year(s.from, a)}</td><td class="num">${A.number(s.y, i.decimals)}${i.unit === "%" && s.y !== null ? "%" : ""}${s.y === null ? "" : year(s.to, b)}</td><td class="num">${esc(A.difference(s.x, s.y, i).replace(" persone", ""))}</td><td class="nowrap">${trend(s.x, s.y, i)}</td>${items.some(k => k.good !== "neutral") ? `<td>${badge(s.x, s.y, i)}</td>` : ""}<td>${sourceLink(i)}</td></tr>`; }).join("")}</tbody></table></div>`;
    const notes = items => `<details><summary>Che cosa misura ogni voce</summary><div class="panel">${items.map(i => `<p class="source"><strong>${esc(label(i))}.</strong> ${esc(i.note || "")} Fonte: ${fullSource(i)}.</p>`).join("")}</div></details>`;
    // Fasce di età: somma delle classi quinquennali di Eurostat.
    const bands = BANDS.map(([name, ids]) => { const parts = ids.map(x => byId[`em_${who}_${x}`]); return parts.every(Boolean) ? { name, parts, series: A.sum(parts), unit: "persone", decimals: 0, change: "percent", good: "neutral", source: parts[0].source } : null; }).filter(x => x && x.series[g]?.length > 1);
    let ages = "", ba, bb;
    if (bands.length) {
      const have = A.points(bands[0], g).map(p => p[0]); bb = have.filter(y => y <= b).at(-1) || have.at(-1); ba = have.find(y => y >= a && y < bb) || have[0];
      const total = y => bands.reduce((s, x) => s + (A.valueAt(x, g, y) || 0), 0);
      ages = `<div class="panel"><div id="c2"></div></div><div class="panel scroll"><table class="stack"><thead><tr><th>Età</th><th class="num">${ba}</th><th class="num">${bb}</th><th class="num">Quota ${bb}</th><th class="num">Differenza</th><th>Andamento</th></tr></thead><tbody>${bands.map(x => { const u = A.valueAt(x, g, ba), v = A.valueAt(x, g, bb);
        return `<tr><td>${x.name}</td><td class="num">${A.number(u, 0)}</td><td class="num">${A.number(v, 0)}</td><td class="num">${A.number(v / total(bb) * 100, 0)}%</td><td class="num">${esc(A.difference(u, v, x).replace(" persone", ""))}</td><td class="nowrap">${trend(u, v, x)}</td></tr>`; }).join("")}</tbody></table></div>`;
    }
    const leaving = byId.emigrati_italiani, s = leaving && A.span(leaving, g, a, b), citizens = g === "IT" ? "italiani" : "cittadini", arrivals = byId.sbarchi;
    main.innerHTML = `<h1>Chi parte e chi arriva</h1>
      <p class="lead">${s && s.y !== null ? `${esc(nome(g))}: nel ${s.to} hanno lasciato il Paese <strong>${A.number(s.y, 0)}</strong> ${citizens}${s.x !== null && s.from !== s.to ? `; nel ${s.from} erano stati ${A.number(s.x, 0)}` : ""}.` : ""}</p>
      <div class="filters">${select("p", "Paese", D.countries.filter(c => flows.length && leaving.series[c]).map(c => [c, nome(c)]), g)}${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}</div>
      <h2>Partenze e arrivi</h2><div class="panel"><div id="c1"></div></div>${rows(flows)}${notes(flows)}
      <h2>Chi parte, per età</h2><div class="filters">${select("c", "Chi", [["cittadini", g === "IT" ? "Solo italiani" : "Solo cittadini del Paese"], ["tutti", "Italiani e stranieri".replace("Italiani", g === "IT" ? "Italiani" : "Cittadini")]], who)}</div>${ages || `<p>Dato per età non disponibile per questo Paese.</p>`}
      ${bands.length ? `<p class="source">Fasce ottenute sommando le classi di età di Eurostat.</p>${source({ ...bands[0], parts: null, source: bands[0].source, fetched: bands[0].parts[0].fetched, note: "", name: "Partenze per età" })}` : ""}
      <h2>Ingressi irregolari, rimpatri, asilo e cittadinanza</h2>
      <div class="notice"><strong>Come leggere questi dati.</strong> Nessuna fonte conta tutti gli ingressi irregolari. Gli sbarchi contano solo gli arrivi via mare; le persone «trovate in posizione irregolare» sono quelle individuate, anche dopo anni di soggiorno. Rimpatri, asilo e cittadinanza riguardano in gran parte persone arrivate in anni diversi: le voci non si possono sottrarre l'una dall'altra.</div>
      ${rows(status)}<p class="source">* Metodo di rilevazione cambiato nel periodo. Tra parentesi: anno usato quando quello scelto manca.</p>
      <div class="panel"><div id="c3"></div></div>${notes(status)}
      <p class="source"><strong>Valutazione:</strong> per scelta, qui non c'è un giudizio standard. Puoi assegnarne uno a ogni voce nei <a href="#criteri">criteri</a>.</p>`;
    const from = i => ({ geo: i.id, pts: A.points(i, g).filter(p => p[0] >= a && p[0] <= b) }), usable = items => items.map(from).filter(l => l.pts.length > 1);
    const draw = (id, items, text) => { const lines = usable(items); if (!lines.length) return document.getElementById(id).closest(".panel").remove();
      for (const i of items) D.names[i.id] = label(i);
      const cites = { ...items[0], parts: null, name: text };
      const from3 = [...new Map(items.map(i => [i.source.dataset, i.source])).values()];
      lineChart(id, lines, items.map(i => i.id), "persone", 0, { ...heading(cites), text: `<b>${wrap(text)}</b><br>${wrap(`Fonte: ${from3.map(x => `${x.name}, ${x.dataset}`).join("; ")}`)}` }); };
    draw("c1", flows, `Partenze e arrivi (${nome(g)})`);
    draw("c3", list(["sbarchi", "irregolari", "ordini_partenza", "rimpatri", "cittadinanze"]), `Irregolari, rimpatri e cittadinanze (${nome(g)})`);
    if (bands.length) { for (const x of bands) D.names[x.name] = x.name;
      plot("c2", [[ba, "--rest"], [bb, "--s1"]].map(([y, c]) => ({ type: "bar", name: y, x: bands.map(x => x.name.replace(" anni e più", "+").replace(" anni", "")), y: bands.map(x => A.valueAt(x, g, y)), marker: { color: css(c), cornerradius: 4 }, hovertemplate: "%{y:,.0f}" })),
        { title: heading({ ...bands[0], parts: null }, `${who === "cittadini" ? (g === "IT" ? "Italiani" : "Cittadini") : "Persone"} che lasciano il Paese, per età (${nome(g)})`), barmode: "group", bargap: 0.3, bargroupgap: 0.06, height: 380, showlegend: true, margin: { l: 8, r: 20, t: narrow() ? 120 : 90, b: 8 }, xaxis: { type: "category", title: { text: "età" } }, yaxis: { title: { text: "persone" } } }); }
  }

  const EXAMPLES = [["imp_pensioni", "pil_nominale", "Pensioni sul PIL"], ["imp_pensioni", "imp_spesa", "Pensioni sulla spesa pubblica"], ["imp_sanita", "pil_nominale", "Sanità sul PIL"],
    ["imp_istruzione", "pil_nominale", "Istruzione sul PIL"], ["imp_istruzione", "imp_pensioni", "Istruzione rispetto alle pensioni"], ["imp_interessi", "imp_istruzione", "Interessi rispetto all'istruzione"],
    ["inv_settore_energia", "pil_nominale", "Investimenti in energia sul PIL"], ["inv_totale", "imp_spesa", "Investimenti sulla spesa pubblica"], ["imp_sanita", "popolazione", "Sanità per abitante"]];
  function ratios(q) {
    const groups = [["Spese", amounts("spesa")], ["Funzioni di spesa", amounts("funzione")], ["Dettaglio delle funzioni", amounts("dettaglio")], ["Investimenti", amounts("investimento")], ["Entrate", amounts("entrata")]];
    const tops = groups.flatMap(x => x[1]), num = tops.find(i => i.id === q.get("n")) || byId.imp_pensioni || tops[0];
    const bottoms = [["Paese", [byId.pil_nominale, byId.popolazione].filter(Boolean)], ...groups], den = bottoms.flatMap(x => x[1]).find(i => i.id === q.get("d") && i !== num) || byId.pil_nominale;
    const people = den.id === "popolazione", pick = (key, label, list, chosen) => `<label>${label}<select data-key="${key}">${list.map(([t, l]) => l.length ? `<optgroup label="${esc(t)}">${options(l.map(i => [i.id, i.name]), chosen)}</optgroup>` : "").join("")}</select></label>`;
    const ind = derived(num, den, people ? `${num.name} per abitante` : `${num.name} in rapporto a: ${den.name}`), have = countriesOf(ind);
    const g = have.includes(q.get("p")) ? q.get("p") : have[0];
    const form = `<div class="filters">${pick("n", "Quanto pesa", groups, num.id)}${pick("d", "In rapporto a", bottoms, den.id)}</div>
      <p class="examples"><span class="source">Esempi:</span> ${EXAMPLES.filter(e => byId[e[0]] && byId[e[1]]).map(e => `<a class="chip"${e[0] === num.id && e[1] === den.id ? ' aria-current="true"' : ""} href="${link("rapporti", { n: e[0], d: e[1] })}">${esc(e[2])}</a>`).join(" ")}</p>`;
    if (!g) { main.innerHTML = `<h1>Rapporti tra le voci</h1>${form}<p>Le due voci non hanno anni in comune.</p>`; return; }
    const years = A.points(ind, g).map(p => p[0]), { a, b, before } = pair(q, years, years.at(-1)), two = a !== undefined;
    const x = two ? A.valueAt(ind, g, a) : null, y = A.valueAt(ind, g, b), lower = s => s.charAt(0).toLowerCase() + s.slice(1);
    const say = v => people ? `<strong>${A.number(v, 0)} €</strong> per abitante` : `<strong>${A.number(v, 2)} €</strong> ogni 100 € di «${esc(den.id === "pil_nominale" ? "PIL" : lower(den.name))}»`;
    const lines = have.map(geo => ({ geo, pts: A.points(ind, geo) }));
    main.innerHTML = `<h1>Quanto pesa ogni voce</h1><p class="lead">${esc(nome(g))}, ${b}. «${esc(num.name)}» vale ${say(y)}${two && x !== null ? `; nel ${a} erano ${people ? `${A.number(x, 0)} €` : `${A.number(x, 2)} €`}` : ""}.</p>${form}
      <div class="filters">${select("p", "Paese", have.map(c => [c, nome(c)]), g)}${two ? select("a", "Dal", yearList(before), a) : ""}${select("b", "Al", yearList(two ? years.slice(1) : years), b)}</div>
      ${people ? `<p class="notice">Importi a prezzi correnti: la crescita include l'inflazione.</p>` : ""}${two ? breakNotice(ind, [g], a, b) : ""}
      ${two ? `<div class="cards stats">${card(a, sentence(x, ind), euro(ind, g, a))}${card(b, sentence(y, ind), euro(ind, g, b))}${card("Differenza", esc(A.difference(x, y, ind)), euroDiff(ind, g, a, b))}${card("Andamento", trend(x, y, ind))}${ind.good === "neutral" ? "" : card("Situazione", badge(x, y, ind))}</div>` : ""}
      <div class="panel"><div id="c1"></div></div>
      <h2>Paesi a confronto</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Paese</th><th class="num">${a || "Prima"}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th></tr></thead><tbody>${have.map(c => { const u = two ? A.valueAt(ind, c, a) : null, v = A.valueAt(ind, c, b);
        return `<tr${c === g ? ' class="italy"' : ""}><td>${esc(nome(c))}</td><td class="num"><span>${sentence(u, ind)}${euro(ind, c, a)}</span></td><td class="num"><span>${sentence(v, ind)}${euro(ind, c, b)}</span></td><td class="num"><span>${esc(A.difference(u, v, ind))}${euroDiff(ind, c, a, b)}</span></td><td class="nowrap">${trend(u, v, ind)}</td></tr>`; }).join("")}</tbody></table></div>
      ${two ? `<h2>Che cosa ha mosso il rapporto (${esc(nome(g))})</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Voce</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th></tr></thead><tbody>${[num, den].map(i => { const u = A.valueAt(i, g, a), v = A.valueAt(i, g, b); return `<tr><td>${esc(i.name)}</td><td class="num">${sentence(u, i)}</td><td class="num">${sentence(v, i)}</td><td class="num">${esc(A.difference(u, v, i))}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="source">Il rapporto scende anche quando la voce cresce, se il termine di paragone cresce di più.</p>` : ""}
      ${[...new Set([num.note, den.note].filter(Boolean))].map(t => `<p class="source">${esc(t)}</p>`).join("")}${criterion(ind)}${source(ind)}`;
    lineChart("c1", lines, D.countries, ind.unit, ind.decimals, heading(ind, ind.name));
  }

  function monthly(q) {
    const items = scope("mensile"), ind = items.find(i => i.id === q.get("i")) || items[0], all = A.points(ind, "IT");
    const n = ["5", "10", "20", "0"].includes(q.get("n")) ? q.get("n") : "10", pts = n === "0" ? all : all.slice(-n * 12);
    const [p, v] = all.at(-1), old = A.valueAt(ind, "IT", `${p.slice(0, 4) - 1}${p.slice(4)}`);
    main.innerHTML = `<h1>Mese per mese</h1><p class="lead">Le serie più aggiornate, confrontate con lo stesso mese dell'anno prima.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${select("n", "Periodo", [["5", "Ultimi 5 anni"], ["10", "Ultimi 10 anni"], ["20", "Ultimi 20 anni"], ["0", "Tutta la serie"]], n)}</div>
      <h2>${esc(ind.name)}</h2><div class="cards stats">${card(month(p), esc(A.withUnit(v, ind)))}${card("Un anno prima", esc(A.withUnit(old, ind)))}${card("Differenza in 12 mesi", esc(A.difference(old, v, ind)))}${card("Andamento", trend(old, v, ind))}${card("Situazione", badge(old, v, ind))}</div>
      <div class="panel"><div id="c1"></div></div>${criterion(ind)}${source(ind)}${table(ind, ["IT"], pts[0][0])}`;
    lineChart("c1", [{ geo: "IT", pts }], ["IT"], ind.unit, ind.decimals, heading(ind));
  }

  const KINDS = [["up", "Più alto è meglio"], ["down", "Più basso è meglio"], ["target", "Vicino a un obiettivo"], ["neutral", "Non valutare"]];
  function criteria() {
    const groups = [["Italia ed Europa", scope("europa")], ["Regioni e province", scope("territori")], ["Dati mensili", scope("mensile")]];
    const changed = ready.filter(i => i.custom).length;
    const row = i => {
      const kind = typeof i.good === "number" ? "target" : i.good;
      return `<tr><td>${esc(i.name)}${i.custom ? ` <span class="tag">modificato</span>` : ""}</td>
        <td><select data-rule="${i.id}" aria-label="Criterio per ${esc(i.name)}">${options(KINDS, kind)}</select>${kind === "target" ? ` <label class="goal">Obiettivo <input type="number" step="any" data-goal="${i.id}" value="${i.good}"> ${esc(i.unit)}</label>` : ""}</td>
        <td>${esc(A.criterion(i))}${i.custom ? ` <button type="button" class="link" data-reset="${i.id}">Ripristina</button>` : ""}</td></tr>`;
    };
    main.innerHTML = `<h1>Criteri di valutazione</h1>
      <p class="lead">I numeri vengono dalle fonti ufficiali. Il giudizio no: dipende da una regola, che qui puoi leggere e cambiare per ogni indicatore.</p>
      <div class="panel scroll"><table><thead><tr><th>Giudizio</th><th>Quando compare</th></tr></thead><tbody>
        <tr><td class="good">Migliora</td><td>Tra i due anni il valore si è mosso nella direzione considerata positiva, oppure si è avvicinato all'obiettivo.</td></tr>
        <tr><td class="bad">Peggiora</td><td>Il valore si è mosso nella direzione opposta, oppure si è allontanato dall'obiettivo.</td></tr>
        <tr><td class="flat">Stabile</td><td>I due valori, arrotondati come si leggono nella pagina, coincidono. Con un obiettivo: la distanza è rimasta uguale.</td></tr>
        <tr><td class="flat">Non valutato</td><td>Una crescita o una diminuzione non è di per sé positiva o negativa. Resta visibile l'andamento.</td></tr>
        <tr><td class="flat">n.d.</td><td>Manca il dato di uno dei due periodi.</td></tr></tbody></table></div>
      <h2>Che cosa il giudizio non dice</h2>
      <p class="text">Confronta solo due periodi, qualunque sia la causa e per quanto piccola sia la differenza: anche un decimo di punto basta per «migliora». Non dice se il livello è buono: un tasso alto che scende poco «migliora», ma resta alto. Nelle province piccole e negli anni eccezionali, come il 2020, conviene guardare l'andamento su più anni.</p>
      <h2>Modifica i criteri</h2>
      <p class="text">Le modifiche valgono subito in tutte le sezioni e restano in questo browser: chi apre la pagina o un tuo link vede i criteri standard.</p>
      <p><button type="button" id="reset"${changed ? "" : " disabled"}>Ripristina tutti i criteri standard${changed ? ` (${changed} modificati)` : ""}</button></p>
      ${groups.filter(x => x[1].length).map(([t, list]) => `<h3>${t}</h3>${[...new Set(list.map(i => i.theme))].map(theme => `<div class="panel scroll"><table class="stack rules"><thead><tr><th>${esc(theme)}</th><th>Criterio</th><th>Significato</th></tr></thead><tbody>${list.filter(i => i.theme === theme).map(row).join("")}</tbody></table></div>`).join("")}`).join("")}`;
    main.querySelectorAll("[data-rule]").forEach(e => e.onchange = () => {
      const id = e.dataset.rule, usual = standard[id].good;
      // Un nuovo obiettivo parte dall'ultimo valore dell'Italia, da correggere a mano.
      rules[id] = e.value !== "target" ? e.value : typeof usual === "number" ? usual : +A.last(byId[id], "IT")[1].toFixed(byId[id].decimals);
      saveRules();
    });
    main.querySelectorAll("[data-goal]").forEach(e => e.onchange = () => { if (e.value !== "") rules[e.dataset.goal] = +e.value; saveRules(); });
    main.querySelectorAll("[data-reset]").forEach(e => e.onclick = () => { delete rules[e.dataset.reset]; saveRules(); });
    document.getElementById("reset").onclick = () => { rules = {}; saveRules(); };
  }

  const detail = i => i.manual ? "Italia, annuale" : ["europa", "importi", "eta"].includes(i.scope) ? "Paesi, annuale" : i.scope === "mensile" ? "Italia, mensile" : Object.keys(i.series).some(isProvince) ? "Regioni e province, annuale" : "Regioni, annuale";
  function data() {
    main.innerHTML = `<h1>Dati e fonti</h1><p class="lead">Scarica tutti i dati della pagina, oppure controlla da dove arriva ogni indicatore e quando è stato aggiornato.</p>
      <p><button id="csv" type="button">Scarica tutto in CSV</button></p><p class="source">Il file si apre con Excel. Nella colonna Nota: b = cambio di metodo, p = provvisorio, e = stima, d = definizione diversa.</p>
      <div class="panel scroll"><table><thead><tr><th>Indicatore</th><th>Fonte e dataset</th><th>Dettaglio</th><th>Aggiornato</th></tr></thead><tbody>${D.indicators.map(i =>
        `<tr><td>${esc(i.name)}</td><td>${fullSource(i)}</td><td>${detail(i)}</td><td>${day(i.fetched)}${i.error ? `<br><span class="bad">Ultimo tentativo non riuscito: ${esc(i.error)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
    document.getElementById("csv").onclick = () => {
      const cell = v => /[";\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
      const rows = [["Tema", "Indicatore", "Territorio", "Periodo", "Valore", "Unità", "Nota", "Fonte", "Dataset", "Link alla fonte"]];
      for (const i of ready) for (const [g, pts] of Object.entries(i.series)) for (const [p, v, f] of pts) {
        rows.push([i.theme, i.name, title(g), p, String(v).replace(".", ","), i.unit, f || "", [...new Set(datasets(i).map(s => s.name))].join(" e "), datasets(i).map(s => s.dataset).join(" / ") + (i.parts ? " (elaborazione)" : ""), datasets(i).map(s => s.page).join(" ")]);
      }
      const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(";")).join("\r\n")], { type: "text/csv" }));
      Object.assign(document.createElement("a"), { href: url, download: "italia-in-numeri.csv" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  // ---------------------------------------------------------------- disegno
  const needs = { migrazioni: "eta", spesa: "importi", rapporti: "importi", panoramica: "europa", confronto: "europa", europa: "europa", territori: "territori", mensili: "mensile" };
  function render(moved) {
    const { page, q } = route(), [, name, view] = PAGES.find(p => p[0] === page);
    const focused = document.activeElement?.dataset || {};
    const again = ["key", "geo", "index", "follow", "all", "ord", "full", "rule", "goal"].filter(k => k in focused).map(k => `[data-${k}="${focused[k]}"]`)[0];
    document.title = `${name} | Italia in numeri`;
    document.getElementById("nav").innerHTML = PAGES.map(([id, t]) => `<a href="#${id}${q.has("t") && ["panoramica", "confronto"].includes(id) && ["panoramica", "confronto"].includes(page) ? `?t=${place(q)}` : ""}"${id === page ? ' aria-current="page"' : ""}>${t}</a>`).join("");
    if (needs[page] && !scope(needs[page]).length) {
      main.innerHTML = `<h1>${name}</h1><p class="lead">Questi dati non sono ancora stati scaricati. Compariranno dopo il prossimo aggiornamento.</p>`;
    } else view(q);
    main.querySelectorAll("select[data-key]").forEach(e => e.onchange = () => {
      if (e.dataset.key !== "aggiungi") return set({ [e.dataset.key]: e.value });
      const now = (q.get("s") || "ITC45,ITE43,ITF33").split(",").filter(g => known(g));
      set({ s: [...new Set([...now, e.value])].join(",") });
    });
    document.querySelector("nav a[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
    // Sul telefono ogni riga diventa una scheda: serve il nome della colonna accanto al valore.
    main.querySelectorAll("table.stack").forEach(t => {
      const names = [...t.querySelectorAll("th")].map(th => th.textContent);
      t.querySelectorAll("tbody tr").forEach(tr => [...tr.cells].forEach((td, i) => { td.dataset.label = names[i]; }));
    });
    if (moved) { scrollTo(0, 0); main.focus({ preventScroll: true }); } else if (again) main.querySelector(again)?.focus({ preventScroll: true });
  }
  Plotly.register({ moduleType: "locale", name: "it", dictionary: { "Download plot as a PNG": "Scarica come immagine", "Download plot as a png": "Scarica come immagine" },
    format: { shortMonths: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"], date: "%d/%m/%Y", decimal: ",", thousands: "." } });
  document.getElementById("footer").innerHTML = `Dati ufficiali di ISTAT, Banca d'Italia ed Eurostat${D.generated ? `, aggiornati il ${day(D.generated)}` : ""}. <a href="https://github.com/tittalogna-96/openstats-pipeline">Codice e metodo su GitHub</a>`;
  addEventListener("hashchange", () => render(true));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render(false));
  render(false);
})();
