// Accès aux données Firestore. Un document par jour, identifiant = date "AAAA-MM-JJ".
//   scolaire/{date}   repas + goûters des écoles
//   mercredis/{date}  accueil du mercredi
//   vacances/{date}   accueil des vacances (+ champ "periode")
//   periodes/{annee-periode}  dates de début/fin d'une période de vacances
// Un jour sans aucune valeur est supprimé → "jour travaillé" = jour qui a au moins une valeur.
import { db, auth } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, query, where, setDoc, deleteDoc, writeBatch, serverTimestamp, Bytes,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { KEYS, UID_ACHETEUR } from "./metier.js";
import { valeursQte, ligneVide, idQte } from "./agrimer/quantites.js";
import { normaliserArticles, MAX_ARTICLES } from "./achats/articles.js";
import { normaliserConfig as configRecap, ligneRecap, idLignes, MAX_LIGNES } from "./recap/modele.js";

// Seul le compte acheteur écrit les achats (les deux comptes peuvent les lire).
const estAcheteur = () => auth.currentUser?.uid === UID_ACHETEUR;

// Colonne « Adultes » retirée de l'interface : le champ reste écrit à 0 car les règles Firestore
// publiées l'exigent (inutile de les republier).
const COMPAT = { scolaire: { repasAdultes: 0 } };

const cache = new Map(); // année -> { scolaire, mercredis, vacances, periodes }
const clean = (d) => { const { maj, repasAdultes, ...rest } = d; return rest; };
const byDate = (a, b) => (a.date < b.date ? -1 : 1);

export async function loadYear(year, { force = false } = {}) {
  if (!force && cache.has(year)) return cache.get(year);
  const range = (col) => query(collection(db, col), where("date", ">=", `${year}-01-01`), where("date", "<=", `${year}-12-31`));
  const [s, m, v, p] = await Promise.all([
    getDocs(range("scolaire")), getDocs(range("mercredis")), getDocs(range("vacances")),
    getDocs(query(collection(db, "periodes"), where("annee", "==", year))),
  ]);
  const data = {
    scolaire: s.docs.map((d) => clean(d.data())).sort(byDate),
    mercredis: m.docs.map((d) => clean(d.data())).sort(byDate),
    vacances: v.docs.map((d) => clean(d.data())).sort(byDate),
    periodes: p.docs.map((d) => ({ id: d.id, ...clean(d.data()) })),
  };
  cache.set(year, data);
  return data;
}

/** Enregistre un jour. `values` = { champ: nombre }. Renvoie le document (ou null si supprimé). */
export async function saveDay(col, date, values, extra = {}) {
  const nums = Object.fromEntries(KEYS[col].map((k) => [k, Math.max(0, Math.trunc(Number(values[k]) || 0))]));
  const vide = Object.values(nums).every((n) => n === 0);
  const ref = doc(db, col, date);
  if (vide) await deleteDoc(ref);
  else await setDoc(ref, { date, ...extra, ...COMPAT[col], ...nums, maj: serverTimestamp() });
  const rec = vide ? null : { date, ...extra, ...nums };
  const y = cache.get(Number(date.slice(0, 4)));
  if (y) {
    y[col] = y[col].filter((d) => d.date !== date);
    if (rec) { y[col].push(rec); y[col].sort(byDate); }
  }
  return rec;
}

export async function savePeriode(annee, periode, debut, fin) {
  const id = `${annee}-${periode}`;
  await setDoc(doc(db, "periodes", id), { annee, periode, debut, fin, maj: serverTimestamp() });
  const y = cache.get(annee);
  if (y) y.periodes = [...y.periodes.filter((p) => p.id !== id), { id, annee, periode, debut, fin }];
}

