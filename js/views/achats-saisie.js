// Saisie d'une facture (remplace la feuille CALCUL du « PROGRAMME SAISI DES ACHATS EGALIM »).
// En-tête : date + fournisseur. Puis un tableau par catégorie : désignation, coût total HT, labels (bulle ▾).
// « Enregistrer et envoyer » = une facture dans achats/{date_id}. Brouillon gardé dans ce navigateur.
// Désignation = saisie intelligente : suggestions des articles déjà achetés (achatsArticles, js/achats/articles.js) ;
// choisir un article reprend ses labels (et la catégorie si le tableau n'en a pas) ; petite poubelle = retirer l'article de la liste.
import { h, icon, toast, confirmer, demander, pref, eur } from "../ui.js";
import { today, long } from "../dates.js";
import { CATEGORIES, LABELS, categorie, typeEgalim, arrondi } from "../achats/egalim.js";
import { chargerConfig, ajouterFournisseur, pastillesLabels } from "./achats-commun.js";
import { ajouterAchats, depuisFactures, retirerArticle, suggestionsArticles, trouverArticle } from "../achats/articles.js";

const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });
const NOUVEAU = "__nouveau__";
const POUBELLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';
const prixCourt = (p) => (p == null ? "" : `${p.toFixed(2).replace(".", ",")} €`);
const BROUILLON = "achats.brouillon";

/** « 1 234,50 € » / « 12.5 » / « -3 » → nombre (ou null si vide / illisible). */
export function lireMontant(s) {
  const t = String(s ?? "").replace(/[\s €]/g, "").replace(",", ".");
  if (!t) return null;
  return /^-?\d*\.?\d+$/.test(t) ? arrondi(Number(t)) : NaN;
}
const ligneVide = () => ({ d: "", ht: "", l: [] });
const blocVide = (c = "") => ({ c, lignes: [ligneVide(), ligneVide(), ligneVide()] });
const idFacture = (date) => {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  const r = crypto.getRandomValues(new Uint8Array(10));
  return `${date}_${Array.from(r, (x) => a[x % a.length]).join("")}`;
};

