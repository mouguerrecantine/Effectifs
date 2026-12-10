// Créateur de menus : modèle de données (fonctions pures, sans Firebase ni DOM).
//
// Un menu = un mois, document Firestore menus/{AAAA-MM} :
//   { mois: "2026-12", titre: "Menus de décembre 2026" | "",
//     semaines: [{ lundi: "2026-11-30", type: "menu" | "vacances" | "off" }, …],   (off = semaine en trop, masquée automatiquement)
//     jours: { "2026-12-01": { veg, anniv, ferme, libre, texte, lignes: [{ t, l: ["bio", …], ue, temp?, doute? }, … 6] } },
//       temp = température Epack : "chaud" | "froid" | "surgele" | "ambiant" ; doute = l'IA n'était pas sûre
//     vacances: { "2026-12-21": { titre, decor: [{ id, x, y, w }] } } }   (clé = lundi du 1er jour du bloc)
// Les semaines sont celles dont le jeudi tombe dans le mois (ex. décembre 2026 : du lundi 30 nov. au 31 déc.).
import { iso, parse, ferie } from "../dates.js";
import { MOIS } from "../metier.js";

export const NB_LIGNES = 6;
/** Pas plus de 4 blocs par menu (les semaines de vacances qui se suivent comptent pour un seul bloc). */
export const MAX_BLOCS = 4;
export const LIGNES = ["Entrée", "Plat", "Accompagnement", "Accompagnement", "Dessert", "Goûter"];
export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];

/** Labels posables sur une ligne (logo à côté du plat). */
export const LABELS = [
  { k: "maison", l: "Fait maison", src: "assets/menus/fait-maison.png" },
  { k: "bio", l: "Bio", src: "assets/menus/bio.png" },
  { k: "biolocal", l: "Bio & local", src: "assets/menus/bio-local.png" },
  { k: "poisson", l: "Poisson frais", src: "assets/menus/poisson-frais.png" },
  { k: "herriko", l: "Label Herriko", src: "assets/menus/herriko.png" },
];
export const label = (k) => LABELS.find((x) => x.k === k);

/** Logos de mise en page fournis avec le site (les images importées s'y ajoutent : id "img:<id>"). */
export const LOGOS_INTEGRES = [
  { id: "asset:mairie", l: "Mairie de Mouguerre", src: "assets/menus/mairie-mouguerre.png" },
  { id: "asset:ecocert-cuisine", l: "Label Ecocert En Cuisine (niveau 2)", src: "assets/menus/ecocert-en-cuisine.png" },
  { id: "asset:territoire-bio", l: "Territoire Bio Engagé", src: "assets/menus/territoire-bio-engage.png" },
];
/** En-tête : mairie à gauche, les deux labels à droite ; partenaires dans le bandeau du bas. */
export const CONFIG_DEFAUT = { gauche: ["asset:mairie"], droite: ["asset:ecocert-cuisine", "asset:territoire-bio"], pied: [] };

/**
 * Réglages des logos à jour : le logo « Ecocert bien-être » (supprimé) est remplacé par « Territoire Bio Engagé »
 * en haut à droite, et un logo déjà dans l'en-tête n'est pas répété dans le bandeau du bas.
 */
export function normaliserConfig(c) {
  const cfg = { ...structuredClone(CONFIG_DEFAUT), ...(c ? structuredClone(c) : {}) };
  for (const k of ["gauche", "droite", "pied"]) cfg[k] = (cfg[k] || []).map((id) => (id === "asset:ecocert-bien-etre" ? (k === "pied" ? null : "asset:territoire-bio") : id)).filter(Boolean);
  for (const k of ["gauche", "droite", "pied"]) cfg[k] = cfg[k].filter((id, i, t) => t.indexOf(id) === i);
  const enHaut = new Set([...cfg.gauche, ...cfg.droite]);
  cfg.pied = cfg.pied.filter((id) => !enHaut.has(id));
  return cfg;
}

export const cleMois = (annee, mois0) => `${annee}-${String(mois0 + 1).padStart(2, "0")}`;
export const nomMois = (mois) => `${MOIS[Number(mois.slice(5)) - 1].toLowerCase()} ${mois.slice(0, 4)}`;
/** Titre par défaut ; `vac` = page « Menus vacances ». */
export const titreDefaut = (mois, vac = false) => `Menus ${vac ? "des vacances " : ""}de ${nomMois(mois)}`;
/** Titre par défaut de l'encart des semaines sans menu (« Vacances » sur les menus scolaires, « Hors vacances » sinon). */
export const titreEncart = (vac) => (vac ? "Hors vacances" : "Bonnes vacances !");

