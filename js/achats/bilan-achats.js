// Bilan des achats EGalim de l'année (onglet « Achats EGalim » du Bilan annuel, export Excel, page du rapport PDF).
// Période « à date » : du 1er janvier à la dernière facture saisie. Nombre de repas = repas + goûters de toutes les
// activités (bilan des effectifs du site) sur la même période.
import { h, icon, eur, pct, fmt } from "../ui.js";
import { MOIS } from "../metier.js";
import { bilan, jusqua } from "../calcul.js";
import { long } from "../dates.js";
import { LIGNES_BILAN, OBJECTIF_BIO, OBJECTIF_DURABLE, TYPES, FAMILLES, lignesPlates, bilanAchats, repasParMois } from "./egalim.js";

/** Calcule le bilan des achats d'une année. `factures` = achats de l'année, `data` = effectifs de l'année. */
export function calculerBilanAchats(factures, data) {
  const lignes = lignesPlates(factures);
  if (!lignes.length) return null;
  const arret = lignes.at(-1).date;
  const repasMois = repasParMois(bilan(jusqua(data, arret.slice(5))));
  const moisArret = Number(arret.slice(5, 7)) - 1;
  return { lignes, arret, moisArret, repasMois, ...bilanAchats(lignes, repasMois) };
}

/** Valeur formatée d'un indicateur. */
export function valeur(l, ind) {
  const v = ind[l.k];
  if (l.f === "eur") return eur(v);
  if (l.f === "eur2") return v == null ? "–" : eur(v);
  if (l.f === "n") return fmt(v);
  return pct(v);
}
/** Texte secondaire : TTC, montant correspondant au %, etc. */
export function valeur2(l, ind) {
  if (l.k2) return `${l.f === "eur" ? eur(ind[l.k2]) : ind[l.k2] == null ? "–" : eur(ind[l.k2])} TTC`;
  if (l.f === "pct" && l.m) return `${eur(ind[l.m])}${l.base ? ` sur ${eur(ind[l.base])}` : ""}`;
  if (l.f === "pct") return `${eur(ind.local + ind.bio)}`;
  return "";
}
const objectifAtteint = (l, ind) => (l.objectif && ind[l.k] != null ? ind[l.k] >= l.objectif : null);

/** Tableau mois par mois (écran, Excel, PDF) : colonnes communes. */
export const COLONNES_MOIS = [
  { l: "Achats HT", v: (i) => i.total, f: "eur" },
  { l: "Repas", v: (i) => i.repas, f: "n" },
  { l: "Coût / repas", v: (i) => i.coutRepas, f: "eur2" },
  { l: "Bio", v: (i) => i.pBio, f: "pct" },
  { l: "Durables EGalim", v: (i) => i.pDurable, f: "pct" },
  { l: "Locaux", v: (i) => i.pLocal, f: "pct" },
  { l: "Bio et/ou locaux", v: (i) => i.pBioOuLocal, f: "pct" },
];

// ---------------------------------------------------------------------------
// Écran
const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });

function carteKpi(label, val, pied, couleur, jauge = null) {
  return h("div", { class: "card kpi", style: { "--accent": `var(${couleur})` } },
    h("div", { class: "label" }, label),
    h("div", { class: "value" }, val),
    jauge ? h("div", { class: "jauge" }, h("div", { style: { width: `${Math.min(100, Math.max(0, (jauge.v || 0) * 100))}%` } }),
      h("span", { class: "obj", style: { left: `${jauge.obj * 100}%` }, title: `Objectif ${pct(jauge.obj, 0)}` })) : null,
    pied ? h("div", { class: "foot" }, pied) : null);
}

