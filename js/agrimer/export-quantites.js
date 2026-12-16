// France Agrimer — quantités livrées : classeur Excel mis en forme (js/xlsx.js).
//   « Synthèse » : totaux par produit (Bourg, Elizaberry, total) + tableau mois par mois (fruits et légumes / produits laitiers)
//   « Bourg », « Elizaberry » : toutes les livraisons de l'année scolaire, comme la page (sous-total par mois, TOTAL).
import { styles, serie, nomFeuille } from "../xlsx.js";
import { ECOLES, libelleMois } from "./calcul.js";
import { ECOLES_QTE, PRODUITS, totauxQte, ligneVide, bornesScolaire, libelleScolaire } from "./quantites.js";

const SOMBRE = "1E293B", SOMBRE_TXT = "CBD5E1", GRIS_BORD = "E2E8F0", ZEBRE = "F8FAFC", MOIS_FOND = "F1F5F9";
const GROUPES = {
  fl: { l: "Fruits et légumes", fonce: "059669", clair: "ECFDF5", txt: "065F46" },
  lt: { l: "Produits laitiers", fonce: "2563EB", clair: "EFF6FF", txt: "1E40AF" },
};
const NB = null; // format Standard : 114 → « 114 », 671.025 → « 671,025 » (un format #,##0.### laisserait « 114, »)
const PRODUITS_G = (g) => PRODUITS.filter((p) => p.g === g);
const nbG = { fl: PRODUITS_G("fl").length, lt: PRODUITS_G("lt").length };
const col = (k) => String.fromCharCode(65 + k);

/** 12 mois de l'année scolaire : ["2026-09", …, "2027-08"]. */
const moisScolaires = (a) => Array.from({ length: 12 }, (_, k) => { const m = ((8 + k) % 12) + 1; return `${m >= 9 ? a : a + 1}-${String(m).padStart(2, "0")}`; });

/**
 * Construit les feuilles. `lignes` = { b: [{ date, leg, … }], e: [...] } (lignes de l'année scolaire `annee`).
 * Renvoie { feuilles, S } pour telechargerClasseur.
 */
