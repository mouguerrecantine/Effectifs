// Rendu d'un menu sur une page A4 paysage (même mise en page à l'écran, en PDF et en PNG).
// En mode édition, des boutons « + » et des repères s'ajoutent (classe .edit-only, jamais imprimés).
import { h, fmt } from "../ui.js";
import { parse } from "../dates.js";
import { LABELS, LIGNES, JOURS, LOGOS_INTEGRES, TEMPS, label, blocs, joursSemaine, jour, estFerme, vacances, titreDefaut, titreEncart, tempLigne, estGouter } from "./modele.js";

const MOIS_ABR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export const ICONES = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  feuille: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
  gateau: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/><path d="M7 4h.01M12 4h.01M17 4h.01"/></svg>',
};

/** Source d'un logo de mise en page (intégré ou image importée). */
export function srcLogo(id, images) {
  const integre = LOGOS_INTEGRES.find((x) => x.id === id);
  if (integre) return integre.src;
  if (id.startsWith("img:")) return images.get(id.slice(4)) || null;
  return null;
}

/**
 * Construit la page. opts = { edition, config, images (Map id → dataURL) }.
 * Repères pour l'édition : data-act="titre|jour|ligne|vac-titre|vac-ajout", data-date, data-i, data-cle, data-decor.
 */
export function rendreMenu(menu, { edition = false, epack = false, config, images = new Map() } = {}) {
  const logos = (ids, cls) => h("div", { class: `mn-logos ${cls}` },
    (ids || []).map((id) => srcLogo(id, images)).filter(Boolean).map((src) => h("img", { src, alt: "" })));

  const liste = blocs(menu);
  const nbMenus = liste.filter((b) => b.type === "menu").length;
  const page = h("div", { class: `mn-page${edition ? " edition" : ""} n${liste.length}`, "data-semaines": nbMenus },
    h("header", { class: "mn-entete" },
      logos(config.gauche, "gauche"),
      h("div", { class: "mn-titre" },
        h("h1", { "data-act": edition ? "titre" : null }, menu.titre || titreDefaut(menu.mois, menu.vac))),
      logos(config.droite, "droite")),
    h("main", { class: "mn-semaines" }, liste.map((b) => (b.type === "menu" ? semaine(menu, b.lundi, edition, epack) : blocVacances(menu, b, edition, images)))),
    legende(config, images));
  return page;
}

function semaine(menu, lundi, edition, epack = false) {
  const moisCourant = Number(menu.mois.slice(5)) - 1;
  return h("section", { class: "mn-semaine" }, joursSemaine(lundi).map((date, i) => {
    const j = jour(menu, date);
    const d = parse(date);
    const libre = !!j.libre;                     // journée libre : un seul texte à la place des 6 lignes
    const ferme = !libre && estFerme(j, date);
    const autreMois = d.getMonth() !== moisCourant;
    // En-tête en 3 colonnes : le jour et la date restent centrés, les pastilles et le « + » à droite
    const entete = h("div", { class: "mn-date" },
      h("span", { class: "mn-date-g" }),
      h("span", { class: "mn-date-t" },
        h("span", { class: "mn-jsem" }, JOURS[i]),
        h("span", { class: "mn-jnum" }, String(d.getDate()), autreMois ? h("small", {}, ` ${MOIS_ABR[d.getMonth()]}`) : null)),
      h("span", { class: "mn-date-d" },
        j.veg && !ferme ? h("span", { class: "mn-badge veg", title: "Menu végétarien", html: ICONES.feuille }) : null,
        j.anniv && !ferme ? h("span", { class: "mn-badge anniv", title: "Journée anniversaire", html: ICONES.gateau }) : null,
        edition ? h("button", { class: "mn-plus edit-only", "data-act": "jour", "data-date": date, title: "Options de la journée", html: ICONES.plus }) : null));
    const corps = libre
      ? h("div", { class: `mn-libre${j.texte ? "" : " vide"}`, "data-act": edition ? "libre" : null, "data-date": date, "data-ph": "Texte libre…" }, j.texte || "")
      : ferme
      ? h("div", { class: "mn-ferme" }, edition ? h("button", { class: "mn-ferme-btn edit-only", "data-act": "jour", "data-date": date }, "Réouvrir…") : null,
        h("span", {}, "Pas de service"))
      : h("ul", { class: "mn-lignes" }, j.lignes.map((x, n) => ligne(x, n, date, edition, epack)));
    return h("article", { class: ["mn-jour", `j${i}`, j.veg ? "veg" : "", j.anniv ? "anniv" : "", ferme ? "ferme" : "", libre ? "libre" : ""].join(" "), "data-date": date }, entete, corps);
  }));
}