/** Détail d'un indicateur, mois par mois (ouvert par la loupe). */
function detail(l, res) {
  const lignesMois = res.parMois.map((ind, i) => ({ ind, i })).filter(({ i }) => i <= res.moisArret);
  const cols = l.f === "pct"
    ? [["Mois"], [l.l.length > 40 ? "%" : l.l, (i) => pct(i[l.k])], ["Montant", (i) => (l.m ? eur(i[l.m]) : eur(i.local + i.bio))],
      [l.base ? "Base" : "Achats du mois", (i) => eur(l.base ? i[l.base] : i.total)]]
    : l.k === "coutRepas" ? [["Mois"], ["Coût / repas HT", (i) => (i.coutRepas == null ? "–" : eur(i.coutRepas))], ["TTC", (i) => (i.coutRepasTtc == null ? "–" : eur(i.coutRepasTtc))],
      ["Achats HT", (i) => eur(i.total)], ["Repas", (i) => fmt(i.repas)]]
      : l.k === "total" ? [["Mois"], ["Achats HT", (i) => eur(i.total)], ["TTC", (i) => eur(i.ttc)], ["Lignes", (i) => fmt(i.nb)]]
        : [["Mois"], [l.l.length > 40 ? "Valeur" : l.l, (i) => valeur(l, i)]];
  return h("tr", { class: "ind-detail" }, h("td", { colspan: "5" }, h("div", { class: "table-wrap" }, h("table", {},
    h("thead", {}, h("tr", {}, cols.map(([t]) => h("th", {}, t)))),
    h("tbody", {}, lignesMois.map(({ ind, i }) => h("tr", { class: ind.nb || ind.repas ? "" : "vide" },
      cols.map(([, f], j) => h("td", { class: "c" }, j === 0 ? MOIS[i] : f(ind))))),
      h("tr", { class: "tot" }, cols.map(([, f], j) => h("td", { class: "c" }, j === 0 ? "Total" : f(res.total)))))))));
}