const plus = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };

/** Lundis des semaines du mois (semaine rattachée au mois de son jeudi). */
export function semainesDuMois(mois) {
  const [a, m] = mois.split("-").map(Number);
  const d = new Date(a, m - 1, 1);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lundi de la semaine du 1er
  const out = [];
  for (;;) {
    const jeudi = new Date(d); jeudi.setDate(jeudi.getDate() + 3);
    if (jeudi.getFullYear() > a || (jeudi.getFullYear() === a && jeudi.getMonth() > m - 1)) break;
    if (jeudi.getMonth() === m - 1) out.push(iso(d));
    d.setDate(d.getDate() + 7);
  }
  return out;
}
export const joursSemaine = (lundi) => [0, 1, 2, 3, 4].map((n) => plus(lundi, n));

export const ligneVide = () => ({ t: "", l: [], ue: false });

/**
 * Menu complet et cohérent avec le calendrier (garde ce qui est déjà saisi).
 * `vac` = menu des vacances (non enregistré : sert au titre par défaut). `periodes` = périodes de vacances connues
 * ({debut, fin}) : pour un nouveau menu des vacances, les semaines hors de ces périodes sont mises « hors vacances ».
 */
export function normaliser(doc, mois, { vac = false, periodes = [] } = {}) {
  const m = doc ? structuredClone(doc) : {};
  let types = Object.fromEntries((m.semaines || []).map((s) => [s.lundi, s.type]));
  if (!doc && vac) {
    const lundis = semainesDuMois(mois);
    const dedans = (l) => periodes.some((p) => p.debut && p.fin && l <= p.fin && plus(l, 4) >= p.debut);
    if (lundis.some(dedans)) types = Object.fromEntries(lundis.map((l) => [l, dedans(l) ? "menu" : "vacances"]));
  }
  const semaines = semainesDuMois(mois).map((lundi) => ({ lundi, type: types[lundi] === "vacances" ? "vacances" : "menu" }));
  masquerEnTrop(semaines);
  return { mois, titre: m.titre || "", semaines, jours: m.jours || {}, vacances: m.vacances || {}, ...(vac ? { vac: true } : {}) };
}

/**
 * 4 blocs au maximum : les dernières semaines en trop sont masquées automatiquement (type « off »), sans
 * choix à faire. Recalculé à chaque changement : une semaine masquée réapparaît si la place se libère
 * (ex. deux semaines de vacances consécutives ne forment qu'un bloc).
 */
export function masquerEnTrop(semaines) {
  for (const s of semaines) if (s.type === "off") s.type = "menu";
  while (blocs({ semaines }).length > MAX_BLOCS) [...semaines].reverse().find((s) => s.type !== "off").type = "off";
  return semaines;
}

/** Journée (créée vide si besoin). `ferme` non défini = fermé si jour férié. */
export function jour(menu, date) {
  const j = menu.jours[date] || (menu.jours[date] = { veg: false, anniv: false, lignes: [] });
  while (j.lignes.length < NB_LIGNES) j.lignes.push(ligneVide());
  return j;
}
export const estFerme = (j, date) => (j.ferme === undefined ? !!ferie(date) : j.ferme);

/** Blocs affichés : chaque semaine « menu » seule, les semaines « vacances » consécutives regroupées. */
export function blocs(menu) {
  const out = [];
  for (const s of menu.semaines) {
    if (s.type === "off") continue;
    const prec = out.at(-1);
    if (s.type === "vacances" && prec?.type === "vacances") prec.lundis.push(s.lundi);
    else out.push(s.type === "vacances" ? { type: "vacances", cle: s.lundi, lundis: [s.lundi] } : { type: "menu", lundi: s.lundi });
  }
  return out;
}
export function vacances(menu, cle) {
  return menu.vacances[cle] || (menu.vacances[cle] = { titre: "", decor: [] });
}

