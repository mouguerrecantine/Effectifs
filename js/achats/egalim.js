// Suivi des achats EGalim (fonctions pures, testables sans Firebase).
// Reprend le classeur « PROGRAMME SAISI DES ACHATS EGALIM » (macro du bouton Envoyer) et la page Bilan
// du classeur « Indicateurs achats bio/local EGAlim ».
//
// Une facture = achats/{AAAA-MM-JJ_xxxxxxxx} :
//   { date, fournisseur, lignes: [{ c, d, ht, l: [labels] }], hist?, exporte? }
//   c = catégorie (code Ma cantine), d = désignation, ht = coût total HT (€, avoir = négatif), l = labels cochés.
//   hist = ligne reprise de l'ancien classeur : pas de désignation ni de labels, mais t (type) et f (famille) tout faits.
//   exporte = date (AAAA-MM-JJ) du dernier export « Ma cantine » qui contenait cette facture.

export const LABELS = [
  { k: "BIO", l: "Bio", c: "#22c55e" },
  { k: "LABEL_ROUGE", l: "Label Rouge", c: "#ef4444" },
  { k: "AOCAOP", l: "AOC / AOP", c: "#f97316" },
  { k: "IGP", l: "IGP", c: "#eab308" },
  { k: "HVE", l: "HVE", c: "#14b8a6" },
  { k: "PECHE_DURABLE", l: "Pêche durable", c: "#0ea5e9" },
  { k: "RUP", l: "RUP (outre-mer)", c: "#a855f7" },
  { k: "FERMIER", l: "Fermier", c: "#a16207" },
  { k: "FRANCE", l: "France", c: "#3b82f6" },
  { k: "LOCAL", l: "Local", c: "#ec4899" },
];
export const label = (k) => LABELS.find((x) => x.k === k);

// Catégories = familles de produits de Ma cantine (codes exportés tels quels).
export const CATEGORIES = [
  { k: "VIANDES_VOLAILLES", l: "Viandes et volailles", c: "#ef4444" },
  { k: "CHARCUTERIE", l: "Charcuterie", c: "#f43f5e" },
  { k: "PRODUITS_DE_LA_MER", l: "Produits de la mer", c: "#0ea5e9" },
  { k: "FRUITS_ET_LEGUMES", l: "Fruits et légumes", c: "#22c55e" },
  { k: "PRODUITS_LAITIERS", l: "Produits laitiers", c: "#eab308" },
  { k: "BOULANGERIE", l: "Boulangerie", c: "#d97706" },
  { k: "BOISSONS", l: "Boissons", c: "#8b5cf6" },
  { k: "AUTRES", l: "Autres", c: "#64748b" },
];
export const categorie = (k) => CATEGORIES.find((x) => x.k === k);

// Types EGalim (colonne « Type » du suivi des achats), dans l'ordre du classeur.
export const TYPES = [
  "Bio ET local", "Bio non local", "LR+AOP+IGP ET local", "LR+AOP+IGP non local",
  "HVE + fermier + pêche durable ET local", "HVE + fermier + pêche durable NON local",
  "Appro direct producteur local", "Local", "conventionnel",
];
export const FAMILLES = [
  "Viandes et volailles françaises", "Viandes et volailles hors FR", "Charcuterie",
  "Produits de la mer durables", "Produits de la mer hors durables", "Fruits et légumes",
  "Produits laitiers", "Boulangerie", "Epicerie", "Autres", "Divers",
];

const cle = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** Type écrit à la main dans l'ancien classeur → libellé officiel (« NON local » / « non local »…). */
export const normType = (s) => TYPES.find((t) => cle(t) === cle(s)) || null;
export const normFamille = (s) => {
  if (cle(s) === "viande") return "Viandes et volailles françaises";
  return FAMILLES.find((f) => cle(f) === cle(s)) || null;
};

/**
 * Type EGalim d'un article d'après ses labels (macro du classeur, ordre de priorité identique).
 * Correction : « Fermier » compte dans « HVE + fermier + pêche durable » (la macro l'oubliait).
 */
export function typeEgalim(l = []) {
  const a = new Set(l);
  const local = a.has("LOCAL");
  const siqo = a.has("LABEL_ROUGE") || a.has("AOCAOP") || a.has("IGP");
  const autre = a.has("HVE") || a.has("PECHE_DURABLE") || a.has("FERMIER");
  if (a.has("BIO")) return local ? "Bio ET local" : "Bio non local";
  if (siqo) return local ? "LR+AOP+IGP ET local" : "LR+AOP+IGP non local";
  if (autre) return local ? "HVE + fermier + pêche durable ET local" : "HVE + fermier + pêche durable NON local";
  if (local) return "Local";
  return "conventionnel";
}

