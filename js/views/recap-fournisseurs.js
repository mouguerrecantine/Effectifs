// Récapitulatif fournisseurs (Annexe 1 FranceAgriMer, « Programme Lait et Fruits à l'école ») — une page par école (Bourg, Elizaberry).
// Sous-onglets = fournisseurs (ajout / suppression) ; pour chacun : identité (commune aux deux écoles), destinataire (l'école),
// tableau des produits livrés (lignes ajoutées / supprimées librement), sous-totaux par forfait, export Excel au format d'origine.
import { h, icon, pref, toast, confirmer, demander } from "../ui.js";
import { ECOLES_RECAP, QUALITES, UNITES, MAX_LIGNES, MAX_FOURNISSEURS, normaliserConfig, ligneRecap, ligneVideRecap, idFournisseur,
  idLignes, nombre, sousTotaux, nomFichierRecap } from "../recap/modele.js";

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const virgule = (n) => (n == null ? "" : String(n).replace(".", ","));
const COLONNES = [
  { k: "p", l: "Dénomination de vente du produit livré", cls: "rc-p", ph: "Produit livré" },
  { k: "q", l: "Qualité du produit", sous: "BIO, AOP, AOC, IGP, LABEL ROUGE ou CONVENTIONNEL", cls: "rc-q", ph: "BIO…" },
  { k: "f", l: "N° forfait", cls: "rc-f", ph: "n°" },
  { k: "d", l: "Date de livraison", cls: "rc-d" },
  { k: "r", l: "Référence du bordereau de livraison", cls: "rc-r", ph: "Bordereau" },
  { k: "n", l: "Quantité livrée", cls: "rc-n", ph: "0" },
  { k: "u", l: "Poids (Kg ou L)", cls: "rc-u" },
];