/** Import d'une sauvegarde / des données initiales (format "effectifs-v1"). */
export async function importAll(json, onProgress = () => {}) {
  const ops = [];
  for (const col of ["scolaire", "mercredis", "vacances"]) {
    for (const d of json[col] || []) {
      const nums = Object.fromEntries(KEYS[col].map((k) => [k, Math.max(0, Math.trunc(Number(d[k]) || 0))]));
      const extra = col === "vacances" ? { periode: d.periode } : {};
      ops.push([doc(db, col, d.date), { date: d.date, ...extra, ...COMPAT[col], ...nums, maj: serverTimestamp() }]);
    }
  }
  for (const p of json.periodes || []) {
    ops.push([doc(db, "periodes", `${p.annee}-${p.periode}`), { annee: p.annee, periode: p.periode, debut: p.debut, fin: p.fin, maj: serverTimestamp() }]);
  }
  for (const col of ["menus", "menusVacances"]) {
    for (const m of json[col] || []) {
      if (/^20\d\d-[01]\d$/.test(m.mois || "")) ops.push([doc(db, col, m.mois), docMenu(m)]);
    }
  }
  for (const d of estAcheteur() ? json.agrimer || [] : []) {
    if (/^20\d\d-[01]\d-[0-3]\d$/.test(d.date || "") && Object.values(numsAgrimer(d)).some((n) => n > 0)) ops.push([doc(db, "agrimer", d.date), { date: d.date, ...numsAgrimer(d), maj: serverTimestamp() }]);
  }
  for (const d of estAcheteur() ? json.agrimerQte || [] : []) {
    if (okQte(d) && !ligneVide(valeursQte(d))) ops.push([doc(db, "agrimerQte", idQte(d.ecole, d.date)), docQte(d)]);
  }
  if (estAcheteur() && json.recapConfig && typeof json.recapConfig === "object") ops.push([doc(db, "recapConfig", "params"), docConfigRecap(json.recapConfig)]);
  for (const d of estAcheteur() ? json.recapLignes || [] : []) {
    if (okRecap(d)) ops.push([doc(db, "recapLignes", idLignes(d.ecole, d.four)), docLignesRecap(d.ecole, d.four, d.lignes)]);
  }
  for (const f of estAcheteur() ? json.achats || [] : []) {
    if (/^20\d\d-[01]\d-[0-3]\d_[A-Za-z0-9]{4,32}$/.test(f.id || "") && f.id.startsWith(f.date)) ops.push([doc(db, "achats", f.id), docAchat(f)]);
  }
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const [ref, data] of ops.slice(i, i + 400)) batch.set(ref, data);
    await batch.commit();
    onProgress(Math.min(ops.length, i + 400) / ops.length);
  }
  if (estAcheteur() && Array.isArray(json.fournisseurs) && json.fournisseurs.length) { // liste des fournisseurs (fichier de reprise des achats)
    const cfg = (await chargerConfigAchats()) || {};
    const noms = new Map((cfg.fournisseurs || []).map((f) => [f.toUpperCase(), f]));
    for (const f of json.fournisseurs) { const n = String(f).trim().replace(/\s+/g, " "); if (n && !noms.has(n.toUpperCase())) noms.set(n.toUpperCase(), n); }
    await enregistrerConfigAchats({ fournisseurs: [...noms.values()].slice(0, 500), cantineId: cfg.cantineId || 39838 });
  }
  cache.clear();
  cacheAchats.clear();
  return ops.length;
}

/** Sauvegarde complète (toutes les années). */
export async function exportAll() {
  const all = async (col) => (await getDocs(collection(db, col))).docs.map((d) => clean(d.data()))
    .sort((a, b) => ((a.date || a.debut) < (b.date || b.debut) ? -1 : 1));
  const [scolaire, mercredis, vacances, periodes] = await Promise.all(["scolaire", "mercredis", "vacances", "periodes"].map(all));
  // null si les règles des menus ne sont pas encore publiées
  const [menus, menusVacances] = await Promise.all(["menus", "menusVacances"].map((col) => listerMenus(col).catch(() => null)));
  // Achats : seulement pour le compte acheteur (null pour l'autre compte, refusé par les règles)
  const achats = await getDocs(collection(db, "achats")).then((s) => s.docs.map((d) => ({ id: d.id, ...clean(d.data()) }))
    .sort((a, b) => (a.id < b.id ? -1 : 1))).catch(() => null);
  // France Agrimer : seulement pour le compte acheteur (null sinon)
  const agrimer = estAcheteur() ? await getDocs(collection(db, "agrimer")).then((s) => s.docs.map((d) => clean(d.data())).sort(byDate)).catch(() => null) : null;
  const agrimerQte = estAcheteur() ? await getDocs(collection(db, "agrimerQte")).then((s) => s.docs.map((d) => clean(d.data()))
    .sort((a, b) => (a.date + a.ecole < b.date + b.ecole ? -1 : 1))).catch(() => null) : null; // null si les règles ne sont pas encore publiées
  const recap = estAcheteur() ? await chargerRecap().catch(() => null) : null;
  return { format: "effectifs-v1", genere: new Date().toISOString(), scolaire, mercredis, vacances, periodes,
    ...(menus ? { menus } : {}), ...(menusVacances ? { menusVacances } : {}), ...(achats ? { achats } : {}), ...(agrimer ? { agrimer } : {}), ...(agrimerQte ? { agrimerQte } : {}),
    ...(recap ? { recapConfig: recap.config, recapLignes: recap.lignes } : {}) };
}

