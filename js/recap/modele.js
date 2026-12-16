// Récapitulatif fournisseurs (programme « Lait et Fruits à l'école », Annexe 1 de FranceAgriMer). Fonctions pures.
//   recapConfig/params            { fournisseurs: [{ id, nom, raison, adresse, siret }], ecoles: { b: {raison, adresse, siret}, e: {…} } }
//                                 identité des fournisseurs commune aux deux écoles ; destinataire = l'école
//   recapLignes/{ecole}_{four}    { ecole, four, lignes: [{ p, q, f, d, r, n, u }] } — un tableau par école et par fournisseur
//     p = dénomination du produit, q = qualité (BIO, AOP…), f = n° de forfait, d = date AAAA-MM-JJ, r = référence du bordereau,
//     n = quantité livrée, u = unité (KG ou L). Les lignes gardent l'ordre de saisie (comme le classeur).

export const ECOLES_RECAP = [
  { k: "b", l: "Bourg", route: "recap-bourg", couleur: "#818cf8", fichier: "BOURG", defaut: "ECOLE PUBLIQUE BOURG" },
  { k: "e", l: "Elizaberry", route: "recap-elizaberry", couleur: "#2dd4bf", fichier: "ELIZABERRY", defaut: "ECOLE PUBLIQUE ELIZABERRY" },
];
export const QUALITES = ["BIO", "AOP", "AOC", "IGP", "LABEL ROUGE", "CONVENTIONNEL"];
export const UNITES = ["KG", "L"];
export const MAX_LIGNES = 1000;
export const MAX_FOURNISSEURS = 60;

const txt = (v, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const DATE = /^20\d\d-[01]\d-[0-3]\d$/;

/** Nombre propre (quantité : 3 décimales ; forfait : entier) ou null si vide. */
export function nombre(v, entier = false) {
  if (v === "" || v == null) return null;
  const n = typeof v === "string" ? Number(v.replace(/\s/g, "").replace(",", ".")) : Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return entier ? Math.min(999, Math.round(n)) : Math.min(1e6, Math.round(n * 1000) / 1000);
}

/** Ligne propre (tous les champs présents). */
export const ligneRecap = (l = {}) => ({
  p: txt(l.p), q: txt(l.q, 40).toUpperCase(), f: nombre(l.f, true), d: DATE.test(l.d || "") ? l.d : "",
  r: txt(l.r, 60), n: nombre(l.n), u: UNITES.includes(String(l.u || "").toUpperCase()) ? String(l.u).toUpperCase() : "",
});
export const ligneVideRecap = (l) => !l.p && !l.q && l.f == null && !l.d && !l.r && l.n == null && !l.u;

/** Identifiant de fournisseur : lettres minuscules et chiffres (sert dans l'id du document). */
export function idFournisseur(nom, pris = []) {
  const base = (String(nom).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20)) || "fournisseur";
  let id = base, k = 2;
  while (pris.includes(id)) id = `${base}${k++}`;
  return id;
}
export const idLignes = (ecole, four) => `${ecole}_${four}`;

const ident = (x = {}) => ({ raison: txt(x.raison), adresse: txt(x.adresse, 300), siret: txt(x.siret, 40) });

/** Réglages complets avec valeurs par défaut. */
export function normaliserConfig(c) {
  const fournisseurs = [];
  for (const f of Array.isArray(c?.fournisseurs) ? c.fournisseurs : []) {
    if (!/^[a-z0-9]{1,32}$/.test(f?.id || "") || fournisseurs.some((x) => x.id === f.id)) continue;
    fournisseurs.push({ id: f.id, nom: txt(f.nom, 31) || f.id, ...ident(f) });
  }
  const ecoles = Object.fromEntries(ECOLES_RECAP.map((e) => {
    const x = ident(c?.ecoles?.[e.k]);
    return [e.k, { ...x, raison: x.raison || e.defaut }];
  }));
  return { fournisseurs: fournisseurs.slice(0, MAX_FOURNISSEURS), ecoles };
}

/** Sous-totaux par forfait (et par unité) : [{ f, u, n, lignes }], triés par forfait. */
export function sousTotaux(lignes) {
  const m = new Map();
  for (const l of lignes) {
    if (l.n == null) continue; // ligne sans quantité : pas de sous-total
    const cle = `${l.f ?? ""}|${l.u || ""}`;
    const x = m.get(cle) || { f: l.f, u: l.u || "", n: 0, lignes: 0 };
    x.n = Math.round((x.n + (l.n || 0)) * 1000) / 1000; x.lignes++;
    m.set(cle, x);
  }
  return [...m.values()].sort((a, b) => (a.f ?? 1e9) - (b.f ?? 1e9) || a.u.localeCompare(b.u));
}

/** Nom du fichier exporté, comme les classeurs d'origine. */
export const nomFichierRecap = (ecole) => `RECAPITULATIF_FOURNISSEURS_${ECOLES_RECAP.find((e) => e.k === ecole).fichier}.xlsx`;
