// Epack : classement des plats par température (IA OpenAI) et fichier Excel importable dans Epack.
// L'appel part directement du navigateur avec la clé saisie dans Paramètres (stockée localement, jamais sur Firebase).
import { h } from "../ui.js";
import { PROFILS } from "./modele.js";

export const MODELE_DEFAUT = "gpt-4o-mini";
const URL_API = "https://api.openai.com/v1/chat/completions";

const CONSIGNES = `Tu aides une cuisine de restauration scolaire à préparer ses fiches de traçabilité (températures).
Tu reçois le menu du mois en JSON : une liste "lignes" (id, jour, rang dans le repas, plat).
Renvoie exactement la même liste, une entrée par id reçu, en ajoutant à chaque ligne sa température de distribution :
- "chaud" : servi chaud, au-dessus de 63 °C (plats cuisinés, viandes, poissons cuits, soupes, potages, veloutés, légumes ou féculents cuits servis chauds, gratins, pâtes, riz, frites…).
- "froid" : servi froid, conservé entre 0 et 6 °C (crudités, salades, entrées froides, charcuterie, poisson froid, laitages, yaourts, fromages, desserts frais, pâtisseries à la crème, compotes en coupelle…).
- "surgele" : servi congelé, entre -20 et -8 °C (glaces, sorbets, barres glacées, bûches glacées, esquimaux…).
- "ambiant" : produit stable à température ambiante qui n'a pas besoin du froid (fruit entier, biscuit sec, pain, gâteau sec, compote en gourde…).
Sers-toi du rang pour trancher (ex. « Carottes » en accompagnement = cuites, chaud ; en entrée = râpées, froid).
Mets "doute" à true seulement quand le nom est vraiment ambigu et qu'une personne devrait vérifier (ex. « Bûche maison » : pâtissière froide ou glacée ?).`;

const SCHEMA = {
  type: "object",
  properties: {
    lignes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          temperature: { type: "string", enum: ["chaud", "froid", "surgele", "ambiant"] },
          doute: { type: "boolean" },
        },
        required: ["id", "temperature", "doute"],
        additionalProperties: false,
      },
    },
  },
  required: ["lignes"],
  additionalProperties: false,
};

/** Erreur lisible pour l'utilisateur. */
export class ErreurIA extends Error {}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Délai demandé par OpenAI (« Please try again in 20s / 1.5s / 120ms / 2m3s »), en secondes. */
function delaiDemande(rep, message) {
  const h = Number(rep.headers.get("retry-after"));
  if (h > 0) return h;
  const m = /try again in\s+(?:(\d+)m)?\s*(?:([\d.]+)s)?\s*(?:(\d+)ms)?/i.exec(message || "");
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return Number(m[1] || 0) * 60 + Number(m[2] || 0) + Number(m[3] || 0) / 1000;
}

/**
 * Classe tout le menu en UNE demande. lignes = [{ id, jour, rang, plat }].
 * Renvoie Map(id → { temperature, doute }). onAttente(secondes) : OpenAI a demandé de patienter avant un nouvel essai.
 */
export async function classerAvecIA(lignes, { cle, fournisseur = "openai", modele, onAttente = () => {}, onModele = () => {} }) {
  if (!cle) throw new ErreurIA("Aucune clé API : ajoutez votre clé dans Paramètres > Clé API.");
  if (fournisseur === "gemini") return classerAvecGemini(lignes, { cle, modele: modele || "gemini-2.5-flash", onAttente, onModele });
  return classerAvecOpenAI(lignes, { cle, modele: modele || MODELE_DEFAUT, onAttente });
}

