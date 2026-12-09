// Client Google Gemini commun (Epack, règles diet) : appel direct depuis le navigateur avec la clé
// saisie dans Paramètres (stockée localement, jamais sur Firebase). AI Studio (clés « AIza… ») ou Vertex AI (« AQ.… »).
/** Erreur lisible pour l'utilisateur. */
export class ErreurIA extends Error {}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Délai demandé par le serveur (« Please try again in 20s / 1.5s / 120ms / 2m3s »), en secondes. */
function delaiDemande(rep, message) {
  const h = Number(rep.headers.get("retry-after"));
  if (h > 0) return h;
  const m = /try again in\s+(?:(\d+)m)?\s*(?:([\d.]+)s)?\s*(?:(\d+)ms)?/i.exec(message || "");
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return Number(m[1] || 0) * 60 + Number(m[2] || 0) + Number(m[3] || 0) / 1000;
}

// ---------- Google Gemini (API native, clé « AIza… », offre gratuite) ----------
const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta";
/** Modèle « flash » le plus récent proposé à cette clé (si le modèle réglé n'existe pas ou plus). */
async function meilleurModeleGemini(cle) {
  try {
    const rep = await fetch(`${URL_GEMINI}/models?pageSize=200`, { headers: { "x-goog-api-key": cle } });
    if (!rep.ok) return null;
    const noms = ((await rep.json()).models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/lite|image|tts|live|audio|thinking|exp|preview|\d{3}$/.test(n));
    const version = (n) => Number(/^gemini-([\d.]+)/.exec(n)[1]);
    noms.sort((a, b) => version(b) - version(a) || a.length - b.length);
    return noms[0] || null;
  } catch { return null; }
}

/** Adresses Google qui acceptent une clé API : AI Studio (clés « AIza… ») et Vertex AI (clés « AQ.… »). */
const POINTS = {
  studio: (m) => `${URL_GEMINI}/models/${encodeURIComponent(m)}:generateContent`,
  vertex: (m) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(m)}:generateContent`,
};

/**
 * UNE demande à Google Gemini : consignes (texte), schéma de réponse (format Gemini), données (objet envoyé en JSON).
 * Renvoie l'objet JSON répondu.
 * opts : { cle, modele, point, onAttente(s) : Google demande de patienter, onModele(m) : modèle remplacé,
 *          onPoint(p) : adresse qui a accepté la clé }.
 */
export async function demanderGemini(consignes, schema, donnees, { cle, modele, point = "", onAttente = () => {}, onModele = () => {}, onPoint = () => {} }) {
  if (!cle) throw new ErreurIA("Aucune clé API : ajoutez votre clé Gemini dans Paramètres > Clé API.");
  const corpsDemande = JSON.stringify({
    systemInstruction: { parts: [{ text: consignes }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify(donnees) }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
  });
  // Ordre d'essai : l'adresse qui a déjà marché, sinon d'après la forme de la clé
  const ordre = point === "vertex" || (!point && /^AQ\./.test(cle)) ? ["vertex", "studio"] : ["studio", "vertex"];
  let iPoint = 0, modeleEssaye = modele, changeModele = false, refus = "";
  for (let essai = 0; ; essai++) {
    const ici = ordre[iPoint];
    let rep;
    try {
      rep = await fetch(POINTS[ici](modeleEssaye), { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cle }, body: corpsDemande });
    } catch {
      throw new ErreurIA("Impossible de joindre Google Gemini (connexion internet ?).");
    }
    let corps = null;
    try { corps = await rep.json(); } catch { /* corps vide */ }
    if (corps && Array.isArray(corps)) corps = corps[0]; // certaines erreurs arrivent dans un tableau
    if (rep.ok) { onPoint(ici); return lireReponseGemini(corps); }
    const err = corps?.error || {};
    const message = err.message || "";
    const detail = message ? ` (Google : « ${message.slice(0, 220)} »)` : "";
    const raison = (err.details || []).map((d) => d.reason).filter(Boolean).join(" ");
    const cleRefusee = rep.status === 401 || rep.status === 403 || /API_KEY_INVALID|API key not valid|API keys are not supported|SERVICE_DISABLED|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(`${raison} ${message}`);
    if (cleRefusee) {
      if (!refus.includes(detail)) refus += detail; // même message des deux côtés : une seule fois
      if (iPoint < ordre.length - 1) { iPoint++; continue; } // la clé est peut-être faite pour l'autre adresse Google
      throw new ErreurIA(`Clé refusée par Google : vérifiez-la dans Paramètres > Clé API (créée sur aistudio.google.com, API Gemini activée).${refus}`);
    }
    if (rep.status === 404 && !changeModele && ici === "studio") {
      // Modèle retiré : on prend le meilleur modèle « flash » disponible pour cette clé
      const autre = await meilleurModeleGemini(cle);
      if (autre && autre !== modeleEssaye) { modeleEssaye = autre; changeModele = true; onModele(autre); continue; }
    }
    if (rep.status === 404) throw new ErreurIA(`Modèle « ${modeleEssaye} » indisponible pour cette clé.${detail}`);
    if (rep.status === 429 || rep.status === 503) {
      const retry = (err.details || []).find((d) => d.retryDelay)?.retryDelay;
      const attente = retry ? parseFloat(retry) : delaiDemande(rep, message);
      const parJour = /per ?day|PerDay/i.test(message);
      if (!parJour && essai < 3 && (attente === null || attente <= 65)) {
        const s = Math.ceil(attente ?? 15);
        onAttente(s);
        await pause(s * 1000);
        continue;
      }
      throw new ErreurIA(parJour
        ? `Limite gratuite du jour atteinte pour cette clé Gemini : réessayez demain.${detail}`
        : `Google limite le nombre de demandes pour cette clé gratuite : réessayez dans quelques minutes.${detail}`);
    }
    throw new ErreurIA(`Google Gemini a répondu par une erreur (${rep.status})${detail || "."}`);
  }
}

function lireReponseGemini(corps) {
  if (corps?.promptFeedback?.blockReason) throw new ErreurIA("Gemini a refusé de répondre : réessayez.");
  const cand = corps?.candidates?.[0];
  if (cand?.finishReason === "MAX_TOKENS") throw new ErreurIA("Réponse de l'IA coupée (menu trop long) : réessayez.");
  const texte = (cand?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join("");
  try { return JSON.parse(texte.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { throw new ErreurIA("Réponse de l'IA illisible : réessayez."); }
}
