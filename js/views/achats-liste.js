// Achats saisis : toutes les lignes de l'année affichée, filtres (dates, fournisseur, catégorie, type, texte), suppression.
import { h, icon, toast, confirmer, eur, fmt } from "../ui.js";
import { short } from "../dates.js";
import { CATEGORIES, TYPES, categorie, lignesPlates } from "../achats/egalim.js";
import { pastillesLabels } from "./achats-commun.js";
import { vide } from "./commun.js";

const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });
const PAGE = 300;
const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export async function render(page, { year, store, setSubtitle }) {
  setSubtitle(`Toutes les lignes de factures de ${year}`);
  let factures = await store.chargerAchats(year);
  let lignes = lignesPlates(factures);
  if (!lignes.length) {
    page.append(vide(`Aucun achat saisi en ${year}`, "Les lignes apparaissent ici dès qu'une facture est envoyée.", "facture",
      h("a", { class: "btn primary", href: "#/achats-saisie", style: { marginTop: "12px" } }, "Saisir une facture")));
    return null;
  }
  const sel = new Set(); // clés « id#i » sélectionnées
  const cle = (x) => `${x.id}#${x.i}`;
  let limite = PAGE;

  // ---------- Filtres ----------
  const du = h("input", { class: "input", type: "date", value: `${year}-01-01`, min: `${year}-01-01`, max: `${year}-12-31` });
  const au = h("input", { class: "input", type: "date", value: `${year}-12-31`, min: `${year}-01-01`, max: `${year}-12-31` });
  const fourn = h("select", { class: "input ach-select" });
  const cat = h("select", { class: "input ach-select" }, h("option", { value: "" }, "Toutes"),
    ...CATEGORIES.map((c) => h("option", { value: c.k }, c.l)), h("option", { value: "__hist" }, "Lignes reprises de l'ancien fichier"));
  const typ = h("select", { class: "input ach-select" }, h("option", { value: "" }, "Tous"), ...TYPES.map((t) => h("option", { value: t }, t)));
  const texte = h("input", { class: "input", type: "search", placeholder: "Désignation, fournisseur…" });
  const remplirFourn = () => {
    const v = fourn.value;
    const noms = [...new Set(lignes.map((x) => x.fournisseur))].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
    fourn.replaceChildren(h("option", { value: "" }, "Tous"), ...noms.map((n) => h("option", { value: n }, n)));
    fourn.value = noms.includes(v) ? v : "";
  };
  remplirFourn();
  const raz = h("button", { class: "btn", onclick: () => {
    du.value = `${year}-01-01`; au.value = `${year}-12-31`; fourn.value = cat.value = typ.value = texte.value = "";
    sel.clear(); limite = PAGE; dessiner();
  } }, "Effacer les filtres");
  for (const el of [du, au, fourn, cat, typ]) el.addEventListener("change", () => { limite = PAGE; dessiner(); });
  texte.addEventListener("input", () => { limite = PAGE; dessiner(); });

  const filtrees = () => {
    const q = sansAccent(texte.value.trim());
    return lignes.filter((x) => x.date >= (du.value || "0") && x.date <= (au.value || "9")
      && (!fourn.value || x.fournisseur === fourn.value)
      && (!cat.value || (cat.value === "__hist" ? x.hist : x.c === cat.value))
      && (!typ.value || x.t === typ.value)
      && (!q || sansAccent(`${x.d} ${x.fournisseur} ${x.f}`).includes(q)))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : a.i - b.i));
  };

  // ---------- Tableau ----------
  const resume = h("div", { class: "ach-resume" });
  const corps = h("tbody", {});
  const plus = h("div", { class: "ach-plus" });
  const toutCocher = h("input", { type: "checkbox", title: "Tout sélectionner (lignes filtrées)" });
  const btnSuppr = h("button", { class: "btn danger", onclick: () => supprimer([...sel]) }, ico("trash"), "Supprimer la sélection");

  function ligne(x) {
    const k = cle(x);
    const cb = h("input", { type: "checkbox", checked: sel.has(k) });
    const tr = h("tr", { class: sel.has(k) ? "sel" : "" },
      h("td", { class: "cb" }, cb),
      h("td", { class: "txt" }, short(x.date)),
      h("td", { class: "txt" }, x.fournisseur),
      h("td", { class: "txt" }, x.hist ? h("span", { class: "note" }, x.f)
        : h("span", { class: "ach-cat-pt", style: { "--c": categorie(x.c)?.c || "var(--faint)" } }, h("i"), categorie(x.c)?.l || x.c)),
      h("td", { class: "des" }, x.hist ? h("span", { class: "note" }, "—") : x.d),
      h("td", { class: "txt" }, h("span", { class: "ach-lbs" }, ...pastillesLabels(x.l))),
      h("td", { class: "txt", style: { color: x.t === "conventionnel" ? "var(--faint)" : "var(--success)", fontSize: "12.5px", fontWeight: 600 } }, x.t),
      h("td", { style: { fontWeight: 600, color: x.ht < 0 ? "var(--danger)" : "" } }, eur(x.ht)),
      h("td", { class: "txt" }, x.hist ? h("span", { class: "ach-tag hist", title: "Reprise de l'ancien classeur : compte dans le bilan, pas dans l'export Ma cantine" }, "Historique")
        : x.exporte ? h("span", { class: "ach-tag exp", title: "Déjà dans un export Ma cantine" }, `Exportée le ${short(x.exporte)}`) : ""),
      h("td", {}, h("button", { class: "btn sm danger ach-suppr-ligne", title: "Supprimer cette ligne", onclick: () => supprimer([k]) }, ico("trash"))));
    cb.addEventListener("change", () => {
      cb.checked ? sel.add(k) : sel.delete(k);
      tr.classList.toggle("sel", cb.checked);
      majResume(filtrees());
    });
    return tr;
  }

  function majResume(f) {
    const total = f.reduce((a, x) => a + x.ht, 0);
    const nSel = f.filter((x) => sel.has(cle(x))).length;
    for (const k of [...sel]) if (!f.some((x) => cle(x) === k)) sel.delete(k); // sélection limitée aux lignes visibles
    toutCocher.checked = !!f.length && nSel === f.length;
    toutCocher.indeterminate = nSel > 0 && nSel < f.length;
    btnSuppr.disabled = !nSel;
    btnSuppr.replaceChildren(ico("trash"), nSel ? `Supprimer la sélection (${nSel})` : "Supprimer la sélection");
    resume.replaceChildren(
      h("span", {}, h("b", {}, fmt(f.length)), ` ligne${f.length > 1 ? "s" : ""}`),
      h("span", {}, "Total HT ", h("b", {}, eur(total))),
      h("span", { class: "spacer" }), btnSuppr);
  }

  function dessiner() {
    const f = filtrees();
    majResume(f);
    corps.replaceChildren(...f.slice(0, limite).map(ligne));
    plus.replaceChildren(f.length > limite
      ? h("button", { class: "btn", onclick: () => { limite += PAGE; dessiner(); } }, `Afficher ${fmt(Math.min(PAGE, f.length - limite))} lignes de plus (${fmt(f.length - limite)} restantes)`)
      : "");
    if (!f.length) corps.replaceChildren(h("tr", {}, h("td", { colspan: "10", class: "txt note", style: { padding: "20px 16px" } }, "Aucune ligne ne correspond aux filtres.")));
  }
  toutCocher.addEventListener("change", () => {
    const f = filtrees();
    for (const x of f) toutCocher.checked ? sel.add(cle(x)) : sel.delete(cle(x));
    dessiner();
  });

  async function supprimer(cles) {
    if (!cles.length) return;
    const n = cles.length;
    const choisies = lignes.filter((x) => cles.includes(cle(x)));
    const total = choisies.reduce((a, x) => a + x.ht, 0);
    if (!(await confirmer(n > 1 ? `Supprimer ${n} lignes ?` : "Supprimer cette ligne ?",
      `${n > 1 ? `${n} lignes, ` : ""}${eur(total)} HT. Elles seront retirées de la base et du bilan. Cette action ne peut pas être annulée (sauf restauration d'une sauvegarde).`,
      { ok: "Supprimer", danger: true }))) return;
    const parFacture = new Map();
    for (const x of choisies) {
      const fac = factures.find((f) => f.id === x.id);
      if (!parFacture.has(fac)) parFacture.set(fac, new Set());
      parFacture.get(fac).add(x.i);
    }
    try {
      await store.supprimerLignesAchats(parFacture);
      toast(n > 1 ? `${n} lignes supprimées` : "Ligne supprimée");
      factures = await store.chargerAchats(year, { force: true });
      lignes = lignesPlates(factures);
      sel.clear();
      remplirFourn();
      dessiner();
    } catch (e) {
      console.error(e);
      toast(e?.code === "permission-denied" ? "Refusé par Firebase : recollez les règles." : "Suppression impossible", "error");
    }
  }

  const champ = (lab, el, cls = "") => h("label", { class: `field ${cls}` }, h("span", { class: "ach-lab" }, lab), el);
  page.append(
    h("div", { class: "card" },
      h("div", { class: "ach-filtres" }, champ("Du", du), champ("Au", au), champ("Fournisseur", fourn), champ("Catégorie", cat),
        champ("Type EGalim", typ), champ("Rechercher", texte, "ach-cherche"), raz),
      resume,
      h("div", { class: "table-wrap" }, h("table", { class: "grid-table ach-liste" },
        h("thead", {}, h("tr", {}, h("th", { class: "cb" }, toutCocher), h("th", { class: "txt" }, "Date"), h("th", { class: "txt" }, "Fournisseur"),
          h("th", { class: "txt" }, "Catégorie"), h("th", { class: "txt" }, "Désignation"), h("th", { class: "txt" }, "Labels"),
          h("th", { class: "txt" }, "Type EGalim"), h("th", {}, "Coût HT"), h("th", { class: "txt" }, "État"), h("th", {}, ""))),
        corps)),
      plus));
  dessiner();
  return null;
}
