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

/** Modèle OpenAI utilisé pour Epack (réglable dans Paramètres), commun à ce navigateur. */
export const MODELE_IA_DEFAUT = "gpt-4o-mini";
export function lireModeleIA() {
  try { return localStorage.getItem("eff.iaModele") || MODELE_IA_DEFAUT; } catch { return MODELE_IA_DEFAUT; }
}
export function enregistrerModeleIA(v) {
  try { if (v) localStorage.setItem("eff.iaModele", v); else localStorage.removeItem("eff.iaModele"); } catch { /* ignoré */ }
}
