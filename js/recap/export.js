// Récapitulatif fournisseurs : classeur Excel au format des fichiers d'origine (Annexe 1 FranceAgriMer, « Modèle de récapitulatif
// fournisseur ») — un onglet par fournisseur : logo, titre, identité du fournisseur, destinataire de livraison, tableau des produits
// livrés (au moins 9 lignes comme le modèle), ligne « Sous-totaux par forfait » suivie du total de chaque forfait.
import { styles, serie, nomFeuille } from "../xlsx.js";
import { sousTotaux, ligneVideRecap } from "./modele.js";

const NOIR = "000000", GRIS_ENTETE = "EAEAEA", GRIS_ST = "BFBFBF";
const POLICE = "Marianne"; // police des fichiers d'origine (Excel prend une police de remplacement si elle n'est pas installée)
const LOGO = { col: 1, row: 0, dx: 395969, dy: 104775, cx: 2153380, cy: 1034143 }; // position et taille du logo dans le modèle (EMU)
const COLS = [3, 64.7, 35.3, 11.9, 20.7, 50.1, 17.3, 18.9, 16.9];
const MIN_LIGNES = 9; // le modèle prévoit les lignes 20 à 28

/** Nombre si la valeur est un identifiant purement numérique (comme dans le classeur), sinon texte. */
const numOuTexte = (v, max = 15) => (/^[1-9]\d*$/.test(v || "") && v.length <= max ? Number(v) : v || "");

/**
 * Construit les feuilles d'une école. `config` = réglages normalisés ; `lignesDe(four)` = lignes du fournisseur pour cette école ;
 * `logo` = PNG (Uint8Array) ou null.
 */
export function classeurRecap(config, ecole, lignesDe, logo) {
  const S = styles();
  const pris = new Set();
  const st = (o = {}) => S({ font: POLICE, color: NOIR, sz: 11, ...o });
  // Cellule encadrée : traits fins noirs, traits moyens sur les côtés demandés (t, b, l, r).
  const cadre = (o, { t, b, l, r } = {}) => st({ bord: NOIR, ...(t ? { haut: `medium ${NOIR}` } : {}), ...(b ? { bas: `medium ${NOIR}` } : {}),
    ...(l ? { gauche: `medium ${NOIR}` } : {}), ...(r ? { droite: `medium ${NOIR}` } : {}), ...o });
  const dest = config.ecoles[ecole];

  const feuilles = config.fournisseurs.map((f) => {
    const L = [];
    const F = ["C2:F2", "C4:F4", "C5:F5", "B9:B11", "D9:F9", "D10:F10", "D11:F11", "B13:B15", "D13:F13", "D14:F14", "D15:F15"];
    const ligne = (ht, cells = []) => { const t = Array(9).fill(null); cells.forEach(([k, c]) => { t[k] = c; }); L.push({ ht, cells: t }); };
    const c = (v, s) => ({ v, s });

    ligne(15);
    ligne(24, [[2, c("Programme Lait et Fruits à l'école", st({ sz: 18, h: "center" }))]]);
    ligne(15);
    ligne(19.5, [[2, c("Annexe 1 ", st({ sz: 14, b: true, u: true, h: "center" }))]]);
    ligne(19.5, [[2, c("Modèle de récapitulatif fournisseur", st({ sz: 14, b: true, u: true, h: "center" }))]]);
    ligne(15); ligne(15); ligne(16.5);

    // Blocs « Identité du fournisseur » (lignes 9-11) et « Destinataire de livraison » (lignes 13-15)
    const bloc = (titre, valeurs, petiteAdresse) => ["Raison sociale : ", "Adresse : ", "N°Siret "].forEach((lib, i) => {
      const t = i === 0, b = i === 2;
      const val = i === 2 ? numOuTexte(String(valeurs.siret || "").replace(/\s/g, ""), 14) : i === 0 ? valeurs.raison : valeurs.adresse;
      const sv = cadre({ b: true, sz: i === 1 && petiteAdresse ? 11 : 12, h: "center", v: "center", wrap: true, ...(typeof val === "number" ? { fmt: "0" } : {}) }, { t, b });
      ligne(30, [
        [1, c(i === 0 ? titre : "", cadre({ b: true, sz: 12, h: "center", v: "center", wrap: true }, { t, b, l: true }))],
        [2, c(lib, cadre({ b: true, sz: 12, h: "center", v: "center" }, { t, b }))],
        [3, c(val ?? "", sv)], [4, c("", sv)], [5, c("", cadre({}, { t, b, r: true }))],
      ]);
    });
    bloc("Identité du fournisseur", f, false);
    ligne(31.5);
    bloc("Destinataire de livraison : ", dest, true);
    ligne(15); ligne(15); ligne(15.75);

    // Tableau des produits livrés
    const entetes = ["Dénomination de vente du produit livré", "Qualité du produit : BIO, AOP, AOC, IGP, LABEL ROUGE OU CONVENTIONNEL", "N°Forfait",
      "Date de livraison", "Référence du bordereau de livraison", "Quantité livré ", "Poids (Kg ou L)"];
    ligne(47.25, entetes.map((t, i) => [i + 1, c(t, cadre({ b: true, fill: GRIS_ENTETE, h: i === 0 ? "center" : undefined, v: "center", wrap: true },
      { t: true, b: true, l: i === 0, r: i === 6 }))]));
    const lignes = lignesDe(f.id).filter((l) => !ligneVideRecap(l));
    const nb = Math.max(MIN_LIGNES, lignes.length + 1); // au moins une ligne vide avant les sous-totaux, comme le modèle
    for (let k = 0; k < nb; k++) {
      const l = lignes[k];
      const s = (i, o = {}) => cadre({ ...(i <= 3 ? { h: "center" } : {}), ...o }, { l: i === 0, r: i === 6 });
      ligne(16.5, [
        [1, c(l?.p || "", s(0))], [2, c(l?.q || "", s(1))], [3, c(l?.f ?? "", s(2))],
        [4, l?.d ? c(serie(l.d), s(3, { fmt: "dd/mm/yyyy" })) : c("", s(3))],
        [5, c(numOuTexte(l?.r), s(4))], [6, c(l?.n ?? "", s(5))], [7, c(l?.u || "", s(6))],
      ]);
    }
    const st2 = sousTotaux(lignes);
    ligne(16.5, Array.from({ length: 7 }, (_, i) => [i + 1, c(i === 0 ? "Sous-totaux par forfait" : "", cadre({ b: i < 4, fill: GRIS_ST, h: i < 4 ? "center" : undefined },
      { t: true, b: !st2.length, l: i === 0, r: i === 6 }))]));
    st2.forEach((x, k) => {
      const der = k === st2.length - 1;
      const s = (i, o = {}) => cadre({ ...(i <= 3 ? { h: "center" } : {}), ...o }, { b: der, l: i === 0, r: i === 6 });
      ligne(16.5, [[1, c(x.f == null ? "Sans forfait" : `Forfait n°${x.f}`, s(0, { b: true }))], [2, c("", s(1))], [3, c(x.f ?? "", s(2, { b: true }))],
        [4, c(`${x.lignes} livraison${x.lignes > 1 ? "s" : ""}`, s(3, { i: true }))], [5, c("", s(4))], [6, c(x.n, s(5, { b: true }))], [7, c(x.u, s(6, { b: true }))]]);
    });

    return { nom: nomFeuille(f.nom, pris), lignes: L, cols: COLS, fusions: F, paysage: true, pied: false,
      images: logo ? [{ data: logo, ...LOGO }] : [] };
  });
  return { feuilles, S };
}
