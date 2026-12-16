// France Agrimer — quantités livrées (classeur « CALCULATEUR JEF ») : un sous-onglet par école (Bourg, Elizaberry),
// une ligne par date choisie (« Ajouter une ligne »), 7 colonnes de produits, sous-totaux par mois et TOTAL de l'année scolaire.
// Enregistrement automatique de chaque ligne (agrimerQte/{b|e}_{date}) ; ligne vide = non enregistrée / supprimée.
import { h, icon, pref, toast, confirmer } from "../ui.js";
import { weekday, dayMonth, today, long } from "../dates.js";
import { kpi } from "./commun.js";
import { libelleMois } from "../agrimer/calcul.js";
import { ECOLES_QTE, GROUPES_QTE, PRODUITS, quantite, valeursQte, ligneVide, totauxQte,
  anneeScolaire, bornesScolaire, libelleScolaire } from "../agrimer/quantites.js";

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const aff = (n) => (n ? nf.format(n) : "");
const saisie = (n) => (n ? String(n).replace(".", ",") : "");

export async function render(page, { store, setSubtitle }) {
  setSubtitle("Quantités livrées par école — fruits, légumes et produits laitiers");
  page.classList.add("ag-fixe"); // haut de page fixe, seul le tableau défile (css/agrimer.css)
  const auj = today();
  const actuelle = anneeScolaire(auj);
  let saison = pref.get("agrimer.qteSaison", actuelle);
  if (!(saison >= actuelle - 3 && saison <= actuelle + 1)) saison = actuelle;
  let ecole = ECOLES_QTE.find((e) => e.k === pref.get("agrimer.qteEcole")) || ECOLES_QTE[0];
  let lignes = { b: new Map(), e: new Map() }; // date → { date, values, timer, state, inputs, status }

  const head = h("div", { class: "toolbar ag-qte-barre" });
  const kpis = h("div", { class: "grid kpis k3 stagger" });
  const onglets = h("div", { class: "ag-ecoles", role: "tablist", "aria-label": "École" });
  const zone = h("div", { class: "ag-saisie ag-qte" });
  page.append(head, kpis, onglets, zone);

  const cartes = [
    kpi({ label: "Fruits et légumes", value: 0, dec: 3, ico: "pomme", color: "--c-gouters", foot: h("span", { class: "ag-foot" }) }),
    kpi({ label: "Produits laitiers", value: 0, dec: 3, ico: "panier", color: "--c-mercredis", foot: h("span", { class: "ag-foot" }) }),
    kpi({ label: "Lignes saisies", value: 0, ico: "liste", color: "--c-agrimer", foot: h("span", { class: "ag-foot" }) }),
  ];
  kpis.append(...cartes);

  // ---------- Barre : année scolaire + ajout d'une ligne ----------
  const champDate = h("input", { class: "input", type: "date", value: auj, max: "2099-12-31", "aria-label": "Date de la nouvelle ligne" });
  champDate.addEventListener("keydown", (e) => { if (e.key === "Enter") ajouter(); });
  function dessinerBarre() {
    head.replaceChildren(
      h("div", { class: "chips", role: "tablist", "aria-label": "Année scolaire" }, [actuelle - 1, actuelle, actuelle + 1].map((a) =>
        h("button", { class: `chip ${a === saison ? "active" : ""}`, role: "tab", "aria-selected": String(a === saison), onclick: () => choisirSaison(a) },
          `Année scolaire ${libelleScolaire(a)}`))),
      h("div", { class: "ag-ajout" }, champDate,
        h("button", { class: "btn primary", onclick: ajouter }, icon("plus"), "Ajouter une ligne")));
  }

  // ---------- Chargement d'une année scolaire ----------
  async function charger() {
    const { debut, fin } = bornesScolaire(saison);
    const docs = await store.chargerAgrimerQte(debut, fin);
    lignes = { b: new Map(), e: new Map() };
    for (const d of docs) if (lignes[d.ecole]) lignes[d.ecole].set(d.date, { date: d.date, values: valeursQte(d) });
  }
  async function choisirSaison(a) {
    if (a === saison) return;
    await flush();
    saison = a; pref.set("agrimer.qteSaison", a);
    await charger();
    dessinerBarre(); dessiner();
  }
  async function choisirEcole(e) {
    if (e === ecole) return;
    await flush();
    ecole = e; pref.set("agrimer.qteEcole", e.k);
    dessiner();
  }

  async function ajouter() {
    const date = champDate.value;
    if (!/^20\d\d-[01]\d-[0-3]\d$/.test(date)) { toast("Choisissez une date.", "error"); champDate.focus(); return; }
    if (anneeScolaire(date) !== saison) { // la date est dans une autre année scolaire : on y bascule
      await flush();
      saison = anneeScolaire(date); pref.set("agrimer.qteSaison", saison);
      await charger();
      dessinerBarre();
    }
    const m = lignes[ecole.k];
    if (m.has(date)) toast(`Il y a déjà une ligne le ${long(date)} pour ${ecole.l}.`);
    else m.set(date, { date, values: valeursQte({}), nouvelle: true });
    dessiner();
    const l = m.get(date);
    l.tr?.scrollIntoView({ block: "center", behavior: "instant" });
    l.inputs?.[0]?.focus();
  }

  // ---------- Export Excel (année scolaire affichée, les deux écoles) ----------
  async function exporter() {
    await flush();
    const donnees = Object.fromEntries(Object.entries(lignes).map(([k, m]) => [k, [...m.values()].map((l) => ({ date: l.date, ...l.values }))]));
    if (!Object.values(donnees).some((liste) => liste.some((l) => !ligneVide(l)))) { toast(`Aucune livraison saisie pour l'année scolaire ${libelleScolaire(saison)}.`, "error"); return; }
    try {
      const [{ construireClasseurQte, nomFichierQte }, { telechargerClasseur }] = await Promise.all([import("../agrimer/export-quantites.js"), import("../xlsx.js")]);
      const { feuilles, S } = construireClasseurQte(donnees, saison);
      telechargerClasseur(feuilles, S, nomFichierQte(saison));
      toast("Fichier Excel téléchargé.");
    } catch (e) { console.error(e); toast("L'export Excel a échoué.", "error"); }
  }

  async function supprimer(l) {
    if (!ligneVide(l.values) && !(await confirmer("Supprimer cette ligne ?", `${ecole.l}, ${long(l.date)} : les quantités saisies seront effacées.`, { ok: "Supprimer", danger: true }))) return;
    clearTimeout(l.timer); l.timer = null;
    try {
      if (!l.nouvelle || !ligneVide(l.values)) await store.supprimerLigneAgrimerQte(ecole.k, l.date);
      lignes[ecole.k].delete(l.date);
      dessiner();
    } catch (e) { console.error(e); toast("Suppression impossible. Vérifiez la connexion.", "error"); }
  }

  // ---------- Enregistrement ----------
  function setStatus(l, s) {
    l.state = s;
    if (!l.status) return;
    l.status.className = `st ${s}`;
    l.status.replaceChildren(s === "saving" ? h("span", { class: "spinner" }) : s === "saved" ? icon("check") : s === "error" ? icon("alert") : "");
    l.status.title = { saving: "Enregistrement…", saved: "Enregistré", error: "Erreur", pending: "" }[s] || "";
  }
  async function enregistrer(l, k) {
    clearTimeout(l.timer); l.timer = null;
    setStatus(l, "saving");
    try {
      await store.enregistrerLigneAgrimerQte(k, l.date, l.values);
      l.nouvelle = ligneVide(l.values);
      l.tr?.classList.toggle("nouvelle", l.nouvelle);
      setStatus(l, "saved");
    } catch (e) {
      console.error(e);
      setStatus(l, "error");
      toast(e?.code === "permission-denied" ? "Refusé par Firebase : recopiez les règles (Paramètres > Règles Firebase)." : `Échec de l'enregistrement du ${dayMonth(l.date)}. Vérifiez la connexion.`, "error");
    }
  }
  const enAttente = () => Object.entries(lignes).flatMap(([k, m]) => [...m.values()].filter((l) => l.timer).map((l) => [l, k]));
  const flush = () => Promise.all(enAttente().map(([l, k]) => enregistrer(l, k)));

  // ---------- Tableau ----------
  let totauxCells = [], sousTotaux = new Map();
  function majTotaux() {
    const liste = [...lignes[ecole.k].values()];
    const t = totauxQte(liste.map((l) => l.values));
    PRODUITS.forEach((p, j) => { if (totauxCells[j]) totauxCells[j].textContent = aff(t[p.k]) || "0"; });
    for (const [mois, cells] of sousTotaux) {
      const st = totauxQte(liste.filter((l) => l.date.startsWith(mois)).map((l) => l.values));
      PRODUITS.forEach((p, j) => { cells[j].textContent = aff(st[p.k]); });
    }
    const remplies = liste.filter((l) => !ligneVide(l.values));
    const nFl = remplies.filter((l) => PRODUITS.some((p) => p.g === "fl" && l.values[p.k])).length;
    const nLt = remplies.filter((l) => PRODUITS.some((p) => p.g === "lt" && l.values[p.k])).length;
    cartes[0].set(t.fl); cartes[0].querySelector(".ag-foot").textContent = `${ecole.l} · ${nFl} livraison${nFl > 1 ? "s" : ""}`;
    cartes[1].set(t.lt); cartes[1].querySelector(".ag-foot").textContent = `${ecole.l} · ${nLt} livraison${nLt > 1 ? "s" : ""}`;
    cartes[2].set(remplies.length); cartes[2].querySelector(".ag-foot").textContent = `année scolaire ${libelleScolaire(saison)}`;
    onglets.querySelectorAll(".ag-ecole").forEach((b, i) => {
      const n = [...lignes[ECOLES_QTE[i].k].values()].filter((l) => !ligneVide(l.values)).length;
      b.querySelector(".nb").textContent = n;
    });
  }

  function dessinerOnglets() {
    onglets.replaceChildren(...ECOLES_QTE.map((e) => h("button", { class: `ag-ecole ${e === ecole ? "active" : ""}`, role: "tab",
      "aria-selected": String(e === ecole), style: { "--ec": e.couleur }, onclick: () => choisirEcole(e) },
    h("span", { class: "pt" }), e.l, h("span", { class: "nb", title: "Lignes saisies cette année scolaire" }, "0"))),
    h("button", { class: "btn ag-export", onclick: exporter, title: `Toutes les livraisons de l'année scolaire ${libelleScolaire(saison)} (Bourg et Elizaberry)` }, icon("excel"), "Exporter Excel"));
  }

  const rangs = PRODUITS.map((p, j) => PRODUITS.slice(0, j).filter((x) => x.g === p.g).length);
  const cls = (p, j) => `tinted ${rangs[j] % 2 ? "alt" : ""} ${j && PRODUITS[j - 1].g !== p.g ? "sep" : ""}`;
  const sty = (p) => ({ "--tint": GROUPES_QTE[p.g].couleur });

  function dessiner() {
    dessinerOnglets();
    const k = ecole.k;
    const liste = [...lignes[k].values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    const groupes = h("tr", { class: "groups" }, h("th", {}),
      ...Object.entries(GROUPES_QTE).map(([g, x]) => h("th", { colspan: PRODUITS.filter((p) => p.g === g).length, style: { "--group-color": x.couleur } }, h("span", {}, x.l))),
      h("th", {}));
    const libelles = h("tr", {}, h("th", {}, "Date"), ...PRODUITS.map((p, j) => h("th", { class: cls(p, j), style: sty(p) }, p.l)),
      h("th", { class: "status" }, h("span", { class: "sr-only" }, "Actions")));
    const tbody = h("tbody");
    sousTotaux = new Map();
    let mois = null, r = 0;
    for (const l of liste) {
      const m = l.date.slice(0, 7);
      if (m !== mois) {
        mois = m;
        const cells = PRODUITS.map((p, j) => h("td", { class: cls(p, j), style: sty(p) }));
        sousTotaux.set(m, cells);
        tbody.append(h("tr", { class: "mois" }, h("td", {}, libelleMois(m)), ...cells, h("td", {})));
      }
      l.inputs = PRODUITS.map((p, j) => {
        const input = h("input", { class: "cell", inputmode: "decimal", autocomplete: "off", maxlength: 10,
          "aria-label": `${ecole.l} ${p.l} ${l.date}`, value: saisie(l.values[p.k]), "data-r": r, "data-c": j });
        input.addEventListener("input", () => {
          const propre = input.value.replace(/[^\d.,]/g, "").replace(".", ",");
          if (propre !== input.value) input.value = propre;
          l.values = { ...l.values, [p.k]: quantite(propre) };
          majTotaux();
          setStatus(l, "pending");
          clearTimeout(l.timer);
          l.timer = setTimeout(() => enregistrer(l, k), 700);
        });
        input.addEventListener("keydown", (e) => naviguer(e, liste, Number(input.dataset.r), j));
        input.addEventListener("focus", () => { l.tr.classList.add("focus"); input.select(); });
        input.addEventListener("blur", () => { l.tr.classList.remove("focus"); input.value = saisie(l.values[p.k]); });
        return input;
      });
      l.status = h("span", { class: "st" });
      setStatus(l, l.timer ? "pending" : l.state === "error" ? "error" : "");
      l.tr = h("tr", { class: l.nouvelle && ligneVide(l.values) ? "nouvelle" : "", style: { animationDelay: `${Math.min(r, 25) * 18}ms` } },
        h("td", { class: "date" }, h("span", { class: "wd" }, weekday(l.date)), dayMonth(l.date), h("span", { class: "an" }, l.date.slice(0, 4))),
        ...l.inputs.map((input, j) => h("td", { class: cls(PRODUITS[j], j), style: sty(PRODUITS[j]) }, input)),
        h("td", { class: "status" }, h("span", { class: "ag-actions" }, l.status,
          h("button", { class: "ag-suppr", title: "Supprimer la ligne", "aria-label": `Supprimer la ligne du ${long(l.date)}`, onclick: () => supprimer(l) }, icon("trash")))));
      tbody.append(l.tr);
      r++;
    }
    totauxCells = PRODUITS.map((p, j) => h("td", { class: cls(p, j), style: sty(p) }));
    const tfoot = h("tfoot", {}, h("tr", {}, h("td", {}, "TOTAL"), ...totauxCells, h("td", {})));
    const table = h("table", { class: "grid-table" }, h("thead", {}, groupes, libelles), tbody, tfoot);
    zone.replaceChildren(
      liste.length ? h("div", { class: "table-wrap" }, table)
        : h("div", { class: "card empty" }, h("div", { class: "ico", html: icon("panier").innerHTML }),
          h("h3", {}, `Aucune ligne pour ${ecole.l}`), h("p", {}, `Année scolaire ${libelleScolaire(saison)}. Choisissez une date en haut à droite puis « Ajouter une ligne ».`)),
      h("p", { class: "note" }, "Une ligne par date de livraison : choisissez la date, « Ajouter une ligne », puis tapez les quantités (virgule acceptée, ex. 31,315). ",
        "Enregistrement automatique · Entrée ou ↓ : ligne suivante · ← → : colonne voisine. Une ligne laissée vide n'est pas enregistrée."));
    majTotaux();
  }

  function naviguer(e, liste, r, c) {
    const aller = (dr, dc) => { const t = liste[r + dr]?.inputs?.[c + dc]; if (t) { e.preventDefault(); t.focus(); } };
    if (e.key === "Enter" || e.key === "ArrowDown") aller(1, 0);
    else if (e.key === "ArrowUp") aller(-1, 0);
    else if (e.key === "ArrowRight" && e.target.selectionStart === e.target.value.length) aller(0, 1);
    else if (e.key === "ArrowLeft" && e.target.selectionStart === 0) aller(0, -1);
  }

  await charger();
  dessinerBarre();
  dessiner();
  return { flush, pending: () => enAttente().length > 0 || Object.values(lignes).some((m) => [...m.values()].some((l) => l.state === "saving")) };
}

