// Epack : classement des plats par température (IA Google Gemini) et fichier Excel importable dans Epack.
// L'appel part directement du navigateur avec la clé saisie dans Paramètres (stockée localement, jamais sur Firebase).
import { h } from "../ui.js";
import { PROFILS } from "./modele.js";


const CONSIGNES = `Tu aides une cuisine de restauration scolaire à préparer ses fiches de traçabilité (températures).
Tu reçois le menu du mois en JSON : une liste "lignes" (id, jour, rang dans le repas, plat).
Renvoie exactement la même liste, une entrée par id reçu, en ajoutant à chaque ligne sa température de distribution :
- "chaud" : servi chaud, au-dessus de 63 °C (plats cuisinés, viandes, poissons cuits, soupes, potages, veloutés, légumes ou féculents cuits servis chauds, gratins, pâtes, riz, frites…).
- "froid" : servi froid, conservé entre 0 et 6 °C (crudités, salades, entrées froides, charcuterie, poisson froid, laitages, yaourts, fromages, desserts frais, pâtisseries à la crème, compotes en coupelle…).
- "surgele" : servi congelé, entre -20 et -8 °C (glaces, sorbets, barres glacées, bûches glacées, esquimaux…).
- "ambiant" : produit stable à température ambiante qui n'a pas besoin du froid (fruit entier, biscuit sec, pain, gâteau sec, compote en gourde…).
Sers-toi du rang pour trancher (ex. « Carottes » en accompagnement = cuites, chaud ; en entrée = râpées, froid).
Mets "doute" à true seulement quand le nom est vraiment ambigu et qu'une personne devrait vérifier (ex. « Bûche maison » : pâtissière froide ou glacée ?).`;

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
const SCHEMA_GEMINI = {
  type: "OBJECT",
  properties: {
    lignes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "INTEGER" },
          temperature: { type: "STRING", enum: ["chaud", "froid", "surgele", "ambiant"] },
          doute: { type: "BOOLEAN" },
        },
        required: ["id", "temperature", "doute"],
      },
    },
  },
  required: ["lignes"],
};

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
 * Classe tout le menu en UNE demande à Google Gemini. lignes = [{ id, jour, rang, plat }].
 * Renvoie Map(id → { temperature, doute }).
 * onAttente(s) : Google demande de patienter ; onModele(m) : modèle remplacé ; onPoint(p) : adresse qui a accepté la clé.
 */
export async function classerAvecIA(lignes, { cle, modele, point = "", onAttente = () => {}, onModele = () => {}, onPoint = () => {} }) {
  if (!cle) throw new ErreurIA("Aucune clé API : ajoutez votre clé Gemini dans Paramètres > Clé API.");
  const corpsDemande = JSON.stringify({
    systemInstruction: { parts: [{ text: CONSIGNES }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify({ lignes }) }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA_GEMINI, temperature: 0 },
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
      refus += detail;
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
  if (corps?.promptFeedback?.blockReason) throw new ErreurIA("Gemini a refusé de répondre. Utilisez le mode manuel.");
  const cand = corps?.candidates?.[0];
  if (cand?.finishReason === "MAX_TOKENS") throw new ErreurIA("Réponse de l'IA coupée (menu trop long) : réessayez.");
  const texte = (cand?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join("");
  let donnees;
  try { donnees = JSON.parse(texte.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { throw new ErreurIA("Réponse de l'IA illisible : réessayez."); }
  const out = new Map();
  for (const p of donnees.lignes || []) {
    if (["chaud", "froid", "surgele", "ambiant"].includes(p.temperature)) out.set(Number(p.id), { temperature: p.temperature, doute: !!p.doute });
  }
  return out;
}

// ---------- Fichier Excel (format de la matrice Epack) ----------
const serieExcel = (iso) => {
  const [a, m, j] = iso.split("-").map(Number);
  return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000;
};

async function chargerXLSX() {
  if (!window.XLSX) await new Promise((ok, ko) => document.head.append(h("script", { src: "js/vendor/xlsx.full.min.js", onload: ok, onerror: ko })));
  return window.XLSX;
}

/**
 * lignes = [{ date: "AAAA-MM-JJ", menu: "Menu Scolaire" | "Gouters", plat, temp }]. Télécharge le fichier.
 * Feuille 1 : en-têtes sur 2 lignes (comme la matrice), une ligne par plat. Feuille « Worksheet » : réglages Epack.
 */
export async function telechargerEpack(lignes, nomFichier) {
  const X = await chargerXLSX();
  const aoa = [
    ["", "", "", "ETIQUETTES PRODUITS", "TEMPERATURE DE DISTRIBUTION", "", "PLAT TEMOIN", "Déconditionnement", "", "", "TEMPERATURE LIVRAISON PLAT", "", "", "", "ETIQUETTES LIVRAISONS", "", ""],
    ["MENU", "Date", "Plat / Recette", "DLC", "Temp. MINI", "Temp. MAX", "Durée de conservation", "Temp. Mini", "Temp. Max", "Temp. Limite",
      "Temp. Départ Min", "Temp. Départ Max", "Temp. Arrivée Min", "Temp. Arrivée Max", "Temp. Mini", "Temp. Max", "DLC"],
  ];
  for (const l of lignes) {
    const [mini, maxi] = PROFILS[l.temp] || PROFILS.froid;
    aoa.push([l.menu, serieExcel(l.date), l.plat, 3, mini, maxi, 7, null, null, null, mini, maxi, mini, maxi, mini, maxi, -1]);
  }
  const ws = X.utils.aoa_to_sheet(aoa);
  for (let r = 2; r < aoa.length; r++) {
    const c = ws[X.utils.encode_cell({ r, c: 1 })];
    if (c) { c.t = "n"; c.z = "mm-dd-yy"; }
  }
  ws["!merges"] = ["E1:F1", "H1:J1", "K1:N1", "O1:Q1"].map((x) => X.utils.decode_range(x));
  ws["!cols"] = [17.6, 28.3, 42.3, 20.1, 17.1, 9.1, 23.3, 17.1, 11.4, 12.6, 19.3, 17.4, 17.7, 9.1, 17.1, 11.4, 15.7].map((wch) => ({ wch }));
  const ws2 = X.utils.aoa_to_sheet([["stickers", 2], ["frozen"], ["productProd"], ["productionTemp"], ["serviceTemp"], ["platTemoin"], ["stickerDelivery"], ["delivery"]]);
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, "Feuil1");
  X.utils.book_append_sheet(wb, ws2, "Worksheet");
  X.writeFile(wb, nomFichier);
}

/** Nom du fichier : epack_decembre_2026.xlsx */
export function nomFichierEpack(mois) {
  const noms = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
  return `epack_${noms[Number(mois.slice(5)) - 1]}_${mois.slice(0, 4)}.xlsx`;
}

/** Trois petits points qui sautillent (chargement). */
export const pointsAttente = () => h("span", { class: "points-attente", "aria-label": "Chargement" }, h("i"), h("i"), h("i"));
