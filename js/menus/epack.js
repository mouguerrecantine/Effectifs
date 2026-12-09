// Epack : classement des plats par température (IA OpenAI) et fichier Excel importable dans Epack.
// L'appel part directement du navigateur avec la clé saisie dans Paramètres (stockée localement, jamais sur Firebase).
import { h } from "../ui.js";
import { PROFILS } from "./modele.js";

export const MODELE_DEFAUT = "gpt-4o-mini";
const URL_API = "https://api.openai.com/v1/chat/completions";

const CONSIGNES = `Tu aides une cuisine de restauration scolaire à préparer ses fiches de traçabilité (températures).
Pour chaque plat du menu, indique sa température de distribution :
- "chaud" : servi chaud, au-dessus de 63 °C (plats cuisinés, viandes, poissons cuits, soupes, potages, veloutés, légumes ou féculents cuits servis chauds, gratins, pâtes, riz, frites…).
- "froid" : servi froid, conservé entre 0 et 6 °C (crudités, salades, entrées froides, charcuterie, poisson froid, laitages, yaourts, fromages, desserts frais, pâtisseries à la crème, compotes en coupelle…).
- "surgele" : servi congelé, entre -20 et -8 °C (glaces, sorbets, barres glacées, bûches glacées, esquimaux…).
- "ambiant" : produit stable à température ambiante qui n'a pas besoin du froid (fruit entier, biscuit sec, pain, gâteau sec, compote en gourde…).
"rang" précise la place du plat dans le repas (entrée, plat, accompagnement, dessert) : sers-t'en pour trancher (ex. « Carottes » en accompagnement = chaud, en entrée = râpées, froid).
Mets "doute" à true seulement quand le nom est vraiment ambigu et qu'une personne devrait vérifier (ex. « Bûche maison » : pâtissière froide ou glacée ?). Réponds pour chaque identifiant "i" reçu, sans en oublier.`;

const SCHEMA = {
  type: "object",
  properties: {
    plats: {
      type: "array",
      items: {
        type: "object",
        properties: {
          i: { type: "integer" },
          temperature: { type: "string", enum: ["chaud", "froid", "surgele", "ambiant"] },
          doute: { type: "boolean" },
        },
        required: ["i", "temperature", "doute"],
        additionalProperties: false,
      },
    },
  },
  required: ["plats"],
  additionalProperties: false,
};

/** Erreur lisible pour l'utilisateur. */
export class ErreurIA extends Error {}

/**
 * Classe des plats. plats = [{ i, t, rang }]. Renvoie Map(i → { temperature, doute }).
 */
export async function classerAvecIA(plats, { cle, modele = MODELE_DEFAUT }) {
  if (!cle) throw new ErreurIA("Aucune clé API : ajoutez votre clé OpenAI dans Paramètres > Clé API.");
  let rep;
  try {
    rep = await fetch(URL_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
      body: JSON.stringify({
        model: modele || MODELE_DEFAUT,
        messages: [
          { role: "system", content: CONSIGNES },
          { role: "user", content: JSON.stringify({ plats }) },
        ],
        response_format: { type: "json_schema", json_schema: { name: "temperatures", strict: true, schema: SCHEMA } },
      }),
    });
  } catch {
    throw new ErreurIA("Impossible de joindre OpenAI (connexion internet ?).");
  }
  let corps = null;
  try { corps = await rep.json(); } catch { /* corps vide */ }
  if (!rep.ok) {
    const code = corps?.error?.code || "";
    if (rep.status === 401) throw new ErreurIA("Clé API refusée par OpenAI : vérifiez-la dans Paramètres > Clé API.");
    if (rep.status === 429 && code === "insufficient_quota") throw new ErreurIA("Cette clé OpenAI n'a plus de crédit (quota épuisé). Ajoutez du crédit sur platform.openai.com ou utilisez le mode manuel.");
    if (rep.status === 429) throw new ErreurIA("Trop de demandes envoyées à OpenAI : réessayez dans une minute.");
    if (rep.status === 404 || code === "model_not_found") throw new ErreurIA(`Modèle « ${modele} » indisponible pour cette clé : changez-le dans Paramètres > Clé API.`);
    throw new ErreurIA(`OpenAI a répondu par une erreur (${rep.status}) : ${corps?.error?.message || "inconnue"}`);
  }
  const choix = corps?.choices?.[0];
  if (choix?.message?.refusal) throw new ErreurIA("L'IA a refusé de répondre. Utilisez le mode manuel.");
  let donnees;
  try { donnees = JSON.parse(choix?.message?.content || ""); } catch { throw new ErreurIA("Réponse de l'IA illisible : réessayez."); }
  const out = new Map();
  for (const p of donnees.plats || []) {
    if (["chaud", "froid", "surgele", "ambiant"].includes(p.temperature)) out.set(p.i, { temperature: p.temperature, doute: !!p.doute });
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
