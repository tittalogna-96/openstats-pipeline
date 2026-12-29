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
  const read = (key, usual) => { try { return JSON.parse(localStorage.getItem(key)) ?? usual; } catch { return usual; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* vale solo per questa visita */ } };
  // Euro correnti oppure al netto dell'inflazione: la scelta vale per tutta la pagina.
  const PRICES = raw.indice_prezzi?.series.IT ? raw.indice_prezzi : null, LATEST = PRICES && A.last(PRICES, "IT")[0];
  // Anni a cui si possono riportare gli importi: quelli in cui ogni Paese ha un indice dei prezzi.
  const BASES = PRICES ? A.commonYears(PRICES, Object.keys(PRICES.series), "0").reverse() : [];
  const saved = PRICES && read("openstats.reali", false);
  let BASE = BASES.includes(saved) ? saved : LATEST, constant = Boolean(saved);
  for (const i of D.indicators) if (i.deflate && PRICES) {
    const from = raw[i.deflate];
    Object.assign(i, { parts: [from, PRICES], adjusted: true, unit: i.unit, nominal: from.series, series: A.real(from.series, PRICES), fetched: from.fetched });
  }
  // Percentuali del PIL senza un importo proprio: gli euro si ricavano dal PIL.
  const fromGdp = D.indicators.filter(i => i.euro === "pil_nominale" && raw.pil_nominale).map(i => {
    const m = { ...raw.pil_nominale, id: `${i.id}_euro`, name: i.name, theme: i.theme, note: "", decimals: 1, parts: [i, raw.pil_nominale], product: true, series: A.amount(i, raw.pil_nominale) };
    i.euro = m.id; return raw[m.id] = m;
  });
  const nominal = [...D.indicators, ...fromGdp].filter(i => i.unit.includes("€") && !i.real && !i.deflate && !i.ratio?.length);
  for (const i of nominal) { i.current = i.series; i.usualNote = i.note; }
  const typicals = new Map();
  function applyPrices() {
    for (const i of D.indicators) if (i.adjusted) i.series = A.real(i.nominal, PRICES, BASE);
    typicals.clear();
    for (const i of nominal) {
      i.series = constant ? A.real(i.current, PRICES, BASE) : i.current;
      i.note = constant ? [...i.usualNote.split(/(?<=\.)\s+/).filter(t => !/prezzi correnti|include l'inflazione/i.test(t)), `Importi convertiti a prezzi ${BASE} con l'indice IPCA.`].join(" ").trim() : i.usualNote;
    }
  }
  applyPrices();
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

  const PAGES = [["panoramica", "Panoramica", overview], ["obiettivi", "Obiettivi", targets], ["confronto", "Confronto tra anni", compare], ["territori", "Regioni e province", territories],
    ["spesa", "Spesa pubblica", spending], ["migrazioni", "Migrazioni", migration], ["europa", "Italia ed Europa", europe], ["mensili", "Dati mensili", monthly], ["rapporti", "Rapporti", ratios], ["relazioni", "Relazioni", relations], ["previsioni", "Previsioni", forecasts], ["criteri", "Criteri", criteria], ["dati", "Fonti", data]];

  // Le elaborazioni a sé stanti stanno sotto un'unica voce del menu.
  const ANALYSIS = ["rapporti", "relazioni", "previsioni"];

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
  // Gli indicatori si presentano sempre così: per sezione, e in ordine alfabetico dentro ogni sezione.
  const THEMES = ["Demografia", "Economia", "Finanza pubblica", "Spesa pubblica", "Investimenti", "Lavoro", "Redditi e povertà", "Casa", "Istruzione", "Salute", "Sicurezza", "Ambiente", "Energia", "Migrazioni"];
  const rankOf = t => THEMES.includes(t) ? THEMES.indexOf(t) : THEMES.length;
  const sections = items => [...new Set(items.map(i => i.theme))].sort((a, b) => rankOf(a) - rankOf(b)).map(t => [t, items.filter(i => i.theme === t).sort((a, b) => a.name.localeCompare(b.name, "it", { numeric: true }))]);
  function indicatorSelect(items, chosen) {
    return `<label>Indicatore<select data-key="i">${sections(items).map(([t, l]) => `<optgroup label="${esc(t)}">${options(l.map(i => [i.id, i.name]), chosen)}</optgroup>`).join("")}</select></label>`;
  }
  function territorySelect(key, label, chosen, first) {
    const group = (name, list) => list.length ? `<optgroup label="${esc(name)}">${options(list.map(g => [g, nome(g)]), chosen)}</optgroup>` : "";
    return `<label>${label}<select data-key="${key}">${first || `<option value="IT"${chosen === "IT" ? " selected" : ""}>Italia intera</option>`}${group("Regioni", [...D.regions].sort(byName))}${[...D.regions].sort(byName).map(r =>
      group(`Province: ${nome(r)}`, Object.keys(D.provinces).filter(p => D.provinces[p] === r).sort(byName))).join("")}</select></label>`;
  }
  const TONES = { Migliora: "good", Peggiora: "bad" }, ARROWS = { "In crescita": "▲ ", "In diminuzione": "▼ " };
  // Sotto questa quota della variazione annua tipica il giudizio è «Variazione minima».
  let share = read("openstats.soglia", 0.5); if (![0, 0.25, 0.5, 1].includes(share)) share = 0.5;
  function minimum(ind, g = "IT") {
    const key = `${ind.id}|${g}`;
    if (!typicals.has(key)) typicals.set(key, A.typical(ind, g));
    return share * typicals.get(key);
  }
  const verdict = (a, b, ind, g) => A.verdict(a, b, ind, minimum(ind, g));
  const tone = (a, b, ind, g) => TONES[verdict(a, b, ind, g)] || "flat";
  const trend = (a, b, ind) => { const t = A.trend(a, b, ind); return (ARROWS[t] || "") + t; };
  const badge = (a, b, ind, g) => `<span class="${tone(a, b, ind, g)}">${verdict(a, b, ind, g)}</span>`;
  // Nelle tabelle le unità lunghe vanno sotto al valore, una volta sola.
  const long = ind => ind.unit.length > 8 && !ind.unit.startsWith("%");
  const plain = (text, ind) => esc(long(ind) ? text.replace(` ${ind.unit}`, "") : text);
  const cell = (v, ind) => `${plain(A.withUnit(v, ind), ind)}${long(ind) && v !== null ? `<small class="euro">${esc(ind.unit)}</small>` : ""}`;
  // Distanza dalla media di riferimento: UE per l'Italia, Italia per i territori.
  const reference = g => g === "IT" ? "EU27_2020" : "IT";
  const isIndex = ind => ind.unit.startsWith("("); // indici con base 100: i livelli non si confrontano
  const gapOf = (ind, g, from, to) => ind.level || isIndex(ind) || !ind.series[reference(g)] ? null : A.gap(ind, g, reference(g), from, to);
  const gapText = (ind, g, from, to) => { const d = gapOf(ind, g, from, to); return d ? `${plain(A.changeText(d.value, ind), ind)}${d.trend ? `<small class="euro">${d.trend}${d.before === null ? "" : `, era ${plain(A.changeText(d.before, ind), ind)}`}</small>` : ""}` : "n.d."; };
  // Lo stesso fenomeno in euro, quando esiste: accompagna le percentuali.
  const money = ind => { const m = raw[ind.euro] || ind.parts?.[0]; return m && m.unit.includes("€") && m !== ind && ind.unit.startsWith("%") ? m : null; };
  const euro = (ind, g, y) => { const m = money(ind), v = m && y ? A.valueAt(m, g, y) : null; return v === null ? "" : `<small class="euro">${esc(A.withUnit(v, m))}</small>`; };
  const euroDiff = (ind, g, from, to) => { const m = money(ind); if (!m) return ""; const x = A.valueAt(m, g, from), y = A.valueAt(m, g, to); return x === null || y === null ? "" : `<small class="euro">${esc(A.difference(x, y, m))}</small>${realChange(m, g, from, to)}`; };
  // Accanto alla crescita in euro correnti, quella al netto dell'inflazione.
  function realChange(ind, g, from, to) {
    if (constant || !PRICES || !ind.current || ind.change !== "percent") return "";
    const s = { ...ind, series: A.real({ [g]: ind.current[g] || [] }, PRICES) }, d = A.change(A.valueAt(s, g, from), A.valueAt(s, g, to), ind);
    return d === null ? "" : `<small class="euro">al netto dell'inflazione: ${esc(A.changeText(d, ind))}</small>`;
  }
  const RANKED = { up: "più alto", down: "più basso", neutral: "più alto" };
  // Posizione tra i territori dello stesso livello, a partire dal valore migliore.
  function rankCard(ind, g, year) {
    const peers = isProvince(g) ? Object.keys(D.provinces) : D.regions; if (g === "IT" || typeof ind.good === "number") return "";
    const list = peers.map(p => [p, A.valueAt(ind, p, year)]).filter(p => p[1] !== null), mine = A.valueAt(ind, g, year); if (mine === null || list.length < 5) return "";
    const place = 1 + list.filter(p => ind.good === "down" ? p[1] < mine : p[1] > mine).length;
    return card("Posizione", `${place}ª su ${list.length}`, `<small class="euro">dal valore ${RANKED[ind.good]}</small>`);
  }
  const card = (name, value, extra = "") => `<div class="card"><span class="name">${name}</span><span class="value">${value}</span>${extra}</div>`;
  const ext = (href, text, label) => `<a href="${esc(href)}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ""}>${esc(text)}</a>`;
  // Un rapporto cita entrambi i dataset da cui è calcolato.
  const origins = ind => ind.parts || [ind];
  const datasets = ind => [...new Map(origins(ind).map(i => [i.source.dataset, i.source])).values()];
  const sourceLink = ind => { const s = origins(ind)[0].source; return ext(s.page, s.name, `Fonte di ${ind.name}: ${s.name}, dataset ${s.dataset}`); };
  const fullSource = ind => origins(ind).map(({ source: s, name }) => `${ext(s.page, `${s.name}, dataset ${s.dataset}`)} (${ext(s.data, "dati originali", `Dati originali: ${name}, dataset ${s.dataset}`)})`).join(" e ") + (ind.adjusted ? `. Calcolato da questa pagina: importo diviso per l'indice dei prezzi, a prezzi ${BASE}` : ind.product ? ". Importo calcolato da questa pagina: percentuale moltiplicata per il PIL" : ind.parts ? `. Rapporto calcolato da questa pagina: ${esc(ind.parts[0].name)} su ${esc(ind.parts[1].name)}` : "");
  const source = ind => `<p class="source"><strong>Fonte:</strong> ${fullSource(ind)}. ${ind.manual ? "Inserito a mano" : `Scaricato il ${day(ind.fetched)}`}.${ind.note ? " " + esc(ind.note) : ""}</p>`;
  // Guida alla lettura, scritta in guide.js.
  const guide = ind => (window.GUIDE || {})[ind.id] || (window.GUIDE || {})[ind.id.replace(/^t_/, "")] || [];
  const meaning = ind => guide(ind)[0] ? `<p class="meaning">${esc(guide(ind)[0])}</p>` : "";
  const reading = ind => { const [, how, care] = guide(ind); return how || care ? `<div class="guide">${how ? `<p><strong>Come leggerlo</strong> ${esc(how)}</p>` : ""}${care ? `<p><strong>A cosa fare attenzione</strong> ${esc(care)}</p>` : ""}</div>` : ""; };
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
      <p><button type="button" data-all="1">Tutti</button> <button type="button" data-all="0">Nessuno</button></p>${sections(items).map(([t, l]) =>
      `<fieldset><legend>${esc(t)}</legend>${l.map(i => `<label class="chip"><input type="checkbox" data-follow="${i.id}"${hidden.has(i.id) ? "" : " checked"}>${esc(i.name)}</label>`).join("")}</fieldset>`).join("")}</div></details>`;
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
  let half = false; // grafici affiancati: ognuno ha metà della larghezza
  const narrow = () => half || main.clientWidth < 600;
  // La fonte sta dentro al grafico, così resta anche nell'immagine salvata.
  const wrap = text => { const max = narrow() ? 42 : 110, out = [""]; for (const w of text.split(" ")) (out.at(-1) + w).length > max ? out.push(w + " ") : out[out.length - 1] += w + " "; return out.map(l => esc(l.trim())).join("<br>"); };
  const heading = (ind, name = ind.name) => ({ text: `<b>${wrap(name)}</b><br>${wrap(`Fonte: ${datasets(ind).map(s => `${s.name}, ${s.dataset}`).join(" e ")}${ind.parts ? " (elaborazione)" : ""}${(ind.adjusted || (constant && ind.current)) ? `. Euro a prezzi ${BASE}` : ""}`)}`, x: 0, xref: "container", xanchor: "left", y: 1, yref: "container", yanchor: "top", pad: { t: 18, l: 4 }, font: { size: 12, color: css("--muted") } });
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
    plot(id, traces, { title: text, height: half ? 360 : 440, showlegend: many, annotations, margin: { l: 8, r: annotations.length ? Math.min(230, 40 + 7 * longest) : 20, t: many ? (narrow() ? 90 + 15 * lines.length : longest > 16 ? 112 : 90) : 72, b: 8 },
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
  const tally = (rows, ind, g) => { // rows: [[valore a, valore b, indicatore]]
    const n = f => rows.filter(f).length, v = name => n(r => verdict(r[0], r[1], r[2] || ind, r[4] || g) === name), t = name => n(r => A.trend(r[0], r[1], r[2] || ind) === name);
    return { better: v("Migliora"), worse: v("Peggiora"), up: t("In crescita"), down: t("In diminuzione"), flat: t("Stabile"), none: t("n.d.") };
  };
  const plural = (n, one, many) => `<strong>${n}</strong> ${n === 1 ? one : many}`;

  // Filtro per tema, comune a panoramica e confronto.
  const themeOf = (q, items) => { const t = q.get("tema"); return items.some(i => i.theme === t) ? t : ""; };
  const themeSelect = (items, t) => select("tema", "Tema", [["", "Tutti i temi"], ...sections(items).map(([x]) => [x, x])], t);

  // Sezioni richiudibili in Panoramica e Confronto: la scelta è comune e resta in questo browser.
  // Con un tema scelto dal menu la sua sezione è sempre aperta.
  const closed = new Set(read("openstats.sezioni", []));
  const FOLD_ALL = `<p class="fold-all"><button type="button" data-fold="0">Apri tutte le sezioni</button> <button type="button" data-fold="1">Chiudi tutte</button></p>`;
  const sectionButton = (t, l, open) => `<button type="button" class="section" aria-expanded="${open}">${esc(t)} (${l.length})</button>`;
  function foldable(theme, rows, g) {
    const count = (n, one, many) => n && `${n} ${n === 1 ? one : many}`;
    return { folded: t => !theme && closed.has(t), balance: l => { const s = tally(rows.filter(r => l.includes(r[2])), null, g);
      return `<small class="flat">${[count(s.better, "migliora", "migliorano"), count(s.worse, "peggiora", "peggiorano")].filter(Boolean).join(", ")}</small>`; } };
  }
  function bindSections(theme) {
    const bodies = [...main.querySelectorAll("[data-section]")];
    const fold = (body, shut) => {
      body.classList.toggle("closed", shut); body.querySelector(".section").setAttribute("aria-expanded", !shut);
      closed[shut ? "add" : "delete"](body.dataset.section); write("openstats.sezioni", [...closed]);
    };
    for (const body of bodies) body.querySelector(".group").onclick = () => { if (!theme) fold(body, !body.classList.contains("closed")); };
    main.querySelectorAll("[data-fold]").forEach(e => e.onclick = () => bodies.forEach(body => fold(body, e.dataset.fold === "1")));
  }

  function overview(q) {
    const g = place(q), all = itemsFor(g), theme = themeOf(q, all), items = followed(g).filter(i => !theme || i.theme === theme);
    // Il confronto è con la rilevazione precedente: di norma l'anno prima.
    const earlier = i => A.points(i, g).at(-2) || [null, null];
    const rows = items.map(i => [earlier(i)[1], A.last(i, g)[1], i]), n = tally(rows, null, g), { folded, balance } = foldable(theme, rows, g);
    main.innerHTML = `<h1>${g === "IT" ? "Come sta l'Italia" : `${esc(title(g))} in sintesi`}</h1>
      <p class="lead">Ultimo dato ufficiale di ogni indicatore a confronto con quello precedente: ${plural(n.better, "migliora", "migliorano")}, ${plural(n.worse, "peggiora", "peggiorano")}. Scegline uno per confrontarlo con il passato.</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}${themeSelect(all, theme)}</div>${chooser(g)}${customNotice(items)}` +
      (items.length ? "" : `<p>${all.length ? "Nessun indicatore selezionato." : "Non ci sono ancora dati per questo territorio."}</p>`) +
      (theme || !items.length ? "" : FOLD_ALL) + sections(items).map(([t, l]) => `<section data-section="${esc(t)}"${folded(t) ? ' class="closed"' : ""}><h2 class="group">${sectionButton(t, l, !folded(t))}${balance(l)}</h2><div class="cards">${l.map(ind => {
        const [year, value] = A.last(ind, g), [before, old] = earlier(ind), italy = A.valueAt(ind, "IT", year);
        const to = link("confronto", { t: g, i: ind.id, a: String(Math.max(+A.points(ind, g)[0][0], year - 10)), b: year });
        const other = A.valueAt(ind, reference(g), year), average = other !== null && !ind.level && !isIndex(ind) && !(g === "IT" && ind.unit.includes("media UE")) ? `<span class="delta flat">${g === "IT" ? "Media UE" : "Italia"}: ${esc(A.withUnit(other, ind))}</span>` : "";
        return `<div class="card link"><a class="name" href="${to}">${esc(ind.name)}, ${year}</a><span class="value">${A.number(value, ind.decimals)}${ind.unit === "%" ? "%" : ` <small>${esc(ind.unit)}</small>`}</span>${euro(ind, g, year)}` +
          (old === null ? "" : `<span class="delta ${tone(old, value, ind, g)}">${ARROWS[A.trend(old, value, ind)] || ""}${esc(A.changeText(A.change(old, value, ind), ind))} sul ${before}${ind.good === "neutral" ? "" : `, ${verdict(old, value, ind, g).toLowerCase()}`}</span>`) + average +
          spark(A.points(ind, g).slice(-15).map(p => p[1])) + `<span class="cite">Fonte: ${sourceLink(ind)}</span></div>`;
      }).join("")}</div></section>`).join("") + `<p class="source">Le frecce indicano crescita o diminuzione. Verde: la situazione migliora. Rosso: peggiora. Grigio: stabile o non valutata. <a href="#criteri">Criteri di valutazione</a></p>`;
    bindChooser(g); bindSections(theme);
  }

  function showDetail() {
    const e = document.getElementById("dettaglio");
    e.scrollIntoView(); e.focus({ preventScroll: true });
  }

  function compare(q) {
    const g = place(q), all = itemsFor(g);
    if (!all.length) { main.innerHTML = `<h1>${esc(title(g))}</h1><div class="filters">${territorySelect("t", "Territorio", g)}</div><p>Non ci sono ancora dati per questo territorio.</p>`; return; }
    const { years, recent } = yearsOf(all, g), { a, b, before } = pair(q, years, recent);
    const ind = all.find(i => i.id === q.get("i")) || all.find(i => ["pil_reale", "t_occupazione"].includes(i.id)) || all[0];
    const { x: va, y: vb, from, to } = A.span(ind, g, a, b), growth = A.averageGrowth(va, vb, to - from);
    const cash = money(ind), shown = cash && q.get("v") === "euro" ? cash : ind;
    const pts = A.points(shown, g).filter(p => p[0] >= a && p[0] <= b), steps = A.yearlyChange(shown, g, a, b);
    const theme = themeOf(q, all), rows = followed(g).filter(i => !theme || i.theme === theme).map(i => { const s = A.span(i, g, a, b); return [s.x, s.y, i, s]; }), n = tally(rows, null, g);
    const other = rows.some(r => r[3].from !== a || r[3].to !== b), year = (used, asked) => used === asked ? "" : ` <small class="flat">(${used})</small>`;
    const { folded, balance } = foldable(theme, rows, g);
    main.innerHTML = `<h1>${esc(g === "IT" ? "Italia" : title(g))}: ${a} e ${b} a confronto</h1>
      <p class="lead">Tra i due anni ${plural(n.better, "indicatore migliora", "indicatori migliorano")} e ${plural(n.worse, "peggiora", "peggiorano")}. ${plural(n.up, "valore è in crescita", "valori sono in crescita")}, ${plural(n.down, "è in diminuzione", "sono in diminuzione")}.${n.none ? ` Per ${n.none} non ci sono dati sufficienti.` : ""}</p>
      <div class="filters">${territorySelect("t", "Territorio", g)}${select("a", "Dal", yearList(before), a)}${select("b", "Al", yearList(years.slice(1)), b)}${themeSelect(all, theme)}</div>${chooser(g)}${customNotice(followed(g))}
      <details id="elenco" class="fold"${read("openstats.elenco", true) ? " open" : ""}><summary><h2>Tutti gli indicatori (${rows.length})</h2></summary>${theme ? "" : FOLD_ALL}<div class="panel scroll"><table class="stack years"><thead><tr><th>Indicatore</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento e situazione</th><th class="num">Distanza ${g === "IT" ? "dalla media UE" : "dall'Italia"}</th><th>Fonte</th></tr></thead>${sections(rows.map(r => r[2])).map(([t, l]) => `<tbody data-section="${esc(t)}"${folded(t) ? ' class="closed"' : ""}><tr class="group"><th colspan="7" scope="rowgroup">${sectionButton(t, l, !folded(t))}${balance(l)}</th></tr>${l.map(i => rows.find(r => r[2] === i)).map(([x, y, i, s]) =>
        `<tr><td><a href="${link("confronto", { t: g, i: i.id, a, b })}" data-detail>${esc(i.name)}</a>${A.breaks(i, g, a, b).length ? " *" : ""}</td><td class="num"><span>${plain(A.withUnit(x, i), i)}${year(s.from, a)}${long(i) && x !== null ? `<small class="euro">${esc(i.unit)}</small>` : ""}${euro(i, g, s.from)}</span></td><td class="num"><span>${plain(A.withUnit(y, i), i)}${year(s.to, b)}${long(i) && y !== null ? `<small class="euro">${esc(i.unit)}</small>` : ""}${euro(i, g, s.to)}</span></td><td class="num"><span>${plain(A.difference(x, y, i), i)}${euroDiff(i, g, s.from, s.to)}${realChange(i, g, s.from, s.to)}</span></td><td class="nowrap"><span>${trend(x, y, i)}<br>${badge(x, y, i, g)}</span></td><td class="num"><span>${gapText(i, g, s.from, s.to)}</span></td><td>${sourceLink(i)}</td></tr>`).join("")}</tbody>`).join("")}</table></div>
      <p class="source">* Metodo di rilevazione cambiato nel periodo: confronto meno preciso.${other ? " Tra parentesi: anno usato al posto di quello scelto, perché il dato manca." : ""}</p></details>
      <h2 id="dettaglio" tabindex="-1">Dettaglio: ${esc(ind.name)}</h2>${meaning(ind)}<div class="filters">${indicatorSelect(all, ind.id)}${cash ? select("v", "Grafici in", [["", ind.unit], ["euro", cash.unit]], shown === cash ? "euro" : "") : ""}</div>${breakNotice(ind, [g], a, b)}
      <div class="cards stats">${card(from, esc(A.withUnit(va, ind)), euro(ind, g, from))}${card(to, esc(A.withUnit(vb, ind)), euro(ind, g, to))}${card("Differenza", esc(A.difference(va, vb, ind)), euroDiff(ind, g, from, to) + realChange(ind, g, from, to))}${card("Andamento", trend(va, vb, ind))}${card("Situazione", badge(va, vb, ind, g))}${gapOf(ind, g, from, to) ? card(`Distanza ${g === "IT" ? "dalla media UE" : "dall'Italia"}`, gapText(ind, g, from, to)) : ""}${rankCard(ind, g, to)}${ind.change === "percent" && growth !== null ? card("Media annua", A.number(growth, 1, true) + "%") : ""}</div>${reading(ind)}
      ${pts.length > 1 ? `<div class="panel"><div id="c1"></div></div>` : `<p>Non ci sono abbastanza dati per questo periodo.</p>`}
      ${steps.length ? `<div class="panel"><div id="c2"></div></div>` : ""}${targetLine(ind, g)}${criterion(ind)}${source(ind)}${cash ? `<p class="source">${constant ? `Importi a prezzi ${BASE}.` : "Importi a prezzi correnti: la crescita in euro include l'inflazione."}${ind.parts ? "" : ` Fonte degli importi: ${fullSource(cash)}.`}</p>` : ""}`;
    if (pts.length > 1) lineChart("c1", [{ geo: g, pts }], [g], shown.unit, shown.decimals, heading(shown, `${ind.name}, ${title(g)}`), [from, to]);
    if (steps.length) plot("c2", [{ type: "bar", x: steps.map(s => +s[0]), y: steps.map(s => s[1]), marker: { color: css("--s1"), cornerradius: 4 }, hovertemplate: `%{y:+,.${A.changeDecimals(shown)}f}<extra></extra>` }],
      { title: heading(shown, "Variazione rispetto all'anno prima"), height: 300, bargap: 0.3, margin: { l: 8, r: 24, t: 60, b: 8 }, xaxis: yearAxis(steps.map(s => s[0])), yaxis: { title: { text: A.changeUnit(shown).trim() } } });
    bindChooser(g);
    // L'elenco resta aperto o chiuso come l'ha lasciato chi usa la pagina.
    document.getElementById("elenco").ontoggle = e => write("openstats.elenco", e.target.open);
    bindSections(theme);
    main.querySelectorAll("[data-detail]").forEach(e => e.onclick = event => {
      event.preventDefault();
      history.replaceState(null, "", e.getAttribute("href"));
      render(false);
      showDetail();
    });
  }

  // Più indicatori insieme: una colonna per indicatore, un grafico ciascuno perché le unità sono diverse.
  const MOST = 6;
  function several(q, list, { mode, region, pool, lists, bind, adder, bindMore, lostNotice }) {
    const geos = pool.filter(g => list.some(i => i.series[g]));
    // Ogni indicatore usa i propri anni: quelli disponibili più vicini al periodo scelto.
    const covered = list.map(i => { const count = {}; for (const g of geos) for (const [y] of A.points(i, g)) count[y] = (count[y] || 0) + 1; const most = Math.max(0, ...Object.values(count)); return Object.keys(count).filter(y => count[y] >= 0.75 * most).sort(); });
    const years = [...new Set(covered.flat())].sort(), { a, b, before } = pair(q, years, years.at(-1));
    const cols = list.map((ind, k) => { const inside = covered[k].filter(y => y <= b && (!a || y >= a)); const to = inside.at(-1), from = inside.length > 1 ? inside[0] : undefined;
      return { ind, from, to, at: g => [from ? A.valueAt(ind, g, from) : null, to ? A.valueAt(ind, g, to) : null] }; });
    const order = q.get("ord") === "nome" ? "nome" : list.some(i => i.id === q.get("ord")) ? q.get("ord") : list[0].id, key = cols.find(c => c.ind.id === order), low = v => A.missing(v) ? -Infinity : v;
    const sorted = [...geos].sort(key ? (g, h) => low(key.at(h)[1]) - low(key.at(g)[1]) : byName);
    const head = (id, text, note = "") => `<button type="button" class="sort" data-ord="${esc(id)}" aria-pressed="${order === id}">${esc(text)}${order === id ? " ↓" : ""}</button>${note}`;
    const value = ({ ind, from, to, at }, g) => { const [x, y] = at(g); if (A.missing(y)) return `<td class="num">n.d.</td>`;
      const judged = !A.missing(x) && ind.good !== "neutral" ? `, ${verdict(x, y, ind, g).toLowerCase()}` : "";
      return `<td class="num"><span>${cell(y, ind)}${euro(ind, g, to)}${A.missing(x) ? "" : `<small class="euro ${tone(x, y, ind, g)}">${ARROWS[A.trend(x, y, ind)] || ""}${plain(A.changeText(A.change(x, y, ind), ind), ind)}${judged}</small>`}</span></td>`; };
    const row = g => `<tr${g === "IT" ? ' class="italy"' : ""}><td><a href="${link("confronto", { t: g, ...(a ? { a, b } : {}) })}">${esc(nome(g))}</a>${isProvince(g) && mode === "scelti" ? " (prov.)" : ""}</td>${cols.map(c => value(c, g)).join("")}</tr>`;
    const short = geos.length > 30 && q.get("tutte") !== "1", lines = mode === "scelti";
    const absent = list.map(i => [i, geos.filter(g => !i.series[g])]).filter(x => x[1].length);
    main.innerHTML = `<h1>Regioni e province a confronto</h1>
      <p class="lead">${list.length} indicatori per ${geos.length === 1 ? "un territorio" : `${geos.length} territori`}. Sotto ogni valore c'è la variazione nel periodo scelto.</p>
      ${lists}<div class="filters"><fieldset><legend>Indicatori scelti</legend>${list.map(i => `<button type="button" class="chip" data-drop="${i.id}" aria-label="Togli ${esc(i.name)}">${esc(i.name)} ✕</button>`).join("")}</fieldset></div>
      <div class="filters">${adder(list)}${a ? select("a", "Dal", yearList(before), a) : ""}${select("b", "Al", yearList(years.slice(1)), b)}${select("ord", "Ordina per", [...list.map(i => [i.id, i.name]), ["nome", "Nome del territorio"]], order)}</div>
      ${lostNotice}${absent.length ? `<p class="notice">${absent.map(([i, l]) => `«${esc(i.name)}»: ${l.length === geos.length ? "dato non disponibile per questi territori" : `manca per ${l.length > 6 ? `${l.length} territori` : l.map(g => esc(title(g))).join(", ")}`}${l.some(isProvince) && !Object.keys(i.series).some(isProvince) ? " (è pubblicato solo per regione)" : ""}.`).join(" ")}</p>` : ""}
      <div class="panel scroll"><table class="stack several"><thead><tr><th>${head("nome", "Territorio")}</th>${cols.map(({ ind, from, to }) => `<th class="num" data-name="${esc(ind.name)}${to ? ` (${from ? `${from}–${to}` : to})` : ""}">${head(ind.id, ind.name, `<small class="euro">${to ? from ? `${from}–${to}` : to : "n.d."}</small>`)}</th>`).join("")}</tr></thead><tbody>${["IT", ...sorted].map(row).join("")}</tbody></table></div>
      <p class="source">Accanto a ogni indicatore ci sono gli anni usati: i più vicini a quelli scelti, se il dato manca.</p>
      ${list.length === 2 ? `<p><a href="${link("relazioni", { x: list[0].id, y: list[1].id })}">Vedi se questi due indicatori vanno insieme</a></p>` : ""}
      ${geos.length > 30 ? `<label class="chip wide"><input type="checkbox" data-full${short ? "" : " checked"}>Mostra tutti i ${geos.length} territori nei grafici (altrimenti i 10 valori più alti e i 10 più bassi)</label>` : ""}
      ${cols.map((c, k) => c.to ? `<h2>${esc(c.ind.name)}</h2>${meaning(c.ind)}${reading(c.ind)}${breakNotice(c.ind, geos, c.from || c.to, c.to)}<div class="${lines ? "duo" : ""}"><div class="panel"><div id="v${k}"></div></div>${lines && c.from ? `<div class="panel"><div id="l${k}"></div></div>` : ""}</div>${criterion(c.ind)}${source(c.ind)}` : "").join("")}
      ${lines && geos.length > 4 ? `<p class="source">I grafici nel tempo mostrano l'Italia e i primi quattro territori scelti.</p>` : ""}`;
    half = lines && main.clientWidth >= 900;
    cols.forEach(({ ind, from, to, at }, k) => {
      if (!to) return;
      const l = geos.map(g => [g, at(g)[1]]).filter(r => !A.missing(r[1])).sort((x, y) => y[1] - x[1]), italy = at("IT")[1];
      ranking(`v${k}`, [...(short ? [...l.slice(0, 10), ...l.slice(-10)] : l), ...(ind.level ? [] : [["IT", italy]])], ind.unit, ind.decimals, heading(ind, `${ind.name}, ${to}`));
      if (!lines || !from) return;
      const drawn = ["IT", ...geos].filter(g => ind.series[g]).slice(0, 5), base = ind.level && drawn.length > 1 ? A.commonYears(ind, drawn, from)[0] : null;
      const traces = drawn.map(geo => ({ geo, pts: A.points(ind, geo).filter(p => p[0] >= (base || from) && p[0] <= to).map(p => [p[0], base ? p[1] / A.valueAt(ind, geo, base) * 100 : p[1]]) })).filter(t => t.pts.length);
      if (traces.length) lineChart(`l${k}`, traces, ["IT", ...geos], base ? `indice, ${base} = 100` : ind.unit, base ? 1 : ind.decimals, heading(ind, "Andamento nel tempo"));
    });
    half = false;
    bind(); bindMore(list);
    main.querySelectorAll("[data-drop]").forEach(e => e.onclick = () => { const left = list.filter(i => i.id !== e.dataset.drop).map(i => i.id); set({ i: left[0], piu: left.slice(1).join(",") }); });
    main.querySelectorAll("[data-ord]").forEach(e => e.onclick = () => set({ ord: e.dataset.ord }));
    const full = main.querySelector("[data-full]");
    if (full) full.onchange = () => set({ tutte: full.checked ? "1" : "0" });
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
    const wanted = [...new Set([q.get("i"), ...(q.get("piu") || "").split(",")])].filter(id => byId[id]), found = wanted.map(id => items.find(i => i.id === id)).filter(Boolean);
    const ind = found[0] || items.find(i => i.id === "t_occupazione") || items[0], extra = found.slice(1, MOST), lost = wanted.filter(id => !items.some(i => i.id === id)).map(id => byId[id]);
    const lostNotice = lost.length ? `<p class="notice">Non disponibile per questi territori: ${lost.map(i => `«${esc(i.name)}»`).join(", ")}.</p>` : "";
    const adder = list => list.length >= MOST ? "" : `<label>Aggiungi un indicatore<select data-more="1"><option value="">Scegli…</option>${sections(items).map(([t, every]) => { const l = every.filter(i => !list.includes(i)); return l.length ? `<optgroup label="${esc(t)}">${options(l.map(i => [i.id, i.name]))}</optgroup>` : ""; }).join("")}</select></label>`;
    const bindMore = list => { const e = main.querySelector("[data-more]"); if (e) e.onchange = () => e.value && set({ i: list[0].id, piu: [...list.slice(1).map(i => i.id), e.value].join(",") }); };
    if (extra.length) return several(q, [ind, ...extra], { mode, region, pool, lists, bind, adder, bindMore, lostNotice });
    const geos = pool.filter(g => ind.series[g]), absent = pool.filter(g => !ind.series[g]);
    const { years, recent } = (() => { // anni coperti da quasi tutti i territori
      const count = {}; for (const g of geos) for (const [y] of A.points(ind, g)) count[y] = (count[y] || 0) + 1;
      const list = Object.keys(count).filter(y => count[y] >= 0.75 * geos.length).sort(); return { years: list, recent: list.at(-1) };
    })();
    const { a, b, before } = pair(q, years, recent), two = a !== undefined;
    const rows = geos.map(g => ({ g, x: two ? A.valueAt(ind, g, a) : null, y: A.valueAt(ind, g, b) })).map(r => ({ ...r, d: A.change(r.x, r.y, ind) }));
    const italy = { g: "IT", x: two ? A.valueAt(ind, "IT", a) : null, y: A.valueAt(ind, "IT", b) }; italy.d = A.change(italy.x, italy.y, ind);
    const n = tally(rows.map(r => [r.x, r.y, ind, null, r.g]), ind), low = v => A.missing(v) ? -Infinity : v;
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
    const row = r => `<tr${r.g === "IT" ? ' class="italy"' : ""}><td><a href="${link("confronto", { t: r.g, ...(r.g === "IT" ? {} : { i: ind.id }), ...(two ? { a, b } : {}) })}">${esc(nome(r.g))}</a></td>${mode === "regioni" ? "" : `<td>${isProvince(r.g) ? esc(nome(D.provinces[r.g])) : ""}</td>`}<td class="num">${A.number(r.x, ind.decimals)}${euro(ind, r.g, a)}</td><td class="num">${A.number(r.y, ind.decimals)}${euro(ind, r.g, b)}</td><td class="num">${esc(A.difference(r.x, r.y, ind))}${two ? euroDiff(ind, r.g, a, b) + realChange(ind, r.g, a, b) : ""}</td><td class="nowrap">${trend(r.x, r.y, ind)}</td><td>${badge(r.x, r.y, ind, r.g)}</td><td class="num">${r.g === "IT" ? "" : gapText(ind, r.g, a, b)}</td></tr>`;
    main.innerHTML = `<h1>Regioni e province a confronto</h1>
      <p class="lead">${esc(ind.name)}${two ? `, dal ${a} al ${b}: ${ind.good === "neutral" ? "" : `la situazione migliora in ${plural(n.better, "territorio", "territori")} e peggiora in <strong>${n.worse}</strong>. `}${ind.good === "neutral" ? "il" : "Il"} valore è in crescita in <strong>${n.up}</strong> e in diminuzione in <strong>${n.down}</strong>, su ${rows.length}.` : "."}</p>
      ${lists}<div class="filters">${indicatorSelect(items, ind.id)}${adder([ind])}${two ? select("a", "Dal", yearList(before), a) : ""}${select("b", "Al", yearList(two ? years.slice(1) : years), b)}</div>
      ${meaning(ind)}${reading(ind)}${lostNotice}${absent.length ? `<p class="notice">Dato non disponibile per: ${absent.length > 6 ? `${absent.length} territori` : absent.map(g => esc(title(g))).join(", ")}.${absent.some(isProvince) && !geos.some(isProvince) ? " Questo indicatore è pubblicato solo per regione." : ""}</p>` : ""}${two ? breakNotice(ind, geos, a, b) : ""}
      ${rows.length > 30 ? `<label class="chip wide"><input type="checkbox" data-full${short ? "" : " checked"}>Mostra tutti i ${rows.length} territori nei grafici (altrimenti i 10 valori più alti e i 10 più bassi)</label>` : ""}
      <div class="panel"><div id="c1"></div></div>${two && moved.length ? `<div class="panel"><div id="c2"></div></div>` : ""}
      ${two ? `<div class="panel"><div id="c3"></div></div>${mode === "scelti" ? (geos.length > 4 ? `<p class="source">Il grafico mostra l'Italia e i primi quattro territori scelti.</p>` : "") : `<p class="source">Il grafico mostra l'Italia e i due territori con la variazione più alta e più bassa.</p>`}` : ""}
      <h2>Tutti i valori</h2><div class="panel scroll"><table><thead><tr><th>${head("nome", "Territorio")}</th>${mode === "regioni" ? "" : "<th>Regione</th>"}<th class="num">${a || "Prima"}</th><th class="num">${head("val", b)}</th><th class="num">${head("diff", "Differenza")}</th><th>Andamento</th><th>Situazione</th><th class="num">Distanza dall'Italia</th></tr></thead><tbody>${row(italy)}${rows.map(row).join("")}</tbody></table></div>
      <p class="source">Valori in: ${esc(ind.unit)}. Le province autonome di Trento e Bolzano compaiono anche tra le regioni.</p>${criterion(ind)}${source(ind)}`;
    ranking("c1", bars("y"), ind.unit, ind.decimals, heading(ind, `${ind.name}, ${b} (${where})`));
    if (two && moved.length) ranking("c2", bars("d"), A.changeUnit(ind).trim(), A.changeDecimals(ind), heading(ind, `Variazione dal ${a} al ${b} (${where})`), true);
    if (two) lineChart("c3", lines, lineGeos, base ? `indice, ${base} = 100` : ind.unit, base ? 1 : ind.decimals, heading(ind, `${ind.name}, andamento nel tempo`));
    bind(); bindMore([ind]);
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
      ${meaning(ind)}${reading(ind)}${breakNotice(view, shown, from, years.at(-1))}<div class="panel"><div id="c1"></div></div>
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
    return { id: `${num.id}:${den.id}`, name, parts: [num, den], series: people ? A.ratio(num, den, 1000) : A.ratio({ series: num.current || num.series }, { series: den.current || den.series }), good: same?.good ?? "neutral", why: same?.why ?? "", custom: same?.custom, level: false,
      unit: people ? "€ per abitante" : den.id === "pil_nominale" ? "% del PIL" : "%", decimals: people ? 0 : 2, change: people ? "percent" : "points",
      note: people && !constant ? "A prezzi correnti: la crescita include l'inflazione." : "", fetched: [num.fetched, den.fetched].sort()[0] };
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
      ${inflated && !constant ? `<p class="notice">Importi a prezzi correnti: la crescita include l'inflazione. Per confrontare gli anni è più adatta la misura in % del PIL.</p>` : ""}
      <div class="panel"><div id="c1"></div></div><div class="panel"><div id="c2"></div></div>
      <h2>Voce per voce</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Voce</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th></tr></thead><tbody>${row(all, "italy")}${main10.map(r => row(r) + details.filter(d => d.i.parent === r.i.id && d.y !== null).sort((p, s) => s.y - p.y).map(d => row(d, "sub")).join("")).join("")}</tbody></table></div>
      <p class="source">Valori in: ${esc(all.ind.unit)}${money(all.ind) ? `, con l'importo in miliardi di euro (${constant ? `a prezzi ${BASE}` : "a prezzi correnti: la crescita include l'inflazione"})` : ""}. Scegli una voce per vederne il peso nel tempo e negli altri Paesi. Le funzioni seguono la classificazione internazionale COFOG.</p>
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
      return `<tr><td>${g === "IT" ? `<a href="${link("confronto", { i: i.id, a, b })}">${esc(label(i))}</a>` : esc(label(i))}${A.breaks(i, g, a, b).length ? " *" : ""}</td><td class="num">${A.number(s.x, i.decimals)}${i.unit === "%" && s.x !== null ? "%" : ""}${s.x === null ? "" : year(s.from, a)}</td><td class="num">${A.number(s.y, i.decimals)}${i.unit === "%" && s.y !== null ? "%" : ""}${s.y === null ? "" : year(s.to, b)}</td><td class="num">${esc(A.difference(s.x, s.y, i).replace(" persone", ""))}</td><td class="nowrap">${trend(s.x, s.y, i)}</td>${items.some(k => k.good !== "neutral") ? `<td>${badge(s.x, s.y, i, g)}</td>` : ""}<td>${sourceLink(i)}</td></tr>`; }).join("")}</tbody></table></div>`;
    const notes = items => `<details><summary>Che cosa misura ogni voce</summary><div class="panel">${items.map(i => `<p class="source"><strong>${esc(label(i))}.</strong> ${esc([guide(i)[0], guide(i)[2], i.note].filter(Boolean).join(" "))} Fonte: ${fullSource(i)}.</p>`).join("")}</div></details>`;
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
      ${people && !constant ? `<p class="notice">Importi a prezzi correnti: la crescita include l'inflazione.</p>` : ""}${two ? breakNotice(ind, [g], a, b) : ""}
      ${two ? `<div class="cards stats">${card(a, sentence(x, ind), euro(ind, g, a))}${card(b, sentence(y, ind), euro(ind, g, b))}${card("Differenza", esc(A.difference(x, y, ind)), euroDiff(ind, g, a, b))}${card("Andamento", trend(x, y, ind))}${ind.good === "neutral" ? "" : card("Situazione", badge(x, y, ind, g))}</div>` : ""}
      <div class="panel"><div id="c1"></div></div>
      <h2>Paesi a confronto</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Paese</th><th class="num">${a || "Prima"}</th><th class="num">${b}</th><th class="num">Differenza</th><th>Andamento</th></tr></thead><tbody>${have.map(c => { const u = two ? A.valueAt(ind, c, a) : null, v = A.valueAt(ind, c, b);
        return `<tr${c === g ? ' class="italy"' : ""}><td>${esc(nome(c))}</td><td class="num"><span>${sentence(u, ind)}${euro(ind, c, a)}</span></td><td class="num"><span>${sentence(v, ind)}${euro(ind, c, b)}</span></td><td class="num"><span>${esc(A.difference(u, v, ind))}${euroDiff(ind, c, a, b)}</span></td><td class="nowrap">${trend(u, v, ind)}</td></tr>`; }).join("")}</tbody></table></div>
      ${two ? `<h2>Che cosa ha mosso il rapporto (${esc(nome(g))})</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Voce</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Differenza</th></tr></thead><tbody>${[num, den].map(i => { const u = A.valueAt(i, g, a), v = A.valueAt(i, g, b); return `<tr><td>${esc(i.name)}</td><td class="num">${sentence(u, i)}</td><td class="num">${sentence(v, i)}</td><td class="num">${esc(A.difference(u, v, i))}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="source">Il rapporto scende anche quando la voce cresce, se il termine di paragone cresce di più.</p>` : ""}
      ${[num, den].filter(i => guide(i)[0]).map(i => `<p class="source"><strong>${esc(i.name)}:</strong> ${esc(guide(i)[0])}</p>`).join("")}
      ${[...new Set([num.note, den.note].filter(Boolean))].map(t => `<p class="source">${esc(t)}</p>`).join("")}${criterion(ind)}${source(ind)}`;
    lineChart("c1", lines, D.countries, ind.unit, ind.decimals, heading(ind, ind.name));
  }

  // ------------------------------------------------- relazioni e previsioni
  const AREAS = [["Nord", ["ITC1", "ITC2", "ITC3", "ITC4", "ITD1", "ITD2", "ITD3", "ITD4", "ITD5"]], ["Centro", ["ITE1", "ITE2", "ITE3", "ITE4"]], ["Mezzogiorno", ["ITF1", "ITF2", "ITF3", "ITF4", "ITF5", "ITF6", "ITG1", "ITG2"]]];
  const PAIRS = [["t_paga_mediana", "t_occupazione_donne", "Paga e occupazione femminile"], ["t_competenze_numeriche", "t_neet", "Competenze e NEET"], ["t_reddito", "t_speranza_vita", "Reddito e speranza di vita"], ["t_mobilita_laureati", "t_paga_mediana", "Laureati e paga"], ["t_disoccupazione", "t_rapine", "Disoccupazione e rapine"], ["t_acqua_persa", "t_differenziata", "Acqua dispersa e differenziata"]];
  function relations(q) {
    const items = scope("territori").filter(i => !i.level), find = (key, usual) => items.find(i => i.id === q.get(key)) || byId[usual] || items[0];
    const X = find("x", "t_paga_mediana"), Y = find("y", "t_occupazione_donne"), byProvince = [X, Y].every(i => Object.keys(i.series).some(isProvince)) && q.get("liv") !== "regioni";
    const pool = byProvince ? Object.keys(D.provinces) : D.regions, region = p => D.provinces[p] || p, area = p => AREAS.findIndex(a => a[1].includes(region(p)));
    // L'anno più recente coperto da quasi tutti: i due indicatori possono avere anni diversi.
    const latest = i => { const n = {}; for (const g of pool) for (const [y] of A.points(i, g)) n[y] = (n[y] || 0) + 1; return Object.keys(n).filter(y => n[y] >= 0.75 * Math.max(...Object.values(n))).sort().at(-1); };
    const yx = latest(X), yy = latest(Y), dots = pool.map(g => ({ g, x: A.valueAt(X, g, yx), y: A.valueAt(Y, g, yy) })).filter(d => d.x !== null && d.y !== null);
    const r = A.correlation(dots.map(d => [d.x, d.y])), power = Math.abs(r ?? 0), focus = pool.includes(q.get("f")) ? q.get("f") : "";
    const strength = power < 0.2 ? "Nessun legame evidente" : `Legame ${power < 0.4 ? "debole" : power < 0.7 ? "moderato" : "forte"}`;
    const reading = power < 0.2 ? "i due valori si muovono senza una direzione comune" : `dove il primo valore è più alto, il secondo tende a essere più ${r > 0 ? "alto" : "basso"}`;
    const within = AREAS.map(([name], k) => [name, A.correlation(dots.filter(d => area(d.g) === k).map(d => [d.x, d.y])), dots.filter(d => area(d.g) === k).length]);
    const pick = (key, label, chosen) => indicatorSelect(items, chosen.id).replace('data-key="i"', `data-key="${key}"`).replace("Indicatore<", `${label}<`);
    const same = X.id === Y.id;
    main.innerHTML = `<h1>Quali fenomeni vanno insieme</h1><p class="lead">${same ? "Scegli due indicatori diversi." : `${strength} tra «${esc(X.name)}» e «${esc(Y.name)}»: ${reading}.`}</p>
      <div class="filters">${pick("x", "Asse orizzontale", X)}${pick("y", "Asse verticale", Y)}${[X, Y].every(i => Object.keys(i.series).some(isProvince)) ? select("liv", "Punti", [["", "Province"], ["regioni", "Regioni"]], byProvince ? "" : "regioni") : ""}${select("f", "Evidenzia", [["", "Nessuno"], ...[...pool].sort(byName).map(g => [g, nome(g)])], focus)}</div>
      <p class="examples"><span class="source">Esempi:</span> ${PAIRS.filter(p => byId[p[0]] && byId[p[1]]).map(p => `<a class="chip"${p[0] === X.id && p[1] === Y.id ? ' aria-current="true"' : ""} href="${link("relazioni", { x: p[0], y: p[1] })}">${esc(p[2])}</a>`).join(" ")}</p>
      <p class="notice"><strong>Un legame non è una causa.</strong> Due fenomeni possono andare insieme per un terzo motivo, spesso il divario tra Nord e Mezzogiorno. Guarda se il legame resta anche dentro ogni area.</p>
      <div class="panel"><div id="c1"></div></div>
      <div class="panel scroll"><table><thead><tr><th>Territori</th><th class="num">Numero</th><th class="num">Correlazione</th></tr></thead><tbody><tr class="italy"><td>Tutti</td><td class="num">${dots.length}</td><td class="num">${A.number(r, 2, true)}</td></tr>${within.map(([name, c, n]) => `<tr><td>Solo ${name}</td><td class="num">${n}</td><td class="num">${A.number(c, 2, true)}</td></tr>`).join("")}</tbody></table></div>
      <p class="source">La correlazione va da −1 a +1: vicino a 0 non c'è legame lineare, vicino agli estremi è molto stretto. Con pochi territori il valore è poco affidabile.</p>
      ${[X, Y].filter((i, k, l) => guide(i)[0] && l.indexOf(i) === k).map(i => `<p class="source"><strong>${esc(i.name)}:</strong> ${esc(guide(i).filter(Boolean).join(" "))}</p>`).join("")}${source(X)}${source(Y)}<details><summary>Vedi i dati in tabella</summary><div class="panel scroll"><table><thead><tr><th>Territorio</th><th class="num">${esc(X.name)}, ${yx}</th><th class="num">${esc(Y.name)}, ${yy}</th></tr></thead><tbody>${[...dots].sort((p, s) => byName(p.g, s.g)).map(d => `<tr><td>${esc(nome(d.g))}</td><td class="num">${A.number(d.x, X.decimals)}</td><td class="num">${A.number(d.y, Y.decimals)}</td></tr>`).join("")}</tbody></table></div></details>`;
    const traces = AREAS.map(([name], k) => { const d = dots.filter(p => area(p.g) === k); return { type: "scatter", mode: "markers", name, x: d.map(p => p.x), y: d.map(p => p.y), text: d.map(p => esc(nome(p.g))), hovertemplate: `<b>%{text}</b><br>${esc(X.name)}: %{x:,.${X.decimals}f}<br>${esc(Y.name)}: %{y:,.${Y.decimals}f}<extra></extra>`, marker: { size: 10, color: css(`--s${k + 1}`), line: { color: css("--surface"), width: 1.5 } } }; });
    const f = dots.find(d => d.g === focus);
    if (f) traces.push({ type: "scatter", mode: "markers+text", x: [f.x], y: [f.y], text: [esc(nome(focus))], textposition: "top center", textfont: { color: css("--ink"), size: 13 }, showlegend: false, hoverinfo: "skip", marker: { size: 17, color: "rgba(0,0,0,0)", line: { color: css("--ink"), width: 2 } } });
    plot("c1", traces, { title: { ...heading(X), text: `<b>${wrap(`${X.name} (${yx}) e ${Y.name} (${yy})`)}</b><br>${wrap(`Fonte: ${[...new Map([...datasets(X), ...datasets(Y)].map(s => [s.dataset, `${s.name}, ${s.dataset}`])).values()].join("; ")}`)}` }, height: 520, hovermode: "closest", showlegend: true, margin: { l: 8, r: 20, t: narrow() ? 185 : 96, b: 8 },
      xaxis: { showgrid: true, title: { text: wrap(`${X.name}, ${X.unit}`) }, separatethousands: true, exponentformat: "none" }, yaxis: { title: { text: wrap(`${Y.name}, ${Y.unit}`) } } });
  }

  const FUTURE = [["prev_popolazione", "popolazione"], ["prev_nascite", "nascite"], ["prev_eta", "eta_mediana"], ["prev_anziani", "anziani_attivi"]];
  // Obiettivi ufficiali (targets.js): dove siamo, quanto manca e se il ritmo degli ultimi anni basta.
  const goals = ((window.TARGETS || {}).list || []).filter(o => byId[o.id]).map(o => {
    const start = o.from ? A.valueAt(byId[o.id], "IT", o.from) : null;
    return { ...o, key: o.key || o.id, name: o.name || byId[o.id].name, goal: o.goal ?? (start === null ? null : start * (o.times ?? 1) - (o.minus ?? 0)) };
  }).filter(o => o.goal !== null);
  const KIND = { italia: ["Impegni e piani dell'Italia", "Fissati dal governo italiano o concordati dall'Italia con l'UE."], ue: ["Obiettivi e limiti europei", "Gli obiettivi valgono per la media dell'Unione: per la singola Italia sono un termine di paragone, non un obbligo. I due limiti su deficit e debito valgono invece per ogni Paese."], legge: ["Obblighi di legge", "Fissati da una legge italiana."] };
  const OUTCOME = { "Raggiunto": "good", "Rispettato": "good", "In linea": "good", "Incerto": "flat", "n.d.": "flat" };
  const outcome = r => `<strong class="${OUTCOME[r.status] || "bad"}">${r.status === "Scaduto" ? "Scaduto, non raggiunto" : r.status}</strong>`;
  const goalText = (o, ind) => o.text || `${o.strict ? (o.better === "up" ? "più di " : "meno di ") : o.better === "up" ? "almeno " : "al massimo "}${A.withUnit(o.goal, Number.isInteger(o.goal) ? { ...ind, decimals: 0 } : ind)}`;
  const perYear = (v, ind) => `${A.number(v, 2, true)} ${/^(%|p\.p\.)/.test(ind.unit) ? "p.p." : ind.unit}`;
  // Quando ricontrollare un traguardo: deficit e debito due volte l'anno, gli altri a ottobre.
  const reviewOf = o => { const T = window.TARGETS; return A.nextReview(T.checked, o.twice ? T.review : T.review.slice(-1)); };
  const reviewText = o => { const d = reviewOf(o), when = new Date(d).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
    return d <= new Date().toISOString().slice(0, 10) ? `<span class="bad">Da ricontrollare: era previsto per ${when}</span>` : `Prossima verifica: ${when}`; };
  const cited = o => `${esc(o.body)}, ${ext(o.url, o.doc)}`;
  const targetLine = (ind, g) => goals.filter(o => (g === "IT" && o.id === ind.id) || (g !== "IT" && o.t === ind.id)).map(o => { const r = A.outlook(ind, g, o);
    return r ? `<p class="source"><strong>${o.by ? "Obiettivo" : esc(o.name)}:</strong> ${esc(goalText(o, ind))}${o.by ? ` entro il ${o.by}` : ""}${g === "IT" ? "" : ", come riferimento nazionale o europeo"}. ${outcome(r)}. <a href="${link("obiettivi", { o: o.key })}">Vedi l'obiettivo</a>. Fonte dell'obiettivo: ${cited(o)}.</p>` : ""; }).join("");

  function targets(q) {
    const all = goals.map(o => ({ o, ind: byId[o.id], r: A.outlook(byId[o.id], "IT", o) })).filter(x => x.r);
    const dated = all.filter(x => x.o.by), n = (...s) => dated.filter(x => s.includes(x.r.status)).length;
    const { o, ind, r } = all.find(x => x.o.key === q.get("o")) || all[0], places = o.t && byId[o.t] ? D.regions.filter(g => byId[o.t].series[g]).map(g => [g, A.outlook(byId[o.t], g, o)]) : [];
    const paceText = (r, ind) => r.paces.map(p => `<span class="nowrap">${esc(perYear(p.perYear, ind))} dal ${p.from}</span>`).join("<br>");
    const row = ({ o, ind, r }) => `<tr><td><a href="${link("obiettivi", { o: o.key })}" data-detail>${esc(o.name)}</a></td><td class="num"><span>${esc(A.withUnit(r.value, ind))}<small class="euro">${r.year}</small></span></td>
      <td class="num"><span>${esc(goalText(o, ind))}<small class="euro">${o.by ? `entro il ${o.by}` : "sempre"}</small></span></td><td class="num"><span>${r.needed === undefined ? "–" : esc(perYear(r.needed, ind))}</span></td><td class="num"><span>${o.by && r.needed !== undefined ? paceText(r, ind) : "–"}</span></td><td>${outcome(r)}</td><td class="cites"><span>${ext(o.url, o.body, `Fonte dell'obiettivo ${o.name}: ${o.body}, ${o.doc}`)}<small class="euro">${esc(o.doc)}</small><small class="euro">${reviewText(o)}</small></span></td></tr>`;
    const within = v => ind.unit === "%" ? Math.min(100, Math.max(0, v)) : v; // una quota resta tra 0 e 100
    const say = () => {
      const lack = `${A.number(Math.abs(r.goal - r.value), Math.max(ind.decimals, 1))} ${/^(%|p\.p\.)/.test(ind.unit) ? "p.p." : ind.unit}`;
      if (r.done) {
        if (!o.by) return "Il limite oggi è rispettato.";
        if (o.by > +r.year) return "Il traguardo è già stato raggiunto. Va mantenuto fino alla scadenza.";
        const first = A.points(ind, "IT").find(p => A.outlook({ ...ind, series: { IT: [p] } }, "IT", o).done)[0];
        return +first > o.by ? `Il traguardo è stato raggiunto nel ${first}, ${first - o.by} anni dopo la scadenza.` : "Il traguardo è stato raggiunto in tempo.";
      }
      if (r.status === "Scaduto") return `La scadenza del ${o.by} è passata e mancano ancora ${lack.replace(/\.$/, "")}.`;
      if (!o.by) return `Oggi il limite è superato di ${lack.replace(/\.$/, "")}. Non c'è una data entro cui rientrare.`;
      const each = r.paces.map(p => `Con il ritmo tenuto dal ${p.from} (${perYear(p.perYear, ind)} l'anno) nel ${o.by} si arriverebbe a ${A.withUnit(within(p.at), ind)}${p.arrives ? ": in tempo" : p.year === null ? ": ci si allontana dal traguardo" : p.year > 2100 ? ": non basta" : `: il traguardo slitterebbe al ${p.year}`}.`);
      return `Mancano ${lack} e servono ${perYear(r.needed, ind)} l'anno. ${each.join(" ")}`;
    };
    main.innerHTML = `<h1>Obiettivi: ci arriviamo in tempo?</h1>
      <p class="lead">Su ${dated.length} obiettivi con una scadenza, <strong>${n("Raggiunto")}</strong> ${n("Raggiunto") === 1 ? "è già raggiunto" : "sono già raggiunti"}, <strong>${n("In linea")}</strong> in linea, <strong>${n("Incerto")}</strong> incerti e <strong>${n("In ritardo", "Si allontana", "Scaduto")}</strong> in ritardo.</p>
      ${Object.entries(KIND).map(([k, [t, about]]) => { const l = all.filter(x => x.o.kind === k).sort((x, y) => x.o.name.localeCompare(y.o.name, "it")); return l.length ? `<h2>${t}</h2><p class="meaning">${about}</p><div class="panel scroll"><table class="stack"><thead><tr><th>Obiettivo</th><th class="num">Oggi</th><th class="num">Traguardo</th><th class="num">Serve ogni anno</th><th class="num">Ritmo recente, all'anno</th><th>Esito</th><th>Fonte dell'obiettivo</th></tr></thead><tbody>${l.map(row).join("")}</tbody></table></div>` : ""; }).join("")}
      <p class="source"><strong>Aggiornamento.</strong> I dati e gli esiti si aggiornano da soli ogni lunedì. I traguardi si controllano a mano sui documenti ufficiali: deficit e debito ad aprile e a ottobre, gli altri a ottobre. Ultima verifica: ${day(window.TARGETS.checked)}.</p>
      <details><summary>Come viene calcolato l'esito</summary><div class="panel"><p>La pagina prolunga il ritmo medio degli ultimi 5 e degli ultimi 10 anni fino alla scadenza. <strong>In linea</strong>: entrambi i ritmi bastano. <strong>Incerto</strong>: ne basta uno solo. <strong>In ritardo</strong>: non basta nessuno dei due. <strong>Si allontana</strong>: il valore si muove nella direzione sbagliata.</p><p>È un calcolo semplice, non una previsione: non tiene conto di riforme, crisi o investimenti già decisi. Il 2020, anno della pandemia, è spesso il punto di partenza dei 5 anni e può far sembrare il recupero più rapido.</p></div></details>
      <h2 id="dettaglio" tabindex="-1">Dettaglio: ${esc(o.name)}</h2>${meaning(ind)}<div class="filters">${select("o", "Obiettivo", all.map(x => [x.o.key, x.o.name]), o.key)}</div>
      <div class="cards stats">${card(`Oggi (${r.year})`, esc(A.withUnit(r.value, ind)))}${card(o.by ? `Traguardo ${o.by}` : "Limite", esc(goalText(o, ind)))}${r.needed === undefined ? "" : card("Serve ogni anno", esc(perYear(r.needed, ind)))}${card("Esito", outcome(r))}</div>
      <p>${esc(say())}</p>${o.note ? `<p class="notice">${esc(o.note)}</p>` : ""}${breakNotice(ind, ["IT"], r.paces.at(-1)?.from || r.year, r.year)}
      <div class="panel"><div id="c1"></div></div>
      <p class="source"><strong>Chi l'ha fissato:</strong> ${esc(o.who)}. <strong>Fonte dell'obiettivo:</strong> ${cited(o)}, verificata il ${day(window.TARGETS.checked)}. ${reviewText(o)}.${o.from ? ` Traguardo calcolato da questa pagina a partire dal valore del ${o.from}.` : ""}</p>${source(ind)}
      ${places.length ? `<h2>Le regioni rispetto allo stesso traguardo</h2><p class="meaning">${o.kind === "legge" ? "La legge vale per gli ambiti territoriali: il dato regionale è una media." : "Il traguardo non è fissato per le singole regioni: serve solo come termine di paragone."} ${plural(places.filter(p => p[1].done).length, "territorio lo ha già raggiunto", "territori lo hanno già raggiunto")}, su ${places.length}.${places.some(p => !p[1].done && p[1].paces.length === 1) && r.paces.length > 1 ? " Per alcuni territori ci sono dati solo per il ritmo a 5 anni: l'esito è meno sicuro di quello nazionale." : ""}</p>
        <div class="panel"><div id="c2"></div></div><div class="panel scroll"><table class="stack"><thead><tr><th>Territorio</th><th class="num">Oggi</th><th class="num">Ritmo recente, all'anno</th><th>Esito</th></tr></thead><tbody>${[...places].sort((x, y) => (y[1].value - x[1].value) * (o.better === "up" ? 1 : -1)).map(([g, s]) => `<tr><td><a href="${link("confronto", { t: g, i: o.t })}">${esc(nome(g))}</a></td><td class="num"><span>${esc(A.withUnit(s.value, byId[o.t]))}</span></td><td class="num"><span>${s.done ? "–" : paceText(s, byId[o.t])}</span></td><td>${outcome(s)}</td></tr>`).join("")}</tbody></table></div>${o.t === o.id ? "" : source(byId[o.t])}` : ""}`;
    const pts = A.points(ind, "IT").filter(p => p[0] >= String(r.year - 20)), end = o.by && o.by > r.year ? o.by : +r.year, begin = +pts[0][0], d = `%{y:,.${ind.decimals}f}`;
    const line = (x, y, name, color, dash, width = 2) => ({ x, y, name, mode: "lines", line: { color: css(color), width, dash }, hovertemplate: d });
    const traces = [line(pts.map(p => +p[0]), pts.map(p => p[1]), "Dati ufficiali", "--s1", "solid", 3), line([begin, end], [o.goal, o.goal], o.by ? "Traguardo" : "Limite", "--muted", "dash")];
    if (r.needed !== undefined) { const years = [...Array(end - r.year + 1)].map((_, i) => +r.year + i);
      traces.push(line(years, years.map(y => r.value + r.needed * (y - r.year)), "Percorso necessario", "--s3", "dot"));
      r.paces.forEach((p, i) => traces.push(line(years, years.map(y => within(r.value + p.perYear * (y - r.year))), `Ritmo dal ${p.from}`, i ? "--s5" : "--s2", "dot"))); }
    plot("c1", traces, { title: { ...heading(ind), text: `<b>${wrap(`${o.name}, Italia`)}</b><br>${wrap(`Fonte: ${datasets(ind).map(s => `${s.name}, ${s.dataset}`).join(" e ")}. Proiezioni calcolate da questa pagina`)}` }, height: 440, showlegend: true, margin: { l: 8, r: 24, t: narrow() ? 185 : 100, b: 8 }, xaxis: yearAxis([begin, end]), yaxis: { title: { text: ind.unit } } });
    if (places.length) {
      const T = byId[o.t]; ranking("c2", [...places.map(([g, s]) => [g, s.value]), ["IT", A.last(T, "IT")[1]]], T.unit, T.decimals, heading(T, `${T.name}, ${A.last(T, "IT")[0]}. La linea indica il traguardo`));
      Plotly.relayout("c2", { shapes: [{ type: "line", x0: o.goal, x1: o.goal, yref: "paper", y0: 0, y1: 1, line: { color: css("--ink"), width: 2, dash: "dash" } }] });
    }
    main.querySelectorAll("a[data-detail]").forEach(e => e.onclick = () => { if (e.hash === location.hash) showDetail(); });
  }

  function forecasts(q) {
    const list = FUTURE.filter(f => byId[f[0]] && byId[f[1]]), [id, past] = list.find(f => f[0] === q.get("i")) || list[0], F = byId[id], N = byId[`${id}_senza`], P = byId[past];
    const countries = D.countries.filter(c => F.series[c] && P.series[c]), g = countries.includes(q.get("p")) ? q.get("p") : "IT";
    const last = A.last(P, g), first = A.points(F, g)[0][0], years = ["2035", "2050", "2070", "2100"], start = last[0] < first ? last[0] : first, now = last[0] < first ? last[1] : A.valueAt(F, g, first);
    const target = A.valueAt(F, g, "2050"), d = A.change(now, target, F);
    main.innerHTML = `<h1>Come potrebbe cambiare la popolazione</h1><p class="lead">${esc(nome(g))}, «${esc(F.name)}»: da ${esc(A.withUnit(now, F))} nel ${start} a ${esc(A.withUnit(target, F))} nel 2050 (${esc(A.changeText(d, F))}), se le tendenze attuali proseguono.</p>
      <div class="filters">${select("i", "Indicatore", list.map(f => [f[0], byId[f[0]].name]), id)}${select("p", "Paese", countries.map(c => [c, nome(c)]), g)}</div>
      ${meaning(F)}${reading(F)}<p class="notice"><strong>Sono scenari, non certezze.</strong> Più ci si allontana, più cresce l'incertezza. Lo scenario senza migrazioni è un'ipotesi teorica: serve a mostrare quanto pesano arrivi e partenze.</p>
      <div class="panel"><div id="c1"></div></div>
      <div class="panel scroll"><table class="stack"><thead><tr><th>Anno</th><th class="num">Scenario base</th><th class="num">Differenza dal ${start}</th>${N ? `<th class="num">Senza migrazioni</th><th class="num">Differenza dal ${start}</th>` : ""}</tr></thead><tbody>${years.map(y => { const v = A.valueAt(F, g, y), w = N && A.valueAt(N, g, y); return `<tr><td>${y}</td><td class="num">${esc(A.withUnit(v, F))}</td><td class="num">${esc(A.difference(now, v, F))}</td>${N ? `<td class="num">${esc(A.withUnit(w, F))}</td><td class="num">${esc(A.difference(now, w, F))}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>
      <h2>Paesi a confronto</h2><div class="panel scroll"><table class="stack"><thead><tr><th>Paese</th><th class="num">Ultimo dato</th><th class="num">2050</th><th class="num">Differenza</th></tr></thead><tbody>${countries.map(c => { const l = A.last(P, c), v = A.valueAt(F, c, "2050"); return `<tr${c === g ? ' class="italy"' : ""}><td>${esc(nome(c))}</td><td class="num"><span>${esc(A.withUnit(l[1], F))} <small class="flat">(${l[0]})</small></span></td><td class="num">${esc(A.withUnit(v, F))}</td><td class="num">${esc(A.difference(l[1], v, F))}</td></tr>`; }).join("")}</tbody></table></div>
      ${source(F)}<p class="source"><strong>Fonte dei dati storici:</strong> ${fullSource(P)}.</p>`;
    const line = (pts, name, color, dash) => ({ x: pts.map(p => +p[0]), y: pts.map(p => p[1]), name, mode: "lines", line: { color: css(color), width: dash ? 2 : 3, dash }, hovertemplate: `%{y:,.${F.decimals}f}` });
    const after = i => [last, ...A.points(i, g).filter(p => p[0] > last[0])], traces = [line(A.points(P, g).filter(p => p[0] >= "1980"), "Dati storici", "--s1"), line(after(F), "Scenario base", "--s1", "dot")];
    if (N) traces.push(line(after(N), "Senza migrazioni", "--s2", "dot"));
    plot("c1", traces, { title: { ...heading(F), text: `<b>${wrap(`${F.name}, ${nome(g)}`)}</b><br>${wrap(`Fonte: Eurostat, ${P.source.dataset} e ${F.source.dataset}`)}` }, height: 440, showlegend: true, margin: { l: 8, r: 20, t: narrow() ? 130 : 96, b: 8 }, xaxis: { tickformat: "d", dtick: narrow() ? 40 : 10, tick0: 2000, range: [1979, 2101] }, yaxis: { title: { text: F.unit } } });
  }

  function monthly(q) {
    const items = scope("mensile"), ind = items.find(i => i.id === q.get("i")) || items[0], all = A.points(ind, "IT");
    const n = ["5", "10", "20", "0"].includes(q.get("n")) ? q.get("n") : "10", pts = n === "0" ? all : all.slice(-n * 12);
    const [p, v] = all.at(-1), old = A.valueAt(ind, "IT", `${p.slice(0, 4) - 1}${p.slice(4)}`);
    main.innerHTML = `<h1>Mese per mese</h1><p class="lead">Le serie più aggiornate, confrontate con lo stesso mese dell'anno prima.</p>
      <div class="filters">${indicatorSelect(items, ind.id)}${select("n", "Periodo", [["5", "Ultimi 5 anni"], ["10", "Ultimi 10 anni"], ["20", "Ultimi 20 anni"], ["0", "Tutta la serie"]], n)}</div>
      <h2>${esc(ind.name)}</h2>${meaning(ind)}<div class="cards stats">${card(month(p), esc(A.withUnit(v, ind)))}${card("Un anno prima", esc(A.withUnit(old, ind)))}${card("Differenza in 12 mesi", esc(A.difference(old, v, ind)))}${card("Andamento", trend(old, v, ind))}${card("Situazione", badge(old, v, ind))}</div>
      ${reading(ind)}<div class="panel"><div id="c1"></div></div>${criterion(ind)}${source(ind)}${table(ind, ["IT"], pts[0][0])}`;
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
        <tr><td class="flat">Variazione minima</td><td>Il valore è cambiato, ma troppo poco rispetto a quanto oscilla di solito. La soglia si sceglie qui sotto.</td></tr>
        <tr><td class="flat">Non valutato</td><td>Una crescita o una diminuzione non è di per sé positiva o negativa. Resta visibile l'andamento.</td></tr>
        <tr><td class="flat">n.d.</td><td>Manca il dato di uno dei due periodi.</td></tr></tbody></table></div>
      <h2>Che cosa il giudizio non dice</h2>
      <p class="text">Confronta solo due periodi, qualunque sia la causa. Non dice se il livello è buono: un tasso alto che scende poco «migliora», ma resta alto. Nelle province piccole e negli anni eccezionali, come il 2020, conviene guardare l'andamento su più anni.</p>
      <h2>Quando una variazione conta</h2>
      <p class="text">Per ogni indicatore e territorio la pagina calcola la variazione annua tipica (la mediana di tutte quelle passate). Sotto una quota di quel valore non dà giudizi. Servono almeno cinque variazioni annue: con meno dati ogni differenza viene giudicata. È una regola pratica, non un test statistico.</p>
      <div class="filters"><label>Soglia<select id="share">${options([["0", "Nessuna: giudica ogni differenza"], ["0.25", "Un quarto della variazione tipica"], ["0.5", "Metà della variazione tipica (standard)"], ["1", "Tutta la variazione tipica"]], String(share))}</select></label></div>
      <h2>Modifica i criteri</h2>
      <p class="text">Le modifiche valgono subito in tutte le sezioni e restano in questo browser: chi apre la pagina o un tuo link vede i criteri standard.</p>
      <p><button type="button" id="reset"${changed ? "" : " disabled"}>Ripristina tutti i criteri standard${changed ? ` (${changed} modificati)` : ""}</button></p>
      ${groups.filter(x => x[1].length).map(([t, list]) => `<h3>${t}</h3>${sections(list).map(([theme, l]) => `<div class="panel scroll"><table class="stack rules"><thead><tr><th>${esc(theme)}</th><th>Criterio</th><th>Significato</th></tr></thead><tbody>${l.map(row).join("")}</tbody></table></div>`).join("")}`).join("")}`;
    main.querySelectorAll("[data-rule]").forEach(e => e.onchange = () => {
      const id = e.dataset.rule, usual = standard[id].good;
      // Un nuovo obiettivo parte dall'ultimo valore dell'Italia, da correggere a mano.
      rules[id] = e.value !== "target" ? e.value : typeof usual === "number" ? usual : +A.last(byId[id], "IT")[1].toFixed(byId[id].decimals);
      saveRules();
    });
    main.querySelectorAll("[data-goal]").forEach(e => e.onchange = () => { if (e.value !== "") rules[e.dataset.goal] = +e.value; saveRules(); });
    main.querySelectorAll("[data-reset]").forEach(e => e.onclick = () => { delete rules[e.dataset.reset]; saveRules(); });
    document.getElementById("share").onchange = e => { share = +e.target.value; write("openstats.soglia", share); render(false); document.getElementById("share").focus(); };
    document.getElementById("reset").onclick = () => { rules = {}; saveRules(); };
  }

  const detail = i => i.manual ? "Italia, annuale" : ["europa", "importi", "eta"].includes(i.scope) ? "Paesi, annuale" : i.scope === "mensile" ? "Italia, mensile" : Object.keys(i.series).some(isProvince) ? "Regioni e province, annuale" : "Regioni, annuale";
  function data() {
    main.innerHTML = `<h1>Dati e fonti</h1><p class="lead">Scarica tutti i dati della pagina, oppure controlla da dove arriva ogni indicatore e quando è stato aggiornato.</p>
      <p><button id="csv" type="button">Scarica tutto in CSV</button></p><p class="source">Il file si apre con Excel. Nella colonna Nota: b = cambio di metodo, p = provvisorio, e = stima, d = definizione diversa.</p>
      <div class="panel scroll"><table><thead><tr><th>Indicatore</th><th>Fonte e dataset</th><th>Dettaglio</th><th>Aggiornato</th></tr></thead>${sections(D.indicators).map(([t, l]) => `<tbody><tr class="group"><th colspan="4" scope="rowgroup">${esc(t)} (${l.length})</th></tr>${l.map(i =>
        `<tr><td>${esc(i.name)}${guide(i)[0] ? `<small class="euro">${esc(guide(i)[0])}</small>` : ""}</td><td>${fullSource(i)}</td><td>${detail(i)}</td><td>${day(i.fetched)}${i.error ? `<br><span class="bad">Ultimo tentativo non riuscito: ${esc(i.error)}</span>` : ""}</td></tr>`).join("")}</tbody>`).join("")}</table></div>
      <h2 id="fonti-obiettivi">Fonti degli obiettivi</h2><p class="meaning">I traguardi non arrivano dalle banche dati: sono letti in questi documenti, controllati il ${day((window.TARGETS || {}).checked)}.</p>
      <div class="panel scroll"><table><thead><tr><th>Obiettivo</th><th>Traguardo</th><th>Documento ufficiale</th></tr></thead><tbody>${[...goals].sort((x, y) => x.name.localeCompare(y.name, "it")).map(o => `<tr><td><a href="${link("obiettivi", { o: o.key })}">${esc(o.name)}</a></td><td>${esc(goalText(o, byId[o.id]))}${o.by ? ` entro il ${o.by}` : ""}</td><td>${cited(o)}<small class="euro">${esc(o.who)}. ${reviewText(o)}</small></td></tr>`).join("")}</tbody></table></div>`;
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
  const needs = { relazioni: "territori", previsioni: "previsioni", migrazioni: "eta", spesa: "importi", rapporti: "importi", panoramica: "europa", confronto: "europa", europa: "europa", territori: "territori", mensili: "mensile" };
  function prices() {
    const box = document.getElementById("prices"); if (!PRICES) return;
    box.innerHTML = `<label>Euro <select id="price-mode">${options([["0", "correnti (dell'epoca)"], ...BASES.map(y => [y, `a prezzi del ${y}`])], constant ? BASE : "0")}</select></label>`;
    document.getElementById("price-mode").onchange = e => { constant = e.target.value !== "0"; BASE = constant ? e.target.value : LATEST; write("openstats.reali", constant && BASE); applyPrices(); render(false); document.getElementById("price-mode").focus(); };
  }
  function render(moved) {
    const { page, q } = route(), [, name, view] = PAGES.find(p => p[0] === page);
    const focused = document.activeElement?.dataset || {};
    const again = ["key", "geo", "index", "follow", "all", "ord", "full", "rule", "goal", "more"].filter(k => k in focused).map(k => `[data-${k}="${focused[k]}"]`)[0];
    document.title = `${name} | Italia in numeri`;
    const current = ANALYSIS.includes(page) ? "analisi" : page;
    const tabs = PAGES.filter(p => !ANALYSIS.includes(p[0])).flatMap(p => p[0] === "criteri" ? [["analisi", "Analisi"], p] : [p]);
    document.getElementById("nav").innerHTML = tabs.map(([id, t]) => `<a href="#${id === "analisi" ? ANALYSIS[0] : id}${q.has("t") && ["panoramica", "confronto"].includes(id) && ["panoramica", "confronto"].includes(page) ? `?t=${place(q)}` : ""}"${id === current ? ' aria-current="page"' : ""}>${t}</a>`).join("");
    if (needs[page] && !scope(needs[page]).length) {
      main.innerHTML = `<h1>${name}</h1><p class="lead">Questi dati non sono ancora stati scaricati. Compariranno dopo il prossimo aggiornamento.</p>`;
    } else view(q);
    if (ANALYSIS.includes(page)) main.insertAdjacentHTML("afterbegin", `<nav class="subnav" aria-label="Analisi">${PAGES.filter(p => ANALYSIS.includes(p[0])).map(([id, t]) => `<a href="#${id}"${id === page ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`);
    prices();
    main.querySelectorAll("select[data-key]").forEach(e => e.onchange = () => {
      if (e.dataset.key !== "aggiungi") return set({ [e.dataset.key]: e.value });
      const now = (q.get("s") || "ITC45,ITE43,ITF33").split(",").filter(g => known(g));
      set({ s: [...new Set([...now, e.value])].join(",") });
    });
    document.querySelector("nav a[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
    // Sul telefono ogni riga diventa una scheda: serve il nome della colonna accanto al valore.
    main.querySelectorAll("table.stack").forEach(t => {
      const names = [...t.querySelectorAll("th")].map(th => th.dataset.name || th.textContent);
      t.querySelectorAll("tbody tr:not(.group)").forEach(tr => [...tr.cells].forEach((td, i) => { td.dataset.label = names[i]; }));
    });
    // Un link a un indicatore preciso porta subito al suo dettaglio.
    if (moved && ((page === "confronto" && q.has("i")) || (page === "obiettivi" && q.has("o"))) && document.getElementById("dettaglio")) showDetail();
    else if (moved) { scrollTo(0, 0); main.focus({ preventScroll: true }); } else if (again) main.querySelector(again)?.focus({ preventScroll: true });
  }
  Plotly.register({ moduleType: "locale", name: "it", dictionary: { "Download plot as a PNG": "Scarica come immagine", "Download plot as a png": "Scarica come immagine" },
    format: { shortMonths: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"], date: "%d/%m/%Y", decimal: ",", thousands: "." } });
  document.getElementById("footer").innerHTML = `Dati ufficiali di ISTAT, Banca d'Italia ed Eurostat${D.generated ? `, aggiornati il ${day(D.generated)}` : ""}. <a href="https://github.com/tittalogna-96/openstats-pipeline">Codice e metodo su GitHub</a>`;
  addEventListener("hashchange", () => render(true));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render(false));
  render(/^#(confronto\?(.*&)?i|obiettivi\?(.*&)?o)=/.test(location.hash));
})();
