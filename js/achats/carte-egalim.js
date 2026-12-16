// Carte « Achats EGalim » du tableau de bord (les deux comptes ; bouton de saisie pour l'acheteur seulement) : deux anneaux concentriques
// (durables EGalim à l'extérieur, bio à l'intérieur) avec un repère à l'objectif, et au centre
// le coût moyen des denrées par repas. Lecture d'un coup d'œil.
import { h, icon, eur, pct } from "../ui.js";
import { short } from "../dates.js";
import { OBJECTIF_BIO, OBJECTIF_DURABLE } from "./egalim.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, ...enfants) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...enfants.flat(Infinity).filter(Boolean));
  return el;
};
const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const borne = (v) => Math.min(1, Math.max(0, v || 0));

const TAILLE = 240, C = TAILLE / 2, EP = 17; // taille du dessin, centre, épaisseur des anneaux
const ANNEAUX = [
  { k: "pDurable", l: "Produits durables EGalim", court: "Durables EGalim", obj: OBJECTIF_DURABLE, r: 104, c1: "#fbbf24", c2: "#fb923c", var: "--c-vacances" },
  { k: "pBio", l: "Produits bio", court: "Bio", obj: OBJECTIF_BIO, r: 79, c1: "#34d399", c2: "#22d3ee", var: "--c-gouters" },
];

/** Anime un montant en euros de 0 à `v`. */
function compterEuros(el, v, duree = 1100) {
  if (v == null) { el.textContent = "–"; return; }
  if (reduit()) { el.textContent = eur(v); return; }
  const debut = performance.now();
  const pas = (t) => {
    const p = Math.min(1, (t - debut) / duree);
    el.textContent = eur(v * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

function anneau(a, i, v) {
  const circ = 2 * Math.PI * a.r;
  const id = `eg-grad-${a.k}`;
  const arc = svg("circle", {
    cx: C, cy: C, r: a.r, fill: "none", stroke: `url(#${id})`, "stroke-width": EP, "stroke-linecap": "round",
    "stroke-dasharray": circ, "stroke-dashoffset": circ, transform: `rotate(-90 ${C} ${C})`, class: "eg-arc",
    style: `transition-delay:${0.15 + i * 0.18}s`,
  }, svg("title", {}, `${a.l} : ${pct(v)} (objectif ${pct(a.obj, 0)})`));
  // Repère de l'objectif : petit trait clair qui traverse l'anneau.
  const ang = a.obj * 2 * Math.PI - Math.PI / 2;
  const pt = (r) => [C + r * Math.cos(ang), C + r * Math.sin(ang)];
  const [x1, y1] = pt(a.r - EP / 2 - 3), [x2, y2] = pt(a.r + EP / 2 + 3);
  const repere = svg("g", { class: "eg-obj", style: `animation-delay:${0.9 + i * 0.18}s` },
    svg("line", { x1, y1, x2, y2, class: "eg-obj-fond" }),
    svg("line", { x1, y1, x2, y2, class: "eg-obj-trait" }),
    svg("title", {}, `Objectif ${pct(a.obj, 0)}`));
  const lancer = () => arc.setAttribute("stroke-dashoffset", circ * (1 - borne(v)));
  return {
    defs: svg("linearGradient", { id, x1: "0", y1: "0", x2: "1", y2: "1" },
      svg("stop", { offset: "0%", "stop-color": a.c1 }), svg("stop", { offset: "100%", "stop-color": a.c2 })),
    els: [svg("circle", { cx: C, cy: C, r: a.r, fill: "none", stroke: a.c1, "stroke-width": EP, class: "eg-piste" }), arc, repere],
    lancer,
  };
}

/** Pastille « ✓ atteint » / « encore x pts ». */
function etat(v, obj) {
  if (v == null) return h("span", { class: "eg-etat" }, "–");
  const ok = v >= obj;
  return h("span", { class: `eg-etat ${ok ? "ok" : "ko"}` },
    ok ? `✓ objectif atteint` : `encore ${String(Math.round((obj - v) * 1000) / 10).replace(".", ",")} pts`);
}

/**
 * Carte du tableau de bord.
 * @param {object|null|"refus"} res  résultat de calculerBilanAchats (null = aucune facture, "refus" = règles non publiées)
 */
export function carteEgalim(res, year, { acheteur = true } = {}) {
  const tete = (hint) => h("div", { class: "card-head" },
    h("h2", {}, "Achats EGalim"), hint ? h("span", { class: "hint" }, hint) : null);
  if (!res || res === "refus") {
    return h("div", { class: "card eg-carte" }, tete(String(year)),
      h("div", { class: "eg-vide" }, h("div", { class: "ico", html: icon("facture").innerHTML }),
        h("p", {}, res === "refus"
          ? "Les achats ne sont pas encore autorisés : recollez les règles de sécurité dans Firebase (Paramètres)."
          : `Aucune facture saisie en ${year}. Le bio, les produits durables et le coût par repas s'afficheront ici.`),
        res === "refus" ? h("a", { class: "btn", href: "#/parametres" }, "Paramètres")
          : acheteur ? h("a", { class: "btn primary", href: "#/achats-saisie" }, "Saisir une facture") : null));
  }
  const t = res.total;
  const parts = ANNEAUX.map((a, i) => anneau(a, i, t[a.k]));
  const dessin = svg("svg", { viewBox: `0 0 ${TAILLE} ${TAILLE}`, class: "eg-svg", role: "img",
    "aria-label": `Bio ${pct(t.pBio)}, durables EGalim ${pct(t.pDurable)}, coût des denrées ${t.coutRepas == null ? "–" : eur(t.coutRepas)} par repas` },
  svg("defs", {}, parts.map((p) => p.defs)), parts.map((p) => p.els));

  const montant = h("div", { class: "eg-montant" }, "0,00 €");
  const centre = h("div", { class: "eg-centre" },
    h("span", { class: "eg-centre-l" }, "Coût denrées"),
    montant,
    h("span", { class: "eg-centre-s" }, "par repas HT"),
    t.coutRepasTtc != null ? h("span", { class: "eg-centre-ttc" }, `${eur(t.coutRepasTtc)} TTC`) : null);

  const legende = h("div", { class: "eg-legende" }, [...ANNEAUX].reverse().map((a) => h("div", { class: "eg-item", style: { "--eg": `var(${a.var})` } },
    h("div", { class: "eg-item-l" }, h("span", { class: "eg-point", style: { background: `linear-gradient(135deg, ${a.c1}, ${a.c2})` } }), a.court),
    h("div", { class: "eg-item-v" }, pct(t[a.k])),
    h("div", { class: "eg-item-o" }, `objectif ${pct(a.obj, 0)}`),
    etat(t[a.k], a.obj))));

  const carte = h("div", { class: "card eg-carte" },
    tete(`${year} · au ${short(res.arret)}`),
    h("div", { class: "eg-anneau" }, dessin, centre),
    legende,
    h("a", { class: "eg-lien", href: "#/bilan?onglet=achats" }, `${eur(t.total)} d'achats HT · détail dans le bilan →`));

  // Animation une fois la carte affichée.
  const go = () => { parts.forEach((p) => p.lancer()); compterEuros(montant, t.coutRepas); };
  if (reduit()) { carte.classList.add("eg-statique"); go(); }
  else requestAnimationFrame(() => requestAnimationFrame(go));
  return carte;
}