/** Nettoyage avant enregistrement : retire les journées entièrement vides. */
export function pourEnregistrer(menu) {
  const jours = {};
  for (const [d, j] of Object.entries(menu.jours)) {
    const lignes = j.lignes.map((x) => ({
      t: (x.t || "").trim(), l: x.l || [], ue: !!x.ue,
      ...(x.temp ? { temp: x.temp } : {}), ...(x.temp && x.doute ? { doute: true } : {}),
      ...(Array.isArray(x.diet) && x.dietT ? { diet: [...x.diet], dietT: x.dietT } : {}), // étiquettes « règles diet »
    }));
    const utile = j.veg || j.anniv || j.libre || j.ferme !== undefined || lignes.some((x) => x.t || x.l.length || x.ue);
    if (utile) {
      jours[d] = { veg: !!j.veg, anniv: !!j.anniv, ...(j.ferme !== undefined ? { ferme: !!j.ferme } : {}), lignes };
      if (j.libre) Object.assign(jours[d], { libre: true, texte: (j.texte || "").trim() });
    }
  }
  return { mois: menu.mois, titre: menu.titre || "", semaines: menu.semaines, jours, vacances: menu.vacances };
}

// ---------- Bibliothèque de plats (tirée des menus enregistrés) ----------
export const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** Bibliothèque tirée des menus enregistrés, sans les plats retirés par l'utilisateur (`masques` = clés normalisées). */
export function bibliotheque(menus, masques = []) {
  const b = new Map();
  const tri = [...menus].sort((x, y) => (x.mois < y.mois ? -1 : 1)); // le plus récent gagne
  for (const m of tri) for (const j of Object.values(m.jours || {})) (j.lignes || []).forEach((x, i) => ajouterPlat(b, x, i === NB_LIGNES - 1));
  for (const k of masques) b.delete(k);
  return b;
}
/** Ajoute / met à jour un plat. `gouter` : la température n'est pas mémorisée (les goûters sont toujours froids). */
export function ajouterPlat(b, x, gouter = false) {
  const t = (x.t || "").trim();
  if (t.length < 2) return;
  const k = norm(t);
  const prev = b.get(k);
  const temp = (!gouter && x.temp) || prev?.temp; // mémoire des températures : la dernière connue gagne
  b.set(k, { t, l: [...(x.l || [])], ue: !!x.ue, n: (prev?.n || 0) + 1, ...(temp ? { temp } : {}) });
}
/** Plats qui contiennent le texte tapé (début de mot en premier), les plus utilisés d'abord. */
export function suggestions(b, texte, max = 7) {
  const q = norm(texte);
  if (q.length < 2) return [];
  const res = [];
  for (const [k, v] of b) {
    if (k === q) continue;
    const i = k.indexOf(q);
    if (i >= 0) res.push({ ...v, score: (i === 0 ? 2 : k[i - 1] === " " ? 1 : 0) * 1000 + v.n });
  }
  return res.sort((a, z) => z.score - a.score).slice(0, max);
}

// ---------- Epack (températures de distribution / livraison) ----------
export const TEMPS = [
  { k: "chaud", l: "Chaud", couleur: "#ef4444" },
  { k: "froid", l: "Froid", couleur: "#7dd3fc" },
  { k: "surgele", l: "Surgelé (glace…)", couleur: "#ffffff" },
  { k: "ambiant", l: "Ambiant (règle froid)", couleur: "#9ca3af" },
];
/** Valeurs Epack (reprises de la macro « Générer Epack ») : min / max de chaque profil. Ambiant = règle de froid. */
export const PROFILS = { chaud: [63, 170], froid: [0, 6], surgele: [-20, -8], ambiant: [0, 6] };
export const estGouter = (i) => i === NB_LIGNES - 1;
/** Température retenue pour une ligne : les goûters sont toujours froids. */
export const tempLigne = (x, i) => (estGouter(i) ? "froid" : x.temp || null);

/** Lignes exportées dans Epack : semaines « menu », hors jours sans service / journées libres, lignes remplies. */
export function lignesEpack(menu) {
  const out = [];
  for (const b of blocs(menu)) {
    if (b.type !== "menu") continue;
    for (const date of joursSemaine(b.lundi)) {
      const j = menu.jours[date];
      if (!j || j.libre || estFerme(jour(menu, date), date)) continue;
      j.lignes.forEach((x, i) => {
        if (!(x.t || "").trim()) return;
        out.push({ date, i, x, menu: estGouter(i) ? "Gouters" : "Menu Scolaire", plat: `${x.t.trim()}${x.ue ? "*" : ""}` });
      });
    }
  }
  return out;
}
