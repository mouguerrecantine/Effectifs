// Éléments partagés par les pages « Achats » (saisie facture, achats saisis, Ma cantine, Paramètres).
import { h, icon, toast, confirmer, demander } from "../ui.js";
import { CANTINE_ID, LABELS } from "../achats/egalim.js";

const tri = (a, b) => a.localeCompare(b, "fr", { sensitivity: "base" });

/** Réglages des achats (fournisseurs, identifiant Ma cantine), avec valeurs par défaut. */
export async function chargerConfig(store) {
  const c = await store.chargerConfigAchats();
  return { fournisseurs: [...new Set((c?.fournisseurs || []).map((x) => String(x).trim()).filter(Boolean))].sort(tri), cantineId: c?.cantineId || CANTINE_ID };
}

/** Ajoute un fournisseur à la liste (s'il n'y est pas déjà, sans tenir compte des majuscules). Renvoie le nom retenu. */
export async function ajouterFournisseur(store, cfg, nom) {
  nom = nom.trim().replace(/\s+/g, " ");
  const existe = cfg.fournisseurs.find((f) => f.toUpperCase() === nom.toUpperCase());
  if (existe) return existe;
  cfg.fournisseurs = [...cfg.fournisseurs, nom].sort(tri);
  await store.enregistrerConfigAchats(cfg);
  return nom;
}

/** Pastilles des labels d'une ligne. */
export const pastillesLabels = (l) => LABELS.filter((x) => l.includes(x.k))
  .map((x) => h("span", { class: "ach-lb", style: { "--c": x.c }, title: x.l }, x.l));

const ico = (n) => h("span", { html: icon(n).innerHTML, style: { display: "inline-flex" } });

/** Carte « Fournisseurs » de la page Paramètres (compte acheteur seulement). */
export function carteFournisseurs(store) {
  const liste = h("div", { class: "ach-fourn" }, h("div", { class: "spinner" }));
  const champId = h("input", { class: "input", type: "number", min: "1", step: "1", style: { maxWidth: "160px" } });
  let cfg = null;
  const enregistrer = async (msg) => {
    try { await store.enregistrerConfigAchats(cfg); toast(msg); }
    catch (e) { console.error(e); toast(e?.code === "permission-denied" ? "Refusé par Firebase : recollez les règles." : "Enregistrement impossible", "error"); }
    dessiner();
  };
  const dessiner = () => {
    champId.value = cfg.cantineId;
    liste.replaceChildren(...(cfg.fournisseurs.length ? cfg.fournisseurs.map((f) => h("div", { class: "ach-fourn-ligne" },
      h("span", {}, f),
      h("button", { class: "btn sm", title: "Renommer", onclick: async () => {
        const v = await demander("Renommer le fournisseur", "Les factures déjà saisies gardent l'ancien nom.", { valeur: f, ok: "Renommer" });
        if (!v || v === f) return;
        cfg.fournisseurs = [...cfg.fournisseurs.filter((x) => x !== f), v].sort(tri);
        enregistrer("Fournisseur renommé");
      } }, ico("edit")),
      h("button", { class: "btn sm danger", title: "Retirer de la liste", onclick: async () => {
        if (!(await confirmer(`Retirer « ${f} » ?`, "Il ne sera plus proposé dans la saisie. Les factures déjà saisies ne changent pas.", { ok: "Retirer", danger: true }))) return;
        cfg.fournisseurs = cfg.fournisseurs.filter((x) => x !== f);
        enregistrer("Fournisseur retiré");
      } }, ico("trash"))))
      : [h("p", { class: "note" }, "Aucun fournisseur pour l'instant.")]));
  };
  chargerConfig(store).then((c) => { cfg = c; dessiner(); })
    .catch((e) => { console.error(e); liste.replaceChildren(h("p", { class: "note" }, e?.code === "permission-denied"
      ? "Les achats ne sont pas encore autorisés : recollez les règles de sécurité dans Firebase." : "Impossible de lire les fournisseurs.")); });
  const ajouter = h("button", { class: "btn primary", onclick: async () => {
    if (!cfg) return;
    const v = await demander("Nouveau fournisseur", "", { ok: "Ajouter", placeholder: "Nom du fournisseur" });
    if (!v) return;
    await ajouterFournisseur(store, cfg, v).then(() => { toast("Fournisseur ajouté"); dessiner(); })
      .catch((e) => { console.error(e); toast("Enregistrement impossible", "error"); });
  } }, ico("plus"), "Ajouter un fournisseur");
  champId.addEventListener("change", () => {
    const n = Math.trunc(Number(champId.value));
    if (!cfg || !(n > 0)) return;
    cfg.cantineId = n;
    enregistrer("Identifiant Ma cantine enregistré");
  });
  return h("div", { class: "card" },
    h("div", { class: "card-head" }, h("h2", {}, "Achats — fournisseurs"), h("span", { class: "hint" }, "Liste de la saisie facture")),
    h("div", { style: { marginBottom: "12px" } }, ajouter),
    liste,
    h("div", { class: "divider" }),
    h("label", { class: "field" }, h("span", { style: { fontWeight: 600, color: "var(--muted)", fontSize: "12.5px" } }, "Identifiant de la cantine (colonne cantine_id de l'export Ma cantine)"), champId));
}
