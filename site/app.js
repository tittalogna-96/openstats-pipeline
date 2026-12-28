// La pagina: ogni vista è descritta dall'indirizzo (#confronto?i=debito_pil&a=2015&b=2025),
// quindi si può salvare o condividere così com'è.
(function () {
  const D = window.OPENSTATS || { indicators: [], names: {}, countries: [], regions: [], provinces: {} };
  const ready = D.indicators.filter(i => i.series.IT);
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
    ["europa", "Italia ed Europa", europe], ["mensili", "Dati mensili", monthly], ["dati", "Dati e fonti", data]];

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
  const card = (name, value, extra = "") => `<div class="card"><span class="name">${name}</span><span class="value">${value}</span>${extra}</div>`;
  const ext = (href, text, label) => `<a href="${esc(href)}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ""}>${esc(text)}</a>`;
  const sourceLink = ind => ext(ind.source.page, ind.source.name, `Fonte di ${ind.name}: ${ind.source.name}, dataset ${ind.source.dataset}`);
  const fullSource = ind => `${ext(ind.source.page, `${ind.source.name}, dataset ${ind.source.dataset}`)} (${ext(ind.source.data, "dati originali", `Dati originali del dataset ${ind.source.dataset}`)})`;
  const source = ind => `<p class="source"><strong>Fonte:</strong> ${fullSource(ind)}. Scaricato il ${day(ind.fetched)}.${ind.note ? " " + esc(ind.note) : ""}</p>`;
  const criterion = ind => `<p class="source"><strong>Valutazione:</strong> ${esc(A.criterion(ind))}</p>`;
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
  const itemsFor = g => g === "IT" ? scope("europa") : scope("territori").filter(i => i.series[g]);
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
  const heading = (ind, name = ind.name) => ({ text: `<b>${wrap(name)}</b><br>Fonte: ${esc(ind.source.name)}, ${esc(ind.source.dataset)}`, x: 0, xref: "container", xanchor: "left", y: 1, yref: "container", yanchor: "top", pad: { t: 18, l: 4 }, font: { size: 12, color: css("--muted") } });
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
    const many = lines.length > 1, annotations = [];
    if (many && !narrow()) { // nome a fine linea, distanziando quelli che si toccherebbero
      const all = lines.flatMap(l => l.pts.map(p => p[1])), step = (Math.max(...all) - Math.min(...all) || 1) * 0.075;
      let previous = -Infinity;
      for (const l of [...lines].sort((a, b) => a.pts.at(-1)[1] - b.pts.at(-1)[1])) {
        previous = Math.max(l.pts.at(-1)[1], previous + step);
        annotations.push({ x: +l.pts.at(-1)[0], y: previous, text: nome(l.geo), showarrow: false, xanchor: "left", xshift: 8, font: { color: css("--ink"), size: 12 } });
      }
    }
    plot(id, traces, { title: text, height: 440, showlegend: many, annotations, margin: { l: 8, r: annotations.length ? 130 : 20, t: many ? (narrow() ? 150 : 90) : 72, b: 8 },
      xaxis: isMonth ? { type: "date", hoverformat: "%m/%Y" } : yearAxis(lines.flatMap(l => l.pts.map(p => p[0]))), yaxis: { title: { text: unit } } });
  }
  function ranking(id, rows, unit, decimals, text, signed = false) {
    rows = rows.filter(r => !A.missing(r[1])).sort((a, b) => a[1] - b[1]);
    plot(id, [{ type: "bar", orientation: "h", x: rows.map(r => r[1]), y: rows.map(r => nome(r[0])), cliponaxis: false, textposition: "outside",
      text: rows.map(r => A.number(r[1], decimals, signed)), textfont: { color: css("--ink") }, hovertemplate: "%{y}: %{text}<extra></extra>",
      marker: { cornerradius: 4, color: rows.map(r => css(r[0] === "IT" ? "--s1" : "--rest")) } }],
    { title: text, height: 26 * rows.length + 130, hovermode: "closest", bargap: 0.25, margin: { l: 8, r: 56, t: narrow() ? 72 : 56, b: 8 },
      xaxis: { showgrid: true, title: { text: unit }, separatethousands: true, ...(rows.some(r => r[1] < 0) ? { range: [rows[0][1] * 1.25, Math.max(0, rows.at(-1)[1]) * 1.15 - rows[0][1] * 0.05] } : {}) }, yaxis: { showgrid: false, type: "category" } });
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
    const rows = items.map(i => { const [y, v] = A.last(i, g); return [A.valueAt(i, g, String(y - 1)), v, i]; }), n = tally(rows);
    main.innerHTML = `<h1>${g === "IT" ? "Come sta l'Italia" : `${esc(title(g))} in sintesi`}</h1>
      <p class="lead">Ultimo dato ufficiale di ogni indicatore a confronto con l'anno prima: ${plural(n.better, "migliora", "migliorano")}, ${plural(n.worse, "peggiora", "peggiorano")}. Scegline uno per confrontarlo con il passato.</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}</div>${chooser(g)}` +
      (items.length ? "" : `<p>${all.length ? "Nessun indicatore selezionato." : "Non ci sono ancora dati per questo territorio."}</p>`) +
      [...new Set(items.map(i => i.theme))].map(t => `<h2>${esc(t)}</h2><div class="cards">${items.filter(i => i.theme === t).map(ind => {
        const [year, value] = A.last(ind, g), before = String(year - 1), old = A.valueAt(ind, g, before), italy = A.valueAt(ind, "IT", year);
        const to = link("confronto", { t: g, i: ind.id, a: String(Math.max(+A.points(ind, g)[0][0], year - 10)), b: year });
        const average = g !== "IT" && italy !== null && !ind.level ? `<span class="delta flat">Italia: ${esc(A.withUnit(italy, ind))}</span>` : "";
        return `<div class="card link"><a class="name" href="${to}">${esc(ind.name)}, ${year}</a><span class="value">${A.number(value, ind.decimals)}${ind.unit === "%" ? "%" : ` <small>${esc(ind.unit)}</small>`}</span>` +
          (old === null ? "" : `<span class="delta ${tone(old, value, ind)}">${ARROWS[A.trend(old, value, ind)] || ""}${esc(A.changeText(A.change(old, value, ind), ind))} sul ${before}${ind.good === "neutral" ? "" : `, ${A.verdict(old, value, ind).toLowerCase()}`}</span>`) + average +
          spark(A.points(ind, g).slice(-15).map(p => p[1])) + `<span class="cite">Fonte: ${sourceLink(ind)}</span></div>`;
      }).join("")}</div>`).join("") + `<p class="source">Le frecce indicano crescita o diminuzione. Verde: la situazione migliora. Rosso: peggiora. Grigio: stabile o non valutata.</p>`;
    bindChooser(g);
  }

  function compare(q) {
    const g = place(q), all = itemsFor(g);
    if (!all.length) { main.innerHTML = `<h1>${esc(title(g))}</h1><div class="filters">${territorySelect("t", "Territorio", g)}</div><p>Non ci sono ancora dati per questo territorio.</p>`; return; }
    const { years, recent } = yearsOf(all, g), { a, b, before } = pair(q, years, recent);
    const ind = all.find(i => i.id === q.get("i")) || all.find(i => ["pil_reale", "t_occupazione"].includes(i.id)) || all[0];
    const { x: va, y: vb, from, to } = A.span(ind, g, a, b), growth = A.averageGrowth(va, vb, to - from);
    const pts = A.points(ind, g).filter(p => p[0] >= a && p[0] <= b), steps = A.yearlyChange(ind, g, a, b);
    const rows = followed(g).map(i => { const s = A.span(i, g, a, b); return [s.x, s.y, i, s]; }), n = tally(rows);
    const other = rows.some(r => r[3].from !== a || r[3].to !== b), year = (used, asked) => used === asked ? "" : ` <small class="flat">(${used})</small>`;
    main.innerHTML = `<h1>${esc(g === "IT" ? "Italia" : title(g))}: ${a} e ${b} a confronto</h1>
      <p class="lead">Tra i due anni ${plural(n.better, "indicatore migliora", "indicatori migliorano")} e ${plural(n.worse, "peggiora", "peggiorano")}. ${plural(n.up, "valore è in crescita", "valori sono in crescita")}, ${plural(n.down, "è in diminuzione", "sono in diminuzione")}.${n.none ? ` Per ${n.none} non ci sono dati sufficienti.` : ""}</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}</div>${chooser(g)}
      <h2>Tutti gli indicatori</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Indicatore</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th><th>Situazione</th><th>Fonte</th></tr></thead><tbody>${rows.map(([x, y, i, s]) =>
        `<tr><td><a href="${link("confronto", { t: g, i: i.id, a, b })}" data-detail>${esc(i.name)}</a>${A.breaks(i, g, a, b).length ? " *" : ""}</td><td class="num">${esc(A.withUnit(x, i))}${year(s.from, a)}</td><td class="num">${esc(A.withUnit(y, i))}${year(s.to, b)}</td><td class="num">${esc(A.difference(x, y, i))}</td><td class="nowrap">${trend(x, y, i)}</td><td>${badge(x, y, i)}</td><td>${sourceLink(i)}</td></tr>`).join("")}</tbody></table></div>
      <p class="source">* Metodo di rilevazione cambiato nel periodo: confronto meno preciso.${other ? " Tra parentesi: anno usato al posto di quello scelto, perché il dato manca." : ""}</p>
      <h2 id="dettaglio" tabindex="-1">Dettaglio: ${esc(ind.name)}</h2><div class="filters">${indicatorSelect(all, ind.id)}</div>${breakNotice(ind, [g], a, b)}
      <div class="cards stats">${card(from, esc(A.withUnit(va, ind)))}${card(to, esc(A.withUnit(vb, ind)))}${card("Differenza", esc(A.difference(va, vb, ind)))}${card("Andamento", trend(va, vb, ind))}${card("Situazione", badge(va, vb, ind))}${ind.change === "percent" && growth !== null ? card("Media annua", A.number(growth, 1, true) + "%") : ""}</div>
      ${pts.length > 1 ? `<div class="panel"><div id="c1"></div></div>` : `<p>Non ci sono abbastanza dati per questo periodo.</p>`}
      ${steps.length ? `<div class="panel"><div id="c2"></div></div>` : ""}${criterion(ind)}${source(ind)}`;
    if (pts.length > 1) lineChart("c1", [{ geo: g, pts }], [g], ind.unit, ind.decimals, heading(ind, `${ind.name}, ${title(g)}`), [from, to]);
    if (steps.length) plot("c2", [{ type: "bar", x: steps.map(s => +s[0]), y: steps.map(s => s[1]), marker: { color: css("--s1"), cornerradius: 4 }, hovertemplate: `%{y:+,.${A.changeDecimals(ind)}f}<extra></extra>` }],
      { title: heading(ind, "Variazione rispetto all'anno prima"), height: 300, bargap: 0.3, margin: { l: 8, r: 24, t: 60, b: 8 }, xaxis: yearAxis(steps.map(s => s[0])), yaxis: { title: { text: A.changeUnit(ind).trim() } } });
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
    const row = r => `<tr${r.g === "IT" ? ' class="italy"' : ""}><td><a href="${link("confronto", { t: r.g, ...(r.g === "IT" ? {} : { i: ind.id }), ...(two ? { a, b } : {}) })}">${esc(nome(r.g))}</a></td>${mode === "regioni" ? "" : `<td>${isProvince(r.g) ? esc(nome(D.provinces[r.g])) : ""}</td>`}<td class="num">${A.number(r.x, ind.decimals)}</td><td class="num">${A.number(r.y, ind.decimals)}</td><td class="num">${esc(A.difference(r.x, r.y, ind))}</td><td class="nowrap">${trend(r.x, r.y, ind)}</td><td>${badge(r.x, r.y, ind)}</td></tr>`;
    main.innerHTML = `<h1>Regioni e province a confronto</h1>
      <p class="lead">${esc(ind.name)}${two ? `, dal ${a} al ${b}: ${ind.good === "neutral" ? "" : `la situazione migliora in ${plural(n.better, "territorio", "territori")} e peggiora in <strong>${n.worse}</strong>. `}Il valore è in crescita in <strong>${n.up}</strong> e in diminuzione in <strong>${n.down}</strong>, su ${rows.length}.` : "."}</p>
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
      ${breakNotice(ind, shown, from, years.at(-1))}<div class="panel"><div id="c1"></div></div>
      ${shown.length > 1 && y ? `<div class="panel"><div id="c2"></div></div>` : ""}${source(ind)}${table(ind, shown, from)}`;
    lineChart("c1", lines, D.countries, unit, dec, heading(ind));
    if (shown.length > 1 && y) ranking("c2", lines.map(l => [l.geo, l.pts.find(p => p[0] === y)?.[1]]), unit, dec, heading(ind, `${ind.name}, classifica ${y}`));
    main.querySelectorAll("[data-geo]").forEach(e => e.onchange = () => {
      const t = [...main.querySelectorAll("[data-geo]:checked")].map(x => x.dataset.geo); set({ t: (t.length ? t : ["IT"]).join(",") });
    });
    const toggle = main.querySelector("[data-index]");
    if (toggle) toggle.onchange = () => set({ idx: toggle.checked ? "1" : "0" });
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

  const detail = i => i.scope === "europa" ? "Paesi, annuale" : i.scope === "mensile" ? "Italia, mensile" : Object.keys(i.series).some(isProvince) ? "Regioni e province, annuale" : "Regioni, annuale";
  function data() {
    main.innerHTML = `<h1>Dati e fonti</h1><p class="lead">Scarica tutti i dati della pagina, oppure controlla da dove arriva ogni indicatore e quando è stato aggiornato.</p>
      <p><button id="csv" type="button">Scarica tutto in CSV</button></p><p class="source">Il file si apre con Excel. Nella colonna Nota: b = cambio di metodo, p = provvisorio, e = stima, d = definizione diversa.</p>
      <div class="panel scroll"><table><thead><tr><th>Indicatore</th><th>Fonte e dataset</th><th>Dettaglio</th><th>Aggiornato</th></tr></thead><tbody>${D.indicators.map(i =>
        `<tr><td>${esc(i.name)}</td><td>${fullSource(i)}</td><td>${detail(i)}</td><td>${day(i.fetched)}${i.error ? `<br><span class="bad">Ultimo tentativo non riuscito: ${esc(i.error)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
    document.getElementById("csv").onclick = () => {
      const cell = v => /[";\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
      const rows = [["Tema", "Indicatore", "Territorio", "Periodo", "Valore", "Unità", "Nota", "Fonte", "Dataset", "Link alla fonte"]];
      for (const i of ready) for (const [g, pts] of Object.entries(i.series)) for (const [p, v, f] of pts) {
        rows.push([i.theme, i.name, title(g), p, String(v).replace(".", ","), i.unit, f || "", i.source.name, i.source.dataset, i.source.page]);
      }
      const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(";")).join("\r\n")], { type: "text/csv" }));
      Object.assign(document.createElement("a"), { href: url, download: "italia-in-numeri.csv" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }

  // ---------------------------------------------------------------- disegno
  const needs = { panoramica: "europa", confronto: "europa", europa: "europa", territori: "territori", mensili: "mensile" };
  function render(moved) {
    const { page, q } = route(), [, name, view] = PAGES.find(p => p[0] === page);
    const focused = document.activeElement?.dataset || {};
    const again = ["key", "geo", "index", "follow", "all", "ord", "full"].filter(k => k in focused).map(k => `[data-${k}="${focused[k]}"]`)[0];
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
