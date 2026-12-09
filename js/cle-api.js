// Clé API saisie par l'utilisateur (Paramètres). Stockée UNIQUEMENT dans ce navigateur (localStorage),
// séparément pour chaque compte (UID). Jamais envoyée à Firebase ni incluse dans les sauvegardes.
const cle = (uid) => `eff.cleApi.${uid || "anonyme"}`;

export function lireCleApi(uid) {
  try { return localStorage.getItem(cle(uid)) || ""; } catch { return ""; }
}
export function enregistrerCleApi(uid, valeur) {
  try { localStorage.setItem(cle(uid), valeur); return true; } catch { return false; }
}
export function supprimerCleApi(uid) {
  try { localStorage.removeItem(cle(uid)); } catch { /* ignoré */ }
}
/** Affichage masqué : « ••••••••abcd ». */
export const masquerCle = (v) => (v ? `${"•".repeat(Math.min(12, Math.max(4, v.length - 4)))}${v.slice(-4)}` : "");

/** Fournisseurs d'IA possibles pour Epack. */
export const FOURNISSEURS = {
  openai: { l: "OpenAI", defaut: "gpt-4o-mini", aide: "clé « sk-… » (payante, quelques centimes)" },
  gemini: { l: "Google Gemini", defaut: "gemini-2.5-flash", aide: "clé « AIza… » (gratuite sur aistudio.google.com)" },
};
/** Devine le fournisseur d'après la clé : Google = « AIza… », OpenAI = « sk-… ». */
export const detecterFournisseur = (cleApi) => (/^AIza/.test(cleApi || "") ? "gemini" : "openai");

const lire = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const ecrire = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignoré */ } };

/** Choix enregistré : "" = automatique (d'après la clé), "openai" ou "gemini". */
export const lireChoixFournisseur = () => (FOURNISSEURS[lire("eff.iaFournisseur")] ? lire("eff.iaFournisseur") : "");
export const enregistrerChoixFournisseur = (v) => ecrire("eff.iaFournisseur", FOURNISSEURS[v] ? v : "");
/** Fournisseur effectif pour ce compte. */
export const lireFournisseurIA = (uid) => lireChoixFournisseur() || detecterFournisseur(lireCleApi(uid));

/** Modèle utilisé pour chaque fournisseur (réglable dans Paramètres), commun à ce navigateur. */
const cleModele = (f) => (f === "gemini" ? "eff.iaModele.gemini" : "eff.iaModele");
export const MODELE_IA_DEFAUT = FOURNISSEURS.openai.defaut;
export const lireModeleIA = (f = "openai") => lire(cleModele(f)) || FOURNISSEURS[f]?.defaut || MODELE_IA_DEFAUT;
export function enregistrerModeleIA(f, v) {
  ecrire(cleModele(f), v && v !== FOURNISSEURS[f]?.defaut ? v : "");
}
