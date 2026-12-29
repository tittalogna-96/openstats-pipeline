// Testo del promemoria per verificare i traguardi di site/targets.js.
// Uso: node scripts/reminder.js 2027-04-20 utente/repo
"use strict";
function reminder(targets, date, repo, indicators = []) {
  const known = Object.fromEntries(indicators.map(i => [i.id, i])), unit = o => { const u = known[o.id]?.unit || ""; return u.startsWith("%") ? u : ` ${u}`.trimEnd(); };
  const april = date.slice(5) < targets.review.at(-1);
  const list = targets.list.filter(o => !april || o.twice);
  const goal = o => o.text || (o.goal !== undefined ? `${o.strict ? "meno di" : o.better === "up" ? "almeno" : "al massimo"} ${String(o.goal).replace(".", ",")}${unit(o)}` : o.times ? `${o.times * 100}% del valore del ${o.from}` : `${String(o.minus).replace(".", ",")} milioni in meno del ${o.from}`);
  const month = new Date(date).toLocaleDateString("it-IT", { month: "long", year: "numeric", timeZone: "UTC" });
  return { title: `Verifica i traguardi: ${month}`, body: [
    april ? "Ad aprile esce il Documento di finanza pubblica: controlla se il governo ha cambiato gli obiettivi su deficit e debito." : "A ottobre esce il Documento programmatico di finanza pubblica. È anche il momento per ricontrollare tutti gli altri traguardi.",
    "", `Ultima verifica: ${targets.checked}.`, "", "### Traguardi da controllare", "",
    ...list.map(o => `- [ ] **${o.name || known[o.id]?.name || o.id}**: ${goal(o)}${o.by ? ` entro il ${o.by}` : ""}. Fonte: [${o.body}, ${o.doc}](${o.url})`),
    "", "### Cosa fare", "",
    "1. Apri ogni link. Se c'è un documento più recente, usa quello.",
    `2. Se qualcosa è cambiato, [modifica site/targets.js](https://github.com/${repo}/edit/main/site/targets.js): \`goal\` è il traguardo, \`by\` la scadenza, \`doc\` e \`url\` il documento.`,
    "3. Anche se non è cambiato niente, aggiorna `checked` con la data di oggi.",
    "4. Salva: il sito si aggiorna da solo in pochi minuti. Poi chiudi questo avviso.",
  ].join("\n") };
}
module.exports = reminder;
if (require.main === module) {
  global.window = {};
  require("../site/targets.js");
  try { require("../site/data.js"); } catch { /* senza dati restano i codici */ }
  const { title, body } = reminder(window.TARGETS, process.argv[2] || new Date().toISOString().slice(0, 10), process.argv[3] || "", window.OPENSTATS?.indicators);
  console.log(`${title}\n${body}`);
}
