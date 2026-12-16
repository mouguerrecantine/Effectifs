// France Agrimer — bilan : moyennes mois par mois et globales sur une période choisie (du mois / année au mois / année),
// détail par école, export Excel mis en forme (choix des mois). Outil à part : rien n'est repris dans le bilan général.
import { h, icon, pref, fmt, toast } from "../ui.js";
import { pad } from "../dates.js";
import { MOIS, MOIS_COURT } from "../metier.js";
import { kpi, vide } from "./commun.js";
import { ECOLES, INDICATEURS, bilanAgrimer, moisEntre, libelleMois } from "../agrimer/calcul.js";

const ANNEE_MIN = 2025;

/** Année scolaire qui contient la date : septembre → août. */
function anneeScolaire(d = new Date()) {
  const a = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return { du: `${a}-09`, au: `${a + 1}-08` };
}

export async function render(page, { store, setSubtitle }) {
  setSubtitle("Moyennes mois par mois et globales — outil à part, non repris dans le bilan général");
  const maintenant = new Date();
  const anneeMax = maintenant.getFullYear() + 1;
  let periode = pref.get("agrimer.periode", null);
  if (!periode?.du || !periode?.au || periode.du > periode.au) periode = anneeScolaire(maintenant);

  const barre = h("div", { class: "card ag-periode" });
  const corps = h("div", {});
  page.append(barre, corps);

  const selMois = (v) => h("select", { "aria-label": "Mois" }, MOIS.map((m, i) => h("option", { value: pad(i + 1), selected: v === pad(i + 1) }, m)));
  const selAnnee = (v) => h("select", { "aria-label": "Année" }, Array.from({ length: anneeMax - ANNEE_MIN + 1 }, (_, k) => ANNEE_MIN + k)
    .map((a) => h("option", { value: String(a), selected: v === String(a) }, a)));

  let jours = [];
  let bilan = null;

  function raccourcis() {
    const as = anneeScolaire(maintenant).du.slice(0, 4) * 1;
    const a = maintenant.getFullYear();
    return [
      { l: `Année scolaire ${as}-${as + 1}`, du: `${as}-09`, au: `${as + 1}-08` },
      { l: `Année scolaire ${as - 1}-${as}`, du: `${as - 1}-09`, au: `${as}-08` },
      { l: `Année ${a}`, du: `${a}-01`, au: `${a}-12` },
      { l: `Année ${a - 1}`, du: `${a - 1}-01`, au: `${a - 1}-12` },
    ].filter((r) => Number(r.du.slice(0, 4)) >= ANNEE_MIN);
  }

  function dessinerBarre() {
    const [dm, da] = [selMois(periode.du.slice(5)), selAnnee(periode.du.slice(0, 4))];
    const [fm, fa] = [selMois(periode.au.slice(5)), selAnnee(periode.au.slice(0, 4))];
    const change = () => {
      let du = `${da.value}-${dm.value}`, au = `${fa.value}-${fm.value}`;
      if (du > au) [du, au] = [au, du];
      choisir({ du, au });
    };
    [dm, da, fm, fa].forEach((s) => s.addEventListener("change", change));
    barre.replaceChildren(
      h("div", { class: "ligne" },
        h("span", { class: "champ" }, icon("calendar"), "Du", dm, da),
        h("span", { class: "champ" }, "au", fm, fa),
        h("button", { class: "btn primary", onclick: () => exporter() }, icon("excel"), "Exporter Excel")),
      h("div", { class: "ligne" }, h("span", { class: "raccourcis" }, "Raccourcis"),
        h("div", { class: "chips" }, raccourcis().map((r) => h("button", {
          class: `chip ${r.du === periode.du && r.au === periode.au ? "active" : ""}`, onclick: () => choisir({ du: r.du, au: r.au }) }, r.l)))));
  }

  async function choisir(p) {
    periode = p;
    pref.set("agrimer.periode", p);
    await charger();
  }

  async function charger() {
    dessinerBarre();
    corps.replaceChildren(h("div", { class: "splash", style: { position: "static", padding: "60px" } }, h("div", { class: "spinner" })));
    jours = await store.chargerAgrimer(`${periode.du}-01`, `${periode.au}-31`);
    bilan = bilanAgrimer(jours, moisEntre(periode.du, periode.au));
    dessiner();
  }

  function dessiner() {
    const g = bilan.global;
    if (!g.nbMois) {
      corps.replaceChildren(vide("Aucun chiffre sur cette période", `Rien n'a été saisi entre ${libelleMois(periode.du).toLowerCase()} et ${libelleMois(periode.au).toLowerCase()}. Choisissez une autre période ou saisissez les effectifs.`, "pomme",
        h("a", { class: "btn primary", href: "#/agrimer" }, "Aller à la saisie")));
      return;
    }
    const kpis = h("div", { class: "grid kpis stagger" }, INDICATEURS.map((ind) => kpi({
      label: `${ind.groupe} · ${ind.l}`, value: g[ind.k] || 0, dec: 0, ico: ind.groupe === "Elizaberry" ? "users" : "pomme",
      color: ind.groupe === "Elizaberry" ? "--c-mercredis" : "--c-agrimer",
      foot: `moyenne de ${g[`n_${ind.k}`]} mois · ${g.jours} jours saisis` })));

    // Tableau principal : les 4 moyennes du classeur, mois par mois, puis la moyenne globale.
    const gc = { "Bourg + Port": "var(--c-agrimer)", Elizaberry: "var(--c-mercredis)" };
    const nb = (n) => (n == null ? h("td", { class: "vide" }, "–") : h("td", {}, fmt(Math.round(n))));
    const tableau = h("table", { class: "ag-table" },
      h("thead", {},
        h("tr", { class: "groupes" }, h("th", {}), h("th", {}),
          ...["Bourg + Port", "Elizaberry"].map((gr) => h("th", { colspan: 2, style: { "--gc": gc[gr] } }, h("span", {}, gr)))),
        h("tr", {}, h("th", {}, "Mois"), h("th", {}, "Jours saisis"), ...INDICATEURS.map((i) => h("th", {}, i.l)))),
      h("tbody", {}, bilan.mois.map((l, r) => h("tr", { class: l.jours ? "" : "vide", style: { animationDelay: `${Math.min(r, 20) * 25}ms` } },
        h("td", {}, l.libelle), h("td", {}, l.jours || "–"),
        ...INDICATEURS.map((i) => { const td = nb(l[i.k]); td.classList.add("g"); td.style.setProperty("--gc", gc[i.groupe]); return td; }))),
      h("tr", { class: "global" }, h("td", {}, `Moyenne globale · ${g.nbMois} mois`), h("td", {}, g.jours), ...INDICATEURS.map((i) => nb(g[i.k])))));

    // Détail par école : moyennes par cycle et du total, par mois.
    const ecoles = h("div", { class: "ag-ecoles-bilan" }, ECOLES.map((e) => {
      const ge = g.ecoles[e.k];
      return h("div", { class: "card ag-carte-ecole", style: { "--ec": e.couleur } },
        h("div", { class: "card-head" }, h("h2", {}, e.l), h("span", { class: "hint" }, `${ge.jours} jours · ${fmt(ge.totaux.total)} servis`)),
        h("div", { class: "table-wrap", style: { border: 0, boxShadow: "none", borderRadius: 0 } }, h("table", { class: "ag-table" },
          h("thead", {}, h("tr", {}, h("th", {}, "Mois"), h("th", {}, "Jours"), h("th", {}, "C1"), h("th", {}, "C2"), h("th", {}, "C3"), h("th", {}, "Total"))),
          h("tbody", {}, bilan.mois.filter((l) => l.jours).map((l) => {
            const d = l.ecoles[e.k];
            return h("tr", { class: d.jours ? "" : "vide" }, h("td", { title: l.libelle }, `${MOIS_COURT[Number(l.ym.slice(5)) - 1]} ${l.ym.slice(2, 4)}`), h("td", {}, d.jours || "–"),
              ...["c1", "c2", "c3", "total"].map((k) => nb(d.moy?.[k])));
          }),
          h("tr", { class: "global" }, h("td", {}, "Moyenne"), h("td", {}, ge.jours), ...["c1", "c2", "c3", "total"].map((k) => nb(ge.moy?.[k])))))));
    }));

    corps.replaceChildren(kpis,
      h("div", { class: "card", style: { padding: 0, overflow: "hidden", marginBottom: "16px" } },
        h("div", { class: "card-head", style: { padding: "16px 16px 8px", margin: 0 } }, h("h2", {}, "Moyennes mois par mois"),
          h("span", { class: "hint" }, "Moyenne des jours saisis (un chiffre à 0 n'est pas compté) · globale = moyenne des moyennes mensuelles")),
        h("div", { class: "table-wrap", style: { border: 0, boxShadow: "none", borderRadius: 0 } }, tableau)),
      h("h2", { class: "ag-titre-section" }, "Détail par école", h("span", { class: "hint" }, "moyennes par jour servi, par cycle")),
      ecoles);
  }

  // ---------- Export Excel : choix des mois + options ----------
  function exporter() {
    if (!bilan) return;
    const liste = bilan.mois;
    const cases = liste.map((l) => h("input", { type: "checkbox", checked: l.jours > 0, value: l.ym }));
    const optEcole = h("input", { type: "checkbox", checked: pref.get("agrimer.export.ecole", true) });
    const optMois = h("input", { type: "checkbox", checked: pref.get("agrimer.export.mois", true) });
    const regler = (f) => cases.forEach((c, i) => { c.checked = f(liste[i]); });
    const close = () => { back.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    const telecharger = async () => {
      const mois = cases.filter((c) => c.checked).map((c) => c.value);
      if (!mois.length) { toast("Cochez au moins un mois", "error"); return; }
      pref.set("agrimer.export.ecole", optEcole.checked); pref.set("agrimer.export.mois", optMois.checked);
      try {
        const [{ construireClasseur, nomFichierAgrimer }, { telechargerClasseur }] = await Promise.all([import("../agrimer/export.js"), import("../xlsx.js")]);
        const { feuilles, S } = construireClasseur(jours, mois, { parEcole: optEcole.checked, parMois: optMois.checked });
        telechargerClasseur(feuilles, S, nomFichierAgrimer(mois));
        close();
        toast(`Fichier Excel créé (${mois.length} mois)`);
      } catch (e) { console.error(e); toast("Impossible de créer le fichier Excel", "error"); }
    };
    const back = h("div", { class: "modal-back", onclick: (e) => e.target === back && close() },
      h("div", { class: "modal card ag-export", role: "dialog", "aria-modal": "true", style: { maxWidth: "560px" } },
        h("h3", {}, "Exporter en Excel"),
        h("p", {}, "Choisissez les mois à exporter. La moyenne globale du fichier est calculée sur les mois cochés."),
        h("div", { class: "ag-export-tous" },
          h("button", { class: "btn sm", onclick: () => regler(() => true) }, "Toute la période"),
          h("button", { class: "btn sm", onclick: () => regler((l) => l.jours > 0) }, "Mois saisis"),
          h("button", { class: "btn sm", onclick: () => regler(() => false) }, "Aucun")),
        h("div", { class: "ag-export-mois" }, liste.map((l, i) => h("label", { class: l.jours ? "" : "vide" }, cases[i], l.libelle))),
        h("div", { class: "ag-export-opt" },
          h("label", {}, optEcole, "Feuille « Par école » (moyennes par cycle et totaux)"),
          h("label", {}, optMois, "Une feuille par mois (détail jour par jour des 3 écoles)")),
        h("div", { class: "actions", style: { marginTop: "16px" } },
          h("button", { class: "btn", onclick: close }, "Annuler"),
          h("button", { class: "btn primary", onclick: telecharger }, icon("download"), "Télécharger"))));
    document.body.append(back);
    document.addEventListener("keydown", onKey);
    back.querySelector(".btn.primary").focus();
  }

  await charger();
  return null;
}