export async function render(page, { store, setSubtitle }, ecoleK) {
  const ecole = ECOLES_RECAP.find((e) => e.k === ecoleK) || ECOLES_RECAP[0];
  setSubtitle(`Programme Lait et Fruits à l'école — Annexe 1, récapitulatif par fournisseur · ${ecole.l}`);
  page.classList.add("rc-page");
  page.style.setProperty("--ec", ecole.couleur);

  const { config: cfg0, lignes: docs } = await store.chargerRecap();
  let config = cfg0;
  const tableaux = new Map(docs.map((d) => [idLignes(d.ecole, d.four), d.lignes.map((l) => ({ ...l }))]));
  let fourId = pref.get("recap.four", null);
  if (!config.fournisseurs.some((f) => f.id === fourId)) fourId = config.fournisseurs[0]?.id || null;

  const barre = h("div", { class: "rc-barre" });
  const corps = h("div", { class: "rc-corps" });
  page.append(barre, corps);
  const datalist = h("datalist", { id: "rc-qualites" }, QUALITES.map((q) => h("option", { value: q })));
  page.append(datalist);

  // ---------- Enregistrement (réglages + tableau courant), avec état affiché ----------
  const etat = h("span", { class: "rc-etat" });
  const montrerEtat = (s) => {
    etat.className = `rc-etat ${s}`;
    etat.replaceChildren(...(s === "saving" ? [h("span", { class: "spinner" }), "Enregistrement…"] : s === "saved" ? [icon("check"), "Enregistré"]
      : s === "error" ? [icon("alert"), "Non enregistré"] : s === "pending" ? ["Modifié…"] : []));
  };
  const timers = new Map(); // clé → { t, f }
  const enCours = new Set();
  function planifier(cle, f) {
    clearTimeout(timers.get(cle)?.t);
    montrerEtat("pending");
    timers.set(cle, { f, t: setTimeout(() => lancer(cle), 800) });
  }
  async function lancer(cle) {
    const x = timers.get(cle); if (!x) return;
    clearTimeout(x.t); timers.delete(cle);
    enCours.add(cle); montrerEtat("saving");
    try { await x.f(); if (!timers.size) montrerEtat("saved"); }
    catch (e) {
      console.error(e); montrerEtat("error");
      toast(e?.code === "permission-denied" ? "Refusé par Firebase : recopiez les règles (Paramètres > Règles Firebase)." : "Enregistrement impossible. Vérifiez la connexion.", "error");
    } finally { enCours.delete(cle); }
  }
  const flush = () => Promise.all([...timers.keys()].map(lancer));
  const sauverConfig = () => planifier("config", () => store.enregistrerConfigRecap(config));
  const sauverTableau = (four) => planifier(`t_${four}`, () => store.enregistrerLignesRecap(ecole.k, four, (tableaux.get(idLignes(ecole.k, four)) || []).map(ligneRecap)));

  const lignesDe = (four) => { const k = idLignes(ecole.k, four); if (!tableaux.has(k)) tableaux.set(k, []); return tableaux.get(k); };
  const nbRemplies = (four) => lignesDe(four).filter((l) => !ligneVideRecap(ligneRecap(l))).length;

  // ---------- Barre : fournisseurs + export ----------
  function dessinerBarre() {
    barre.replaceChildren(
      h("div", { class: "ag-ecoles rc-fours", role: "tablist", "aria-label": "Fournisseur" },
        ...config.fournisseurs.map((f) => h("button", { class: `ag-ecole ${f.id === fourId ? "active" : ""}`, role: "tab", "aria-selected": String(f.id === fourId),
          style: { "--ec": ecole.couleur }, "data-four": f.id, title: f.raison || f.nom, onclick: () => choisir(f.id) },
        h("span", { class: "pt" }), h("span", { class: "nom" }, f.nom), h("span", { class: "nb" }, String(nbRemplies(f.id))))),
        h("button", { class: "btn sm rc-ajout-four", onclick: ajouterFournisseur, title: "Ajouter un fournisseur (et son tableau pour chaque école)" }, icon("plus"), "Fournisseur")),
      h("div", { class: "rc-actions" }, etat,
        h("button", { class: "btn primary", onclick: exporter, disabled: !config.fournisseurs.length,
          title: `Un onglet par fournisseur, au format de l'Annexe 1 (${nomFichierRecap(ecole.k)})` }, icon("excel"), "Exporter Excel")));
  }
  const majCompteur = () => {
    const b = barre.querySelector(`[data-four="${fourId}"] .nb`); if (b) b.textContent = String(nbRemplies(fourId));
  };

  async function choisir(id) {
    if (id === fourId) return;
    fourId = id; pref.set("recap.four", id);
    dessinerBarre(); dessinerCorps();
  }

  async function ajouterFournisseur() {
    if (config.fournisseurs.length >= MAX_FOURNISSEURS) { toast(`${MAX_FOURNISSEURS} fournisseurs au maximum.`, "error"); return; }
    const nom = await demander("Nouveau fournisseur", "Nom court de l'onglet (ex. « fraichadour »). Vous compléterez ensuite la raison sociale, l'adresse et le SIRET. Le fournisseur est ajouté pour Bourg et pour Elizaberry.", { ok: "Ajouter", placeholder: "Nom du fournisseur" });
    if (!nom) return;
    if (config.fournisseurs.some((f) => f.nom.toLowerCase() === nom.trim().toLowerCase())) { toast("Ce fournisseur existe déjà.", "error"); return; }
    const id = idFournisseur(nom, config.fournisseurs.map((f) => f.id));
    config = normaliserConfig({ ...config, fournisseurs: [...config.fournisseurs, { id, nom, raison: nom.toUpperCase(), adresse: "", siret: "" }] });
    fourId = id; pref.set("recap.four", id);
    sauverConfig(); await lancer("config");
    dessinerBarre(); dessinerCorps();
    corps.querySelector(".rc-ident input")?.focus();
  }

  async function supprimerFournisseur(f) {
    const n = ECOLES_RECAP.reduce((a, e) => a + (tableaux.get(idLignes(e.k, f.id)) || []).filter((l) => !ligneVideRecap(ligneRecap(l))).length, 0);
    if (!(await confirmer(`Supprimer le fournisseur « ${f.nom} » ?`, `Son onglet et ses tableaux de Bourg et d'Elizaberry seront supprimés${n ? ` (${n} ligne${n > 1 ? "s" : ""} saisie${n > 1 ? "s" : ""})` : ""}. Cette action est définitive.`, { ok: "Supprimer", danger: true }))) return;
    try {
      for (const k of [...timers.keys()]) if (k === "config" || k === `t_${f.id}`) { clearTimeout(timers.get(k).t); timers.delete(k); }
      await store.supprimerFournisseurRecap(config, f.id);
      config = normaliserConfig({ ...config, fournisseurs: config.fournisseurs.filter((x) => x.id !== f.id) });
      for (const e of ECOLES_RECAP) tableaux.delete(idLignes(e.k, f.id));
      fourId = config.fournisseurs[0]?.id || null;
      toast(`Fournisseur « ${f.nom} » supprimé.`);
      dessinerBarre(); dessinerCorps();
    } catch (e) { console.error(e); toast("Suppression impossible. Vérifiez la connexion.", "error"); }
  }

  // ---------- Corps : identité, destinataire, tableau ----------
  function champ(label, valeur, onInput, { large = false, placeholder = "" } = {}) {
    const input = h("input", { class: "input", value: valeur || "", placeholder, autocomplete: "off", maxlength: 300 });
    input.addEventListener("input", () => onInput(input.value));
    return h("label", { class: `field ${large ? "large" : ""}` }, h("span", { class: "lb" }, label), input);
  }

  function dessinerCorps() {
    const f = config.fournisseurs.find((x) => x.id === fourId);
    if (!f) {
      corps.replaceChildren(h("div", { class: "card empty" }, h("div", { class: "ico", html: icon("camion").innerHTML }),
        h("h3", {}, "Aucun fournisseur"), h("p", {}, "Ajoutez vos fournisseurs du programme Lait et Fruits : chacun a son tableau pour Bourg et pour Elizaberry."),
        h("button", { class: "btn primary", onclick: ajouterFournisseur }, icon("plus"), "Ajouter un fournisseur")));
      return;
    }
    const dest = config.ecoles[ecole.k];
    const majF = (k) => (v) => {
      f[k] = v;
      if (k === "nom") { const t = barre.querySelector(`[data-four="${f.id}"] .nom`); if (t) t.textContent = v.trim() || f.id; }
      sauverConfig();
    };
    const majD = (k) => (v) => { dest[k] = v; sauverConfig(); };

    const identite = h("div", { class: "card rc-ident" },
      h("div", { class: "card-head" }, h("h2", {}, "Identité du fournisseur"), h("span", { class: "hint" }, "commune à Bourg et Elizaberry")),
      h("div", { class: "rc-champs" },
        champ("Raison sociale", f.raison, majF("raison"), { large: true }),
        champ("Adresse", f.adresse, majF("adresse"), { large: true }),
        champ("N° SIRET", f.siret, majF("siret"), { placeholder: "14 chiffres" }),
        champ("Nom de l'onglet", f.nom, majF("nom"))),
      h("button", { class: "btn sm danger rc-suppr-four", onclick: () => supprimerFournisseur(f) }, icon("trash"), "Supprimer ce fournisseur"));
    const destinataire = h("div", { class: "card rc-dest" },
      h("div", { class: "card-head" }, h("h2", {}, "Destinataire de livraison"), h("span", { class: "hint" }, `${ecole.l} · tous les fournisseurs`)),
      h("div", { class: "rc-champs" },
        champ("Raison sociale", dest.raison, majD("raison"), { large: true }),
        champ("Adresse", dest.adresse, majD("adresse"), { large: true }),
        champ("N° SIRET", dest.siret, majD("siret"), { placeholder: "14 chiffres" })));

    corps.replaceChildren(h("div", { class: "rc-haut" }, identite, destinataire), tableau(f));
  }

  function tableau(f) {
    const lignes = lignesDe(f.id);
    const tbody = h("tbody");
    const sousTot = h("div", { class: "rc-st" });
    const compte = h("span", { class: "hint" });
    const majBas = () => {
      const st = sousTotaux(lignes.map(ligneRecap));
      sousTot.replaceChildren(h("span", { class: "titre" }, "Sous-totaux par forfait"),
        ...(st.length ? st.map((x) => h("span", { class: "rc-pastille" }, h("b", {}, x.f == null ? "Sans forfait" : `Forfait ${x.f}`),
          `${nf.format(x.n)}${x.u ? ` ${x.u}` : ""}`, h("small", {}, ` · ${x.lignes} livraison${x.lignes > 1 ? "s" : ""}`)))
          : [h("span", { class: "vide" }, "aucune quantité saisie")]));
      const n = lignes.filter((l) => !ligneVideRecap(ligneRecap(l))).length;
      compte.textContent = `${n} ligne${n > 1 ? "s" : ""} saisie${n > 1 ? "s" : ""}`;
      majCompteur();
    };
    const changer = () => { majBas(); sauverTableau(f.id); };

    const focusCase = (r, c) => { const el = tbody.querySelectorAll("tr")[r]?.querySelectorAll("[data-c]")[c]; if (el) { el.focus(); el.select?.(); } };
    function ajouter(apres = lignes.length - 1, focus = true) {
      if (lignes.length >= MAX_LIGNES) { toast(`${MAX_LIGNES} lignes au maximum.`, "error"); return; }
      const modele = lignes[apres] ? ligneRecap(lignes[apres]) : null; // reprend qualité, forfait et unité de la ligne précédente
      lignes.splice(apres + 1, 0, { p: "", q: modele?.q || "", f: modele?.f ?? null, d: "", r: "", n: null, u: modele?.u || "" });
      redessiner(); changer();
      if (focus) focusCase(apres + 1, 0);
    }
    async function supprimer(i) {
      const l = ligneRecap(lignes[i]);
      if (!ligneVideRecap(l) && !(await confirmer("Supprimer cette ligne ?", `${l.p || "Ligne sans dénomination"}${l.d ? ` — livrée le ${l.d.split("-").reverse().join("/")}` : ""}.`, { ok: "Supprimer", danger: true }))) return;
      lignes.splice(i, 1);
      redessiner(); changer();
    }
    function trier() {
      const avant = lignes.map((l) => l.d).join();
      lignes.sort((a, b) => (a.d || "9999") < (b.d || "9999") ? -1 : (a.d || "9999") > (b.d || "9999") ? 1 : 0);
      if (lignes.map((l) => l.d).join() === avant) { toast("Les lignes sont déjà dans l'ordre des dates."); return; }
      redessiner(); changer(); toast("Lignes triées par date de livraison.");
    }

    function cellule(l, i, col, c) {
      const k = col.k;
      let el;
      if (k === "u") {
        el = h("select", { class: `rc-in ${l.u ? "" : "vide"}`, "data-c": c, "aria-label": `${col.l}, ligne ${i + 1}` }, h("option", { value: "" }, "—"), UNITES.map((u) => h("option", { value: u, selected: l.u === u }, u)));
        el.addEventListener("change", () => { l.u = el.value; el.classList.toggle("vide", !l.u); changer(); });
      } else if (k === "d") {
        el = h("input", { class: `rc-in ${l.d ? "" : "vide"}`, type: "date", value: l.d || "", max: "2099-12-31", "data-c": c, "aria-label": `${col.l}, ligne ${i + 1}` });
        el.addEventListener("change", () => { l.d = el.value; el.classList.toggle("vide", !l.d); changer(); });
      } else {
        const num = k === "f" || k === "n";
        el = h("input", { class: "rc-in", value: num ? virgule(l[k]) : l[k] || "", placeholder: col.ph, autocomplete: "off", "data-c": c, "aria-label": `${col.l}, ligne ${i + 1}`,
          maxlength: k === "p" ? 200 : k === "r" ? 60 : 12, ...(num ? { inputmode: k === "f" ? "numeric" : "decimal" } : {}), ...(k === "q" ? { list: "rc-qualites" } : {}) });
        el.addEventListener("input", () => {
          if (num) {
            const propre = el.value.replace(k === "f" ? /\D/g : /[^\d.,]/g, "").replace(".", ",");
            if (propre !== el.value) el.value = propre;
            l[k] = nombre(propre, k === "f");
          } else l[k] = el.value;
          changer();
        });
        if (k === "q") el.addEventListener("blur", () => { el.value = el.value.trim().toUpperCase(); l.q = el.value; });
        if (num) el.addEventListener("blur", () => { el.value = virgule(l[k]); });
      }
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); if (i === lignes.length - 1) ajouter(i, false); focusCase(i + 1, c); }
        else if (k !== "d" && k !== "u" && e.key === "ArrowDown") { e.preventDefault(); focusCase(i + 1, c); }
        else if (k !== "d" && k !== "u" && e.key === "ArrowUp") { e.preventDefault(); focusCase(i - 1, c); }
      });
      el.addEventListener("focus", () => el.closest("tr").classList.add("focus"));
      el.addEventListener("blur", () => el.closest("tr").classList.remove("focus"));
      return h("td", { class: col.cls }, el);
    }

    function redessiner() {
      tbody.replaceChildren(...lignes.map((l, i) => h("tr", { style: { animationDelay: `${Math.min(i, 20) * 14}ms` } },
        h("td", { class: "rc-num" }, String(i + 1)),
        ...COLONNES.map((col, c) => cellule(l, i, col, c)),
        h("td", { class: "rc-act" },
          h("button", { class: "rc-mini", title: "Insérer une ligne en dessous", "aria-label": `Insérer une ligne sous la ligne ${i + 1}`, onclick: () => ajouter(i) }, icon("plus")),
          h("button", { class: "rc-mini danger", title: "Supprimer la ligne", "aria-label": `Supprimer la ligne ${i + 1}`, onclick: () => supprimer(i) }, icon("trash"))))));
      if (!lignes.length) tbody.append(h("tr", { class: "rc-vide" }, h("td", { colspan: COLONNES.length + 2 }, "Aucune ligne. Cliquez sur « Ajouter une ligne » pour saisir une livraison.")));
    }
    redessiner(); majBas();

    return h("div", { class: "card rc-tableau" },
      h("div", { class: "card-head" }, h("div", {}, h("h2", {}, `Produits livrés — ${f.nom}`), compte),
        h("div", { class: "rc-outils" }, h("button", { class: "btn sm", onclick: trier, title: "Remettre les lignes dans l'ordre des dates de livraison" }, icon("calendar"), "Trier par date"))),
      h("div", { class: "table-wrap" }, h("table", { class: "rc-table" },
        h("thead", {}, h("tr", {}, h("th", { class: "rc-num" }, "#"), ...COLONNES.map((col) => h("th", { class: col.cls }, col.l, col.sous ? h("small", {}, col.sous) : null)), h("th", { class: "rc-act" }))),
        tbody)),
      h("div", { class: "rc-bas" }, h("button", { class: "btn", onclick: () => ajouter() }, icon("plus"), "Ajouter une ligne"), sousTot));
  }

  // ---------- Export Excel (format des classeurs d'origine, un onglet par fournisseur) ----------
  async function exporter() {
    await flush();
    try {
      const [{ classeurRecap }, { telechargerClasseur }] = await Promise.all([import("../recap/export.js"), import("../xlsx.js")]);
      const logo = await fetch("assets/agrimer/franceagrimer.png").then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? new Uint8Array(b) : null)).catch(() => null);
      const { feuilles, S } = classeurRecap(config, ecole.k, (four) => (tableaux.get(idLignes(ecole.k, four)) || []).map(ligneRecap), logo);
      telechargerClasseur(feuilles, S, nomFichierRecap(ecole.k));
      toast(`${nomFichierRecap(ecole.k)} téléchargé (${feuilles.length} fournisseur${feuilles.length > 1 ? "s" : ""}).`);
    } catch (e) { console.error(e); toast("L'export Excel a échoué.", "error"); }
  }

  dessinerBarre();
  dessinerCorps();
  return { flush, pending: () => timers.size > 0 || enCours.size > 0 };
}

export const renderBourg = (page, ctx) => render(page, ctx, "b");
export const renderElizaberry = (page, ctx) => render(page, ctx, "e");