export const clearCache = () => cache.clear();

// ---------------------------------------------------------------------------
// Sauvegardes sur le serveur (dans Firestore). Une sauvegarde = 2 documents :
//   sauvegardes/{id}         fiche légère : date ISO, type, nb de jours, taille (octets)
//   sauvegardesContenu/{id}  contenu : export complet, JSON compressé gzip (Bytes)
// id = "AAAA-MM-JJ_HH-MM-SS". Les sauvegardes ne sont jamais modifiées (règles : création/suppression seulement).

export async function listerSauvegardes() {
  const snap = await getDocs(collection(db, "sauvegardes"));
  return snap.docs.map((d) => ({ id: d.id, ...clean(d.data()) })).sort((a, b) => (a.id < b.id ? 1 : -1));
}

export async function creerSauvegarde(id, type, nb, octets) {
  const batch = writeBatch(db);
  batch.set(doc(db, "sauvegardesContenu", id), { contenu: Bytes.fromUint8Array(octets), maj: serverTimestamp() });
  batch.set(doc(db, "sauvegardes", id), { date: new Date().toISOString(), type, nb, taille: octets.length, maj: serverTimestamp() });
  await batch.commit();
}

export async function lireSauvegarde(id) {
  const snap = await getDoc(doc(db, "sauvegardesContenu", id));
  if (!snap.exists()) throw new Error("Sauvegarde introuvable");
  return snap.data().contenu.toUint8Array();
}

export async function supprimerSauvegarde(id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "sauvegardesContenu", id));
  batch.delete(doc(db, "sauvegardes", id));
  await batch.commit();
}

