// Rapport PDF du bilan annuel : A4 paysage, 5 pages, pensé pour être présenté en réunion.
//   1. Synthèse (indicateurs, repas par mois, répartition, comparaison avec l'année précédente)
//   2. Repas  3. Goûters  4. Mercredis  5. Vacances
// Le rapport est construit dans une <div class="rapport"> invisible à l'écran, puis imprimé
// (le navigateur propose « Enregistrer au format PDF »).
import { h, fmt } from "./ui.js";
import { MOIS, MOIS_COURT, REPAS, PERIODES } from "./metier.js";
import { bilan, jusqua, variation } from "./calcul.js";
import { tableaux } from "./tableaux.js";
import { long, today } from "./dates.js";

// Couleurs « papier » (le site est en thème sombre, le rapport est imprimé sur fond blanc).
const C = {
  scolaire: "#4f46e5", mercredis: "#0ea5e9", vacances: "#f59e0b", gouters: "#10b981",
  piquenique: "#ec4899", encadrement: "#8b5cf6", total: "#dc2626",
  texte: "#0f172a", doux: "#64748b", grille: "#e2e8f0", n1: "#94a3b8",
};
const LOGO = '<svg viewBox="0 0 32 32"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#rg)"/><path d="M8 8v16h16M11.5 19.5l4-4 3 3 5-6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------- Graphiques en image (net à l'impression) ----------
async function image(config, largeur, hauteur) {
  if (!window.Chart) return null;
  const canvas = h("canvas", { width: largeur, height: hauteur });
  const boite = h("div", { style: { position: "fixed", left: "-20000px", top: "0", width: `${largeur}px`, height: `${hauteur}px` } }, canvas);
  document.body.append(boite);
  window.Chart.defaults.font.family = "Inter, system-ui, sans-serif";
  const chart = new window.Chart(canvas, { ...config, options: { ...config.options, responsive: false, animation: false, devicePixelRatio: 3 } });
  const url = chart.toBase64Image("image/png", 1);
  chart.destroy();
  boite.remove();
  return url;
}
const axe = (stacked = true) => ({
  stacked, grid: { color: C.grille }, border: { display: false },
  ticks: { color: C.doux, font: { size: 17 }, callback: (v) => fmt(v) },
});

// ---------- Petits blocs ----------
function delta(now, before, suffixe) {
  const v = variation(now, before);
  if (v == null) return null;
  const cls = Math.abs(v) < 0.5 ? "egal" : v > 0 ? "hausse" : "baisse";
  const fleche = cls === "egal" ? "=" : v > 0 ? "▲" : "▼";
  return h("span", { class: `r-delta ${cls}` }, `${fleche} ${v > 0 ? "+" : ""}${fmt(v, 1)} %`, suffixe ? h("small", {}, ` ${suffixe}`) : null);
}
function kpi(label, valeur, couleur, { dec = 0, pied = null } = {}) {
  return h("div", { class: "r-kpi", style: { "--a": couleur } },
    h("div", { class: "r-kpi-l" }, label),
    h("div", { class: "r-kpi-v" }, fmt(valeur, dec)),
    pied ? h("div", { class: "r-kpi-p" }, pied) : null);
}

/** Tableau imprimé (mêmes données que l'écran). */
function tableau({ head, rows, foot, totalCols, tints = [] }, { compact = false } = {}) {
  const isNum = (v) => typeof v === "number";
  const attrs = (j, entete = false) => {
    const t = tints[j];
    const rang = (() => { let n = 0; while (j - n - 1 >= 0 && tints[j - n - 1] && tints[j - n - 1] === t) n++; return n; })();
    return {
      class: [totalCols.includes(j) ? "tot" : "", t ? "teinte" : "", t && rang % 2 ? "alt" : "", j && t !== tints[j - 1] ? "sep" : ""].join(" "),
      style: t ? { "--t": t } : {},
    };
  };
  return h("table", { class: `r-table${compact ? " compact" : ""}` },
    h("thead", {}, h("tr", {}, head.map((x, j) => h("th", attrs(j, true), x)))),
    h("tbody", {}, rows.map((r) => h("tr", { class: r.slice(1).every((v) => !isNum(v) || v === 0) ? "vide" : "" },
      r.map((v, j) => h("td", attrs(j), isNum(v) ? (v === 0 && r.slice(1).every((x) => !isNum(x) || x === 0) ? "–" : fmt(v)) : v))))),
    h("tfoot", {}, h("tr", {}, foot.map((v, j) => h("td", attrs(j), isNum(v) ? fmt(v) : v)))));
}

