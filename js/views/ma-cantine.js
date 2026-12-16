// Ma cantine : export des achats d'une période au format d'import des achats de Ma cantine (par identifiant de cantine).
// Nouveau format par défaut (categories_egalim, origine, est_circuit_court, est_local…) ; ancien format de la macro
// (caracteristiques) au choix, accepté jusqu'à la fin de la campagne de télédéclaration 2027. Avoirs déduits (preparerMaCantine).
// Fenêtre « Enregistrer sous » (Chrome / Edge), sinon téléchargement. Les factures exportées sont marquées (date d'export).
import { h, icon, toast, confirmer, eur, fmt, pref } from "../ui.js";
import { iso, today, short, long } from "../dates.js";
import { FORMATS_MA_CANTINE, lignesPlates, lignesMaCantine, preparerMaCantine } from "../achats/egalim.js";
import { chargerConfig } from "./achats-commun.js";

const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });
const APERCU = 60;

async function chargerXLSX() {
  if (!window.XLSX) await new Promise((ok, ko) => document.head.append(h("script", { src: "js/vendor/xlsx.full.min.js", onload: ok, onerror: ko })));
  return window.XLSX;
}
/** Numéro de série Excel d'une date « AAAA-MM-JJ » (sans décalage de fuseau horaire). */
const serieExcel = (s) => { const [y, m, d] = s.split("-").map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };

