// Point d'entrée : connexion, mise en page, navigation (#/page), choix de l'année.
import { configOk } from "./firebase-config.js";
import { UID_ACHETEUR } from "./metier.js";
import { h, icon, pref, toast } from "./ui.js";
import { demarrerMisesAJour } from "./maj.js";
import { blocRegles } from "./views/commun.js";
import { sauvegardeAutoSiBesoin } from "./sauvegarde.js";

const root = document.getElementById("app");
const ANNEE_MIN = 2025;

// Anti « clickjacking » : le site refuse de s'afficher dans le cadre (iframe) d'un autre site
// (GitHub Pages ne permet pas l'en-tête frame-ancestors / X-Frame-Options).
if (window.top !== window.self) {
  root.replaceChildren(h("p", { style: { padding: "24px" } }, "Ouvrez Outils cuisine directement dans un onglet."));
  throw new Error("Affichage dans un cadre refusé");
}

const ROUTES = {
  "tableau-de-bord": { title: "Tableau de bord", icon: "dashboard", view: () => import("./views/tableau-de-bord.js") },
  bilan: { title: "Bilan annuel", icon: "bilan", view: () => import("./views/bilan.js") },
  repas: { title: "Repas & goûters", icon: "repas", color: "--c-scolaire", view: () => import("./views/saisie-repas.js") },
  mercredis: { title: "Mercredis", icon: "mercredi", color: "--c-mercredis", view: () => import("./views/saisie-mercredis.js") },
  vacances: { title: "Vacances", icon: "vacances", color: "--c-vacances", view: () => import("./views/saisie-vacances.js") },
  menus: { title: "Menus", icon: "menu", color: "--c-gouters", view: () => import("./views/menus.js") },
  "menus-vacances": { title: "Menus vacances", icon: "menu", color: "--c-vacances", view: () => import("./views/menus.js").then((m) => ({ render: m.renderVacances })) },
  "achats-saisie": { title: "Saisie facture", icon: "facture", color: "--c-achats", acheteur: true, view: () => import("./views/achats-saisie.js") },
  achats: { title: "Achats saisis", icon: "liste", acheteur: true, view: () => import("./views/achats-liste.js") },
  "ma-cantine": { title: "Ma cantine", icon: "cantine", acheteur: true, view: () => import("./views/ma-cantine.js") },
  agrimer: { title: "France Agrimer — saisie", nav: "Tableaux de saisie", icon: "pomme", color: "--c-agrimer", acheteur: true, view: () => import("./views/agrimer-saisie.js") },
  "agrimer-quantites": { title: "France Agrimer — quantités", nav: "Quantités", icon: "panier", color: "--c-agrimer", acheteur: true, sansAnnee: true, view: () => import("./views/agrimer-quantites.js") },
  "agrimer-bilan": { title: "France Agrimer — bilan", nav: "Bilan", icon: "agrimerBilan", acheteur: true, sansAnnee: true, view: () => import("./views/agrimer-bilan.js") },
  "recap-bourg": { title: "Récapitulatif fournisseurs — Bourg", nav: "Bourg", icon: "camion", color: "--c-recap", acheteur: true, sansAnnee: true, view: () => import("./views/recap-fournisseurs.js").then((m) => ({ render: m.renderBourg })) },
  "recap-elizaberry": { title: "Récapitulatif fournisseurs — Elizaberry", nav: "Elizaberry", icon: "camion", color: "--c-recap", acheteur: true, sansAnnee: true, view: () => import("./views/recap-fournisseurs.js").then((m) => ({ render: m.renderElizaberry })) },
  parametres: { title: "Paramètres", icon: "settings", view: () => import("./views/parametres.js") },
};

const state = { year: pref.get("year", new Date().getFullYear()), current: null, shell: null, renderId: 0, sbChoix: pref.get("sidebar.ferme", false) };
let auth, store;

function brand() {
  return h("div", { class: "brand" }, h("div", { class: "logo", html: icon("logo").innerHTML }), "Outils cuisine");
}

function renderSetup() {
  root.replaceChildren(h("div", { class: "setup card page" },
    brand(),
    h("h2", { style: { margin: "20px 0 8px" } }, "Configuration Firebase manquante"),
    h("p", { style: { color: "var(--muted)" } }, "Le site n'est pas encore relié à votre projet Firebase."),
    h("ol", {},
      h("li", {}, "Créez le projet Firebase (voir le guide, étapes 1 à 5)."),
      h("li", {}, "Copiez l'objet ", h("code", {}, "firebaseConfig"), " dans le fichier ", h("code", {}, "js/firebase-config.js"), "."),
      h("li", {}, "Enregistrez (commit) : le site se met à jour en 1 à 2 minutes."))));
}