function ligne(x, n, date, edition, epack = false) {
  const gouter = n === LIGNES.length - 1;
  const vide = !x.t && !x.l.length;
  return h("li", {
    class: ["mn-ligne", gouter ? "gouter" : "", x.ue ? "ue" : "", vide ? "vide" : ""].join(" "),
    "data-act": edition ? "ligne" : null, "data-date": date, "data-i": n, "data-ph": LIGNES[n],
  },
  epack && edition && x.t ? bulleTemp(x, n, date) : null,
  gouter && (x.t || edition) ? h("span", { class: "mn-gouter-t" }, "Goûter") : null,
  h("span", { class: "mn-txt" }, x.t, x.ue && x.t ? h("sup", {}, "*") : null),
  x.l.length ? h("span", { class: "mn-labels" }, x.l.map((k) => label(k)).filter(Boolean).map((lb) => h("img", { src: lb.src, alt: lb.l, title: lb.l }))) : null,
  edition ? h("button", { class: "mn-plus edit-only", "data-act": "labels", "data-date": date, "data-i": n, title: "Labels de la ligne", html: ICONES.plus }) : null);
}

/** Bulle de température Epack (mode Epack) : « – » si non renseignée, couleur de la température sinon, « ? » si l'IA doute. */
function bulleTemp(x, n, date) {
  const t = tempLigne(x, n);
  const info = TEMPS.find((v) => v.k === t);
  const gouter = estGouter(n);
  return h("button", {
    class: `mn-temp ${t ? `t-${t}` : "t-aucune"}${x.doute && !gouter ? " doute" : ""}${gouter ? " fixe" : ""}`,
    "data-act": gouter ? null : "temp", "data-date": date, "data-i": n,
    title: gouter ? "Goûter : toujours en froid" : info ? `${info.l}${x.doute ? " — à vérifier" : ""} (cliquer pour changer)` : "Température à choisir",
  }, t ? "" : "–");
}

function blocVacances(menu, b, edition, images) {
  const v = vacances(menu, b.cle);
  const encart = h("div", { class: "mn-encart", "data-cle": b.cle },
    h("h2", { class: "mn-vac-titre", "data-act": edition ? "vac-titre" : null, "data-cle": b.cle }, v.titre || titreEncart(menu.vac)),
    v.decor.map((d, i) => {
      const src = images.get(d.id);
      if (!src) return null;
      return h("div", { class: "mn-decor", "data-cle": b.cle, "data-decor": i, style: { left: `${d.x}%`, top: `${d.y}%`, width: `${d.w}%` } },
        h("img", { src, alt: "", draggable: "false" }),
        edition ? h("button", { class: "mn-decor-x edit-only", "data-act": "decor-suppr", "data-cle": b.cle, "data-decor": i, title: "Retirer l'image" }, "×") : null,
        edition ? h("span", { class: "mn-decor-poignee edit-only", "data-act": "decor-taille", "data-cle": b.cle, "data-decor": i, title: "Agrandir / réduire" }) : null);
    }),
    edition ? h("button", { class: "mn-vac-ajout edit-only", "data-act": "vac-ajout", "data-cle": b.cle }, h("span", { html: ICONES.plus }), "Ajouter une image") : null);
  return h("section", { class: `mn-vacances s${b.lundis.length}` }, encart);
}

function legende(config, images) {
  const partenaires = (config.pied || []).map((id) => srcLogo(id, images)).filter(Boolean);
  return h("footer", { class: "mn-legende" },
    h("div", { class: "mn-leg-labels" },
      LABELS.map((lb) => h("span", { class: "mn-leg" }, h("img", { src: lb.src, alt: "" }), lb.l)),
      h("span", { class: "mn-leg" }, h("i", { class: "mn-pastille veg", html: ICONES.feuille }), "Menu végétarien"),
      h("span", { class: "mn-leg" }, h("i", { class: "mn-pastille ue" }, "*"), "Aide UE à destination des écoles"),
      h("span", { class: "mn-leg" }, h("i", { class: "mn-pastille anniv", html: ICONES.gateau }), "Journée anniversaire")),
    partenaires.length ? h("div", { class: "mn-leg-logos" }, partenaires.map((src) => h("img", { src, alt: "" }))) : null,
    h("p", { class: "mn-leg-note" }, "Ces menus sont susceptibles de changer en fonction des cours et des arrivages."));
}

/** Réduit la taille du texte jusqu'à ce que toutes les journées tiennent dans leur case. */
export function ajusterTaille(page) {
  let fs = page.querySelector(".mn-vacances") ? 10.5 : 10;
  const n = Number(page.dataset.semaines) || 4;
  if (n >= 5) fs = 8.6; else if (n === 4) fs = 9.4;
  const deborde = () => [...page.querySelectorAll(".mn-lignes")].some((ul) => ul.scrollHeight > ul.clientHeight + 1);
  page.style.setProperty("--fs", `${fs}pt`);
  let garde = 40;
  while (deborde() && fs > 6 && garde--) { fs -= 0.25; page.style.setProperty("--fs", `${fs}pt`); }
  return fs;
}

export const nbPlats = (menu) => Object.values(menu.jours).reduce((a, j) => a + j.lignes.filter((x) => x.t).length, 0);
export const formatNombre = fmt;