function page({ num, total, annee, titre, section, sousTitre, couleur, edition }, ...contenu) {
  return h("section", { class: "r-page", style: { "--a": couleur } },
    h("header", { class: "r-entete" },
      h("div", { class: "r-marque" }, h("span", { class: "r-logo", html: LOGO }), h("span", {}, "Outils cuisine")),
      h("div", { class: "r-section" }, h("span", { class: "r-pastille" }), section || titre),
      h("div", { class: "r-annee" }, `Bilan ${annee}`)),
    h("div", { class: "r-titre" }, h("h1", {}, titre), sousTitre ? h("p", {}, sousTitre) : null),
    h("div", { class: "r-contenu" }, ...contenu),
    h("footer", { class: "r-pied" },
      h("span", {}, `Restauration scolaire & accueil de loisirs — Bilan annuel ${annee}`),
      h("span", {}, `Édité le ${edition}`),
      h("span", {}, `Page ${num} / ${total}`)));
}

// ---------- Construction du rapport ----------
export async function construireRapport(annee, data, dataPrec) {
  const b = bilan(data);
  const t = b.totaux;
  const tabs = tableaux(b, data);
  const enCours = annee === new Date().getFullYear();
  const mmjj = enCours ? today().slice(5) : null;
  const bp = dataPrec ? bilan(jusqua(dataPrec, mmjj)) : null;
  const tp = bp?.totaux;
  const bpComplet = dataPrec ? bilan(dataPrec) : null;
  const edition = long(today());
  const derniere = [...data.scolaire, ...data.mercredis, ...data.vacances].map((d) => d.date).sort().at(-1);
  const libN1 = `${annee - 1}${enCours ? " à date" : ""}`;
  const total = 5;
  const base = { total, annee, edition };

  // --- Graphiques ---
  const ds = (label, cle, couleur) => ({ label, data: b.parMois.map((m) => m[cle].repas), backgroundColor: couleur, borderRadius: 5, stack: "a", maxBarThickness: 52 });
  const imgMois = await image({
    type: "bar",
    data: {
      labels: MOIS_COURT,
      datasets: [
        ds("Écoles", "scolaire", C.scolaire), ds("Mercredis", "mercredis", C.mercredis), ds("Vacances", "vacances", C.vacances),
        ...(bpComplet ? [{ type: "line", label: `Total ${annee - 1}`, data: bpComplet.parMois.map((m) => m.scolaire.repas + m.mercredis.repas + m.vacances.repas),
          borderColor: C.n1, borderDash: [7, 6], borderWidth: 3, pointRadius: 4, pointBackgroundColor: C.n1, tension: 0.35 }] : []),
      ],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: { x: { stacked: true, grid: { display: false }, ticks: { color: "#334155", font: { size: 18, weight: "600" } } }, y: axe() },
    },
  }, 1100, 700);

  const repart = [
    { l: "Écoles", n: t.repasScolaire, c: C.scolaire },
    { l: "Mercredis", n: t.repasMercredis, c: C.mercredis },
    { l: "Vacances", n: t.repasVacances, c: C.vacances },
  ];
  const imgDonut = await image({
    type: "doughnut",
    data: { labels: repart.map((r) => r.l), datasets: [{ data: repart.map((r) => r.n), backgroundColor: repart.map((r) => r.c), borderColor: "#fff", borderWidth: 4 }] },
    options: { cutout: "64%", plugins: { legend: { display: false }, tooltip: { enabled: false } } },
  }, 420, 420);

  const groupesVac = [
    { l: "Enfants", keys: ["poussins", "jaguars", "cobra", "passerelle"], c: C.vacances },
    { l: "Pique-nique", keys: ["piqueEnfants", "piqueAdultes"], c: C.piquenique },
    { l: "Encadrement", keys: ["animateurs", "personnel"], c: C.encadrement },
  ];
  const imgVac = await image({
    type: "bar",
    data: {
      labels: PERIODES.map((p) => p.l),
      datasets: groupesVac.map((g) => ({ label: g.l, data: PERIODES.map((p) => g.keys.reduce((a, k) => a + b.parPeriode[p.k][k], 0)),
        backgroundColor: g.c, borderRadius: 5, stack: "a", maxBarThickness: 46 })),
    },
    options: {
      indexAxis: "y",
      plugins: { legend: { display: false } },
      scales: { y: { stacked: true, grid: { display: false }, ticks: { color: C.texte, font: { size: 19, weight: "600" } } }, x: axe() },
    },
  }, 1500, 330);

  // --- Page 1 : synthèse ---
  // « Chiffres clés » : affichés quand il n'y a pas d'année précédente à comparer.
  const totMois = b.parMois.map((m) => m.scolaire.repas + m.mercredis.repas + m.vacances.repas);
  const iMax = totMois.indexOf(Math.max(...totMois));
  const perMax = PERIODES.reduce((a, p) => (b.parPeriode[p.k].repas > (a ? b.parPeriode[a.k].repas : -1) ? p : a), null);
  const cles = [
    ["Mois le plus chargé", totMois[iMax] ? `${MOIS[iMax]} — ${fmt(totMois[iMax])} repas` : "–"],
    ["Moyenne repas / jour d'école", fmt(t.moyenneScolaire, 1)],
    ["Moyenne repas / mercredi", fmt(t.moyenneMercredis, 1)],
    ["Moyenne repas / jour de vacances", fmt(t.moyenneVacances, 1)],
    ["Moyenne goûters / jour d'école", fmt(t.moyenneGouters, 1)],
    ["Vacances les plus fréquentées", perMax && b.parPeriode[perMax.k].repas ? `${perMax.l} — ${fmt(b.parPeriode[perMax.k].repas)} repas` : "–"],
  ];
  const comp = [
    ["Repas écoles", t.repasScolaire, tp?.repasScolaire],
    ["Repas mercredis", t.repasMercredis, tp?.repasMercredis],
    ["Repas vacances", t.repasVacances, tp?.repasVacances],
    ["Total repas", t.repasTotal, tp?.repasTotal, true],
    ["Goûters", t.goutersTotal, tp?.goutersTotal],
    ["Jours travaillés", t.joursTotal, tp?.joursTotal],
    ["Moyenne repas / jour", t.moyennePeriodeScolaire, tp?.moyennePeriodeScolaire, false, 1],
  ];
  const p1 = page({ ...base, num: 1, titre: `Bilan annuel ${annee}`, section: "Synthèse", couleur: C.scolaire,
    sousTitre: `Du 1er janvier au 31 décembre ${annee}${enCours && derniere ? ` — données arrêtées au ${long(derniere)}` : ""}` },
  h("div", { class: "r-kpis" },
    kpi("Repas servis", t.repasTotal, C.scolaire, { pied: delta(t.repasTotal, tp?.repasTotal, `vs ${libN1}`) || "Écoles, mercredis et vacances" }),
    kpi("Goûters", t.goutersTotal, C.gouters, { pied: delta(t.goutersTotal, tp?.goutersTotal, `vs ${libN1}`) || "Écoles, mercredis et vacances" }),
    kpi("Jours travaillés", t.joursTotal, C.mercredis, { pied: `${t.joursScolaire} écoles · ${t.joursMercredis} mercredis · ${t.joursVacances} vacances` }),
    kpi("Moyenne repas / jour", t.moyennePeriodeScolaire, C.vacances, { dec: 1, pied: delta(t.moyennePeriodeScolaire, tp?.moyennePeriodeScolaire, `vs ${libN1}`) || "Période scolaire, mercredis inclus" })),
  h("div", { class: "r-grille-synthese" },
    h("div", { class: "r-carte r-carte-mois" },
      h("div", { class: "r-carte-t" }, h("h2", {}, "Repas servis par mois"),
        h("div", { class: "r-legende" }, repart.map((r) => h("span", {}, h("i", { style: { background: r.c } }), r.l)),
          bpComplet ? h("span", {}, h("i", { class: "pointille" }), `Total ${annee - 1}`) : null)),
      imgMois ? h("img", { class: "r-graph", src: imgMois, alt: "Repas par mois" }) : null),
    h("div", { class: "r-colonne" },
      h("div", { class: "r-carte r-repart" },
        h("h2", {}, "Répartition des repas"),
        h("div", { class: "r-donut" },
          imgDonut ? h("img", { src: imgDonut, alt: "Répartition" }) : null,
          h("div", { class: "r-donut-c" }, h("b", {}, fmt(t.repasTotal)), h("span", {}, "repas"))),
        h("div", { class: "r-repart-l" }, repart.map((r) => h("div", {},
          h("span", {}, h("i", { style: { background: r.c } }), r.l),
          h("b", {}, `${fmt(t.repasTotal ? (r.n / t.repasTotal) * 100 : 0, 1)} %`))))),
      tp ? h("div", { class: "r-carte" },
        h("h2", {}, `Comparaison avec ${annee - 1}`),
        h("table", { class: "r-comp" },
          h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, String(annee)), h("th", {}, libN1), h("th", {}, "Évol."))),
          h("tbody", {}, comp.map(([l, a, p, fort, dec = 0]) => h("tr", { class: fort ? "fort" : "" },
            h("td", {}, l), h("td", {}, fmt(a, dec)), h("td", {}, p == null ? "–" : fmt(p, dec)), h("td", {}, delta(a, p) || "–"))))))
        : h("div", { class: "r-carte" },
          h("h2", {}, "Chiffres clés"),
          h("table", { class: "r-comp" }, h("tbody", {}, cles.map(([l, v]) => h("tr", {}, h("td", {}, l), h("td", {}, v)))))))));

  // --- Page 2 : repas ---
  const ecoles = REPAS.map((c) => ({ l: c.l, n: t.scolaire[c.k] }));
  const totalEcoles = ecoles.reduce((a, e) => a + e.n, 0) || 1;
  const nuances = ["#3730a3", "#4f46e5", "#6366f1", "#818cf8"];
  const p2 = page({ ...base, num: 2, titre: "Repas", couleur: C.scolaire, sousTitre: "Écoles (Port, Eliz., Bourg) et mercredis, mois par mois" },
    h("div", { class: "r-kpis" },
      kpi("Repas écoles", t.repasScolaire, C.scolaire, { pied: `${t.joursScolaire} jours · ${fmt(t.moyenneScolaire, 1)} / jour` }),
      kpi("Repas mercredis", t.repasMercredis, C.mercredis, { pied: `${t.joursMercredis} mercredis · ${fmt(t.moyenneMercredis, 1)} / jour` }),
      kpi("Total période scolaire", t.repasPeriodeScolaire, C.scolaire, { pied: `${t.joursPeriodeScolaire} jours · ${fmt(t.moyennePeriodeScolaire, 1)} / jour` }),
      kpi("Total toutes activités", t.repasTotal, C.vacances, { pied: `dont ${fmt(t.repasVacances)} en vacances` })),
    h("div", { class: "r-barre-ecoles" },
      h("span", { class: "r-barre-t" }, "Part de chaque école"),
      h("div", { class: "r-barre" }, ecoles.map((e, i) => h("div", { style: { width: `${(e.n / totalEcoles) * 100}%`, background: nuances[i] } },
        `${e.l} ${fmt((e.n / totalEcoles) * 100, 0)} %`)))),
    tableau(tabs.repas));

  // --- Page 3 : goûters ---
  const p3 = page({ ...base, num: 3, titre: "Goûters", couleur: C.gouters, sousTitre: "Écoles (Port, Eliz., Bourg, Ste Marie), mercredis et vacances" },
    h("div", { class: "r-kpis" },
      kpi("Goûters écoles", t.goutersScolaire, C.gouters, { pied: `${fmt(t.moyenneGouters, 1)} par jour d'école` }),
      kpi("Goûters mercredis", t.goutersMercredis, C.mercredis),
      kpi("Goûters vacances", t.goutersVacances, C.vacances),
      kpi("Total goûters", t.goutersTotal, C.gouters, { pied: delta(t.goutersTotal, tp?.goutersTotal, `vs ${libN1}`) })),
    tableau(tabs.gouters),
    h("p", { class: "r-note" }, "Goûters des mercredis = Poussins + Jaguars + Cobra + Animateurs. Goûters des vacances = Poussins + Jaguars + Cobra + Passerelle."));

  // --- Page 4 : mercredis ---
  const p4 = page({ ...base, num: 4, titre: "Mercredis", couleur: C.mercredis, sousTitre: "Accueil de loisirs du mercredi, par groupe" },
    h("div", { class: "r-kpis" },
      kpi("Mercredis travaillés", t.joursMercredis, C.mercredis),
      kpi("Total repas", t.repasMercredis, C.mercredis, { pied: delta(t.repasMercredis, tp?.repasMercredis, `vs ${libN1}`) }),
      kpi("Moyenne par mercredi", t.moyenneMercredis, C.mercredis, { dec: 1 }),
      kpi("Goûters", t.goutersMercredis, C.gouters)),
    tableau(tabs.mercredis));

  // --- Page 5 : vacances ---
  const p5 = page({ ...base, num: 5, titre: "Vacances", couleur: C.vacances, sousTitre: "Accueil de loisirs pendant les vacances, par période" },
    h("div", { class: "r-kpis" },
      kpi("Jours travaillés", t.joursVacances, C.vacances),
      kpi("Total repas", t.repasVacances, C.vacances, { pied: delta(t.repasVacances, tp?.repasVacances, `vs ${libN1}`) }),
      kpi("Moyenne repas / jour", t.moyenneVacances, C.vacances, { dec: 1 }),
      kpi("Goûters", t.goutersVacances, C.gouters)),
    tableau(tabs.vacances, { compact: true }),
    h("div", { class: "r-carte r-carte-vac" },
      h("div", { class: "r-carte-t" }, h("h2", {}, "Repas par période"),
        h("div", { class: "r-legende" }, groupesVac.map((g) => h("span", {}, h("i", { style: { background: g.c } }), g.l)))),
      imgVac ? h("img", { class: "r-graph", src: imgVac, alt: "Repas par période" }) : null));

  return h("div", { class: "rapport", "aria-hidden": "true" }, p1, p2, p3, p4, p5);
}

/** Construit le rapport puis ouvre la fenêtre d'impression (→ « Enregistrer au format PDF »). */
export async function imprimerRapport(annee, data, store) {
  const prec = await store.loadYear(annee - 1).catch(() => null);
  const aDesDonnees = prec && (prec.scolaire.length + prec.mercredis.length + prec.vacances.length) > 0;
  const el = await construireRapport(annee, data, aDesDonnees ? prec : null);
  document.querySelector(".rapport")?.remove();
  document.body.append(el);
  await Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  await document.fonts?.ready;
  const titre = document.title;
  document.title = `Bilan_effectifs_${annee}`; // nom proposé pour le fichier PDF
  document.body.classList.add("impression-rapport");
  const fin = () => { document.body.classList.remove("impression-rapport"); el.remove(); document.title = titre; };
  window.addEventListener("afterprint", fin, { once: true });
  window.print();
}
