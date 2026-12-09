// Règles diet : l'IA (Gemini) étiquette chaque plat (friture, crudité, poisson…), un algorithme compte et alerte.
// Les étiquettes sont gardées sur chaque ligne du menu (`diet` + `dietT` = plat/rang étiqueté) : seules les lignes
// nouvelles ou modifiées repartent à l'IA ; une mémoire (plats déjà étiquetés, tous mois confondus) évite même ces envois.
import { blocs, joursSemaine, estFerme, estGouter, norm, LIGNES } from "./modele.js";
import { demanderGemini } from "./gemini.js";

export const TAGS = ["friture", "entree_grasse", "crudite", "fruit_cru_compote", "poisson", "viande", "viande_noble",
  "legume_cuit", "feculent", "fromage", "laitage", "dessert_gras"];

/** Règles du mois affiché (seuils fixes, goûters exclus). `rangs` : lignes où le plat compte (0 entrée … 4 dessert). */
export const REGLES = [
  { id: "friture", l: "Fritures (frit ou pré-frit)", tag: "friture", max: 4 },
  { id: "entree_grasse", l: "Entrées grasses (+ de 15 % de lipides)", tag: "entree_grasse", max: 4, rangs: [0] },
  { id: "dessert_gras", l: "Desserts gras (gâteaux, glaces…)", tag: "dessert_gras", max: 4, rangs: [4] },
  { id: "crudite", l: "Crudités en entrée", tag: "crudite", min: 10, rangs: [0] },
  { id: "fruit", l: "Desserts fruits crus ou compotes", tag: "fruit_cru_compote", min: 8, rangs: [4] },
  { id: "viande_noble", l: "Viandes nobles (non hachées)", tag: "viande_noble", min: 4 },
  { id: "legume_cuit", l: "Légumes cuits (hors légumes secs)", tag: "legume_cuit", min: 10 },
  { id: "feculent", l: "Légumes secs ou féculents", tag: "feculent", min: 10 },
  { id: "fromage", l: "Fromages", tag: "fromage", min: 8 },
  { id: "laitage", l: "Laitages et produits laitiers", tag: "laitage", min: 6 },
];

const groupe = (i) => (i === 3 ? 2 : i); // les deux accompagnements comptent pareil
/** Ce qui a été étiqueté : rang + nom du plat (un plat déplacé ou modifié doit être réétiqueté). */
export const cleDiet = (x, i) => `${groupe(i)}|${norm(x.t || "")}`;
export const aJour = (x, i) => Array.isArray(x.diet) && x.dietT === cleDiet(x, i);

/** Lignes concernées : semaines « menu », jours servis (ni fermés ni journée libre), goûters exclus. */
export function lignesDiet(menu) {
  const out = [];
  for (const b of blocs(menu)) {
    if (b.type !== "menu") continue;
    for (const date of joursSemaine(b.lundi)) {
      const j = menu.jours[date];
      if (!j || j.libre || estFerme(j, date)) continue;
      (j.lignes || []).forEach((x, i) => { if (!estGouter(i) && (x.t || "").trim()) out.push({ date, i, x, lundi: b.lundi }); });
    }
  }
  return out;
}

/** Mémoire des étiquettes : plats déjà étiquetés dans tous les menus connus (clé = rang + nom). */
export function memoireDiet(menus) {
  const m = new Map();
  for (const menu of menus) for (const j of Object.values(menu.jours || {})) {
    (j.lignes || []).forEach((x, i) => { if (!estGouter(i) && aJour(x, i)) m.set(x.dietT, x.diet); });
  }
  return m;
}

/** Empreinte de ce qui compte pour les règles (pour savoir si les alertes sont encore à jour). */
export function signatureDiet(menu) {
  return JSON.stringify(lignesDiet(menu).map((l) => [l.date, l.i, norm(l.x.t)]).concat(
    blocs(menu).filter((b) => b.type === "menu").flatMap((b) => joursSemaine(b.lundi).map((d) => [d, !!menu.jours[d]?.veg]))));
}