/** Remet la base exactement dans l'état de la sauvegarde : écrit ses jours et supprime ceux qui n'y sont pas. */
export async function restaurerTout(json, onProgress = () => {}) {
  const actuel = await exportAll();
  const garder = {
    scolaire: new Set(json.scolaire.map((d) => d.date)),
    mercredis: new Set(json.mercredis.map((d) => d.date)),
    vacances: new Set(json.vacances.map((d) => d.date)),
    periodes: new Set((json.periodes || []).map((p) => `${p.annee}-${p.periode}`)),
  };
  const aSupprimer = [
    ...["scolaire", "mercredis", "vacances"].flatMap((col) => actuel[col].filter((d) => !garder[col].has(d.date)).map((d) => doc(db, col, d.date))),
    ...actuel.periodes.filter((p) => !garder.periodes.has(`${p.annee}-${p.periode}`)).map((p) => doc(db, "periodes", `${p.annee}-${p.periode}`)),
    ...["menus", "menusVacances"].flatMap((col) => (json[col] && actuel[col]
      ? actuel[col].filter((m) => !json[col].some((x) => x.mois === m.mois)).map((m) => doc(db, col, m.mois)) : [])),
    ...(estAcheteur() && json.agrimer && actuel.agrimer ? actuel.agrimer.filter((d) => !json.agrimer.some((x) => x.date === d.date)).map((d) => doc(db, "agrimer", d.date)) : []),
    ...(estAcheteur() && json.agrimerQte && actuel.agrimerQte ? actuel.agrimerQte.filter((d) => !json.agrimerQte.some((x) => x.ecole === d.ecole && x.date === d.date))
      .map((d) => doc(db, "agrimerQte", idQte(d.ecole, d.date))) : []),
    ...(estAcheteur() && json.recapLignes && actuel.recapLignes ? actuel.recapLignes.filter((d) => !json.recapLignes.some((x) => x.ecole === d.ecole && x.four === d.four))
      .map((d) => doc(db, "recapLignes", idLignes(d.ecole, d.four))) : []),
    ...(estAcheteur() && json.achats && actuel.achats ? actuel.achats.filter((f) => !json.achats.some((x) => x.id === f.id)).map((f) => doc(db, "achats", f.id)) : []),
  ];
  const n = await importAll(json, (p) => onProgress(p * 0.8));
  for (let i = 0; i < aSupprimer.length; i += 400) {
    const batch = writeBatch(db);
    for (const ref of aSupprimer.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }
  onProgress(1);
  cache.clear();
  return { ecrits: n, supprimes: aSupprimer.length };
}

// ---------------------------------------------------------------------------
// Créateur de menus.
//   menus/{AAAA-MM}           un menu par mois (voir js/menus/modele.js)
//   menusVacances/{AAAA-MM}   menus des vacances (même format, page « Menus vacances »)
//   imagesMenus/{id}          fiche d'une image importée (nom, type, largeur, hauteur, taille)
//   imagesMenusData/{id}      son contenu (Bytes, compressé avant envoi, < 1 Mo)
//   config/menus              logos de la mise en page (gauche, droite, pied)

const docMenu = (m) => ({
  mois: m.mois, titre: m.titre || "", semaines: m.semaines || [], jours: m.jours || {}, vacances: m.vacances || {}, maj: serverTimestamp(),
});

// col = "menus" (menus scolaires) ou "menusVacances" (menus des vacances, même format).
export async function chargerMenu(mois, col = "menus") {
  const snap = await getDoc(doc(db, col, mois));
  return snap.exists() ? clean(snap.data()) : null;
}
export async function enregistrerMenu(menu, col = "menus") {
  await setDoc(doc(db, col, menu.mois), docMenu(menu));
}
export async function listerMenus(col = "menus") {
  return (await getDocs(collection(db, col))).docs.map((d) => clean(d.data())).sort((a, b) => (a.mois < b.mois ? -1 : 1));
}

export async function listerImagesMenus() {
  return (await getDocs(collection(db, "imagesMenus"))).docs.map((d) => ({ id: d.id, ...clean(d.data()) }));
}
const cacheImages = new Map(); // id -> dataURL
export async function lireImageMenu(id) {
  if (cacheImages.has(id)) return cacheImages.get(id);
  const snap = await getDoc(doc(db, "imagesMenusData", id));
  if (!snap.exists()) return null;
  const info = await getDoc(doc(db, "imagesMenus", id));
  const type = info.exists() ? info.data().type : "image/png";
  const octets = snap.data().data.toUint8Array();
  let bin = "";
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  const url = `data:${type};base64,${btoa(bin)}`;
  cacheImages.set(id, url);
  return url;
}
export async function creerImageMenu(id, info, octets) {
  const batch = writeBatch(db);
  batch.set(doc(db, "imagesMenusData", id), { data: Bytes.fromUint8Array(octets), maj: serverTimestamp() });
  batch.set(doc(db, "imagesMenus", id), { nom: info.nom, type: info.type, largeur: info.largeur, hauteur: info.hauteur, taille: octets.length, maj: serverTimestamp() });
  await batch.commit();
}
export async function supprimerImageMenu(id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "imagesMenusData", id));
  batch.delete(doc(db, "imagesMenus", id));
  await batch.commit();
  cacheImages.delete(id);
}

export async function chargerConfigMenus() {
  const snap = await getDoc(doc(db, "config", "menus"));
  return snap.exists() ? clean(snap.data()) : null;
}
export async function enregistrerConfigMenus(cfg) {
  await setDoc(doc(db, "config", "menus"), { gauche: cfg.gauche, droite: cfg.droite, pied: cfg.pied, masques: cfg.masques || [], maj: serverTimestamp() });
}