export async function render(page, { store, setSubtitle }) {
  setSubtitle("Une facture : date, fournisseur, puis une ou plusieurs catégories");
  const cfg = await chargerConfig(store);
  // Brouillon (survit à un rechargement ou une mise à jour du site)
  const b0 = pref.get(BROUILLON, null);
  const etat = b0?.blocs?.length ? b0 : { date: today(), fournisseur: "", blocs: [blocVide()] };
  const garder = () => pref.set(BROUILLON, etat); // immédiat : rien n'est perdu si la page se recharge

  // ---------- En-tête : date, fournisseur, total ----------
  const champDate = h("input", { class: "input", type: "date", value: etat.date, max: "2099-12-31" });
  champDate.addEventListener("change", () => { etat.date = champDate.value; garder(); majDate(); });
  const dateLong = h("div", { class: "ach-note" });
  const majDate = () => { dateLong.textContent = /^\d{4}-\d\d-\d\d$/.test(etat.date) ? long(etat.date) : ""; };
  majDate();

  const selFourn = h("select", { class: "input ach-select" });
  const remplirFourn = () => {
    const noms = [...cfg.fournisseurs];
    if (etat.fournisseur && !noms.includes(etat.fournisseur)) noms.push(etat.fournisseur);
    selFourn.replaceChildren(h("option", { value: "" }, "— Choisir un fournisseur —"),
      ...noms.map((f) => h("option", { value: f }, f)),
      h("option", { value: NOUVEAU }, "＋ Nouveau fournisseur…"));
    selFourn.value = etat.fournisseur;
  };
  selFourn.addEventListener("change", async () => {
    if (selFourn.value === NOUVEAU) {
      const v = await demander("Nouveau fournisseur", "Il sera ajouté à la liste (modifiable dans Paramètres).", { ok: "Ajouter", placeholder: "Nom du fournisseur" });
      if (v) {
        try { etat.fournisseur = await ajouterFournisseur(store, cfg, v); toast("Fournisseur ajouté à la liste"); }
        catch (e) { console.error(e); toast(e?.code === "permission-denied" ? "Refusé par Firebase : recollez les règles." : "Enregistrement impossible", "error"); }
      }
      remplirFourn();
    } else etat.fournisseur = selFourn.value;
    selFourn.classList.remove("erreur");
    garder();
  });
  remplirFourn();

  // ---------- Articles déjà achetés (suggestions de la désignation) ----------
  let articles = [];
  (async () => {
    try {
      const a = await store.chargerArticlesAchats();
      if (a) { articles = a; return; }
    } catch (e) { console.warn("Articles : lecture refusée (règles à recoller ?)", e); }
    try { // 1re fois (ou règles pas encore recollées) : liste construite depuis les factures déjà saisies
      articles = depuisFactures(await store.chargerAchatsPeriode("2000-01-01", "2099-12-31"));
      if (articles.length) await store.enregistrerArticlesAchats(articles).catch(() => {});
    } catch (e) { console.warn(e); }
  })();
  const sauverArticles = () => store.enregistrerArticlesAchats(articles)
    .catch((e) => {
      console.error(e);
      toast(e?.code === "permission-denied" ? "Liste des articles non enregistrée : recollez les règles de sécurité (Paramètres)." : "Liste des articles non enregistrée (connexion ?)", "error");
    });
  let sugg = null;
  const fermerSugg = () => { sugg?.remove(); sugg = null; };
  window.addEventListener("scroll", fermerSugg, true);

  const totalFacture = h("div", { class: "ach-total-val" });
  const nbLignes = h("div", { class: "ach-note" });

  // ---------- Blocs (un par catégorie) ----------
  const zoneBlocs = h("div", { class: "ach-blocs" });
  let popup = null;
  const fermerPopup = () => {
    popup?.remove(); popup = null;
    document.removeEventListener("mousedown", clicDehors, true); document.removeEventListener("keydown", echap, true);
  };
  const clicDehors = (e) => { if (popup && !popup.contains(e.target) && !e.target.closest(".ach-bulle")) fermerPopup(); };
  const echap = (e) => { if (e.key === "Escape") fermerPopup(); };

  function ouvrirLabels(btn, x, majLigne) {
    if (popup?.dataset.pour === btn.dataset.id) { fermerPopup(); return; }
    fermerPopup();
    const type = h("div", { class: "ach-pop-type" });
    const majType = () => type.replaceChildren("Type EGalim : ", h("b", {}, typeEgalim(x.l)));
    popup = h("div", { class: "ach-pop", "data-pour": btn.dataset.id, role: "dialog" },
      h("div", { class: "ach-pop-titre" }, "Labels de l'article"),
      ...LABELS.map((lb) => {
        const cb = h("input", { type: "checkbox", checked: x.l.includes(lb.k) });
        cb.addEventListener("change", () => {
          x.l = cb.checked ? [...x.l, lb.k] : x.l.filter((k) => k !== lb.k);
          x.l = LABELS.map((y) => y.k).filter((k) => x.l.includes(k)); // ordre du classeur
          majType(); majLigne(); garder();
        });
        return h("label", { class: "ach-pop-choix", style: { "--c": lb.c } }, cb, h("span", { class: "sw" }), lb.l);
      }),
      type);
    majType();
    document.body.append(popup);
    const r = btn.getBoundingClientRect();
    const w = popup.offsetWidth, hh = popup.offsetHeight;
    popup.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    popup.style.top = `${r.bottom + 6 + hh > window.innerHeight ? Math.max(8, r.top - hh - 6) : r.bottom + 6}px`;
    setTimeout(() => { document.addEventListener("mousedown", clicDehors, true); document.addEventListener("keydown", echap, true); });
  }

  let compteur = 0;
  function dessinerBloc(bloc) {
    const totalBloc = h("span", { class: "ach-bloc-total" });
    const corps = h("tbody", {});
    const selCat = h("select", { class: "input ach-select ach-cat" },
      h("option", { value: "" }, "— Catégorie —"), ...CATEGORIES.map((c) => h("option", { value: c.k }, c.l)));
    selCat.value = bloc.c;
    const carte = h("div", { class: "card ach-bloc" });
    const teinte = () => carte.style.setProperty("--cat", categorie(bloc.c)?.c || "var(--border)");
    selCat.addEventListener("change", () => { bloc.c = selCat.value; selCat.classList.remove("erreur"); teinte(); garder(); });
    teinte();

    const majTotal = () => {
      totalBloc.textContent = eur(bloc.lignes.reduce((a, x) => a + (lireMontant(x.ht) || 0), 0));
      majTotaux();
    };
    const ligne = (x) => {
      const id = `l${++compteur}`;
      const des = h("input", { class: "input ach-des", value: x.d, placeholder: "Désignation", autocomplete: "off", spellcheck: "false" });
      const mt = h("input", { class: "input ach-ht", value: x.ht, placeholder: "0,00", inputmode: "decimal", autocomplete: "off" });
      const pastilles = h("span", { class: "ach-lbs" });
      const type = h("span", { class: "ach-type" });
      const majLigne = () => {
        pastilles.replaceChildren(...pastillesLabels(x.l));
        type.textContent = x.d || x.ht !== "" ? typeEgalim(x.l) : "";
        type.classList.toggle("conv", typeEgalim(x.l) === "conventionnel");
      };
      // --- suggestions ---
      let choix = [], actif = -1;
      const prixPrecedent = (a) => { mt.placeholder = a?.p != null ? `${a.p.toFixed(2).replace(".", ",")} (dernier)` : "0,00"; };
      const appliquer = (a) => {
        x.d = des.value = a.d;
        x.l = [...a.l];
        if (!bloc.c && a.c) { bloc.c = selCat.value = a.c; selCat.classList.remove("erreur"); teinte(); }
        prixPrecedent(a);
        fermerSugg(); des.classList.remove("erreur");
        majLigne(); auBesoinNouvelle(); garder();
        mt.focus(); mt.select();
      };
      const surligner = () => sugg?.querySelectorAll(".ach-sugg").forEach((b, n) => b.classList.toggle("actif", n === actif));
      const majSugg = () => {
        fermerSugg();
        choix = suggestionsArticles(articles, des.value, bloc.c);
        actif = -1;
        if (!choix.length || document.activeElement !== des) return;
        const r = des.getBoundingClientRect();
        sugg = h("div", { class: "ach-suggestions", style: { left: `${Math.max(8, r.left)}px`, top: `${r.bottom + 6}px`, minWidth: `${Math.max(300, r.width)}px` } },
          h("div", { class: "titre" }, "Articles déjà achetés"),
          choix.map((a) => {
            const autreCat = bloc.c && a.c && a.c !== bloc.c ? categorie(a.c) : null;
            return h("div", { class: "ach-sugg", onmousedown: (e) => { e.preventDefault(); if (!e.target.closest(".poubelle")) appliquer(a); } },
              h("button", { class: "poubelle", type: "button", title: "Retirer cet article de la liste", tabindex: "-1", html: POUBELLE,
                onmousedown: (e) => {
                  e.preventDefault(); e.stopPropagation();
                  articles = retirerArticle(articles, a.d); sauverArticles();
                  toast(`« ${a.d} » retiré de la liste`);
                  majSugg();
                } }),
              h("span", { class: "t" }, a.d),
              autreCat ? h("span", { class: "cat", style: { "--cat": autreCat.c }, title: "Catégorie de son dernier achat" }, autreCat.l) : null,
              h("span", { class: "lbs" }, ...pastillesLabels(a.l)),
              h("span", { class: "px", title: a.der ? `Dernier achat le ${long(a.der)}` : "" }, prixCourt(a.p)));
          }));
        document.body.append(sugg);
        const hh = sugg.offsetHeight;
        if (r.bottom + 6 + hh > window.innerHeight - 8) sugg.style.top = `${Math.max(8, r.top - hh - 6)}px`;
      };
      des.addEventListener("focus", majSugg);
      des.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== des) fermerSugg(); }, 0));
      des.addEventListener("change", () => { // désignation connue tapée en entier : on reprend ses labels si la ligne n'en a pas
        const a = trouverArticle(articles, des.value);
        if (a && !x.l.length) { x.l = [...a.l]; majLigne(); garder(); }
        prixPrecedent(a);
      });

      const bulle = h("button", { class: "ach-bulle", type: "button", "data-id": id, title: "Labels (bio, local, label rouge…)",
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
        onclick: () => ouvrirLabels(bulle, x, majLigne) });
      const tr = h("tr", {},
        h("td", { class: "ach-num" }),
        h("td", {}, des), h("td", {}, mt),
        h("td", { class: "ach-lb-cell" }, h("div", { class: "ach-lb-wrap" }, pastilles, bulle)),
        h("td", { class: "ach-type-cell" }, type),
        h("td", { class: "ach-x" }, h("button", { class: "ach-suppr", type: "button", title: "Supprimer la ligne", tabindex: "-1", html: icon("x").innerHTML,
          onclick: () => {
            bloc.lignes = bloc.lignes.filter((y) => y !== x);
            if (!bloc.lignes.length) bloc.lignes.push(ligneVide());
            redessiner(); garder();
          } })));
      const auBesoinNouvelle = () => { // il reste toujours une ligne vide en bas
        const der = bloc.lignes.at(-1);
        if (der.d || der.ht !== "") { const n = ligneVide(); bloc.lignes.push(n); corps.append(ligne(n)); numeroter(); }
      };
      des.addEventListener("input", () => { x.d = des.value; des.classList.remove("erreur"); majLigne(); auBesoinNouvelle(); garder(); majSugg(); });
      mt.addEventListener("input", () => {
        x.ht = mt.value; const v = lireMontant(mt.value);
        mt.classList.toggle("erreur", Number.isNaN(v)); majLigne(); majTotal(); auBesoinNouvelle(); garder();
      });
      mt.addEventListener("blur", () => { const v = lireMontant(mt.value); if (v != null && !Number.isNaN(v)) { mt.value = x.ht = v.toFixed(2).replace(".", ","); garder(); } });
      des.addEventListener("keydown", (e) => {
        if (sugg && e.key === "ArrowDown") { e.preventDefault(); actif = (actif + 1) % choix.length; surligner(); }
        else if (sugg && e.key === "ArrowUp") { e.preventDefault(); actif = (actif - 1 + choix.length) % choix.length; surligner(); }
        else if (sugg && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerSugg(); }
        else if (e.key === "Enter") {
          e.preventDefault();
          if (sugg && actif >= 0) appliquer(choix[actif]);
          else { fermerSugg(); des.dispatchEvent(new Event("change")); mt.focus(); }
        }
      });
      mt.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const suiv = tr.nextElementSibling?.querySelector(".ach-des");
        if (suiv) suiv.focus();
      });
      majLigne();
      return tr;
    };
    const numeroter = () => [...corps.children].forEach((tr, i) => { tr.firstChild.textContent = i + 1; });
    const redessiner = () => { corps.replaceChildren(...bloc.lignes.map(ligne)); numeroter(); majTotal(); };
    redessiner();

    carte.append(
      h("div", { class: "ach-bloc-tete" },
        h("span", { class: "ach-bloc-sw" }), selCat, h("span", { class: "spacer" }), totalBloc,
        etat.blocs.length > 1 ? h("button", { class: "btn sm danger", title: "Retirer ce tableau", onclick: async () => {
          const plein = bloc.lignes.some((x) => x.d || x.ht !== "");
          if (plein && !(await confirmer("Retirer ce tableau ?", "Les lignes saisies dans cette catégorie seront effacées.", { ok: "Retirer", danger: true }))) return;
          etat.blocs = etat.blocs.filter((y) => y !== bloc);
          dessinerBlocs(); garder();
        } }, ico("trash"), "Retirer") : null),
      h("div", { class: "table-wrap ach-table-wrap" }, h("table", { class: "ach-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Désignation"), h("th", { class: "num" }, "Coût total HT (€)"),
          h("th", {}, "Labels"), h("th", {}, "Type EGalim"), h("th", {}, ""))),
        corps)));
    return carte;
  }
  function dessinerBlocs() {
    fermerPopup(); fermerSugg();
    zoneBlocs.replaceChildren(...etat.blocs.map(dessinerBloc));
    majTotaux();
  }
  function majTotaux() {
    const lignes = etat.blocs.flatMap((b) => b.lignes).filter((x) => x.d || x.ht !== "");
    totalFacture.textContent = eur(lignes.reduce((a, x) => a + (lireMontant(x.ht) || 0), 0));
    nbLignes.textContent = `${lignes.length} ligne${lignes.length > 1 ? "s" : ""} · ${etat.blocs.length} catégorie${etat.blocs.length > 1 ? "s" : ""}`;
  }

  const btnAjoutBloc = h("button", { class: "ach-ajout-bloc", onclick: () => {
    etat.blocs.push(blocVide());
    dessinerBlocs(); garder();
    zoneBlocs.lastChild?.querySelector(".ach-cat")?.focus();
  } }, ico("plus"), "Ajouter une autre catégorie à cette facture");

  // ---------- Envoi ----------
  const btnEnvoyer = h("button", { class: "btn primary lg", onclick: envoyer }, ico("upload"), "Enregistrer et envoyer");
  const btnVider = h("button", { class: "btn", onclick: async () => {
    if (!(await confirmer("Vider la facture ?", "Toutes les lignes saisies seront effacées.", { ok: "Vider", danger: true }))) return;
    reinitialiser(false);
  } }, "Vider");

  function reinitialiser(garderDate = true) {
    etat.fournisseur = "";
    if (!garderDate) etat.date = today();
    etat.blocs = [blocVide()];
    champDate.value = etat.date; majDate(); remplirFourn(); dessinerBlocs();
    pref.set(BROUILLON, null);
  }

  async function envoyer() {
    page.querySelectorAll(".erreur").forEach((e) => e.classList.remove("erreur"));
    const erreurs = [];
    if (!/^20\d\d-[01]\d-[0-3]\d$/.test(etat.date)) { champDate.classList.add("erreur"); erreurs.push("la date"); }
    if (!etat.fournisseur) { selFourn.classList.add("erreur"); erreurs.push("le fournisseur"); }
    const lignes = [];
    const cartes = [...zoneBlocs.children];
    etat.blocs.forEach((bloc, bi) => {
      const pleines = bloc.lignes.map((x, i) => [x, i]).filter(([x]) => x.d.trim() || x.ht !== "");
      if (!pleines.length) return;
      if (!bloc.c) { cartes[bi].querySelector(".ach-cat").classList.add("erreur"); erreurs.push("la catégorie d'un tableau"); }
      for (const [x, i] of pleines) {
        const tr = cartes[bi].querySelectorAll("tbody tr")[i];
        const v = lireMontant(x.ht);
        if (!x.d.trim()) { tr.querySelector(".ach-des").classList.add("erreur"); erreurs.push("une désignation"); }
        if (v == null || Number.isNaN(v)) { tr.querySelector(".ach-ht").classList.add("erreur"); erreurs.push("un montant"); }
        lignes.push({ c: bloc.c, d: x.d.trim().replace(/\s+/g, " "), ht: v, l: x.l });
      }
    });
    if (!lignes.length) { toast("La facture est vide : saisissez au moins une ligne.", "error"); return; }
    if (erreurs.length) { toast(`À compléter : ${[...new Set(erreurs)].join(", ")}.`, "error"); return; }
    btnEnvoyer.disabled = true;
    btnEnvoyer.replaceChildren(h("span", { class: "spinner" }), "Envoi…");
    try {
      await store.enregistrerFacture({ id: idFacture(etat.date), date: etat.date, fournisseur: etat.fournisseur, lignes });
      articles = ajouterAchats(articles, etat.date, lignes);
      sauverArticles();
      const total = lignes.reduce((a, x) => a + x.ht, 0);
      toast(`Facture enregistrée : ${lignes.length} ligne${lignes.length > 1 ? "s" : ""}, ${eur(total)} HT`);
      reinitialiser(true);
    } catch (e) {
      console.error(e);
      toast(e?.code === "permission-denied" ? "Refusé par Firebase : recollez les règles de sécurité (Paramètres)." : "Envoi impossible (connexion internet ?). La saisie est conservée.", "error");
    }
    btnEnvoyer.disabled = false;
    btnEnvoyer.replaceChildren(ico("upload"), "Enregistrer et envoyer");
  }

  page.append(
    h("div", { class: "card ach-entete" },
      h("div", { class: "ach-titre" }, h("span", { class: "ach-titre-ico" }, ico("facture")), h("div", {}, h("h2", {}, "Nouvelle facture"),
        h("div", { class: "ach-note" }, "Une ligne par article ; plusieurs catégories possibles pour la même facture."))),
      h("label", { class: "field" }, h("span", { class: "ach-lab" }, "Date de la facture"), champDate, dateLong),
      h("label", { class: "field ach-f" }, h("span", { class: "ach-lab" }, "Fournisseur"), selFourn),
      h("div", { class: "ach-total" }, h("span", { class: "ach-lab" }, "Total HT de la facture"), totalFacture, nbLignes)),
    zoneBlocs,
    btnAjoutBloc,
    h("div", { class: "ach-barre" }, h("span", { class: "ach-note" }, "La saisie est gardée sur cet ordinateur tant qu'elle n'est pas envoyée."),
      h("span", { class: "spacer" }), btnVider, btnEnvoyer));
  dessinerBlocs();
  return { destroy: () => { fermerPopup(); fermerSugg(); window.removeEventListener("scroll", fermerSugg, true); pref.set(BROUILLON, etat.blocs.some((b) => b.lignes.some((x) => x.d || x.ht !== "")) || etat.fournisseur ? etat : null); } };
}
