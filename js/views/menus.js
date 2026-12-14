// Pages « Menus » et « Menus vacances » : créateur de menus (un menu par mois, historique conservé).
// Clic sur une case = écrire ; appui long sur une ligne = la déplacer (déposée sur une autre ligne, elles s'échangent).
import { h, icon, toast, confirmer } from "../ui.js";
import { moisChips, blocRegles } from "./commun.js";
import * as M from "../menus/modele.js";
import { rendreMenu, ajusterTaille, ICONES } from "../menus/rendu.js";
import { classerAvecIA, ErreurIA, telechargerEpack, nomFichierEpack, pointsAttente } from "../menus/epack.js";
import { lireCleApi, lireModeleIA, enregistrerModeleSecours, lirePointIA, enregistrerPointIA } from "../cle-api.js";
import { lireMenuExcel, placerSemaines, ErreurImport } from "../menus/import-excel.js";
import { exporterCanva } from "../menus/canva.js";
import { telechargerMenuExcel } from "../menus/export-excel.js";
import * as D from "../menus/diet.js";

const POUBELLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
const ETINCELLES = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>';
const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });

export const render = (page, ctx) => monter(page, ctx, false);
/** Page « Menus vacances » : même éditeur, menus enregistrés à part (collection menusVacances). */
export const renderVacances = (page, ctx) => monter(page, ctx, true);

