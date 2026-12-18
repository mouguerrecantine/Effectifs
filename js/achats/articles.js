// Liste des articles déjà achetés (saisie intelligente de la désignation, comme la bibliothèque de plats des Menus).
// Fonctions pures, testables sans Firebase. Stockée dans achatsArticles/params : { articles: [...] } (compte acheteur).
// Un article : { d: désignation, c: catégorie Ma cantine, l: [labels], p: dernier prix HT (€), n: nombre d'achats, der: date du dernier achat }.
// Une désignation = un article (clé sans accents ni majuscules) ; il reprend la catégorie, les labels et le prix de son dernier achat.
// Retirer un article l'enlève de la liste ; s'il est de nouveau acheté (désignation retapée), il y revient.

export const MAX_ARTICLES = 3000;

/** Clé d'une désignation : minuscules, sans accents, espaces simples. */
export const cleArticle = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

const propre = (a) => ({
  d: String(a.d || "").trim().replace(/\s+/g, " ").slice(0, 200),
  c: String(a.c || ""),
  l: Array.isArray(a.l) ? a.l.map(String) : [],
  p: a.p != null && a.p !== "" && Number.isFinite(Number(a.p)) ? Math.round(Number(a.p) * 100) / 100 : null,
  n: Math.max(1, Math.trunc(Number(a.n) || 1)),
  der: /^\d{4}-\d\d-\d\d$/.test(a.der || "") ? a.der : "",
});

/** Nettoie une liste lue en base (doublons fusionnés, entrées vides retirées). */
export function normaliserArticles(liste) {
  const m = new Map();
  for (const a of Array.isArray(liste) ? liste : []) {
    const x = propre(a), k = cleArticle(x.d);
    if (!k) continue;
    const y = m.get(k);
    if (!y) m.set(k, x);
    else m.set(k, { ...(x.der >= y.der ? x : y), n: x.n + y.n });
  }
  return [...m.values()];
}

/**
 * Ajoute les lignes d'une facture (date + lignes {c, d, ht, l}) à la liste : article créé ou mis à jour
 * (catégorie, labels et prix du dernier achat). Les avoirs (montant négatif) ne sont pas des articles : ignorés.
 * Renvoie une nouvelle liste (la plus utilisée et la plus récente gardées si la limite est atteinte).
 */
export function ajouterAchats(liste, date, lignes) {
  const m = new Map(normaliserArticles(liste).map((a) => [cleArticle(a.d), a]));
  for (const x of lignes || []) {
    const k = cleArticle(x.d);
    if (!k) continue;
    if (Number(x.ht) < 0) continue; // avoir
    const a = m.get(k);
    if (!a) { m.set(k, propre({ d: x.d, c: x.c, l: x.l, p: x.ht, n: 1, der: date })); continue; }
    const recent = !a.der || date >= a.der;
    m.set(k, propre({ ...a, ...(recent ? { d: x.d, c: x.c, l: x.l, p: x.ht, der: date } : {}), n: a.n + 1 }));
  }
  let res = [...m.values()];
  if (res.length > MAX_ARTICLES) res = res.sort((a, b) => b.n - a.n || (b.der > a.der ? 1 : -1)).slice(0, MAX_ARTICLES);
  return res;
}

/** Liste construite à partir des factures déjà saisies (1re ouverture) ; les lignes reprises de l'ancien classeur n'ont pas de désignation. */
export function depuisFactures(factures) {
  const tri = [...(factures || [])].filter((f) => !f.hist).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return tri.reduce((liste, f) => ajouterAchats(liste, f.date, f.lignes), []);
}

/** Retire un article de la liste. */
export const retirerArticle = (liste, d) => liste.filter((a) => cleArticle(a.d) !== cleArticle(d));

/**
 * Suggestions pour le texte tapé (2 caractères au moins) : tous les mots doivent se retrouver dans la désignation.
 * Classement : même catégorie que le tableau, désignation qui commence par le texte, début de mot, puis les plus achetés et les plus récents.
 * Une désignation identique au texte n'est pas proposée (déjà écrite).
 */
export function suggestionsArticles(liste, texte, categorie = "", max = 8) {
  const q = cleArticle(texte);
  if (q.length < 2) return [];
  const mots = q.split(" ");
  const res = [];
  for (const a of liste) {
    const k = cleArticle(a.d);
    if (k === q || !mots.every((w) => k.includes(w))) continue;
    const i = k.indexOf(q);
    const debut = i === 0 ? 3 : i > 0 && k[i - 1] === " " ? 2 : k.split(" ").some((w) => w.startsWith(mots[0])) ? 1 : 0;
    res.push({ a, score: (categorie && a.c === categorie ? 10000 : 0) + debut * 1000 + Math.min(a.n, 999), der: a.der });
  }
  return res.sort((x, y) => y.score - x.score || (y.der > x.der ? 1 : y.der < x.der ? -1 : 0)).slice(0, max).map((x) => x.a);
}

/** Article correspondant exactement à une désignation (ou null). */
export const trouverArticle = (liste, d) => {
  const k = cleArticle(d);
  return k ? liste.find((a) => cleArticle(a.d) === k) || null : null;
};
