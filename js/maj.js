// Mises à jour automatiques : enregistre le service worker et recharge l'application
// quand une nouvelle version est publiée (fichier version.json modifié à chaque mise en ligne).
import { toast } from "./ui.js";

// ⚠️ Doit être identique à version.json (les deux sont changés à chaque mise en ligne).
// Si le serveur annonce une autre version que celle du code chargé (ancienne copie restée en cache), on recharge.
export const VERSION = "2026-12-09.12";
const INTERVALLE = 5 * 60 * 1000; // vérification toutes les 5 minutes (+ au retour sur la fenêtre)
let actuelle = VERSION;
let enCours = false;

/** Vrai si a (« AAAA-MM-JJ.n ») est plus récente que b. */
function plusRecente(a, b) {
  const p = (v) => { const m = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(v || ""); return m ? [m[1], Number(m[2])] : null; };
  const x = p(a), y = p(b);
  if (!x || !y) return false;
  return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1];
}

async function lireVersion() {
  const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
  if (!r.ok) throw new Error("version.json " + r.status);
  return (await r.json()).version;
}

/** avantRecharge : enregistre la saisie en attente ; occupe : vrai si l'utilisateur est en train de taper. */
export function demarrerMisesAJour({ avantRecharge = async () => {}, occupe = () => false } = {}) {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch((e) => console.warn("Service worker :", e));
  }
  const verifier = async () => {
    if (enCours || document.visibilityState !== "visible") return;
    enCours = true;
    try {
      const v = await lireVersion();
      if (plusRecente(v, actuelle)) {
        if (occupe()) return; // on réessaiera à la prochaine vérification
        // Anti-boucle : une seule tentative par version et par minute (le temps que GitHub Pages diffuse les fichiers).
        let derniere = null;
        try { derniere = JSON.parse(sessionStorage.getItem("eff.maj") || "null"); } catch { /* ignoré */ }
        if (derniere?.v === v && Date.now() - derniere.t < 60000) return;
        try { sessionStorage.setItem("eff.maj", JSON.stringify({ v, t: Date.now() })); } catch { /* ignoré */ }
        await avantRecharge();
        toast("Nouvelle version du site : mise à jour…");
        setTimeout(() => location.reload(), 1200);
        return;
      }
    } catch { /* hors ligne : on réessaiera */ } finally { enCours = false; }
  };
  verifier();
  setInterval(verifier, INTERVALLE);
  document.addEventListener("visibilitychange", verifier);
  window.addEventListener("focus", verifier);
}