// ---------- IA ----------
const CONSIGNES = `Tu es diététicien(ne) en restauration scolaire. Tu reçois des lignes de menu en JSON (id, jour, rang dans le repas, plat).
Pour chaque id, renvoie la liste des étiquettes qui s'appliquent au plat (zéro, une ou plusieurs), parmi :
- "friture" : plat frit ou pré-frit (frites, potatoes, beignets, nuggets, poisson pané, cordon bleu, croquettes, pommes noisettes, nems, samoussas…).
- "entree_grasse" : entrée contenant plus de 15 % de lipides (charcuterie, pâté, rillettes, saucisson, friand, feuilleté, quiche, tarte salée, pizza, croque, œuf mayonnaise, salade très mayonnaisée, toast au fromage…). Uniquement pour le rang « entrée ».
- "crudite" : légumes ou fruits crus servis en entrée (carottes râpées, salade verte, tomates, concombre, céleri rémoulade, chou, betterave crue, radis, avocat…).
- "fruit_cru_compote" : dessert de fruit cru (entier, en morceaux, salade de fruits frais) ou compote.
- "poisson" : le plat contient du poisson ou des produits de la mer comme ingrédient principal (y compris pané, surimi, thon, saumon).
- "viande" : le plat contient de la viande ou de la volaille (y compris hachée, charcuterie, jambon).
- "viande_noble" : viande ou volaille en morceaux NON hachée (rôti, escalope, sauté, cuisse, filet, émincé, blanquette, axoa de morceaux…). Pas les steaks hachés, boulettes, bolognaise, nuggets, saucisses, cordon bleu.
- "legume_cuit" : légumes cuits, hors légumes secs et féculents (haricots verts, carottes cuites, brocolis, ratatouille, gratin de légumes, épinards, potage/velouté de légumes…).
- "feculent" : féculents ou légumes secs (pâtes, riz, semoule, blé, boulgour, quinoa, pommes de terre, frites, purée, lentilles, pois chiches, haricots blancs ou rouges, pois cassés…).
- "fromage" : portion de fromage servie en tant que telle (camembert, brebis, emmental, comté, fromage à tartiner…), pas un plat qui contient du fromage.
- "laitage" : laitage ou dessert lacté (yaourt, fromage blanc, petit-suisse, faisselle, lait, flan, crème dessert, riz au lait, semoule au lait).
- "dessert_gras" : dessert gras ou très sucré (gâteau, cake, pâtisserie, tarte sucrée, viennoiserie, crêpe, beignet sucré, glace, bûche, mousse au chocolat, biscuits…). Uniquement pour le rang « dessert ».
Un plat composé peut avoir plusieurs étiquettes (ex. « Hachis parmentier » = viande + feculent ; « Poisson pané » = poisson + friture ; « Pommes de terre et chou-fleur » = feculent + legume_cuit).
Sers-toi du rang : « Carottes » en entrée = crudite, en accompagnement = legume_cuit. Réponds pour chaque id reçu, sans en oublier.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    lignes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { id: { type: "INTEGER" }, tags: { type: "ARRAY", items: { type: "STRING", enum: TAGS } } },
        required: ["id", "tags"],
      },
    },
  },
  required: ["lignes"],
};

/** lignes = [{ id, jour, rang, plat }] → Map(id → [étiquettes]). */
export async function etiqueterAvecIA(lignes, opts) {
  const rep = await demanderGemini(CONSIGNES, SCHEMA, { lignes }, opts);
  const out = new Map();
  for (const p of rep.lignes || []) out.set(Number(p.id), [...new Set((p.tags || []).filter((t) => TAGS.includes(t)))]);
  return out;
}
export const rangTexte = (i) => LIGNES[i].toLowerCase();

// ---------- Règles ----------
const fmtJour = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."][d.getDay()]} ${d.getDate()}`; };
const fmtSemaine = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${d.getDate()} ${["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][d.getMonth()]}`; };

/**
 * Applique les règles au menu (lignes déjà étiquetées). Renvoie [{ id, l, statut: "ok" | "alerte" | "info", texte, lignes: [{ date, i }] }].
 * Les lignes sans étiquette à jour ne comptent pas (`nonEtiquetees` le signale).
 */
export function evaluer(menu) {
  const lignes = lignesDiet(menu);
  const etiq = lignes.filter((l) => aJour(l.x, l.i));
  const res = [];
  for (const r of REGLES) {
    const concernes = etiq.filter((l) => l.x.diet.includes(r.tag) && (!r.rangs || r.rangs.includes(l.i)));
    const n = concernes.length;
    const ok = r.max !== undefined ? n <= r.max : n >= r.min;
    res.push({ id: r.id, l: r.l, statut: ok ? "ok" : "alerte", texte: r.max !== undefined ? `${n} / ${r.max} maximum` : `${n} / ${r.min} minimum`,
      lignes: concernes.map((l) => ({ date: l.date, i: l.i })) });
  }
  // Par semaine : poisson et journée végétarienne
  const semaines = blocs(menu).filter((b) => b.type === "menu").map((b) => b.lundi)
    .filter((lundi) => lignes.some((l) => l.lundi === lundi)); // semaines avec au moins un jour servi
  const poissons = etiq.filter((l) => l.x.diet.includes("poisson"));
  const sansPoisson = semaines.filter((s) => !poissons.some((l) => l.lundi === s));
  res.push({ id: "poisson", l: "Poisson (1 fois par semaine)", statut: sansPoisson.length ? "alerte" : "ok",
    texte: sansPoisson.length ? `Aucun poisson la semaine du ${sansPoisson.map(fmtSemaine).join(", du ")}` : `chaque semaine (${poissons.length} plat${poissons.length > 1 ? "s" : ""} de poisson)`,
    lignes: poissons.map((l) => ({ date: l.date, i: l.i })) });
  const joursServis = [...new Set(lignes.map((l) => l.date))];
  const vegs = joursServis.filter((d) => menu.jours[d]?.veg);
  const sansVeg = semaines.filter((s) => !vegs.some((d) => joursSemaine(s).includes(d)));
  res.push({ id: "vegetarien", l: "Menu végétarien (1 fois par semaine)", statut: sansVeg.length ? "alerte" : "ok",
    texte: sansVeg.length ? `Aucune journée végétarienne la semaine du ${sansVeg.map(fmtSemaine).join(", du ")}` : `chaque semaine (${vegs.length} journée${vegs.length > 1 ? "s" : ""})`,
    lignes: vegs.flatMap((d) => lignes.filter((l) => l.date === d).map((l) => ({ date: l.date, i: l.i }))) });
  // Cohérence des journées végétariennes
  for (const d of joursServis) {
    const duJour = etiq.filter((l) => l.date === d);
    const animal = duJour.filter((l) => l.x.diet.includes("viande") || l.x.diet.includes("poisson"));
    const tousEtiquetes = duJour.length === lignes.filter((l) => l.date === d).length;
    if (menu.jours[d]?.veg && animal.length) {
      res.push({ id: `veg-${d}`, l: `${fmtJour(d)} marqué végétarien`, statut: "alerte",
        texte: `contient de la viande ou du poisson : ${animal.map((l) => `« ${l.x.t} »`).join(", ")}`, lignes: animal.map((l) => ({ date: l.date, i: l.i })) });
    } else if (!menu.jours[d]?.veg && tousEtiquetes && duJour.length && !animal.length) {
      res.push({ id: `nonveg-${d}`, l: `${fmtJour(d)} sans viande ni poisson`, statut: "info",
        texte: "pas marqué « végétarien » (bouton « + » de la date)", lignes: duJour.map((l) => ({ date: l.date, i: l.i })) });
    }
  }
  return { resultats: res, nonEtiquetees: lignes.length - etiq.length, total: lignes.length };
}
