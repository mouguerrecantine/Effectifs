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