// ---------------------------------------------------------------------------
// Historique Epack : epackHistorique/{AAAA-MM_AAAAMMJJ-HHMMSS} = { mois, date (ISO), nb, lignes: [{ d, m, p, t }] }
//   d = date du plat, m = "S" (Menu Scolaire) | "G" (Gouters), p = plat, t = température. Jamais modifié.
//   type = "vacances" pour un fichier fait depuis « Menus vacances » (absent = menu scolaire).
export async function listerEpack(mois, type = "") {
  const snap = await getDocs(query(collection(db, "epackHistorique"), where("mois", "==", mois)));
  return snap.docs.map((d) => ({ id: d.id, ...clean(d.data()) })).filter((x) => (x.type || "") === type)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
export async function creerEpack(id, entree) {
  await setDoc(doc(db, "epackHistorique", id), { mois: entree.mois, date: entree.date, nb: entree.nb, lignes: entree.lignes,
    ...(entree.type ? { type: entree.type } : {}), maj: serverTimestamp() });
}
export async function supprimerEpack(id) {
  await deleteDoc(doc(db, "epackHistorique", id));
}

// ---------------------------------------------------------------------------
// Suivi des achats EGalim (réservé au compte acheteur, voir firestore.rules) — format dans js/achats/egalim.js.
//   achats/{AAAA-MM-JJ_xxxxxxxx}   une facture : date, fournisseur, lignes [{ c, d, ht, l }], hist?, exporte?
//   achatsConfig/params            fournisseurs (liste), cantineId (identifiant Ma cantine)
const cacheAchats = new Map(); // année -> factures
const docAchat = (f) => ({
  date: f.date, fournisseur: f.fournisseur, lignes: f.lignes,
  ...(f.hist ? { hist: true } : {}), ...(f.exporte ? { exporte: f.exporte } : {}), maj: serverTimestamp(),
});
const oublierAchats = (date) => cacheAchats.delete(Number(String(date).slice(0, 4)));

export async function chargerAchatsPeriode(debut, fin) {
  const snap = await getDocs(query(collection(db, "achats"), where("date", ">=", debut), where("date", "<=", fin)));
  return snap.docs.map((d) => ({ id: d.id, ...clean(d.data()) })).sort((a, b) => (a.id < b.id ? -1 : 1));
}
export async function chargerAchats(annee, { force = false } = {}) {
  if (!force && cacheAchats.has(annee)) return cacheAchats.get(annee);
  const l = await chargerAchatsPeriode(`${annee}-01-01`, `${annee}-12-31`);
  cacheAchats.set(annee, l);
  return l;
}
export async function enregistrerFacture(f) {
  await setDoc(doc(db, "achats", f.id), docAchat(f));
  oublierAchats(f.date);
}
/** Retire des lignes : `parFacture` = Map(facture → indices à retirer). Facture vide = supprimée. */
export async function supprimerLignesAchats(parFacture) {
  const ops = [];
  for (const [f, indices] of parFacture) {
    const reste = f.lignes.filter((_, i) => !indices.has(i));
    ops.push(reste.length ? ["set", doc(db, "achats", f.id), docAchat({ ...f, lignes: reste })] : ["del", doc(db, "achats", f.id)]);
  }
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const [op, ref, data] of ops.slice(i, i + 400)) op === "del" ? batch.delete(ref) : batch.set(ref, data);
    await batch.commit();
  }
  for (const [f] of parFacture) oublierAchats(f.date);
}
/** Note la date d'export « Ma cantine » sur les factures exportées. */
export async function marquerExportees(factures, date) {
  for (let i = 0; i < factures.length; i += 400) {
    const batch = writeBatch(db);
    for (const f of factures.slice(i, i + 400)) batch.set(doc(db, "achats", f.id), docAchat({ ...f, exporte: date }));
    await batch.commit();
  }
  for (const f of factures) oublierAchats(f.date);
}
export async function chargerConfigAchats() {
  const snap = await getDoc(doc(db, "achatsConfig", "params"));
  return snap.exists() ? clean(snap.data()) : null;
}
export async function enregistrerConfigAchats(cfg) {
  await setDoc(doc(db, "achatsConfig", "params"), { fournisseurs: cfg.fournisseurs, cantineId: cfg.cantineId, maj: serverTimestamp() });
}
//   achatsArticles/params          articles déjà achetés (saisie intelligente de la désignation), voir js/achats/articles.js
/** Liste des articles, ou null si elle n'a encore jamais été enregistrée. */
export async function chargerArticlesAchats() {
  const snap = await getDoc(doc(db, "achatsArticles", "params"));
  return snap.exists() ? normaliserArticles(snap.data().articles) : null;
}
export async function enregistrerArticlesAchats(articles) {
  await setDoc(doc(db, "achatsArticles", "params"), { articles: normaliserArticles(articles).slice(0, MAX_ARTICLES), maj: serverTimestamp() });
}

// ---------------------------------------------------------------------------
// France Agrimer (compte acheteur seulement, voir firestore.rules) — calculs dans js/agrimer/calcul.js.
//   agrimer/{AAAA-MM-JJ}   effectifs du jour : b1..b3 (Bourg), e1..e3 (Elizaberry), p1..p3 (Port) ; jour vide = supprimé
const CHAMPS_AGRIMER = ["b1", "b2", "b3", "e1", "e2", "e3", "p1", "p2", "p3"];
const numsAgrimer = (d) => Object.fromEntries(CHAMPS_AGRIMER.map((k) => [k, Math.min(5000, Math.max(0, Math.trunc(Number(d?.[k]) || 0)))]));