async function boot() {
  if (!configOk) return renderSetup();
  try {
    [auth, store] = await Promise.all([import("./auth.js"), import("./store.js")]);
  } catch (e) {
    console.error(e);
    root.replaceChildren(h("div", { class: "setup card" }, h("h2", {}, "Impossible de charger Firebase"),
      h("p", {}, "Vérifiez votre connexion internet puis rechargez la page.")));
    return;
  }
  auth.onUser(async (user) => {
    if (user) {
      renderShell(user);
    } else {
      store.clearCache();
      state.shell = null;
      const { render } = await import("./views/connexion.js");
      render(root, { auth, brand });
    }
  });
}

/** Le compte connecté est-il le compte acheteur (suivi des achats EGalim) ? */
const acheteur = () => state.user?.uid === UID_ACHETEUR;

function renderShell(user) {
  state.user = user;
  const nav = (key) => {
    const r = ROUTES[key];
    return h("a", { href: `#/${key}`, "data-route": key }, h("span", { html: icon(r.icon).innerHTML, style: { display: "inline-flex" } }), r.nav || r.title,
      r.color ? h("span", { class: "dot", style: { background: `var(${r.color})` } }) : null);
  };
  const title = h("h1", {});
  const subtitle = h("div", { class: "subtitle" });
  const yearLabel = h("div", { class: "year" });
  const yearPicker = h("div", { class: "year-picker", role: "group", "aria-label": "Année" },
    h("button", { title: "Année précédente", "aria-label": "Année précédente", onclick: () => setYear(state.year - 1), html: icon("left").innerHTML }),
    yearLabel,
    h("button", { title: "Année suivante", "aria-label": "Année suivante", onclick: () => setYear(state.year + 1), html: icon("right").innerHTML }));
  const content = h("div", {});
  // Un bloc du menu = une bulle à fine bordure, le nom du groupe posé sur la ligne.
  const bloc = (titre, couleur, ...liens) => h("div", { class: "nav-bloc", style: { "--bloc": `var(${couleur})` } },
    h("div", { class: "nav-title" }, titre), ...liens);
  const sidebar = h("aside", { class: "sidebar" },
    brand(),
    h("nav", { class: "nav" },
      bloc("Vue d'ensemble", "--c-mercredis", nav("tableau-de-bord"), nav("bilan")),
      bloc("Saisie", "--c-scolaire", nav("repas"), nav("mercredis"), nav("vacances")),
      bloc("Cuisine", "--c-gouters", nav("menus"), nav("menus-vacances")),
      acheteur() ? bloc("Achats", "--c-achats", nav("achats-saisie"), nav("achats"), nav("ma-cantine")) : null,
      acheteur() ? bloc("France Agrimer", "--c-agrimer", nav("agrimer"), nav("agrimer-quantites"), nav("agrimer-bilan")) : null,
      acheteur() ? bloc("Récapitulatif fournisseurs", "--c-recap", nav("recap-bourg"), nav("recap-elizaberry")) : null),
    h("div", { class: "spacer" }),
    h("div", { class: "account nav nav-bloc", style: { "--bloc": "var(--faint)" } },
      h("div", { class: "nav-title email", title: user.email }, user.email),
      nav("parametres"),
      h("a", { href: "#", onclick: async (e) => { e.preventDefault(); if (await leave()) auth.logout(); } },
        h("span", { html: icon("logout").innerHTML, style: { display: "inline-flex" } }), "Déconnexion")));
  // Bouton pour replier / déplier le panneau (clic, ou glisser vers la gauche / la droite).
  const bascule = h("button", { class: "sb-toggle", "aria-label": "Replier ou déplier le menu", title: "Replier / déplier le menu",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>' });
  bascule.addEventListener("pointerdown", (e) => {
    const x0 = e.clientX;
    let fait = false;
    const bouge = (ev) => {
      const dx = ev.clientX - x0;
      if (!fait && Math.abs(dx) > 40) { fait = true; replier(dx < 0, true); }
    };
    const leve = () => {
      window.removeEventListener("pointermove", bouge); window.removeEventListener("pointerup", leve);
      if (!fait) replier(!document.body.classList.contains("sb-ferme"), true);
    };
    window.addEventListener("pointermove", bouge); window.addEventListener("pointerup", leve);
  });
  sidebar.addEventListener("click", (e) => { // la bande visible quand c'est replié rouvre aussi le menu
    if (document.body.classList.contains("sb-ferme") && !e.target.closest(".sb-toggle")) { e.preventDefault(); replier(false, true); }
  });
  root.replaceChildren(h("div", { class: "shell" }, sidebar, bascule,
    h("main", { class: "main" },
      h("div", { class: "topbar" }, h("div", {}, title, subtitle), yearPicker),
      content)));
  state.shell = { title, subtitle, yearLabel, yearPicker, content, sidebar };
  navigate();
  setTimeout(() => sauvegardeAutoSiBesoin(store), 4000); // sauvegarde mensuelle automatique (si due)
}

/** Replie (true) ou déplie (false) le panneau de gauche. `choix` = action de l'utilisateur (mémorisée). */
function replier(ferme, choix = false) {
  document.body.classList.toggle("sb-ferme", ferme);
  if (choix) { state.sbChoix = ferme; pref.set("sidebar.ferme", ferme); }
}

/** Termine proprement la page courante (enregistre la saisie en attente). */
async function leave() {
  const cur = state.current;
  if (!cur) return true;
  try { await cur.flush?.(); } catch { /* l'erreur est déjà signalée */ }
  cur.destroy?.();
  state.current = null;
  return true;
}

function setYear(y) {
  if (y < ANNEE_MIN || y > new Date().getFullYear() + 5) return;
  state.year = y;
  pref.set("year", y);
  navigate();
}

async function navigate() {
  if (!state.shell) return;
  const key = location.hash.replace(/^#\/?/, "").split("?")[0];
  if (!ROUTES[key] || (ROUTES[key].acheteur && !acheteur())) { location.replace("#/tableau-de-bord"); return; }
  const id = ++state.renderId;
  await leave();
  const r = ROUTES[key];
  const s = state.shell;
  s.sidebar.querySelectorAll("a[data-route]").forEach((a) => a.classList.toggle("active", a.dataset.route === key));
  // Menus : le panneau se replie tout seul pour laisser la place au menu ; ailleurs, on revient au choix de l'utilisateur.
  replier(key.startsWith("menus") ? true : !!state.sbChoix);
  s.title.textContent = r.title;
  s.subtitle.textContent = "";
  s.yearLabel.replaceChildren(h("span", {}, state.year));
  s.yearPicker.style.visibility = key === "parametres" || r.sansAnnee ? "hidden" : "visible";
  s.content.replaceChildren(h("div", { class: "splash", style: { position: "static", padding: "80px" } }, h("div", { class: "spinner" })));
  document.title = `${r.title} · Outils cuisine`;
  try {
    const [{ render }, data] = await Promise.all([r.view(), key === "parametres" ? null : store.loadYear(state.year)]);
    if (id !== state.renderId) return;
    const page = h("div", { class: "page" });
    s.content.replaceChildren(page);
    state.current = (await render(page, {
      year: state.year, data, store, auth, acheteur: acheteur(),
      setSubtitle: (t) => { s.subtitle.textContent = t; },
      reload: () => navigate(),
    })) || null;
  } catch (e) {
    console.error(e);
    if (id !== state.renderId) return;
    const refus = e?.code === "permission-denied";
    s.content.replaceChildren(h("div", { class: "card empty page" },
      h("div", { class: "ico", html: icon("alert").innerHTML }),
      h("h3", {}, refus ? "Accès refusé par Firebase" : "Impossible de charger les données"),
      h("p", {}, refus ? "Les règles de sécurité de Firebase n'autorisent pas encore ce compte ou cette page. Copiez les règles ci-dessous et publiez-les dans Firebase, puis réessayez."
        : "Vérifiez votre connexion internet puis réessayez."),
      refus ? blocRegles(state.user?.uid) : null,
      h("button", { class: "btn", style: { marginTop: "12px" }, onclick: () => navigate() }, "Réessayer")));
    if (!refus) toast("Erreur de chargement", "error");
  }
}

window.addEventListener("hashchange", navigate);
window.addEventListener("beforeunload", (e) => {
  if (state.current?.pending?.()) { state.current.flush?.(); e.preventDefault(); e.returnValue = ""; }
});

demarrerMisesAJour({
  avantRecharge: () => state.current?.flush?.(),
  // Saisie en cours : une case de grille, ou un champ déjà rempli (ex. mot de passe tapé) qui a le curseur.
  occupe: () => {
    const el = document.activeElement;
    return !!el?.matches?.("input, textarea") && (el.classList.contains("cell") || el.value !== "");
  },
});
boot();
