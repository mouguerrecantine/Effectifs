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

/** IA utilisée par Epack : Google Gemini, modèle fixé dans le code (pas de réglage). */
export const MODELE_GEMINI = "gemini-2.5-flash";
const lire = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const ecrire = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignoré */ } };
/** Modèle à utiliser : celui du code, sauf si Google a dû le remplacer (modèle retiré) — remplacement mémorisé. */
export const lireModeleIA = () => lire("eff.iaModeleSecours") || MODELE_GEMINI;
export const enregistrerModeleSecours = (m) => ecrire("eff.iaModeleSecours", m && m !== MODELE_GEMINI ? m : "");
/** Adresse Google qui a accepté la clé (« studio » = AI Studio, « vertex » = Vertex AI), pour commencer par elle. */
export const lirePointIA = () => lire("eff.iaPoint");
export const enregistrerPointIA = (v) => ecrire("eff.iaPoint", v);