/** Contenu de l'onglet « Achats EGalim ». */
export function sectionAchats(res, year, { acheteur = true } = {}) {
  if (!res) {
    return [h("div", { class: "card empty" }, h("div", { class: "ico", html: icon("facture").innerHTML }),
      h("h3", {}, `Aucun achat saisi en ${year}`),
      h("p", {}, acheteur ? "Le bilan EGalim se calcule à partir des factures saisies (menu Achats)."
        : "Le bilan EGalim s'affichera ici dès que des factures auront été saisies."),
      acheteur ? h("a", { class: "btn primary", href: "#/achats-saisie" }, "Saisir une facture") : null)];
  }
  const t = res.total;
  const kpis = h("div", { class: "bil-ach-grid stagger" },
    carteKpi("Achats alimentaires HT", eur(t.total), `${eur(t.ttc)} TTC · ${fmt(t.nb)} lignes`, "--c-achats"),
    carteKpi("Coût denrées par repas", t.coutRepas == null ? "–" : eur(t.coutRepas), `${t.coutRepasTtc == null ? "–" : eur(t.coutRepasTtc)} TTC · ${fmt(t.repas)} repas et goûters`, "--c-scolaire"),
    carteKpi("Produits bio", pct(t.pBio), h("span", {}, `Objectif ${pct(OBJECTIF_BIO, 0)} `, objectifPill(t.pBio, OBJECTIF_BIO)), "--c-gouters", { v: t.pBio, obj: OBJECTIF_BIO }),
    carteKpi("Produits durables EGalim", pct(t.pDurable), h("span", {}, `Objectif ${pct(OBJECTIF_DURABLE, 0)} `, objectifPill(t.pDurable, OBJECTIF_DURABLE)), "--c-vacances", { v: t.pDurable, obj: OBJECTIF_DURABLE }));

  const corps = h("tbody", {});
  let ouvert = null;
  for (const l of LIGNES_BILAN) {
    if (l.g) { corps.append(h("tr", { class: "groupe" }, h("td", { colspan: "5" }, l.g))); continue; }
    const ok = objectifAtteint(l, t);
    const btn = h("button", { class: "btn-loupe", title: "Détail mois par mois", "aria-label": `Détail mois par mois : ${l.l}`, html: icon("loupe").innerHTML });
    const tr = h("tr", { class: l.fort ? "fort" : "" },
      h("td", {}, l.l),
      h("td", { class: "v" }, valeur(l, t)),
      h("td", { class: "v2" }, valeur2(l, t)),
      h("td", { class: "obj" }, ok == null ? "" : h("span", { class: `pill-obj ${ok ? "ok" : "ko"}` }, `${ok ? "✓" : "✗"} objectif ${pct(l.objectif, 0)}`)),
      h("td", { class: "loupe" }, btn));
    btn.addEventListener("click", () => {
      const etait = ouvert?.tr === tr;
      if (ouvert) { ouvert.tr.classList.remove("ouvert"); ouvert.d.remove(); ouvert = null; }
      if (etait) return;
      const d = detail(l, res);
      tr.after(d); tr.classList.add("ouvert");
      ouvert = { tr, d };
    });
    corps.append(tr);
  }

  const barres = (titre, cles, parCle, couleur) => {
    const items = cles.map((k) => [k, parCle[k] || 0]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
    const max = Math.max(...items.map(([, v]) => v), 1);
    return h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, titre)),
      h("div", { class: "bars" }, items.map(([k, v]) => h("div", { class: "bar-row" },
        h("div", { class: "top" }, h("span", {}, k), h("b", {}, `${eur(v)} · ${pct(t.total ? v / t.total : null)}`)),
        h("div", { class: "bar-track" }, h("div", { class: "bar-fill", style: { width: `${(v / max) * 100}%`, background: couleur } }))))));
  };

  return [
    h("p", { class: "note", style: { margin: "-4px 0 14px" } },
      `Du 1er janvier au ${long(res.arret)} (dernière facture saisie). Nombre de repas = repas + goûters de toutes les activités sur la même période, repris des effectifs du site. Cliquez sur une loupe pour voir le détail mois par mois.`),
    kpis,
    h("div", { class: "card", style: { marginBottom: "16px" } },
      h("div", { class: "card-head" }, h("h2", {}, "Indicateurs « Manger bio & local 64 »"), h("span", { class: "hint" }, "Formules du classeur Indicateurs achats bio/local EGalim")),
      h("div", { class: "table-wrap", style: { boxShadow: "none" } }, h("table", { class: "ind-table" }, corps))),
    h("div", { class: "grid", style: { gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", marginBottom: "16px" } },
      barres("Achats par type EGalim", TYPES, t.parType, "var(--c-gouters)"),
      barres("Achats par famille de produits", FAMILLES, t.parFamille, "var(--c-achats)")),
  ];
}
function objectifPill(v, obj) {
  if (v == null) return null;
  return h("span", { class: `pill-obj ${v >= obj ? "ok" : "ko"}` }, v >= obj ? "atteint ✓" : "non atteint");
}

// ---------------------------------------------------------------------------
// Export Excel : une feuille « Achats EGalim » (indicateurs + mois par mois).
export function feuilleAchats(X, res, year) {
  const t = res.total;
  const num = (l, ind) => {
    const v = ind[l.k];
    return v == null ? null : l.f === "pct" ? +(v * 100).toFixed(1) : l.f === "n" ? v : +v.toFixed(2);
  };
  const aoa = [
    [`Achats EGalim ${year} — du 1er janvier au ${long(res.arret)}`], [],
    ["Indicateur", "Valeur", "Unité", "Montant (€)", "Objectif"],
    ...LIGNES_BILAN.map((l) => (l.g ? [l.g.toUpperCase()] : [l.l, num(l, t), l.f === "pct" ? "%" : l.f === "n" ? "repas" : "€ HT",
      l.f === "pct" ? +(l.m ? t[l.m] : t.local + t.bio).toFixed(2) : l.k2 ? +(t[l.k2] || 0).toFixed(2) : null,
      l.objectif ? `${Math.round(l.objectif * 100)} %` : null])),
    [], ["MOIS PAR MOIS"],
    ["Mois", ...COLONNES_MOIS.map((c) => (c.f === "pct" ? `${c.l} (%)` : c.f === "n" ? c.l : `${c.l} (€)`))],
    ...res.parMois.map((ind, i) => [MOIS[i], ...COLONNES_MOIS.map((c) => {
      const v = c.v(ind);
      return v == null ? null : c.f === "pct" ? +(v * 100).toFixed(1) : c.f === "n" ? v : +v.toFixed(2);
    })]).slice(0, res.moisArret + 1),
    ["Total", ...COLONNES_MOIS.map((c) => { const v = c.v(t); return v == null ? null : c.f === "pct" ? +(v * 100).toFixed(1) : c.f === "n" ? v : +v.toFixed(2); })],
  ];
  const ws = X.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 70 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 16 }];
  return ws;
}