async function monter(page, { year, data, store, auth, setSubtitle }, vac) {
  const COL = vac ? "menusVacances" : "menus";
  const NOM = vac ? "Menus_vacances" : "Menus";          // début des noms de fichiers exportés
  const TYPE_EPACK = vac ? "vacances" : "";               // historique Epack séparé
  setSubtitle("Cliquez une case pour écrire · « + » pour les labels · appui long pour déplacer une ligne");

  // ---------- Chargement ----------
  let tous, autres, config, imagesInfo;
  try {
    const [m, c, im, a] = await Promise.all([store.listerMenus(COL), store.chargerConfigMenus(), store.listerImagesMenus(),
      store.listerMenus(vac ? "menus" : "menusVacances").catch(() => [])]); // l'autre page : plats et mémoires partagés
    tous = m; config = M.normaliserConfig(c); imagesInfo = im; autres = a;
  } catch (e) {
    if (e?.code !== "permission-denied") throw e;
    page.append(alerteRegles(auth?.currentUid?.()));
    return null;
  }
  config.masques = config.masques || [];          // plats retirés de la bibliothèque (clés normalisées)
  const biblio = M.bibliotheque([...autres, ...tous], config.masques);
  const sauverConfig = () => store.enregistrerConfigMenus(config).catch((e) => {
    console.error(e);
    toast(e?.code === "permission-denied" ? "Refusé par Firebase : recollez les règles de sécurité (Paramètres)." : "Enregistrement impossible.", "error");
  });
  const images = new Map(); // id → dataURL
  const charger = async (ids) => {
    await Promise.all([...new Set(ids)].filter((id) => id && !images.has(id)).map(async (id) => {
      const url = await store.lireImageMenu(id).catch(() => null);
      if (url) images.set(id, url);
    }));
  };
  const idsLogos = () => [...config.gauche, ...config.droite, ...config.pied].filter((x) => x.startsWith("img:")).map((x) => x.slice(4));
  await charger(idsLogos());

  // ---------- État ----------
  const maintenant = new Date();
  let mois0 = year === maintenant.getFullYear() ? maintenant.getMonth() : 0;
  let menu = null;
  let timer = null, enCours = false, justeGlisse = false, pop = null, sugg = null;
  let modeEpack = false, iaEnCours = false, nbHistorique = 0, messageIA = "";
  // Règles diet : résultat du dernier contrôle (mois affiché), empreinte du menu à ce moment, règle surlignée
  let diet = null, dietSig = "", dietOuvert = false, dietEnCours = false, dietMsg = "", dietCible = "";
  const bandeauDiet = h("div", { class: "mn-diet", hidden: true });
  const barreEpack = h("div", { class: "mn-epack-bar", hidden: true });
  const inputExcel = h("input", { type: "file", accept: ".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", hidden: true,
    onchange: () => { const f = inputExcel.files[0]; inputExcel.value = ""; if (f) importerExcel(f); } });

  const zoneMois = h("div", {});
  const statut = h("span", { class: "mn-statut" });
  const barreSemaines = h("div", { class: "mn-semaines-bar" });
  const scene = h("div", { class: "mn-scene" });
  const btn = (txt, ic, onclick, cls = "btn") => h("button", { class: cls, onclick }, ico(ic), txt);
  // Liste déroulante « Exporter » : tous les exports du menu au même endroit.
  const listeExport = h("div", { class: "mn-export-liste", role: "menu", hidden: true });
  const menuExport = h("div", { class: "mn-export" },
    h("button", { class: "btn primary", "aria-haspopup": "menu", onclick: () => basculerExport() }, ico("download"), "Exporter",
      h("span", { class: "mn-export-fleche", html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>' })),
    listeExport);
  const choixExport = (ic, titre, detail, action) => h("button", { class: "mn-export-choix", role: "menuitem",
    onclick: () => { basculerExport(false); action(); } }, ico(ic), h("span", {}, h("b", {}, titre), h("small", {}, detail)));
  listeExport.append(
    choixExport("print", "PDF", "Impression A4 paysage", () => exporterPdf()),
    choixExport("download", "Image PNG", "Haute définition, pour afficher ou partager", () => exporterPng()),
    choixExport("download", "Canva", "Fichier .pptx modifiable dans Canva", () => exporterVersCanva()),
    choixExport("excel", "Excel", "Grille du menu + détail des plats (.xlsx)", () => exporterExcel()),
    choixExport("excel", "Fichier Epack", "Températures pour le logiciel Epack (.xlsx)", () => telechargerFichierEpack()));
  function basculerExport(ouvrir = listeExport.hidden) {
    listeExport.hidden = !ouvrir;
    menuExport.classList.toggle("ouvert", ouvrir);
  }
  const fermerExport = (e) => { if (!listeExport.hidden && !menuExport.contains(e.target)) basculerExport(false); };
  const escExport = (e) => { if (e.key === "Escape" && !listeExport.hidden) basculerExport(false); };
  document.addEventListener("mousedown", fermerExport);
  document.addEventListener("keydown", escExport);
  /** Encart léger : fine bordure autour des boutons, nom du groupe en dessous. */
  const groupe = (nom, ...boutons) => h("div", { class: "mn-groupe" }, h("div", { class: "mn-groupe-btns" }, ...boutons), h("div", { class: "mn-groupe-nom" }, nom));
  page.append(
    h("div", { class: "toolbar" }, zoneMois,
      h("div", { class: "mn-outils" }, statut,
        groupe("Epack",
          h("button", { class: "btn btn-ia", onclick: () => genererEpack(), title: "L'IA propose une température pour chaque plat" },
            h("span", { html: ETINCELLES, style: { display: "inline-flex" } }), "Générer Epack"),
          h("button", { class: "btn btn-epack", onclick: () => basculerEpack(), title: "Vérifier ou saisir les températures à la main" }, ico("edit"), "Éditer Epack")),
        groupe("Import / export",
          btn("Importer Excel", "upload", () => inputExcel.click()),
          menuExport),
        groupe("Autres",
          h("button", { class: "btn btn-diet", onclick: () => controlerDiet(), title: "Vérifier les règles diet du menu (friture, crudités, poisson…)" }, ico("shield"), "Contrôler diet"),
          btn("Logos", "settings", ouvrirLogos)))),
    barreSemaines, bandeauDiet, barreEpack, scene, inputExcel,
    h("p", { class: "mn-aide" }, "Astuce : en tapant un plat déjà utilisé, l'app le propose avec ses labels. Les modifications sont enregistrées automatiquement."));

  const setStatut = (etat) => {
    statut.replaceChildren(
      etat === "saving" ? h("span", { class: "spinner" }) : etat === "ok" ? h("span", { html: CHECK, style: { display: "inline-flex", width: "14px", color: "var(--success)" } }) : "",
      { saving: "Enregistrement…", ok: "Enregistré", attente: "Modifications non enregistrées", "": "" }[etat] || "");
  };

  function dessinerMois() {
    zoneMois.replaceChildren(moisChips(mois0, (m) => ouvrirMois(m), (i) => tous.some((x) => x.mois === M.cleMois(year, i))));
  }

  async function ouvrirMois(m0) {
    await flush();
    fermerPop();
    mois0 = m0;
    diet = null; dietOuvert = false; dietCible = "";
    const cle = M.cleMois(year, mois0);
    menu = M.normaliser(tous.find((x) => x.mois === cle) || null, cle, { vac, periodes: data?.periodes || [] });
    await charger(Object.values(menu.vacances).flatMap((v) => v.decor.map((d) => d.id)));
    nbHistorique = ((await store.listerEpack?.(cle, TYPE_EPACK).catch(() => [])) || []).length;
    dessinerMois();
    setStatut(tous.some((x) => x.mois === cle) ? "ok" : "");
    dessiner();
  }

  // ---------- Dessin ----------
  function dessiner() {
    barreSemaines.replaceChildren(h("span", { class: "lbl" }, "Semaines :"), ...menu.semaines.filter((s) => s.type !== "off").map((s) => {
      const d = new Date(`${s.lundi}T00:00:00`);
      return h("button", { class: `mn-sem ${s.type}`, title: vac ? "Cliquer : Menu ↔ Hors vacances" : "Cliquer : Menu ↔ Vacances", onclick: () => {
        s.type = s.type === "vacances" ? "menu" : "vacances";
        M.masquerEnTrop(menu.semaines);
        modifie(); dessiner();
      } }, `${d.getDate()} ${["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][d.getMonth()]}`,
      h("span", { class: "etat" }, s.type === "vacances" ? (vac ? "Hors vacances" : "Vacances") : "Menu"));
    }));
    page.querySelector(".btn-epack")?.classList.toggle("actif", modeEpack);
    dessinerDiet();
    dessinerBarreEpack();
    const el = rendreMenu(menu, { edition: true, epack: modeEpack, config, images });
    el.style.zoom = "";
    scene.replaceChildren(el);
    surlignerDiet();
    ajusterTaille(el);
    ajusterZoom();
  }
  /** Le menu A4 occupe toute la largeur disponible (agrandi ou réduit), recalculé à chaque changement de largeur. */
  function ajusterZoom() {
    const el = scene.querySelector(".mn-page");
    if (!el) return;
    const base = el.getBoundingClientRect().width / (Number(el.style.zoom) || 1); // largeur A4 sans zoom // largeur A4 sans zoom
    const dispo = scene.clientWidth - 36;
    if (dispo > 0 && base > 0) el.style.zoom = String(Math.min(2.2, dispo / base));
  }
  const pageEl = () => scene.querySelector(".mn-page");
  const zoom = () => Number(pageEl()?.style.zoom) || 1;

  // ---------- Enregistrement automatique ----------
  function modifie() {
    setStatut("attente");
    clearTimeout(timer);
    timer = setTimeout(sauver, 800);
  }
  async function sauver() {
    clearTimeout(timer); timer = null;
    if (!menu) return;
    enCours = true; setStatut("saving");
    const doc = M.pourEnregistrer(menu);
    try {
      await store.enregistrerMenu(doc, COL);
      tous = [...tous.filter((x) => x.mois !== doc.mois), doc];
      setStatut("ok"); dessinerMois();
    } catch (e) {
      console.error(e); setStatut("attente");
      toast(e?.code === "permission-denied" ? "Refusé par Firebase : mettez à jour les règles de sécurité." : "Échec de l'enregistrement du menu.", "error");
    }
    enCours = false;
  }
  async function flush() { if (timer) await sauver(); }

  // ---------- Édition d'une case ----------
  function editerLigne(li) {
    const date = li.dataset.date, i = Number(li.dataset.i);
    const x = M.jour(menu, date).lignes[i];
    const input = h("input", { class: "mn-edition", value: x.t, placeholder: M.LIGNES[i], maxlength: 80 });
    li.classList.add("edit");
    li.replaceChildren(input);
    input.focus(); input.select();
    let choix = [], actif = -1, fini = false;

    const majSugg = () => {
      fermerSugg();
      choix = M.suggestions(biblio, input.value);
      actif = -1;
      if (!choix.length) return;
      const r = li.getBoundingClientRect();
      sugg = h("div", { class: "mn-suggestions", style: { left: `${Math.max(8, r.left)}px`, top: `${r.bottom + 6}px` } },
        h("div", { class: "titre" }, "Bibliothèque de plats"),
        choix.map((s) => h("div", { class: "mn-sugg", onmousedown: (e) => { e.preventDefault(); if (!e.target.closest(".poubelle")) valider(s); } },
          h("button", { class: "poubelle", title: "Retirer ce plat de la bibliothèque", tabindex: "-1", html: POUBELLE,
            onmousedown: (e) => { e.preventDefault(); e.stopPropagation(); retirerPlat(s.t); majSugg(); input.focus(); } }),
          h("span", { class: "t" }, s.t), s.ue ? h("span", { class: "ue" }, "*") : null,
          s.l.map((k) => M.label(k)).filter(Boolean).map((lb) => h("img", { src: lb.src, alt: lb.l })))));
      document.body.append(sugg);
    };
    const surligner = () => sugg?.querySelectorAll(".mn-sugg").forEach((b, n) => b.classList.toggle("actif", n === actif));

    function valider(s, suivant = false) {
      if (fini) return; fini = true;
      fermerSugg();
      const texte = (s ? s.t : input.value).replace(/\s+/g, " ").trim();
      const avant = JSON.stringify(x);
      if (M.norm(texte) !== M.norm(x.t || "")) { delete x.temp; delete x.doute; }
      x.t = texte;
      const connu = s || (x.l.length === 0 && !x.ue ? biblio.get(M.norm(texte)) : null);
      reprendrePlat(texte);
      if (connu && texte) { x.l = [...connu.l]; x.ue = connu.ue; if (connu.temp && !x.temp && !M.estGouter(i)) x.temp = connu.temp; }
      if (!texte) { x.l = []; x.ue = false; }
      M.ajouterPlat(biblio, x, M.estGouter(i));
      if (JSON.stringify(x) !== avant) modifie();
      dessiner();
      if (suivant && i < M.NB_LIGNES - 1) {
        const n = scene.querySelector(`.mn-ligne[data-date="${date}"][data-i="${i + 1}"]`);
        if (n) editerLigne(n);
      }
    }
    input.addEventListener("input", majSugg);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && choix.length) { e.preventDefault(); actif = (actif + 1) % choix.length; surligner(); }
      else if (e.key === "ArrowUp" && choix.length) { e.preventDefault(); actif = (actif - 1 + choix.length) % choix.length; surligner(); }
      else if (e.key === "Enter") { e.preventDefault(); valider(actif >= 0 ? choix[actif] : null, true); }
      else if (e.key === "Tab") { e.preventDefault(); valider(null, true); }
      else if (e.key === "Escape") { fini = true; fermerSugg(); dessiner(); }
    });
    input.addEventListener("blur", () => valider(null));
  }
  function fermerSugg() { sugg?.remove(); sugg = null; }

  /** Retire un plat des suggestions (mémorisé pour tous les appareils). */
  function retirerPlat(t) {
    const k = M.norm(t);
    biblio.delete(k);
    if (!config.masques.includes(k)) { config.masques.push(k); sauverConfig(); }
    toast(`« ${t} » retiré de la bibliothèque`);
  }
  /** Un plat retiré puis retapé volontairement revient dans la bibliothèque. */
  function reprendrePlat(t) {
    const k = M.norm(t || "");
    if (k && config.masques.includes(k)) { config.masques = config.masques.filter((x) => x !== k); sauverConfig(); }
  }

  function editerTexte(el, valeur, appliquer, max = 60) {
    const input = h("input", { class: "mn-edition", value: valeur, maxlength: max, style: { fontSize: "inherit", fontFamily: "inherit", color: "inherit" } });
    el.replaceChildren(input);
    input.focus(); input.select();
    let fini = false;
    const ok = (garder) => { if (fini) return; fini = true; if (garder) { appliquer(input.value.trim()); modifie(); } dessiner(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(true); if (e.key === "Escape") ok(false); });
    input.addEventListener("blur", () => ok(true));
  }

  // ---------- Fenêtres « + » ----------
  function fermerPop() { pop?.remove(); pop = null; }
  function ouvrirPop(ancre, construire) {
    fermerPop();
    const r = ancre.getBoundingClientRect();
    pop = h("div", { class: "mn-pop" });
    construire(pop);
    document.body.append(pop);
    const w = pop.offsetWidth, hh = pop.offsetHeight;
    pop.style.left = `${Math.min(window.innerWidth - w - 10, Math.max(10, r.left - w / 2 + r.width / 2))}px`;
    pop.style.top = `${r.bottom + hh + 12 > window.innerHeight ? Math.max(10, r.top - hh - 8) : r.bottom + 8}px`;
  }
  const option = (contenu, nom, on, onclick, cls = "") => h("button", { class: `mn-opt ${on ? "on" : ""} ${cls}`, onclick },
    h("span", { class: "ic" }, contenu), nom, h("span", { class: "ok", html: CHECK }));

  function popLabels(btn) {
    const date = btn.dataset.date, i = Number(btn.dataset.i);
    const x = M.jour(menu, date).lignes[i];
    const remplir = (p) => {
      p.replaceChildren(h("h4", {}, `${M.LIGNES[i]} — labels`),
        ...M.LABELS.map((lb) => option(h("img", { src: lb.src, alt: "" }), lb.l, x.l.includes(lb.k), () => {
          x.l = x.l.includes(lb.k) ? x.l.filter((k) => k !== lb.k) : [...x.l, lb.k];
          M.ajouterPlat(biblio, x, M.estGouter(i)); modifie(); dessiner(); remplir(p);
        })),
        h("div", { class: "sep" }),
        option(h("b", { style: { color: "#1d4ed8" } }, "*"), "Aide UE (ligne en bleu)", x.ue, () => { x.ue = !x.ue; M.ajouterPlat(biblio, x, M.estGouter(i)); modifie(); dessiner(); remplir(p); }),
        h("div", { class: "sep" }),
        option(h("span", { html: icon("alert").innerHTML, style: { color: "var(--danger)" } }), "Vider la ligne", false, () => {
          Object.assign(x, M.ligneVide()); delete x.temp; delete x.doute; modifie(); dessiner(); fermerPop();
        }, "danger"));
    };
    ouvrirPop(btn, remplir);
  }

  function popJour(btn) {
    const date = btn.dataset.date;
    const j = M.jour(menu, date);
    const titre = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00`));
    const remplir = (p) => {
      const ferme = M.estFerme(j, date);
      p.replaceChildren(h("h4", {}, titre),
        option(h("span", { html: ICONES.feuille, style: { color: "#16a34a" } }), "Menu végétarien", j.veg, () => { j.veg = !j.veg; modifie(); dessiner(); remplir(p); }),
        option(h("span", { html: ICONES.gateau, style: { color: "#db2777" } }), "Journée anniversaire", j.anniv, () => { j.anniv = !j.anniv; modifie(); dessiner(); remplir(p); }),
        h("div", { class: "sep" }),
        option(h("span", { html: icon("calendar").innerHTML, style: { color: "#64748b" } }), "Pas de service (férié…)", ferme, () => { j.ferme = !ferme; modifie(); dessiner(); remplir(p); }),
        option(h("span", { html: icon("edit").innerHTML, style: { color: "#8b5cf6" } }), "Journée libre (texte au choix)", !!j.libre, async () => {
          if (j.libre) { j.libre = false; j.texte = ""; modifie(); dessiner(); remplir(p); return; }
          const plein = j.lignes.some((x) => x.t || x.l.length);
          fermerPop();
          if (plein && !(await confirmer("Passer en journée libre ?", `Les plats du ${titre} seront effacés et remplacés par un texte libre.`, { ok: "Continuer" }))) return;
          j.lignes = j.lignes.map(() => M.ligneVide());
          j.libre = true; j.texte = ""; j.ferme = false;
          modifie(); dessiner();
          const zone = scene.querySelector(`.mn-libre[data-date="${date}"]`);
          if (zone) editerTexte(zone, "", (t) => { j.texte = t; }, 120);
        }),
        h("div", { class: "sep" }),
        option(h("span", { html: icon("alert").innerHTML, style: { color: "var(--danger)" } }), "Vider la journée", false, async () => {
          fermerPop();
          if (!(await confirmer("Vider cette journée ?", `Tous les plats du ${titre} seront effacés.`, { ok: "Vider", danger: true }))) return;
          delete menu.jours[date]; modifie(); dessiner();
        }, "danger"));
    };
    ouvrirPop(btn, remplir);
  }

  // ---------- Clics ----------
  scene.addEventListener("click", (e) => {
    if (justeGlisse) return;
    const el = e.target.closest("[data-act]");
    if (!el || e.target.closest(".mn-edition, .mn-ligne.edit")) return;
    const act = el.dataset.act;
    if (act === "ligne") editerLigne(el);
    else if (act === "labels") { e.stopPropagation(); popLabels(el); }
    else if (act === "temp") { e.stopPropagation(); popTemp(el); }
    else if (act === "temp") { e.stopPropagation(); popTemp(el); }
    else if (act === "jour") { e.stopPropagation(); popJour(el); }
    else if (act === "libre") { const j = M.jour(menu, el.dataset.date); editerTexte(el, j.texte || "", (t) => { j.texte = t; }, 120); }
    else if (act === "titre") editerTexte(el, menu.titre || M.titreDefaut(menu.mois, vac), (v) => { menu.titre = v === M.titreDefaut(menu.mois, vac) ? "" : v; });
    else if (act === "vac-titre") { const v = M.vacances(menu, el.dataset.cle); editerTexte(el, v.titre || M.titreEncart(vac), (t) => { v.titre = t; }); }
    else if (act === "vac-ajout") ouvrirGalerie(el.dataset.cle);
    else if (act === "decor-suppr") { M.vacances(menu, el.dataset.cle).decor.splice(Number(el.dataset.decor), 1); modifie(); dessiner(); }
  });
  const fermerSurClic = (e) => { if (pop && !pop.contains(e.target) && !e.target.closest("[data-act=labels],[data-act=jour],[data-act=temp]")) fermerPop(); };
  const surTouche = (e) => { if (e.key === "Escape") fermerPop(); };
  document.addEventListener("mousedown", fermerSurClic);
  document.addEventListener("keydown", surTouche);
  const observateur = new ResizeObserver(() => ajusterZoom());
  observateur.observe(scene);

  // ---------- Appui long : déplacer une ligne (échange avec la ligne visée) ----------
  scene.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const decor = e.target.closest(".mn-decor");
    if (decor) { glisserDecor(e, decor); return; }
    const li = e.target.closest(".mn-ligne");
    if (!li || e.target.closest("button, input")) return;
    const x0 = e.clientX, y0 = e.clientY;
    let actif = false, cible = null, fantome = null;
    const placer = (x, y) => { if (fantome) { fantome.style.left = `${x}px`; fantome.style.top = `${y}px`; } };
    const minuteur = setTimeout(() => {
      actif = true;
      fermerPop();
      li.classList.add("source");
      document.body.classList.add("mn-glisse");
      const x = M.jour(menu, li.dataset.date).lignes[Number(li.dataset.i)];
      fantome = h("div", { class: "mn-fantome" }, x.t || M.LIGNES[Number(li.dataset.i)]);
      document.body.append(fantome);
      placer(x0, y0);
      navigator.vibrate?.(15);
    }, 420);
    const bouge = (ev) => {
      if (!actif) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) fin(); return; }
      ev.preventDefault();
      placer(ev.clientX, ev.clientY);
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".mn-ligne");
      const nouvelle = el && el !== li ? el : null;
      if (cible !== nouvelle) { cible?.classList.remove("cible"); cible = nouvelle; cible?.classList.add("cible"); }
    };
    const leve = () => {
      if (actif) {
        justeGlisse = true; setTimeout(() => { justeGlisse = false; }, 60);
        if (cible) echanger(li, cible);
      }
      fin();
    };
    const fin = () => {
      clearTimeout(minuteur);
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", leve);
      window.removeEventListener("pointercancel", fin);
      li.classList.remove("source"); cible?.classList.remove("cible"); fantome?.remove();
      document.body.classList.remove("mn-glisse");
    };
    window.addEventListener("pointermove", bouge, { passive: false });
    window.addEventListener("pointerup", leve);
    window.addEventListener("pointercancel", fin);
  });

  function echanger(a, b) {
    const la = M.jour(menu, a.dataset.date).lignes, ia = Number(a.dataset.i);
    const lb = M.jour(menu, b.dataset.date).lignes, ib = Number(b.dataset.i);
    [la[ia], lb[ib]] = [lb[ib], la[ia]];
    modifie(); dessiner();
    for (const [d, i] of [[a.dataset.date, ia], [b.dataset.date, ib]]) {
      scene.querySelector(`.mn-ligne[data-date="${d}"][data-i="${i}"]`)?.classList.add("permute");
    }
  }

  // ---------- Images de vacances : déplacer / redimensionner ----------
  function glisserDecor(e, el) {
    if (e.target.closest(".mn-decor-x")) return;
    e.preventDefault();
    const cle = el.dataset.cle, n = Number(el.dataset.decor);
    const d = M.vacances(menu, cle).decor[n];
    const encart = el.closest(".mn-encart").getBoundingClientRect();
    const redim = !!e.target.closest(".mn-decor-poignee");
    const x0 = e.clientX, y0 = e.clientY, depart = { ...d };
    el.classList.add("actif");
    const bouge = (ev) => {
      const dx = ((ev.clientX - x0) / encart.width) * 100, dy = ((ev.clientY - y0) / encart.height) * 100;
      if (redim) { d.w = Math.round(Math.min(100, Math.max(4, depart.w + dx)) * 10) / 10; el.style.width = `${d.w}%`; }
      else {
        d.x = Math.round(Math.min(98, Math.max(-30, depart.x + dx)) * 10) / 10;
        d.y = Math.round(Math.min(98, Math.max(-60, depart.y + dy)) * 10) / 10;
        el.style.left = `${d.x}%`; el.style.top = `${d.y}%`;
      }
    };
    const leve = () => {
      window.removeEventListener("pointermove", bouge); window.removeEventListener("pointerup", leve);
      el.classList.remove("actif");
      if (JSON.stringify(d) !== JSON.stringify(depart)) modifie();
    };
    window.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", leve);
  }

  // ---------- Bibliothèque d'images (décorations et logos) ----------
  async function importer(fichiers) {
    const ajoutees = [];
    for (const f of fichiers) {
      try {
        const { blob, largeur, hauteur } = await compresser(f);
        const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
        const octets = new Uint8Array(await blob.arrayBuffer());
        const info = { nom: f.name.slice(0, 80), type: blob.type, largeur, hauteur };
        await store.creerImageMenu(id, info, octets);
        imagesInfo.push({ id, ...info, taille: octets.length });
        images.set(id, await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }));
        ajoutees.push(id);
      } catch (e) {
        console.error(e);
        toast(e?.code === "permission-denied" ? "Refusé par Firebase : mettez à jour les règles de sécurité." : `Image « ${f.name} » impossible à importer.`, "error");
      }
    }
    if (ajoutees.length) toast(`${ajoutees.length} image${ajoutees.length > 1 ? "s" : ""} ajoutée${ajoutees.length > 1 ? "s" : ""} à la bibliothèque`);
    return ajoutees;
  }

  function modal(titre, texte, contenu, actions) {
    const fermer = () => { back.remove(); document.removeEventListener("keydown", esc); };
    const esc = (e) => { if (e.key === "Escape") fermer(); };
    const back = h("div", { class: "modal-back", onclick: (e) => e.target === back && fermer() },
      h("div", { class: "modal large card", role: "dialog", "aria-modal": "true" },
        h("h3", {}, titre), texte ? h("p", {}, texte) : null, contenu,
        h("div", { class: "actions" }, ...(actions ? actions(fermer) : []), h("button", { class: "btn", onclick: fermer }, "Fermer"))));
    document.body.append(back);
    document.addEventListener("keydown", esc);
    return fermer;
  }

  async function ouvrirGalerie(cle) {
    await charger(imagesInfo.map((x) => x.id));
    const grille = h("div", { class: "mn-galerie" });
    const input = h("input", { type: "file", accept: "image/*", multiple: true, class: "sr-only" });
    let fermer;
    const remplir = () => {
      grille.replaceChildren(...(imagesInfo.length ? imagesInfo.map((im) => h("div", { class: "mn-vignette", title: im.nom, onclick: () => {
        const v = M.vacances(menu, cle);
        v.decor.push({ id: im.id, x: 8 + (v.decor.length * 14) % 70, y: 12, w: 14 });
        modifie(); dessiner(); fermer();
      } },
      h("img", { src: images.get(im.id) || "", alt: im.nom }),
      h("button", { class: "x", title: "Supprimer de la bibliothèque", onclick: async (e) => {
        e.stopPropagation();
        if (!(await confirmer("Supprimer cette image ?", "Elle disparaîtra de la bibliothèque et des menus qui l'utilisent.", { ok: "Supprimer", danger: true }))) return;
        try { await store.supprimerImageMenu(im.id); imagesInfo = imagesInfo.filter((x) => x.id !== im.id); images.delete(im.id); remplir(); dessiner(); }
        catch (err) { console.error(err); toast("Suppression impossible", "error"); }
      } }, "×"))) : [h("p", { class: "note" }, "Aucune image pour l'instant : importez vos décorations (sapin, soleil, citrouille…).")]));
    };
    input.addEventListener("change", async () => {
      const ids = await importer([...input.files]); input.value = "";
      remplir();
      if (ids.length === 1) { const v = M.vacances(menu, cle); v.decor.push({ id: ids[0], x: 8 + (v.decor.length * 14) % 70, y: 12, w: 14 }); modifie(); dessiner(); fermer(); }
    });
    remplir();
    fermer = modal("Ajouter une image", "Choisissez une image de votre bibliothèque, ou importez-en une nouvelle. Vous pourrez ensuite la déplacer et l'agrandir dans l'encart.",
      h("div", {}, input, grille), () => [h("button", { class: "btn primary", onclick: () => input.click() }, ico("upload"), "Importer des images")]);
  }

  async function ouvrirLogos() {
    await charger(imagesInfo.map((x) => x.id));
    const liste = h("div", {});
    const input = h("input", { type: "file", accept: "image/*", multiple: true, class: "sr-only" });
    const place = (id) => (config.gauche.includes(id) ? "gauche" : config.droite.includes(id) ? "droite" : config.pied.includes(id) ? "pied" : "");
    const remplir = () => {
      const tousLogos = [...M.LOGOS_INTEGRES.map((x) => ({ id: x.id, l: x.l, src: x.src })),
        ...imagesInfo.map((im) => ({ id: `img:${im.id}`, l: im.nom, src: images.get(im.id) }))];
      liste.replaceChildren(...tousLogos.map((lg) => {
        const sel = h("select", { onchange: async () => {
          for (const k of ["gauche", "droite", "pied"]) config[k] = config[k].filter((x) => x !== lg.id);
          if (sel.value) config[sel.value].push(lg.id);
          try { await store.enregistrerConfigMenus(config); dessiner(); }
          catch (e) { console.error(e); toast("Enregistrement des logos impossible", "error"); }
        } }, [["", "Non affiché"], ["gauche", "En-tête, à gauche"], ["droite", "En-tête, à droite"], ["pied", "Bandeau du bas"]].map(([v, t]) => h("option", { value: v, selected: place(lg.id) === v }, t)));
        return h("div", { class: "mn-logo-ligne" }, h("span", { class: "ic" }, lg.src ? h("img", { src: lg.src, alt: "" }) : null), h("span", { class: "nom" }, lg.l), sel);
      }));
    };
    input.addEventListener("change", async () => { await importer([...input.files]); input.value = ""; remplir(); });
    remplir();
    modal("Logos de la mise en page", "En-tête : la mairie à gauche, les labels à droite. Bandeau du bas : les partenaires. Valable pour tous les menus.",
      h("div", {}, input, liste), () => [h("button", { class: "btn", onclick: () => input.click() }, ico("upload"), "Importer un logo")]);
  }

  // ---------- Import d'un menu Excel ----------
  async function importerExcel(fichier) {
    fermerPop();
    let analyse;
    try { analyse = await lireMenuExcel(fichier); }
    catch (e) { if (!(e instanceof ErreurImport)) console.error(e); toast(e instanceof ErreurImport ? e.message : "Fichier Excel illisible.", "error"); return; }
    const lundis = M.semainesDuMois(menu.mois);
    const { placees, vacances: vac, parOrdre } = placerSemaines(analyse, lundis);
    const nomMois = M.nomMois(menu.mois);
    if (!placees.length) {
      const lu = analyse.mois !== null ? ` Le titre du fichier parle de ${["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][analyse.mois]} : choisissez ce mois avec les pastilles, puis réimportez.` : "";
      toast(`Les dates du fichier ne correspondent à aucune semaine de ${nomMois}.${lu}`, "error");
      return;
    }
    const fmt = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${d.getDate()} ${["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][d.getMonth()]}`; };
    const jours = placees.flatMap((p) => p.jours);
    const nbPlats = jours.reduce((n, j) => n + j.lignes.filter((x) => x.t).length, 0);
    const nbUe = jours.reduce((n, j) => n + j.lignes.filter((x) => x.t && x.ue).length, 0);
    const nbVeg = jours.filter((j) => j.veg).length;
    const dejaRempli = placees.some((p) => M.joursSemaine(p.lundi).some((d) => menu.jours[d]?.lignes?.some((x) => x.t)));
    const ligne = (titre, valeur) => h("div", { class: "mn-import-l" }, h("span", {}, titre), h("b", {}, valeur));
    const resume = h("div", { class: "mn-import" },
      ligne("Semaines de menu", placees.map((p) => fmt(p.lundi)).join(" · ")),
      vac.length ? ligne("Vacances", vac.map(fmt).join(" · ")) : null,
      ligne("Plats", String(nbPlats)),
      ligne("Labels reconnus", String(analyse.labels)),
      ligne("Aide UE (*)", String(nbUe)),
      ligne("Journées végétariennes", String(nbVeg)),
      parOrdre ? h("p", { class: "note" }, `Les dates du fichier ne correspondent pas à ${nomMois} : les semaines sont placées dans l'ordre du fichier (1re semaine du fichier = semaine du ${fmt(lundis[0])}).`) : null,
      analyse.semaines.length > placees.length ? h("p", { class: "note" }, `${analyse.semaines.length - placees.length} semaine(s) du fichier en trop pour ${nomMois} : ignorée(s).`) : null,
      dejaRempli ? h("p", { class: "mn-import-alerte" }, "Ces semaines contiennent déjà des plats : ils seront remplacés par ceux du fichier.") : null);
    modal(`Importer « ${fichier.name} » dans ${nomMois}`, "Vérifiez ce qui a été lu dans le fichier :", resume, (fermer) => [
      h("button", { class: "btn primary", onclick: () => { fermer(); appliquerImport(placees, vac); } }, ico("upload"), "Importer"),
    ]);
  }

  function appliquerImport(placees, vac) {
    for (const p of placees) {
      const s = menu.semaines.find((x) => x.lundi === p.lundi);
      if (s) s.type = "menu";
      const dates = M.joursSemaine(p.lundi);
      for (const j of p.jours) {
        const date = dates[j.j];
        const avant = menu.jours[date];
        menu.jours[date] = { veg: j.veg, anniv: !!avant?.anniv, lignes: j.lignes.map((x, i) => {
          const y = { t: x.t, l: [...x.l], ue: x.ue };
          const temp = !M.estGouter(i) && x.t ? biblio.get(M.norm(x.t))?.temp : null; // mémoire Epack
          if (temp) y.temp = temp;
          return y;
        }) };
        menu.jours[date].lignes.forEach((x, i) => M.ajouterPlat(biblio, x, M.estGouter(i)));
      }
    }
    for (const l of vac) { const s = menu.semaines.find((x) => x.lundi === l); if (s) s.type = "vacances"; }
    M.masquerEnTrop(menu.semaines);
    modifie(); dessiner();
    toast("Menu importé : vérifiez-le, il est déjà enregistré");
  }

  // ---------- Règles diet ----------
  function surlignerDiet() {
    scene.querySelectorAll(".mn-ligne.diet-cible").forEach((e) => e.classList.remove("diet-cible"));
    const r = dietOuvert && diet?.resultats.find((x) => x.id === dietCible);
    for (const l of r ? r.lignes : []) scene.querySelector(`.mn-ligne[data-date="${l.date}"][data-i="${l.i}"]`)?.classList.add("diet-cible");
  }

  function dessinerDiet() {
    bandeauDiet.hidden = !dietOuvert;
    if (!dietOuvert) return;
    const nomMois = M.nomMois(menu.mois);
    const fermer = h("button", { class: "mn-diet-x", title: "Fermer le bandeau", onclick: () => { dietOuvert = false; dietCible = ""; dessinerDiet(); surlignerDiet(); }, html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' });
    if (dietEnCours || !diet) {
      bandeauDiet.replaceChildren(h("div", { class: "mn-diet-tete" }, h("b", {}, `Règles diet — ${nomMois}`),
        h("span", { class: "mn-epack-ia" }, pointsAttente(), dietMsg || "L'IA analyse les plats"), fermer));
      return;
    }
    const alertes = diet.resultats.filter((r) => r.statut !== "ok");
    const oks = diet.resultats.filter((r) => r.statut === "ok");
    const perime = D.signatureDiet(menu) !== dietSig;
    const ligneRegle = (r) => h("button", { class: `mn-diet-r ${r.statut}${dietCible === r.id ? " cible" : ""}`, title: r.lignes.length ? "Cliquer pour surligner les plats concernés" : "",
      onclick: () => { dietCible = dietCible === r.id ? "" : r.id; dessinerDiet(); surlignerDiet(); } },
      h("span", { class: "pt" }), h("b", {}, r.l), h("span", { class: "t" }, r.texte));
    const nbAlertes = alertes.filter((r) => r.statut === "alerte").length;
    bandeauDiet.replaceChildren(...[
      h("div", { class: "mn-diet-tete" },
        h("b", {}, `Règles diet — ${nomMois}`),
        h("span", { class: `mn-diet-bilan ${nbAlertes ? "ko" : "ok"}` }, nbAlertes ? `${nbAlertes} règle${nbAlertes > 1 ? "s" : ""} non respectée${nbAlertes > 1 ? "s" : ""}` : "Toutes les règles sont respectées"),
        fermer),
      perime ? h("div", { class: "mn-diet-perime" }, ico("alert"),
        h("span", {}, "Le menu a été modifié depuis ce contrôle : les alertes ne tiennent pas compte des derniers changements."),
        h("button", { class: "btn sm", onclick: () => controlerDiet() }, "Recontrôler")) : null,
      diet.nonEtiquetees ? h("p", { class: "note" }, `${diet.nonEtiquetees} plat(s) n'ont pas pu être analysés et ne sont pas comptés.`) : null,
      alertes.length ? h("div", { class: "mn-diet-liste" }, ...alertes.map(ligneRegle)) : null,
      oks.length ? h("details", { class: "mn-diet-ok", open: !alertes.length || undefined },
        h("summary", {}, `✓ ${oks.length} règle${oks.length > 1 ? "s" : ""} respectée${oks.length > 1 ? "s" : ""}`),
        h("div", { class: "mn-diet-liste" }, ...oks.map(ligneRegle))) : null,
    ].filter(Boolean));
  }

  /** Étiquette les lignes qui ne le sont pas encore (mémoire, sinon IA en une demande), puis applique les règles. */
  async function controlerDiet() {
    if (dietEnCours) return;
    fermerPop();
    const lignes = D.lignesDiet(menu);
    if (!lignes.length) { toast("Ce menu n'a encore aucun plat à contrôler.", "error"); return; }
    const memoire = D.memoireDiet([...autres, ...tous.filter((x) => x.mois !== menu.mois), menu]);
    const aEnvoyer = [];
    let parMemoire = 0, change = false;
    for (const l of lignes) {
      if (D.aJour(l.x, l.i)) continue;
      const cle = D.cleDiet(l.x, l.i), connu = memoire.get(cle);
      if (connu) { l.x.diet = [...connu]; l.x.dietT = cle; parMemoire++; change = true; } else aEnvoyer.push(l);
    }
    dietOuvert = true;
    let parIA = 0;
    if (aEnvoyer.length) {
      const cle = lireCleApi(auth?.currentUid?.());
      if (!cle) { toast("Ajoutez votre clé Gemini dans Paramètres › Clé API pour analyser les plats.", "error"); if (!diet) dietOuvert = false; dessinerDiet(); return; }
      dietEnCours = true; dietMsg = `L'IA analyse ${aEnvoyer.length} plat${aEnvoyer.length > 1 ? "s" : ""}`; dessinerDiet();
      const nomJour = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${M.JOURS[(d.getDay() + 6) % 7].toLowerCase()} ${d.getDate()}/${d.getMonth() + 1}`; };
      try {
        const res = await D.etiqueterAvecIA(
          aEnvoyer.map((l, id) => ({ id, jour: nomJour(l.date), rang: D.rangTexte(l.i), plat: l.x.t.trim() })),
          { cle, modele: lireModeleIA(), point: lirePointIA(),
            onAttente: (sec) => { dietMsg = `Google demande de patienter : nouvel essai dans ${sec} s`; dessinerDiet(); },
            onModele: (m) => enregistrerModeleSecours(m), onPoint: enregistrerPointIA });
        aEnvoyer.forEach((l, id) => { const t = res.get(id); if (t) { l.x.diet = t; l.x.dietT = D.cleDiet(l.x, l.i); parIA++; change = true; } });
      } catch (e) {
        if (!(e instanceof ErreurIA)) console.error(e);
        toast(e instanceof ErreurIA ? e.message : "L'IA n'a pas pu analyser les plats.", "error");
      }
      dietEnCours = false; dietMsg = "";
    }
    if (change) modifie(); // les étiquettes sont enregistrées avec le menu
    diet = D.evaluer(menu);
    dietSig = D.signatureDiet(menu);
    dietCible = "";
    dessiner();
    const n = diet.resultats.filter((r) => r.statut === "alerte").length;
    toast(`Contrôle diet : ${n ? `${n} alerte${n > 1 ? "s" : ""}` : "tout est bon"}${parIA ? ` · ${parIA} plat(s) analysés par l'IA` : ""}${parMemoire ? ` · ${parMemoire} repris de la mémoire` : ""}`, n ? "error" : undefined);
  }

  // ---------- Epack ----------
  const pastille = (k) => h("span", { class: `mn-temp t-${k} legende` });

  function basculerEpack(force) {
    modeEpack = force ?? !modeEpack;
    fermerPop();
    dessiner();
  }

  function compterEpack() {
    const lignes = M.lignesEpack(menu);
    const c = { total: lignes.length, sans: 0, doute: 0, chaud: 0, froid: 0, surgele: 0, ambiant: 0 };
    for (const l of lignes) {
      const t = M.tempLigne(l.x, l.i);
      if (!t) c.sans++; else c[t]++;
      if (l.x.doute && !M.estGouter(l.i)) c.doute++;
    }
    return c;
  }

  function dessinerBarreEpack() {
    barreEpack.hidden = !modeEpack;
    if (!modeEpack) return;
    const c = compterEpack();
    barreEpack.replaceChildren(
      h("div", { class: "mn-epack-titre" }, h("b", {}, "Mode Epack"),
        iaEnCours ? h("span", { class: "mn-epack-ia" }, pointsAttente(), messageIA || "L'IA classe les plats")
          : h("span", { class: "note" }, `${c.total} lignes · ${c.sans ? `${c.sans} sans température` : "toutes renseignées"}${c.doute ? ` · ${c.doute} à vérifier (?)` : ""}`)),
      h("div", { class: "mn-epack-legende" }, ...M.TEMPS.map((t) => h("span", {}, pastille(t.k), t.l, c[t.k] ? h("b", {}, ` ${c[t.k]}`) : null))),
      h("div", { class: "mn-epack-actions" },
        h("button", { class: "btn sm", onclick: ouvrirHistoriqueEpack }, ico("calendar"), `Historique${nbHistorique ? ` (${nbHistorique})` : ""}`),
        h("button", { class: "btn sm primary", disabled: iaEnCours || !c.total, onclick: telechargerFichierEpack }, ico("download"), "Télécharger le fichier Epack"),
        h("button", { class: "btn sm", onclick: () => basculerEpack(false), title: "Quitter le mode Epack" }, "Terminer")));
  }

  function popTemp(btn) {
    const date = btn.dataset.date, i = Number(btn.dataset.i);
    const x = M.jour(menu, date).lignes[i];
    ouvrirPop(btn, (p) => {
      p.replaceChildren(h("h4", {}, x.t),
        ...M.TEMPS.map((t) => option(pastille(t.k), t.l, x.temp === t.k, () => {
          x.temp = t.k; delete x.doute;
          M.ajouterPlat(biblio, x); modifie(); dessiner(); fermerPop();
        })),
        h("div", { class: "sep" }),
        option(h("span", { class: "mn-temp t-aucune legende" }, "–"), "Effacer la température", false, () => {
          delete x.temp; delete x.doute; modifie(); dessiner(); fermerPop();
        }));
    });
  }

  /** La mémoire des plats déjà classés, puis l'IA, remplissent les températures manquantes. */
  async function genererEpack() {
    if (iaEnCours) return;
    fermerPop();
    if (!M.lignesEpack(menu).length) { toast("Ce menu n'a encore aucun plat à exporter.", "error"); return; }
    const lignes = M.lignesEpack(menu).filter((l) => !M.estGouter(l.i)); // goûters : toujours froid, sans IA
    let memoire = 0;
    const aEnvoyer = []; // toutes les lignes encore sans température, envoyées en UNE seule demande
    for (const l of lignes) {
      if (l.x.temp) continue; // déjà renseigné (à la main ou avant) : on garde
      const connu = biblio.get(M.norm(l.x.t))?.temp;
      if (connu) { l.x.temp = connu; delete l.x.doute; memoire++; continue; }
      aEnvoyer.push(l);
    }
    modeEpack = true;
    let ia = 0, doutes = 0, erreur = false;
    if (aEnvoyer.length) {
      const cle = lireCleApi(auth?.currentUid?.());
      if (!cle) {
        if (memoire) modifie();
        dessiner();
        toast(`${memoire ? `${memoire} plat(s) repris de la mémoire. ` : ""}Pour les ${aEnvoyer.length} autre(s) : ajoutez votre clé Gemini dans Paramètres › Clé API, ou choisissez les températures à la main (bulles).`, "error");
        return;
      }
      iaEnCours = true; messageIA = ""; dessiner();
      const nomJour = (iso) => { const d = new Date(`${iso}T00:00:00`); return `${M.JOURS[(d.getDay() + 6) % 7].toLowerCase()} ${d.getDate()}/${d.getMonth() + 1}`; };
      try {
        const res = await classerAvecIA(
          aEnvoyer.map((l, id) => ({ id, jour: nomJour(l.date), rang: M.LIGNES[l.i].toLowerCase(), plat: l.x.t.trim() })),
          { cle, modele: lireModeleIA(), point: lirePointIA(),
            onAttente: (sec) => { messageIA = `Google demande de patienter : nouvel essai dans ${sec} s`; dessinerBarreEpack(); },
            onModele: (m) => { enregistrerModeleSecours(m); messageIA = `Modèle remplacé par ${m}…`; dessinerBarreEpack(); },
            onPoint: enregistrerPointIA });
        aEnvoyer.forEach((l, id) => {
          const r = res.get(id);
          if (!r) return;
          l.x.temp = r.temperature;
          if (r.doute) { l.x.doute = true; doutes++; } else delete l.x.doute;
          M.ajouterPlat(biblio, l.x);
          ia++;
        });
      } catch (e) {
        if (!(e instanceof ErreurIA)) console.error(e);
        erreur = true;
        toast(e instanceof ErreurIA ? e.message : "L'IA n'a pas pu classer les plats. Vous pouvez choisir les températures à la main.", "error");
      }
      iaEnCours = false; messageIA = "";
    }
    if (memoire || ia) modifie();
    dessiner();
    if (erreur && !memoire && !ia) return;
    const restant = compterEpack().sans;
    const parts = [memoire ? `${memoire} par la mémoire` : "", ia ? `${ia} par l'IA` : "", doutes ? `${doutes} à vérifier (?)` : "", restant ? `${restant} à compléter` : ""].filter(Boolean);
    toast(parts.length ? `Températures : ${parts.join(" · ")}` : "Toutes les températures étaient déjà renseignées");
  }

  async function telechargerFichierEpack() {
    const lignes = M.lignesEpack(menu);
    const sans = lignes.filter((l) => !M.tempLigne(l.x, l.i)).length;
    if (sans && !(await confirmer("Températures manquantes", `${sans} ligne(s) sans température seront exportées en froid. Continuer ?`, { ok: "Télécharger" }))) return;
    const rows = lignes.map((l) => ({ date: l.date, menu: l.menu, plat: l.plat, temp: M.tempLigne(l.x, l.i) || "froid" }));
    try {
      await flush();
      await telechargerEpack(rows, nomFichierEpack(menu.mois));
    } catch (e) { console.error(e); toast("Impossible de créer le fichier Epack", "error"); return; }
    const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const id = `${menu.mois}_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    try {
      await store.creerEpack(id, { mois: menu.mois, date: d.toISOString(), nb: rows.length, type: TYPE_EPACK,
        lignes: rows.map((r) => ({ d: r.date, m: r.menu === "Gouters" ? "G" : "S", p: r.plat, t: r.temp })) });
      nbHistorique++; dessinerBarreEpack();
      toast("Fichier Epack téléchargé et ajouté à l'historique");
    } catch (e) {
      console.error(e);
      toast(e?.code === "permission-denied" ? "Fichier téléchargé, mais l'historique est refusé : recollez les règles Firebase (Paramètres)." : "Fichier téléchargé, mais l'historique n'a pas pu être enregistré.", "error");
    }
  }

  function ouvrirHistoriqueEpack() {
    const liste = h("div", { class: "mn-hist" }, h("div", { class: "spinner" }));
    const fmtD = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const versRows = (it) => it.lignes.map((l) => ({ date: l.d, menu: l.m === "G" ? "Gouters" : "Menu Scolaire", plat: l.p, temp: l.t }));
    const remplir = async () => {
      let items;
      try { items = await store.listerEpack(menu.mois, TYPE_EPACK); }
      catch (e) { liste.replaceChildren(h("p", { class: "note" }, e?.code === "permission-denied" ? "Accès refusé : recollez les règles Firebase (Paramètres)." : "Historique indisponible.")); return; }
      nbHistorique = items.length; dessinerBarreEpack();
      if (!items.length) { liste.replaceChildren(h("p", { class: "note" }, "Aucun fichier Epack téléchargé pour ce mois.")); return; }
      liste.replaceChildren(...items.map((it) => {
        const n = (t) => it.lignes.filter((l) => l.t === t).length;
        return h("div", { class: "mn-hist-ligne" },
          h("div", { class: "mn-hist-info" }, h("b", {}, fmtD.format(new Date(it.date))),
            h("div", { class: "mn-hist-meta" }, `${it.nb} lignes`, ...M.TEMPS.map((t) => (n(t.k) ? h("span", {}, pastille(t.k), String(n(t.k))) : null)))),
          h("button", { class: "btn sm", onclick: () => telechargerEpack(versRows(it), nomFichierEpack(it.mois)).catch(() => toast("Téléchargement impossible", "error")) }, ico("download"), "Télécharger"),
          h("button", { class: "btn sm danger", onclick: async () => {
            if (!(await confirmer("Supprimer cette génération ?", "Elle sera retirée de l'historique Epack.", { ok: "Supprimer", danger: true }))) return;
            try { await store.supprimerEpack(it.id); remplir(); } catch { toast("Suppression impossible", "error"); }
          } }, "Supprimer"));
      }));
    };
    remplir();
    modal(`Historique Epack — ${M.nomMois(menu.mois)}`, "Chaque fichier Epack téléchargé est gardé ici avec ses températures : vous pouvez le retélécharger.", liste);
  }

  // ---------- Exports ----------
  async function rendreExport() {
    await flush();
    const el = rendreMenu(menu, { edition: false, config, images });
    const boite = h("div", { class: "rapport hors-ecran", "aria-hidden": "true" }, el);
    document.querySelector(".rapport")?.remove();
    document.body.append(boite);
    await Promise.all([...boite.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    await document.fonts?.ready;
    ajusterTaille(el);
    return boite;
  }
  async function exporterPdf() {
    try {
      const boite = await rendreExport();
      const titre = document.title;
      document.title = `${NOM}_${menu.mois}`;
      document.body.classList.add("impression-rapport");
      window.addEventListener("afterprint", () => { document.body.classList.remove("impression-rapport"); boite.remove(); document.title = titre; }, { once: true });
      window.print();
    } catch (e) { console.error(e); toast("Impossible de préparer le PDF", "error"); }
  }
  async function exporterVersCanva() {
    let boite;
    try {
      toast("Préparation du fichier pour Canva…");
      boite = await rendreExport();
      await exporterCanva(boite.firstChild, `${NOM}_${menu.mois}.pptx`);
      toast("Fichier téléchargé : dans Canva, « Créer un design » › « Importer un fichier », puis choisissez ce fichier .pptx");
    } catch (e) { console.error(e); toast("Impossible de créer le fichier pour Canva", "error"); }
    boite?.remove();
  }
  async function exporterExcel() {
    try {
      await flush();
      await telechargerMenuExcel(menu, `${NOM}_${menu.mois}.xlsx`);
      toast("Fichier Excel téléchargé");
    } catch (e) { console.error(e); toast("Impossible de créer le fichier Excel", "error"); }
  }
  async function exporterPng() {
    let boite;
    try {
      toast("Préparation de l'image…");
      boite = await rendreExport();
      if (!window.html2canvas) await new Promise((ok, ko) => document.head.append(h("script", { src: "js/vendor/html2canvas.min.js", onload: ok, onerror: ko })));
      const el = boite.firstChild;
      const canvas = await window.html2canvas(el, { scale: 3, backgroundColor: "#ffffff", logging: false, width: el.offsetWidth, height: el.offsetHeight, windowWidth: el.offsetWidth });
      const blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
      const url = URL.createObjectURL(blob);
      const a = h("a", { href: url, download: `${NOM}_${menu.mois}.png` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast("Image téléchargée");
    } catch (e) { console.error(e); toast("Impossible de créer l'image", "error"); }
    boite?.remove();
  }

  await ouvrirMois(mois0);
  return {
    flush,
    pending: () => !!timer || enCours,
    destroy: () => {
      fermerPop(); fermerSugg();
      document.removeEventListener("mousedown", fermerSurClic);
      document.removeEventListener("mousedown", fermerExport);
      document.removeEventListener("keydown", escExport);
      document.removeEventListener("keydown", surTouche);
      observateur.disconnect();
    },
  };
}

/** Compression d'une image importée (≤ 1000 px, WebP, < 850 Ko). */
async function compresser(fichier) {
  const bmp = await createImageBitmap(fichier);
  let max = 1000;
  for (let essai = 0; essai < 6; essai++) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.86));
    if (!blob || blob.type !== "image/webp") blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    if (blob.size < 850000) return { blob, largeur: c.width, hauteur: c.height };
    max = Math.round(max * 0.72);
  }
  throw new Error("Image trop lourde");
}

/** Écran affiché tant que les règles Firebase des menus ne sont pas publiées. */
function alerteRegles(uid) {
  return h("div", { class: "card empty" },
    h("div", { class: "ico", html: icon("shield").innerHTML }),
    h("h3", {}, "Une étape dans Firebase avant d'utiliser les menus"),
    h("p", {}, "Les menus sont enregistrés dans de nouvelles collections : il faut mettre à jour les règles de sécurité une fois."),
    blocRegles(uid));
}
