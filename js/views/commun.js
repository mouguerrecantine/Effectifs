// Éléments partagés par les pages.
import { h, icon, countUp, cssVar, fmt, toast } from "../ui.js";
import { MOIS_COURT } from "../metier.js";
import { variation, libelleN1, lignesComparaison } from "../calcul.js";
import { short } from "../dates.js";

/** Carte indicateur animée. */
export function kpi({ label, value, dec = 0, ico, color = "--primary", foot }) {
  const v = h("div", { class: "value" }, "0");
  const card = h("div", { class: "card kpi", style: { "--accent": `var(${color})` } },
    h("div", { class: "label" },
      ico ? h("span", { class: "ico", style: { background: `color-mix(in srgb, var(${color}) 14%, transparent)`, color: `var(${color})` }, html: icon(ico).innerHTML }) : null,
      label),
    v, foot ? h("div", { class: "foot" }, foot) : null);
  countUp(v, value, dec);
  let first = true; // 1re valeur : animée ; ensuite (saisie en direct) : immédiate
  card.set = (n) => {
    if (first) { first = false; countUp(v, n, dec); return; }
    cancelAnimationFrame(v._raf);
    v.textContent = fmt(n, dec);
  };
  return card;
}

/** Pastilles de mois (janvier → décembre). */
export function moisChips(selected, onPick, hasData = () => false) {
  return h("div", { class: "chips", role: "tablist" }, MOIS_COURT.map((m, i) =>
    h("button", { class: `chip ${i === selected ? "active" : ""} ${hasData(i) ? "has-data" : ""}`, role: "tab",
      "aria-selected": String(i === selected), onclick: () => onPick(i) }, m)));
}

/** Mois proposé par défaut : mois courant pour l'année en cours, sinon dernier mois saisi (ou janvier). */
export function moisParDefaut(year, rows) {
  const now = new Date();
  if (year === now.getFullYear()) return now.getMonth();
  const last = rows.at(-1);
  return last ? Number(last.date.slice(5, 7)) - 1 : 0;
}

export const couleur = (v) => cssVar(v);

export function vide(titre, texte, ico = "calendar", action = null) {
  return h("div", { class: "card empty" }, h("div", { class: "ico", html: icon(ico).innerHTML }), h("h3", {}, titre), h("p", {}, texte), action);
}

/** Pastille d'évolution « +3,2 % vs 2025 au 4 déc. » (null si pas de comparaison). */
export function delta(now, before, libelle) {
  const v = variation(now, before);
  if (v == null) return null;
  const cls = Math.abs(v) < 0.5 ? "flat" : v > 0 ? "up" : "down";
  return [h("span", { class: `delta ${cls}` }, `${v > 0 ? "+" : ""}${fmt(v, 1)} %`), libelle ? ` vs ${libelle}` : null];
}

/** Règles de sécurité Firebase : UID du compte connecté + copier / afficher le texte des règles (servies par le site). */
export function blocRegles(uid) {
  const lire = async () => (await fetch("firestore.rules", { cache: "no-store" })).text();
  const zone = h("div", {});
  const copier = async (texte, ok) => {
    try { await navigator.clipboard.writeText(texte); toast(ok); }
    catch { toast("Copie automatique impossible : utilisez « Afficher les règles » puis copiez le texte.", "error"); }
  };
  const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });
  return h("div", { class: "bloc-regles" },
    uid ? h("p", { class: "uid" }, "Identifiant de ce compte (UID) : ", h("code", {}, uid), " ",
      h("button", { class: "btn sm", onclick: () => copier(uid, "UID copié") }, "Copier l'UID")) : null,
    h("div", { class: "actions-regles" },
      h("button", { class: "btn primary", onclick: async () => {
        try { await copier(await lire(), "Règles copiées : collez-les dans Firebase > Firestore Database > Règles, puis Publier"); }
        catch { toast("Impossible de lire les règles (connexion ?)", "error"); }
      } }, ico("download"), "Copier les règles"),
      h("button", { class: "btn", onclick: async () => {
        if (zone.firstChild) { zone.replaceChildren(); return; }
        try {
          const t = h("textarea", { class: "regles-texte", readonly: true, spellcheck: "false" });
          t.value = await lire();
          t.addEventListener("focus", () => t.select());
          zone.replaceChildren(t);
        } catch { toast("Impossible de lire les règles (connexion ?)", "error"); }
      } }, "Afficher les règles")),
    zone,
    h("p", { class: "note" }, "Dans Firebase : Firestore Database > onglet Règles > tout remplacer par ces règles > Publier."));
}

/** Carte « Comparaison avec l'année précédente, à date ». */
export function carteComparaison(year, t, comp) {
  const lib = libelleN1(year, comp);
  return h("div", { class: "card comp-card" },
    h("div", { class: "card-head" },
      h("h2", {}, `Comparaison avec ${year - 1} — à date`),
      h("span", { class: "hint" }, `Du 1er janvier au ${short(comp.arret)} pour les deux années (dernier jour saisi en ${year})`)),
    h("div", { class: "table-wrap" }, h("table", { class: "comp-table" },
      h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, String(year)), h("th", {}, lib), h("th", {}, "Écart"), h("th", {}, "Évolution"))),
      h("tbody", {}, lignesComparaison(t, comp.totaux).map(([l, a, p, fort, dec = 0]) => {
        const ecart = a - p;
        return h("tr", { class: fort ? "fort" : "" },
          h("td", {}, l), h("td", {}, fmt(a, dec)), h("td", {}, fmt(p, dec)),
          h("td", {}, `${ecart > 0 ? "+" : ""}${fmt(ecart, dec)}`),
          h("td", {}, delta(a, p)?.[0] || "–"));
      })))));
}
