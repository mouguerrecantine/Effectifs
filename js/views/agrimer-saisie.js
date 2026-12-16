// France Agrimer — tableaux de saisie : un sous-onglet par école, tous les jours du mois, ligne du jour surlignée.
// Un document par jour (agrimer/{date}) qui regroupe les 3 écoles : l'enregistrement d'une école garde les chiffres des autres.
import { h, pref, fmt } from "../ui.js";
import { daysOfMonth, ferie, today, pad } from "../dates.js";
import { createGrid } from "../grille.js";
import { kpi, moisChips, moisParDefaut } from "./commun.js";
import { ECOLES, CYCLES, INDICATEURS, statsMois, jourComplet, jourRempli, jourGrise, totalEcole } from "../agrimer/calcul.js";

export async function render(page, { year, data, store, setSubtitle }) {
  setSubtitle("Effectifs par école et par cycle — enregistrement automatique");
  const docs = await store.chargerAgrimer(`${year}-01-01`, `${year}-12-31`);
  const jours = new Map(docs.map((d) => [d.date, jourComplet(d)])); // date → { date, b1..p3 }
  const prefixe = (m) => `${year}-${pad(m + 1)}`;
  const duMois = (m) => [...jours.values()].filter((j) => j.date.startsWith(prefixe(m)));

  let mois = moisParDefaut(year, [...jours.values()].filter(jourRempli));
  let ecole = ECOLES.find((e) => e.k === pref.get("agrimer.ecole")) || ECOLES[0];
  let grid = null;
  const auj = today();
  const vacancesDe = (date) => data.periodes.find((p) => date >= p.debut && date <= p.fin);

  const head = h("div", {});
  const onglets = h("div", { class: "ag-ecoles", role: "tablist", "aria-label": "École" });
  const kpis = h("div", { class: "grid kpis stagger" });
  const resumeEcole = h("div", { class: "ag-resume" });
  const zone = h("div", { class: "ag-saisie" });
  page.classList.add("ag-fixe"); // haut de page fixe, seul le tableau défile (css/agrimer.css)
  page.append(head, kpis, onglets, resumeEcole, zone);

  // Indicateurs du mois (les 4 moyennes du classeur), recalculés à chaque frappe.
  const cartes = INDICATEURS.map((ind) => kpi({ label: `${ind.groupe} · ${ind.l}`, value: 0, dec: 0, ico: ind.groupe === "Elizaberry" ? "users" : "pomme",
    color: ind.groupe === "Elizaberry" ? "--c-mercredis" : "--c-agrimer", foot: h("span", { class: "ag-foot" }) }));
  kpis.append(...cartes);
  function majIndicateurs() {
    const st = statsMois(duMois(mois));
    INDICATEURS.forEach((ind, i) => {
      cartes[i].set(st[ind.k] || 0);
      const n = duMois(mois).filter((j) => ind.f(j) > 0).length;
      cartes[i].querySelector(".ag-foot").textContent = n ? `moyenne / jour · ${n} jour${n > 1 ? "s" : ""}` : "aucun jour saisi";
    });
    const e = st.ecoles[ecole.k];
    resumeEcole.replaceChildren(
      h("span", { class: "ag-pastille", style: { "--ec": ecole.couleur } }, ecole.l),
      ...(e.jours ? [
        h("span", {}, h("b", {}, e.jours), ` jour${e.jours > 1 ? "s" : ""} saisi${e.jours > 1 ? "s" : ""}`),
        ...CYCLES.map((c) => h("span", {}, `Cycle ${c} : `, h("b", {}, fmt(Math.round(e.moy[`c${c}`]))), " / jour")),
        h("span", {}, "Total : ", h("b", {}, fmt(Math.round(e.moy.total))), " / jour"),
      ] : [h("span", { class: "vide" }, "aucun chiffre ce mois-ci")]));
  }

  function dessinerOnglets() {
    onglets.replaceChildren(...ECOLES.map((e) => {
      const n = duMois(mois).filter((j) => totalEcole(j, e.k) > 0).length;
      return h("button", { class: `ag-ecole ${e === ecole ? "active" : ""}`, role: "tab", "aria-selected": String(e === ecole),
        style: { "--ec": e.couleur }, onclick: () => choisirEcole(e) },
      h("span", { class: "pt" }), e.l, h("span", { class: "nb", title: "Jours saisis ce mois-ci" }, n));
    }));
  }
  function dessinerMois() {
    head.replaceChildren(h("div", { class: "toolbar" }, moisChips(mois, (m) => afficher(m, ecole), (i) => duMois(i).some(jourRempli))));
  }

  async function choisirEcole(e) {
    if (e === ecole) return;
    pref.set("agrimer.ecole", e.k);
    await afficher(mois, e);
  }

  async function afficher(m, e) {
    if (grid) await grid.flush();
    mois = m; ecole = e;
    const k = e.k;
    const rows = daysOfMonth(year, m, [0, 1, 2, 3, 4, 5, 6]).map((date) => {
      const f = ferie(date), v = vacancesDe(date);
      const j = jours.get(date);
      return { date, values: j && totalEcole(j, k) ? { [`${k}1`]: j[`${k}1`], [`${k}2`]: j[`${k}2`], [`${k}3`]: j[`${k}3`] } : null,
        tag: f || (v ? "Vacances" : null), muted: !!(f || v || jourGrise(date)), today: date === auj };
    });
    grid = createGrid({
      groups: { [e.l]: e.couleur },
      cols: [...CYCLES.map((c) => ({ k: `${k}${c}`, l: `Cycle ${c}`, group: e.l })),
        { l: "Total", group: e.l, total: (v) => (v[`${k}1`] || 0) + (v[`${k}2`] || 0) + (v[`${k}3`] || 0) }],
      rows,
      onChange: (remplis) => {
        // Met à jour la mémoire du mois pour cette école (les lignes non remplies valent 0), puis les indicateurs.
        const parDate = new Map(remplis.map((r) => [r.date, r]));
        for (const { date } of rows) {
          const r = parDate.get(date);
          const j = jours.get(date) || (r ? jourComplet({ date }) : null);
          if (!j) continue;
          CYCLES.forEach((c) => { j[`${k}${c}`] = r ? r[`${k}${c}`] || 0 : 0; });
          jours.set(date, j);
        }
        majIndicateurs(); dessinerOnglets();
      },
      onSave: async (date) => {
        const j = jours.get(date) || jourComplet({ date });
        await store.enregistrerJourAgrimer(date, j); // le jour entier (3 écoles) : les autres écoles sont conservées
        dessinerMois();
      },
    });
    dessinerMois(); dessinerOnglets(); majIndicateurs();
    zone.replaceChildren(grid.el,
      h("p", { class: "note" }, "Tous les jours du mois sont affichés. Mercredis, week-ends, jours fériés et vacances sont grisés mais restent modifiables. ",
        "Entrée ou ↓ : ligne suivante · ← → : changer de cycle. Un jour sans aucun chiffre n'est pas compté dans les moyennes."));
    requestAnimationFrame(() => grid.focusToday());
  }

  await afficher(mois, ecole);
  return { flush: () => grid?.flush(), pending: () => grid?.pending() };
}