/**
 * Famille du bilan d'après la catégorie et les labels.
 * Correction : une viande non française va dans « Viandes et volailles hors FR » (la macro la mettait dans
 * « Autres », ce qui faussait le total des viandes) ; une viande « Local » est forcément française.
 */
export function familleEgalim(c, l = []) {
  const a = new Set(l);
  switch (c) {
    case "VIANDES_VOLAILLES": return a.has("FRANCE") || a.has("LOCAL") ? "Viandes et volailles françaises" : "Viandes et volailles hors FR";
    case "CHARCUTERIE": return "Charcuterie";
    case "PRODUITS_DE_LA_MER": return a.has("PECHE_DURABLE") ? "Produits de la mer durables" : "Produits de la mer hors durables";
    case "FRUITS_ET_LEGUMES": return "Fruits et légumes";
    case "PRODUITS_LAITIERS": return "Produits laitiers";
    case "BOULANGERIE": return "Boulangerie";
    default: return "Autres"; // BOISSONS, AUTRES
  }
}

export const arrondi = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Toutes les lignes des factures, à plat, avec type et famille calculés. */
export function lignesPlates(factures) {
  const out = [];
  for (const f of factures) {
    (f.lignes || []).forEach((x, i) => {
      out.push({
        id: f.id, i, date: f.date, fournisseur: f.fournisseur, hist: !!f.hist, exporte: f.exporte || "",
        c: x.c || "", d: x.d || "", ht: arrondi(x.ht), l: x.l || [],
        t: f.hist ? normType(x.t) || "conventionnel" : typeEgalim(x.l),
        f: f.hist ? normFamille(x.f) || "Autres" : familleEgalim(x.c, x.l),
      });
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : a.i - b.i));
}

// ---------------------------------------------------------------------------
// Bilan (formules de la page « Bilan » du classeur Indicateurs).
export const TVA = 1.055;
/** Objectifs (choix de l'utilisateur) : bio ≥ 40 %, produits durables EGalim ≥ 50 %. Seul endroit où les changer. */
export const OBJECTIF_BIO = 0.4;
export const OBJECTIF_DURABLE = 0.5;

const VIANDES_EGALIM_TYPES = ["Bio non local", "Bio ET local", "HVE + fermier + pêche durable ET local",
  "HVE + fermier + pêche durable NON local", "LR+AOP+IGP ET local", "LR+AOP+IGP non local"];

/** Indicateurs pour un ensemble de lignes et un nombre de repas (repas + goûters, toutes activités). */
export function indicateurs(lignes, repas) {
  const parType = Object.fromEntries(TYPES.map((t) => [t, 0]));
  const parFamille = Object.fromEntries(FAMILLES.map((f) => [f, 0]));
  let total = 0, viandesEgalim = 0;
  for (const x of lignes) {
    total += x.ht;
    parType[x.t] = (parType[x.t] || 0) + x.ht;
    parFamille[x.f] = (parFamille[x.f] || 0) + x.ht;
    if (x.f === "Viandes et volailles françaises" && VIANDES_EGALIM_TYPES.includes(x.t)) viandesEgalim += x.ht;
  }
  const T = (t) => parType[t] || 0, F = (f) => parFamille[f] || 0;
  const r = (a, b) => (b ? a / b : null);
  const bioLocal = T("Bio ET local");
  const bio = bioLocal + T("Bio non local");
  const siqo = T("LR+AOP+IGP ET local") + T("LR+AOP+IGP non local");
  const autres = T("HVE + fermier + pêche durable ET local") + T("HVE + fermier + pêche durable NON local");
  const appro = T("Appro direct producteur local");
  const local = T("LR+AOP+IGP ET local") + T("HVE + fermier + pêche durable ET local") + appro + T("Local");
  const durable = bio + siqo + autres + appro;
  const viandes = F("Viandes et volailles hors FR") + F("Viandes et volailles françaises");
  const viandesFr = F("Viandes et volailles françaises");
  const mer = F("Produits de la mer hors durables") + F("Produits de la mer durables");
  const merEgalim = F("Produits de la mer durables");
  return {
    nb: lignes.length, total, ttc: total * TVA, repas,
    coutRepas: r(total, repas), coutRepasTtc: r(total * TVA, repas),
    bioLocal, pBioLocal: r(bioLocal, total),
    bio, pBio: r(bio, total),
    siqo, pSiqo: r(siqo, total),
    autres, pAutres: r(autres, total),
    appro, pAppro: r(appro, total),
    local, pLocal: r(local, total),
    durable, pDurable: r(durable, total),
    pBioOuLocal: r(local + bio, total),
    viandes, viandesEgalim, pViandesEgalim: r(viandesEgalim, viandes), viandesFr, pViandesFr: r(viandesFr, viandes),
    mer, merEgalim, pMerEgalim: r(merEgalim, mer),
    parType, parFamille,
  };
}

/**
 * Lignes du bilan, dans l'ordre de la page Bilan. Chaque ligne : clé, libellé, format (eur, pct, n, eur2),
 * objectif éventuel, et pour les % la clé du montant et de la base (affichés dans le détail).
 */
export const LIGNES_BILAN = [
  { g: "Maîtrise des coûts" },
  { k: "total", l: "Montant total d'achats de denrées alimentaires HT", f: "eur", k2: "ttc" },
  { k: "repas", l: "Nombre de repas sur la période (repas + goûters, toutes activités)", f: "n" },
  { k: "coutRepas", l: "Coût du repas — denrées alimentaires seules (HT)", f: "eur2", k2: "coutRepasTtc", fort: true },
  { g: "Introduction de produits bio, locaux et durables" },
  { k: "pBio", l: "Produits bio (bio locaux + bio non locaux)", f: "pct", m: "bio", objectif: OBJECTIF_BIO, fort: true },
  { k: "pBioLocal", l: "Produits bio locaux", f: "pct", m: "bioLocal" },
  { k: "pSiqo", l: "Label Rouge, AOP ou IGP (SIQO)", f: "pct", m: "siqo" },
  { k: "pAutres", l: "HVE, produits fermiers ou pêche durable", f: "pct", m: "autres" },
  { k: "pAppro", l: "Appro direct producteur (performance environnementale)", f: "pct", m: "appro" },
  { k: "pLocal", l: "Produits locaux", f: "pct", m: "local" },
  { k: "pDurable", l: "Produits durables EGalim (bio + SIQO + HVE/fermier/pêche + appro direct)", f: "pct", m: "durable", objectif: OBJECTIF_DURABLE, fort: true },
  { k: "pBioOuLocal", l: "Total produits bio et/ou locaux", f: "pct", m: "", fort: true },
  { g: "Viandes et poissons" },
  { k: "viandes", l: "Viandes et volailles (françaises et hors France)", f: "eur" },
  { k: "pViandesEgalim", l: "Viandes et volailles EGalim (françaises, labellisées)", f: "pct", m: "viandesEgalim", base: "viandes" },
  { k: "pViandesFr", l: "Viandes et volailles françaises", f: "pct", m: "viandesFr", base: "viandes" },
  { k: "mer", l: "Poissons et produits de la mer", f: "eur" },
  { k: "pMerEgalim", l: "Poissons et produits de la mer EGalim (pêche durable)", f: "pct", m: "merEgalim", base: "mer" },
];

/** Nombre de repas + goûters (toutes activités) par mois, à partir d'un bilan d'effectifs (calcul.js). */
export const repasParMois = (b) => b.parMois.map((m) => m.scolaire.repas + m.mercredis.repas + m.vacances.repas
  + m.scolaire.gouters + m.mercredis.gouters + m.vacances.gouters);

/** Bilan des achats d'une année : total et détail mois par mois. `repasMois` = 12 nombres. */
export function bilanAchats(lignes, repasMois) {
  const mois = Array.from({ length: 12 }, () => []);
  for (const x of lignes) mois[Number(x.date.slice(5, 7)) - 1].push(x);
  return {
    total: indicateurs(lignes, repasMois.reduce((a, b) => a + b, 0)),
    parMois: mois.map((ls, i) => indicateurs(ls, repasMois[i])),
  };
}

// ---------------------------------------------------------------------------
// Export « Ma cantine » : fichier d'import des achats par identifiant de cantine
// (schémas officiels data/schemas/imports/achats_id.json et achats_id_old.json du dépôt betagouv/ma-cantine).
//  - Nouveau format (en place depuis 2026, seul accepté après la campagne de télédéclaration 2027) : les anciennes
//    « caracteristiques » sont réparties en categories_egalim / origine / est_circuit_court / est_local.
//  - Ancien format (feuille MA CANTINE de la macro) : accepté jusqu'à la fin de la campagne 2027 (achats 2026).
export const FORMATS_MA_CANTINE = {
  nouveau: ["cantine_id", "description", "fournisseur", "date", "prix_ht", "famille_produits", "categories_egalim",
    "origine", "est_circuit_court", "est_local", "definition_local", "definition_local_km"],
  ancien: ["cantine_id", "description", "fournisseur", "date", "prix_ht", "famille_produits", "caracteristiques", "definition_local"],
};
export const ENTETES_MA_CANTINE = FORMATS_MA_CANTINE.nouveau;
export const CANTINE_ID = 39838;
/** Labels qui sont des « catégories EGalim » dans le nouveau format (FRANCE → origine, LOCAL → est_local). */
const CATEGORIES_EGALIM = ["BIO", "LABEL_ROUGE", "AOCAOP", "IGP", "HVE", "PECHE_DURABLE", "RUP", "FERMIER"];

/**
 * Prépare les lignes à envoyer à Ma cantine. Le site refuse un prix négatif ou nul (prix_ht ≥ 0, obligatoire) et
 * rejette alors TOUT le fichier : les avoirs sont donc déduits des achats de même famille et mêmes labels
 * (même facture d'abord, puis même fournisseur, puis les plus gros montants) ; ce qui ne peut pas être déduit est
 * signalé et laissé hors du fichier, comme les lignes à 0 €. Les lignes reprises de l'ancien classeur (sans labels)
 * ne sont jamais exportées.
 * Renvoie { lignes, avoirsDeduits: n, avoirsRestants: [{ligne, reste}], nulles: n }.
 */
export function preparerMaCantine(lignes) {
  const cleL = (x) => `${x.c}|${[...x.l].sort().join(",")}`;
  const pos = [], neg = [];
  let nulles = 0;
  for (const x of lignes) {
    if (x.hist) continue;
    const ht = arrondi(x.ht);
    if (ht > 0) pos.push({ ...x, ht, avoir: false });
    else if (ht < 0) neg.push({ ...x, ht });
    else nulles++;
  }
  const avoirsRestants = [];
  let avoirsDeduits = 0;
  for (const a of neg) {
    let reste = -a.ht;
    const cibles = pos.filter((p) => cleL(p) === cleL(a) && p.ht > 0).sort((p, q) =>
      (q.id === a.id) - (p.id === a.id) || (q.fournisseur === a.fournisseur) - (p.fournisseur === a.fournisseur) || q.ht - p.ht);
    for (const p of cibles) {
      if (reste <= 0) break;
      const pris = Math.min(p.ht, reste);
      p.ht = arrondi(p.ht - pris); reste = arrondi(reste - pris); p.avoir = true;
    }
    if (reste > 0) avoirsRestants.push({ ligne: a, reste });
    else avoirsDeduits++;
  }
  return { lignes: pos.filter((p) => p.ht > 0), avoirsDeduits, avoirsRestants, nulles };
}

/** Lignes du fichier Ma cantine (`lignes` = résultat de preparerMaCantine().lignes), au format choisi. */
export function lignesMaCantine(lignes, cantineId = CANTINE_ID, format = "nouveau") {
  return lignes.filter((x) => !x.hist).map((x) => {
    const l = new Set(x.l);
    const desc = ((x.d || "").trim() || categorie(x.c)?.l || "Achat") + (x.avoir ? " (avoir déduit)" : "");
    const local = l.has("LOCAL");
    if (format === "ancien") {
      return [cantineId, desc, x.fournisseur, x.date, x.ht, x.c,
        LABELS.filter((lb) => l.has(lb.k)).map((lb) => lb.k).join(","), local ? "DEPARTEMENT" : ""];
    }
    // Un produit « local » (dans le département) est forcément d'origine France.
    return [cantineId, desc, x.fournisseur, x.date, x.ht, x.c,
      CATEGORIES_EGALIM.filter((k) => l.has(k)).join(","),
      l.has("FRANCE") || local ? "FRANCE" : "", "NON", local ? "OUI" : "NON", local ? "DEPARTEMENT" : "", ""];
  });
}