export async function chargerAgrimer(debut, fin) {
  const snap = await getDocs(query(collection(db, "agrimer"), where("date", ">=", debut), where("date", "<=", fin)));
  return snap.docs.map((d) => clean(d.data())).sort(byDate);
}
/** Enregistre (ou supprime si tout est à 0) les effectifs d'un jour. */
export async function enregistrerJourAgrimer(date, valeurs) {
  const nums = numsAgrimer(valeurs);
  const ref = doc(db, "agrimer", date);
  if (Object.values(nums).every((n) => n === 0)) { await deleteDoc(ref); return null; }
  await setDoc(ref, { date, ...nums, maj: serverTimestamp() });
  return { date, ...nums };
}

// France Agrimer — quantités livrées (Bourg et Elizaberry), voir js/agrimer/quantites.js :
//   agrimerQte/{b|e}_{AAAA-MM-JJ}   { ecole, date, leg, fru, dec, lait, yao, fbl, fro } ; ligne vide = supprimée
const docQte = (d) => ({ ecole: d.ecole, date: d.date, ...valeursQte(d), maj: serverTimestamp() });
const okQte = (d) => (d?.ecole === "b" || d?.ecole === "e") && /^20\d\d-[01]\d-[0-3]\d$/.test(d?.date || "");
export async function chargerAgrimerQte(debut, fin) {
  const snap = await getDocs(query(collection(db, "agrimerQte"), where("date", ">=", debut), where("date", "<=", fin)));
  return snap.docs.map((d) => clean(d.data())).sort(byDate);
}
/** Enregistre la ligne d'une école à une date (supprimée si toutes les quantités sont à 0). */
export async function enregistrerLigneAgrimerQte(ecole, date, valeurs) {
  const ref = doc(db, "agrimerQte", idQte(ecole, date));
  if (ligneVide(valeursQte(valeurs))) { await deleteDoc(ref); return null; }
  await setDoc(ref, docQte({ ecole, date, ...valeurs }));
}
export const supprimerLigneAgrimerQte = (ecole, date) => deleteDoc(doc(db, "agrimerQte", idQte(ecole, date)));

// Récapitulatif fournisseurs (Annexe 1 FranceAgriMer), voir js/recap/modele.js — compte acheteur seulement :
//   recapConfig/params              fournisseurs (identité) + destinataires (écoles)
//   recapLignes/{b|e}_{fournisseur} lignes du tableau d'une école pour un fournisseur
const docConfigRecap = (c) => { const n = configRecap(c); return { fournisseurs: n.fournisseurs, ecoles: n.ecoles, maj: serverTimestamp() }; };
const docLignesRecap = (ecole, four, lignes) => ({ ecole, four, lignes: (lignes || []).slice(0, MAX_LIGNES).map(ligneRecap), maj: serverTimestamp() });
const okRecap = (d) => (d?.ecole === "b" || d?.ecole === "e") && /^[a-z0-9]{1,32}$/.test(d?.four || "") && Array.isArray(d?.lignes);
/** { config, lignes: [{ ecole, four, lignes }] } */
export async function chargerRecap() {
  const [c, s] = await Promise.all([getDoc(doc(db, "recapConfig", "params")), getDocs(collection(db, "recapLignes"))]);
  return { config: configRecap(c.exists() ? c.data() : null),
    lignes: s.docs.map((d) => clean(d.data())).filter(okRecap).map((d) => ({ ecole: d.ecole, four: d.four, lignes: d.lignes.map(ligneRecap) }))
      .sort((a, b) => (a.ecole + a.four < b.ecole + b.four ? -1 : 1)) };
}
export const enregistrerConfigRecap = (c) => setDoc(doc(db, "recapConfig", "params"), docConfigRecap(c));
export const enregistrerLignesRecap = (ecole, four, lignes) => setDoc(doc(db, "recapLignes", idLignes(ecole, four)), docLignesRecap(ecole, four, lignes));
/** Retire un fournisseur : réglages + ses tableaux des deux écoles. */
export async function supprimerFournisseurRecap(config, four) {
  const batch = writeBatch(db);
  batch.set(doc(db, "recapConfig", "params"), docConfigRecap({ ...config, fournisseurs: config.fournisseurs.filter((f) => f.id !== four) }));
  for (const e of ["b", "e"]) batch.delete(doc(db, "recapLignes", idLignes(e, four)));
  await batch.commit();
}