/** Classeur « MA CANTINE » (colonnes du format choisi ; dates et largeurs comme la feuille du programme de saisie). */
export async function classeurMaCantine(rows, format = "nouveau") {
  const X = await chargerXLSX();
  const ws = X.utils.aoa_to_sheet([FORMATS_MA_CANTINE[format], ...rows]);
  rows.forEach((r, i) => {
    const d = ws[X.utils.encode_cell({ r: i + 1, c: 3 })];
    Object.assign(d, { t: "n", v: serieExcel(r[3]), z: "yyyy\\-mm\\-dd;@" });
    const p = ws[X.utils.encode_cell({ r: i + 1, c: 4 })];
    if (p) p.z = "0.00";
  });
  ws["!cols"] = (format === "ancien" ? [12, 29.4, 25, 15, 17.7, 35, 75.9, 24.4]
    : [12, 34, 25, 12, 11, 22, 36, 10, 17, 10, 17, 19]).map((wch) => ({ wch }));
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, "MA CANTINE");
  return new Blob([X.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/** « Enregistrer sous » si le navigateur le permet, sinon téléchargement. Renvoie false si l'utilisateur annule. */
export async function enregistrerSous(blob, nom) {
  if (window.showSaveFilePicker) {
    let poignee;
    try {
      poignee = await window.showSaveFilePicker({ suggestedName: nom,
        types: [{ description: "Fichier Excel", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] } }] });
    } catch (e) {
      if (e?.name === "AbortError") return false;
      poignee = null; // refusé (iframe, droits…) : téléchargement classique
    }
    if (poignee) {
      const w = await poignee.createWritable();
      await w.write(blob); await w.close();
      return true;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: nom });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export async function render(page, { store, setSubtitle }) {
  setSubtitle("Export des achats au format du site Ma cantine");
  const cfg = await chargerConfig(store);
  const maintenant = new Date();
  const debutMois = (y, m) => iso(new Date(y, m, 1));
  const finMois = (y, m) => iso(new Date(y, m + 1, 0));
  const y = maintenant.getFullYear(), m = maintenant.getMonth();

  const du = h("input", { class: "input", type: "date", value: debutMois(y, m - 1) });
  const au = h("input", { class: "input", type: "date", value: finMois(y, m - 1) });
  const sansExportees = h("input", { type: "checkbox", class: "switch", id: "mc-sans-exp" });
  const raccourci = (lib, a, b) => h("button", { class: "chip", onclick: () => { du.value = a; au.value = b; charger(); } }, lib);
  const tri = Math.floor(m / 3);
  // Format du fichier : nouveau par défaut (l'ancien n'est plus accepté après la campagne 2027, close fin mars 2027).
  const ancienPossible = new Date() < new Date(2027, 3, 1);
  let format = ancienPossible && pref.get("maCantine.format", "nouveau") === "ancien" ? "ancien" : "nouveau";
  const chipsFormat = h("div", { class: "chips" });
  const dessinerFormat = () => chipsFormat.replaceChildren(
    h("button", { class: `chip ${format === "nouveau" ? "active" : ""}`, onclick: () => choisirFormat("nouveau") }, "Nouveau format"),
    ancienPossible || format === "ancien"
      ? h("button", { class: `chip ${format === "ancien" ? "active" : ""}`, onclick: () => choisirFormat("ancien") }, "Ancien format (jusqu'à fin mars 2027)") : null);
  const choisirFormat = (f) => { format = f; pref.set("maCantine.format", f); dessinerFormat(); dessiner(); };
  dessinerFormat();

  const resume = h("div", { class: "mc-periode" });
  const apercu = h("div", {});
  const btnExport = h("button", { class: "btn primary lg", onclick: exporter }, ico("excel"), "Exporter en Excel");
  let lignes = [], factures = [], num = 0;

  const choisies = () => lignes.filter((x) => !x.hist && !(sansExportees.checked && x.exporte));

  async function charger() {
    const n = ++num;
    if (!du.value || !au.value || du.value > au.value) {
      resume.replaceChildren(h("div", { class: "mc-alerte" }, ico("alert"), h("span", {}, "Choisissez une date de début antérieure à la date de fin.")));
      btnExport.disabled = true; apercu.replaceChildren(); return;
    }
    resume.replaceChildren(h("div", { class: "spinner" }));
    try {
      factures = await store.chargerAchatsPeriode(du.value, au.value);
    } catch (e) {
      console.error(e);
      resume.replaceChildren(h("div", { class: "mc-alerte" }, ico("alert"), h("span", {}, e?.code === "permission-denied"
        ? "Refusé par Firebase : recollez les règles de sécurité (Paramètres)." : "Impossible de lire les achats (connexion internet ?).")));
      return;
    }
    if (n !== num) return;
    lignes = lignesPlates(factures);
    dessiner();
  }

  function dessiner() {
    const ch = choisies();
    const prep = preparerMaCantine(ch);
    const hist = lignes.filter((x) => x.hist).length;
    const dejaExp = lignes.filter((x) => !x.hist && x.exporte);
    const datesExp = [...new Set(dejaExp.map((x) => x.exporte))].sort();
    btnExport.disabled = !ch.length;
    resume.replaceChildren(...[
      h("div", { class: "summary" },
        h("div", {}, h("b", {}, fmt(prep.lignes.length)), h("span", {}, "lignes à exporter")),
        h("div", {}, h("b", {}, eur(prep.lignes.reduce((a, x) => a + x.ht, 0))), h("span", {}, "total HT")),
        h("div", {}, h("b", {}, fmt(new Set(ch.map((x) => x.id)).size)), h("span", {}, "factures"))),
      dejaExp.length ? h("div", { class: "mc-alerte" }, ico("alert"), h("span", {},
        `${fmt(dejaExp.length)} ligne${dejaExp.length > 1 ? "s ont" : " a"} déjà été exportée${dejaExp.length > 1 ? "s" : ""} (le ${datesExp.map(short).join(", le ")}). `,
        sansExportees.checked ? "Elles sont exclues de cet export." : "Attention à ne pas les déclarer deux fois : cochez « Exclure les lignes déjà exportées » si besoin.")) : null,
      prep.avoirsDeduits ? h("div", { class: "mc-info" }, ico("alert"), h("span", {},
        `${fmt(prep.avoirsDeduits)} avoir${prep.avoirsDeduits > 1 ? "s" : ""} déduit${prep.avoirsDeduits > 1 ? "s" : ""} des achats de même catégorie et mêmes labels `,
        "(Ma cantine refuse les montants négatifs) : lignes marquées « avoir déduit ».")) : null,
      prep.avoirsRestants.length ? h("div", { class: "mc-alerte" }, ico("alert"), h("span", {},
        `${prep.avoirsRestants.length > 1 ? `${prep.avoirsRestants.length} avoirs n'ont` : "1 avoir n'a"} pas pu être déduit${prep.avoirsRestants.length > 1 ? "s" : ""} `,
        "(aucun achat de même catégorie et mêmes labels sur la période) et reste", prep.avoirsRestants.length > 1 ? "nt" : "", " hors du fichier : ",
        prep.avoirsRestants.map((a) => `${a.ligne.fournisseur} du ${short(a.ligne.date)}, ${a.ligne.d || "sans désignation"} (− ${eur(a.reste)})`).join(" ; "),
        ". Ma cantine refuse les montants négatifs : à déduire à la main d'un achat sur le site, ou exportez une période plus large.")) : null,
      prep.nulles ? h("div", { class: "mc-info" }, ico("alert"), h("span", {},
        `${fmt(prep.nulles)} ligne${prep.nulles > 1 ? "s" : ""} à 0 € non exportée${prep.nulles > 1 ? "s" : ""} (refusée${prep.nulles > 1 ? "s" : ""} par Ma cantine).`)) : null,
      hist ? h("div", { class: "mc-info" }, ico("alert"), h("span", {},
        `${fmt(hist)} ligne${hist > 1 ? "s" : ""} reprise${hist > 1 ? "s" : ""} de l'ancien fichier (sans désignation ni labels) ${hist > 1 ? "ne sont" : "n'est"} pas exportée${hist > 1 ? "s" : ""}.`)) : null,
      !lignes.length ? h("p", { class: "note" }, "Aucun achat saisi sur cette période.") : null].filter(Boolean));
    const rows = lignesMaCantine(prep.lignes, cfg.cantineId, format);
    const prixCol = 4;
    apercu.replaceChildren(rows.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "grid-table mc-apercu ach-liste" },
        h("thead", {}, h("tr", {}, FORMATS_MA_CANTINE[format].map((e) => h("th", { class: "txt" }, e)))),
        h("tbody", {}, rows.slice(0, APERCU).map((r) => h("tr", {}, r.map((v, j) => h("td", { class: j === prixCol ? "" : "txt" }, j === prixCol ? v.toFixed(2).replace(".", ",") : String(v))))))))
      : h("p", { class: "note" }, "Rien à exporter pour l'instant."),
      rows.length > APERCU ? h("p", { class: "note" }, `… et ${fmt(rows.length - APERCU)} autres lignes dans le fichier.`) : "");
  }

  async function exporter() {
    const ch = choisies();
    if (!ch.length) return;
    const dejaExp = ch.filter((x) => x.exporte).length;
    if (dejaExp && !(await confirmer("Exporter aussi des lignes déjà exportées ?",
      `${dejaExp} ligne${dejaExp > 1 ? "s ont" : " a"} déjà été envoyée${dejaExp > 1 ? "s" : ""} dans un précédent export Ma cantine.`, { ok: "Exporter quand même" }))) return;
    btnExport.disabled = true;
    try {
      const blob = await classeurMaCantine(lignesMaCantine(preparerMaCantine(ch).lignes, cfg.cantineId, format), format);
      const ok = await enregistrerSous(blob, `MA_CANTINE_${today()}.xlsx`);
      if (!ok) { btnExport.disabled = false; return; }
      const ids = new Set(ch.map((x) => x.id));
      const aMarquer = factures.filter((f) => ids.has(f.id));
      try {
        await store.marquerExportees(aMarquer, today());
        toast(`Fichier enregistré : ${ch.length} lignes. Factures marquées « exportées le ${short(today())} ».`);
      } catch (e) {
        console.error(e);
        toast("Fichier enregistré, mais les factures n'ont pas pu être marquées comme exportées.", "error");
      }
      await charger();
    } catch (e) {
      console.error(e);
      toast("Export impossible", "error");
    }
    btnExport.disabled = false;
  }

  du.addEventListener("change", charger);
  au.addEventListener("change", charger);
  sansExportees.addEventListener("change", dessiner);
  const champ = (lab, el) => h("label", { class: "field" }, h("span", { class: "ach-lab" }, lab), el);
  page.append(h("div", { class: "mc-grid stagger" },
    h("div", { class: "card" },
      h("div", { class: "card-head" }, h("h2", {}, "Période à exporter")),
      h("div", { class: "mc-periode" },
        h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" } }, champ("Du", du), champ("Au", au)),
        h("div", { class: "mc-raccourcis" },
          raccourci("Mois dernier", debutMois(y, m - 1), finMois(y, m - 1)),
          raccourci("Ce mois-ci", debutMois(y, m), today()),
          raccourci("Trimestre dernier", debutMois(y, tri * 3 - 3), finMois(y, tri * 3 - 1)),
          raccourci(`Année ${y}`, `${y}-01-01`, today())),
        h("label", { class: "switch-row", for: "mc-sans-exp" }, sansExportees, h("span", {}, h("b", {}, "Exclure les lignes déjà exportées"))),
        h("div", { class: "mc-format" }, h("span", { class: "ach-lab" }, "Format du fichier"), chipsFormat,
          h("p", { class: "note", style: { margin: 0 } }, "Nouveau format de Ma cantine (catégories EGalim, origine, local séparés), obligatoire pour les achats 2027. ",
            "L'ancien format (celui de la macro) n'est accepté que jusqu'à la fin de la campagne de télédéclaration 2027.")),
        h("div", { class: "divider", style: { margin: "4px 0" } }),
        resume,
        btnExport,
        h("p", { class: "note", style: { margin: 0 } }, `Fichier « MA_CANTINE_${today()}.xlsx », feuille « MA CANTINE », identifiant cantine ${cfg.cantineId}. `,
          "Sur Chrome ou Edge, une fenêtre « Enregistrer sous » s'ouvre pour choisir le dossier."))),
    h("div", { class: "card" },
      h("div", { class: "card-head" }, h("h2", {}, "Aperçu du fichier"), h("span", { class: "hint" })),
      apercu)));
  // titre de l'aperçu = période
  const hint = page.querySelector(".mc-grid .card:last-child .hint");
  const majHint = () => { hint.textContent = du.value && au.value ? `Du ${long(du.value)} au ${long(au.value)}` : ""; };
  du.addEventListener("change", majHint); au.addEventListener("change", majHint);
  for (const b of page.querySelectorAll(".mc-raccourcis .chip")) b.addEventListener("click", majHint);
  majHint();
  await charger();
  return null;
}
