// France Agrimer — quantités livrées (classeur « CALCULATEUR JEF »). Fonctions pures.
//   un document par école et par date : agrimerQte/{b|e}_{AAAA-MM-JJ} = { ecole, date, leg, fru, dec, lait, yao, fbl, fro }
//   (Bourg et Elizaberry seulement : le Port n'est pas suivi). Quantités décimales (3 chiffres après la virgule au plus).
//   Ligne TOTAL du classeur = somme de chaque colonne (SUM) ; ici aussi sous-totaux par mois.

export const ECOLES_QTE = [
  { k: "b", l: "Bourg", couleur: "#818cf8" },
  { k: "e", l: "Elizaberry", couleur: "#2dd4bf" },
];

export const GROUPES_QTE = {
  fl: { l: "Fruits et légumes", couleur: "#34d399" },
  lt: { l: "Produits laitiers", couleur: "#60a5fa" },
};

/** Colonnes, dans l'ordre du classeur. */
export const PRODUITS = [
  { k: "leg", l: "Légumes frais", g: "fl" },
  { k: "fru", l: "Fruits frais", g: "fl" },
  { k: "dec", l: "Fruit frais découpé et emballé", g: "fl" },
  { k: "lait", l: "Lait liquide nature", g: "lt" },
  { k: "yao", l: "Yaourt nature", g: "lt" },
  { k: "fbl", l: "Fromages blancs / petits suisses", g: "lt" },
  { k: "fro", l: "Autres fromages", g: "lt" },
];
export const CHAMPS_QTE = PRODUITS.map((p) => p.k);
export const MAX_QTE = 100000;

/** Quantité propre : nombre ≥ 0, arrondi à 3 décimales, plafonné. Accepte « 31,315 ». */
export function quantite(v) {
  const n = typeof v === "string" ? Number(v.replace(/\s/g, "").replace(",", ".")) : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_QTE, Math.round(n * 1000) / 1000);
}
export const valeursQte = (d) => Object.fromEntries(CHAMPS_QTE.map((k) => [k, quantite(d?.[k])]));
export const ligneVide = (v) => CHAMPS_QTE.every((k) => !v?.[k]);
export const idQte = (ecole, date) => `${ecole}_${date}`;

/** Additionne des lignes colonne par colonne (+ total de chaque groupe). */
export function totauxQte(lignes) {
  const t = Object.fromEntries(CHAMPS_QTE.map((k) => [k, 0]));
  for (const l of lignes) for (const k of CHAMPS_QTE) t[k] += l[k] || 0;
  for (const k of CHAMPS_QTE) t[k] = Math.round(t[k] * 1000) / 1000;
  t.fl = Math.round(PRODUITS.filter((p) => p.g === "fl").reduce((a, p) => a + t[p.k], 0) * 1000) / 1000;
  t.lt = Math.round(PRODUITS.filter((p) => p.g === "lt").reduce((a, p) => a + t[p.k], 0) * 1000) / 1000;
  return t;
}

/** Année scolaire (1er sept. → 31 août) qui contient une date AAAA-MM-JJ : renvoie l'année de septembre. */
export const anneeScolaire = (date) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 9 ? 1 : 0);
export const bornesScolaire = (a) => ({ debut: `${a}-09-01`, fin: `${a + 1}-08-31` });
export const libelleScolaire = (a) => `${a}-${a + 1}`;