export function construireClasseurQte(lignes, annee, { edition = new Date() } = {}) {
  const S = styles();
  const pris = new Set();
  const feuilles = [];
  const c = (v, s) => ({ v, s });
  const vide = (s) => ({ v: "", s });
  const saison = `Année scolaire ${libelleScolaire(annee)}`;
  const edite = `Édité le ${edition.toLocaleDateString("fr-FR")}`;
  const parEcole = Object.fromEntries(ECOLES_QTE.map((e) => [e.k, (lignes[e.k] || []).filter((l) => !ligneVide(l)).sort((a, b) => (a.date < b.date ? -1 : 1))]));
  const coul = Object.fromEntries(ECOLES.map((e) => [e.k, e]));
  const { debut, fin } = bornesScolaire(annee);

  const st = {
    titre: S({ b: true, sz: 16, color: "FFFFFF", fill: SOMBRE, retrait: 1 }),
    sousTitre: S({ i: true, sz: 10, color: SOMBRE_TXT, fill: SOMBRE, retrait: 1 }),
    note: S({ i: true, sz: 9, color: "64748B" }),
    entete: S({ b: true, color: "FFFFFF", fill: "334155", h: "center", bord: "475569", wrap: true }),
    entGauche: S({ b: true, color: "FFFFFF", fill: "334155", h: "left", bord: "475569", retrait: 1 }),
    libelle: (z) => S({ color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, retrait: 1 }),
    libelleVide: (z) => S({ i: true, color: "94A3B8", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, retrait: 1 }),
    nombre: (z) => S({ color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "right", fmt: NB }),
    tiret: (z) => S({ color: "CBD5E1", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "center" }),
    total: S({ b: true, color: "FFFFFF", fill: SOMBRE, bord: "475569", retrait: 1 }),
    totalNb: S({ b: true, sz: 12, color: "FFFFFF", fill: SOMBRE, bord: "475569", h: "right", fmt: NB }),
  };
  const bandeGroupe = (g) => S({ b: true, color: "FFFFFF", fill: GROUPES[g].fonce, h: "center", bord: GROUPES[g].fonce });
  const enteteProduit = (g) => S({ b: true, color: GROUPES[g].txt, fill: GROUPES[g].clair, h: "center", v: "bottom", bord: GRIS_BORD, bas: `medium ${GROUPES[g].fonce}`, wrap: true });
  const nombre = (n, z) => (n ? c(n, st.nombre(z)) : c("—", st.tiret(z)));
  const ouVide = (n, s) => (n ? c(n, s) : vide(s)); // zéro = case vide

  // ---------- Synthèse ----------
  {
    const L = [], F = ["A1:G1", "A2:G2"];
    const tot = Object.fromEntries(ECOLES_QTE.map((e) => [e.k, totauxQte(parEcole[e.k])]));
    const nbLiv = (k, g) => parEcole[k].filter((l) => PRODUITS_G(g).some((p) => l[p.k])).length;
    L.push({ ht: 30, cells: [c("France Agrimer — quantités livrées", st.titre), ...Array(6).fill(vide(st.titre))] });
    L.push({ ht: 18, cells: [c(`${saison} (du ${debut.split("-").reverse().join("/")} au ${fin.split("-").reverse().join("/")}) · ${edite}`, st.sousTitre), ...Array(6).fill(vide(st.sousTitre))] });
    L.push({ ht: 10, cells: [] });

    // Tableau 1 : totaux par produit
    const entEcole = (k) => S({ b: true, color: "FFFFFF", fill: coul[k].xl, h: "center", bord: coul[k].xl });
    L.push({ ht: 22, cells: [c("Produit", st.entGauche), ...ECOLES_QTE.map((e) => c(e.l, entEcole(e.k))), c("Total", st.entete)] });
    for (const g of ["fl", "lt"]) {
      const G = GROUPES[g];
      const bande = S({ b: true, color: "FFFFFF", fill: G.fonce, retrait: 1 });
      L.push({ ht: 20, cells: [c(G.l, bande), ...Array(3).fill(vide(bande))] }); F.push(`A${L.length}:D${L.length}`);
      PRODUITS_G(g).forEach((p, k) => {
        const z = k % 2 === 1;
        const t = ECOLES_QTE.reduce((a, e) => a + tot[e.k][p.k], 0);
        L.push({ ht: 19, cells: [c(p.l, st.libelle(z)), ...ECOLES_QTE.map((e) => nombre(tot[e.k][p.k], z)), nombre(Math.round(t * 1000) / 1000, z)] });
      });
      const sl = S({ b: true, color: G.txt, fill: G.clair, bord: GRIS_BORD, haut: `medium ${G.fonce}`, retrait: 1 });
      const sn = S({ b: true, color: G.txt, fill: G.clair, bord: GRIS_BORD, haut: `medium ${G.fonce}`, h: "right", fmt: NB });
      const t = ECOLES_QTE.reduce((a, e) => a + tot[e.k][g], 0);
      L.push({ ht: 21, cells: [c(`Total ${G.l.toLowerCase()}`, sl), ...ECOLES_QTE.map((e) => c(tot[e.k][g], sn)), c(Math.round(t * 1000) / 1000, sn)] });
      const nl = S({ i: true, color: "64748B", bord: GRIS_BORD, retrait: 1 });
      const nn = S({ i: true, color: "64748B", bord: GRIS_BORD, h: "right" });
      L.push({ ht: 17, cells: [c("Nombre de livraisons", nl), ...ECOLES_QTE.map((e) => c(nbLiv(e.k, g), nn)), c(ECOLES_QTE.reduce((a, e) => a + nbLiv(e.k, g), 0), nn)] });
      L.push({ ht: 8, cells: [] });
    }

    // Tableau 2 : mois par mois
    L.push({ ht: 10, cells: [] });
    const r1 = L.length + 1;
    const blocs = [...ECOLES_QTE.map((e) => ({ l: e.l, s: entEcole(e.k) })), { l: "Total", s: st.entete }];
    L.push({ ht: 22, cells: [c("Mois", st.entGauche), ...blocs.flatMap((b) => [c(b.l, b.s), vide(b.s)])] });
    L.push({ ht: 30, cells: [vide(st.entGauche), ...blocs.flatMap(() => ["fl", "lt"].map((g) => c(GROUPES[g].l, enteteProduit(g))))] });
    F.push(`A${r1}:A${r1 + 1}`, ...blocs.map((_, k) => `${col(1 + 2 * k)}${r1}:${col(2 + 2 * k)}${r1}`));
    moisScolaires(annee).forEach((ym, k) => {
      const z = k % 2 === 1;
      const t = Object.fromEntries(ECOLES_QTE.map((e) => [e.k, totauxQte(parEcole[e.k].filter((l) => l.date.startsWith(ym)))]));
      const somme = (g) => Math.round(ECOLES_QTE.reduce((a, e) => a + t[e.k][g], 0) * 1000) / 1000;
      const rien = !somme("fl") && !somme("lt");
      L.push({ ht: 19, cells: [c(libelleMois(ym), rien ? st.libelleVide(z) : S({ b: true, color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, retrait: 1 })),
        ...ECOLES_QTE.flatMap((e) => ["fl", "lt"].map((g) => nombre(t[e.k][g], z))), ...["fl", "lt"].map((g) => nombre(somme(g), z))] });
    });
    const tt = (g) => Math.round(ECOLES_QTE.reduce((a, e) => a + tot[e.k][g], 0) * 1000) / 1000;
    L.push({ ht: 24, cells: [c("Total de l'année scolaire", st.total), ...ECOLES_QTE.flatMap((e) => ["fl", "lt"].map((g) => c(tot[e.k][g], st.totalNb))), ...["fl", "lt"].map((g) => c(tt(g), st.totalNb))] });
    L.push({ ht: 10, cells: [] });
    for (const t of [
      "Quantités telles que saisies (unités des bons de livraison). Totaux = somme des lignes (formule SOMME du classeur d'origine).",
      "Fruits et légumes : légumes frais, fruits frais, fruit frais découpé et emballé. Produits laitiers : lait liquide nature, yaourt nature, fromages blancs / petits suisses, autres fromages.",
    ]) { L.push({ ht: 26, cells: [c(t, S({ i: true, sz: 9, color: "64748B", wrap: true, v: "top" }))] }); F.push(`A${L.length}:G${L.length}`); }
    feuilles.push({ nom: nomFeuille("Synthèse", pris), lignes: L, cols: [30, 14, 14, 14, 14, 14, 14], fusions: F, unePage: true, onglet: "65A30D", pied: `France Agrimer · quantités · ${saison}` });
  }

  // ---------- Une feuille par école ----------
  for (const e of ECOLES_QTE) {
    const E = coul[e.k];
    const W = 1 + PRODUITS.length;
    const L = [], F = [`A1:${col(W - 1)}1`, `A2:${col(W - 1)}2`, "A4:A5", `B4:${col(nbG.fl)}4`, `${col(nbG.fl + 1)}4:${col(W - 1)}4`];
    const liste = parEcole[e.k];
    const titre = S({ b: true, sz: 16, color: "FFFFFF", fill: E.xl, retrait: 1 });
    const sous = S({ i: true, sz: 10, color: "FFFFFF", fill: E.xl, retrait: 1 });
    L.push({ ht: 30, cells: [c(`${e.l} — quantités livrées`, titre), ...Array(W - 1).fill(vide(titre))] });
    L.push({ ht: 18, cells: [c(`${saison} · ${liste.length} livraison${liste.length > 1 ? "s" : ""} · ${edite}`, sous), ...Array(W - 1).fill(vide(sous))] });
    L.push({ ht: 10, cells: [] });
    L.push({ ht: 22, cells: [c("Date", st.entGauche), ...PRODUITS.map((p, k) => (k === 0 || PRODUITS[k - 1].g !== p.g ? c(GROUPES[p.g].l, bandeGroupe(p.g)) : vide(bandeGroupe(p.g))))] });
    L.push({ ht: 46, cells: [vide(st.entGauche), ...PRODUITS.map((p) => c(p.l, enteteProduit(p.g)))] });
    if (!liste.length) {
      L.push({ ht: 22, cells: [c("Aucune livraison saisie pour cette année scolaire.", st.libelleVide(false)), ...Array(W - 1).fill(vide(st.libelleVide(false)))] });
      F.push(`A${L.length}:${col(W - 1)}${L.length}`);
    }
    let mois = null, z = false;
    for (const l of liste) {
      const ym = l.date.slice(0, 7);
      if (ym !== mois) {
        mois = ym; z = false;
        const t = totauxQte(liste.filter((x) => x.date.startsWith(ym)));
        const sm = S({ b: true, color: E.xl, fill: MOIS_FOND, bord: GRIS_BORD, haut: `thin ${E.xl}`, retrait: 1 });
        const sn = S({ b: true, color: E.xl, fill: MOIS_FOND, bord: GRIS_BORD, haut: `thin ${E.xl}`, h: "right", fmt: NB });
        L.push({ ht: 20, cells: [c(libelleMois(ym), sm), ...PRODUITS.map((p) => ouVide(t[p.k], sn))] });
      }
      const sDate = S({ color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "left", fmt: "[$-40C]ddd dd/mm/yyyy", retrait: 2 });
      L.push({ ht: 18, cells: [c(serie(l.date), sDate), ...PRODUITS.map((p) => ouVide(l[p.k], st.nombre(z)))] });
      z = !z;
    }
    const t = totauxQte(liste);
    L.push({ ht: 24, cells: [c("TOTAL", st.total), ...PRODUITS.map((p) => c(t[p.k], st.totalNb))] });
    const r = L.length + 1;
    const gl = (g) => S({ b: true, color: GROUPES[g].txt, fill: GROUPES[g].clair, bord: GRIS_BORD, h: "center" });
    L.push({ ht: 21, cells: [c("Total par groupe", S({ b: true, color: "334155", fill: "F8FAFC", bord: GRIS_BORD, retrait: 1 })),
      ...PRODUITS.map((p, k) => (k === 0 || PRODUITS[k - 1].g !== p.g ? c(`${GROUPES[p.g].l} : ${fmtFr(t[p.g])}`, gl(p.g)) : vide(gl(p.g))))] });
    F.push(`B${r}:${col(nbG.fl)}${r}`, `${col(nbG.fl + 1)}${r}:${col(W - 1)}${r}`);
    feuilles.push({ nom: nomFeuille(e.l, pris), lignes: L, cols: [22, ...PRODUITS.map(() => 14)], fusions: F, figer: { lignes: 5, colonnes: 1 },
      paysage: true, onglet: E.xl, pied: `France Agrimer · quantités · ${e.l} · ${saison}` });
  }
  return { feuilles, S };
}

const nfFr = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const fmtFr = (n) => nfFr.format(n || 0);

/** Nom du fichier : France_Agrimer_quantites_2026-2027.xlsx */
export const nomFichierQte = (annee) => `France_Agrimer_quantites_${libelleScolaire(annee)}.xlsx`;