async function classerAvecOpenAI(lignes, { cle, modele, onAttente }) {
  const corpsDemande = JSON.stringify({
    model: modele || MODELE_DEFAUT,
    messages: [
      { role: "system", content: CONSIGNES },
      { role: "user", content: JSON.stringify({ lignes }) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "menu_temperatures", strict: true, schema: SCHEMA } },
  });
  for (let essai = 0; ; essai++) {
    let rep;
    try {
      rep = await fetch(URL_API, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` }, body: corpsDemande });
    } catch {
      throw new ErreurIA("Impossible de joindre OpenAI (connexion internet ?).");
    }
    let corps = null;
    try { corps = await rep.json(); } catch { /* corps vide */ }
    if (rep.ok) return lireReponse(corps);
    const err = corps?.error || {};
    const code = err.code || err.type || "";
    const detail = err.message ? ` (OpenAI : « ${err.message.slice(0, 220)} »)` : "";
    if (rep.status === 401) throw new ErreurIA("Clé API refusée par OpenAI : vérifiez-la dans Paramètres > Clé API.");
    if (rep.status === 429 && /insufficient_quota|billing/.test(`${code} ${err.type || ""}`)) {
      throw new ErreurIA("Cette clé OpenAI n'a pas de crédit (quota à 0 €) : l'API d'OpenAI n'est pas gratuite, il faut ajouter quelques euros sur platform.openai.com › Billing. En attendant, le mode manuel fonctionne.");
    }
    if (rep.status === 429) {
      const attente = delaiDemande(rep, err.message);
      if (essai < 2 && (attente === null || attente <= 65)) {
        const s = Math.ceil(attente ?? (essai ? 30 : 15));
        onAttente(s);
        await pause(s * 1000);
        continue;
      }
      throw new ErreurIA(`OpenAI limite le nombre de demandes pour cette clé : réessayez dans quelques minutes.${detail}`);
    }
    if (rep.status === 404 || code === "model_not_found") throw new ErreurIA(`Modèle « ${modele} » indisponible pour cette clé : changez-le dans Paramètres > Clé API.${detail}`);
    throw new ErreurIA(`OpenAI a répondu par une erreur (${rep.status})${detail || "."}`);
  }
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
        propertyOrdering: ["id", "temperature", "doute"],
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

async function classerAvecGemini(lignes, { cle, modele, onAttente, onModele }) {
  const corpsDemande = JSON.stringify({
    systemInstruction: { parts: [{ text: CONSIGNES }] },
    contents: [{ role: "user", parts: [{ text: JSON.stringify({ lignes }) }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA_GEMINI, temperature: 0 },
  });
  let modeleEssaye = modele, changeModele = false;
  for (let essai = 0; ; essai++) {
    let rep;
    try {
      rep = await fetch(`${URL_GEMINI}/models/${encodeURIComponent(modeleEssaye)}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": cle }, body: corpsDemande });
    } catch {
      throw new ErreurIA("Impossible de joindre Google Gemini (connexion internet ?).");
    }
    let corps = null;
    try { corps = await rep.json(); } catch { /* corps vide */ }
    if (rep.ok) return lireReponseGemini(corps);
    const err = corps?.error || {};
    const message = err.message || "";
    const detail = message ? ` (Google : « ${message.slice(0, 220)} »)` : "";
    const raison = (err.details || []).map((d) => d.reason).filter(Boolean).join(" ");
    if (/API_KEY_INVALID|API key not valid/i.test(`${raison} ${message}`) || rep.status === 401) throw new ErreurIA("Clé API refusée par Google : vérifiez-la dans Paramètres > Clé API (elle commence par « AIza »).");
    if (rep.status === 403) throw new ErreurIA(`Google refuse l'accès avec cette clé : vérifiez qu'elle a été créée sur aistudio.google.com (API Gemini activée).${detail}`);
    if (rep.status === 404 && !changeModele) {
      // Modèle inconnu ou retiré : on prend le meilleur modèle « flash » disponible pour cette clé
      const autre = await meilleurModeleGemini(cle);
      if (autre && autre !== modeleEssaye) { modeleEssaye = autre; changeModele = true; onModele(autre); continue; }
      throw new ErreurIA(`Modèle « ${modeleEssaye} » indisponible : changez-le dans Paramètres > Clé API.${detail}`);
    }
    if (rep.status === 429 || rep.status === 503) {
      const retry = (err.details || []).find((d) => d.retryDelay)?.retryDelay;
      const attente = retry ? parseFloat(retry) : delaiDemande(rep, message);
      const parJour = /per ?day|PerDay/i.test(message);
      if (!parJour && essai < 2 && (attente === null || attente <= 65)) {
        const s = Math.ceil(attente ?? (essai ? 30 : 15));
        onAttente(s);
        await pause(s * 1000);
        continue;
      }
      throw new ErreurIA(parJour
        ? `Limite gratuite du jour atteinte pour cette clé Gemini : réessayez demain, ou choisissez un autre modèle dans Paramètres.${detail}`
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

function lireReponse(corps) {
  const choix = corps?.choices?.[0];
  if (choix?.message?.refusal) throw new ErreurIA("L'IA a refusé de répondre. Utilisez le mode manuel.");
  if (choix?.finish_reason === "length") throw new ErreurIA("Réponse de l'IA coupée (menu trop long) : réessayez.");
  let donnees;
  try { donnees = JSON.parse(choix?.message?.content || ""); } catch { throw new ErreurIA("Réponse de l'IA illisible : réessayez."); }
  const out = new Map();
  for (const p of donnees.lignes || []) {
    if (["chaud", "froid", "surgele", "ambiant"].includes(p.temperature)) out.set(p.id, { temperature: p.temperature, doute: !!p.doute });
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
