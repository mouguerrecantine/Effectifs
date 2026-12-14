// Export Excel d'un menu (SheetJS, en écriture seulement).
//   Feuille « Menu »   : la grille comme sur l'affiche (une ligne d'en-tête « Lundi 30 nov. | Mardi 1 déc. … » par semaine,
//                        puis Entrée, Plat, Accompagnement ×2, Dessert, Goûter ; « * » = Aide UE). Même disposition que
//                        le classeur habituel : le fichier peut être réimporté avec « Importer Excel ».
//   Feuille « Détail » : une ligne par plat (date, repas, plat, labels, Aide UE, végétarien, température Epack).
import { h } from "../ui.js";
import { LIGNES, JOURS, TEMPS, label, blocs, joursSemaine, jour, estFerme, vacances, titreDefaut, titreEncart } from "./modele.js";

const MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateD = (iso) => new Date(`${iso}T00:00:00`);
const enTete = (iso, n) => { const d = dateD(iso); return `${JOURS[n]} ${d.getDate()} ${MOIS_C[d.getMonth()]}`; };
const serieExcel = (iso) => { const [a, m, j] = iso.split("-").map(Number); return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000; };

async function chargerXLSX() {
  if (!window.XLSX) await new Promise((ok, ko) => document.head.append(h("script", { src: "js/vendor/xlsx.full.min.js", onload: ok, onerror: ko })));
  return window.XLSX;
}

/** Tableaux (lignes × colonnes) des deux feuilles. Pur : testable sans navigateur. */
export function feuillesMenu(menu) {
  const vac = !!menu.vac;
  const grille = [[menu.titre || titreDefaut(menu.mois, vac)], []];
  const fusions = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
  const detail = [["Date", "Jour", "Repas", "Plat", "Labels", "Aide UE", "Journée végétarienne", "Température (Epack)"]];
  for (const b of blocs(menu)) {
    if (b.type === "vacances") {
      const t = vacances(menu, b.cle).titre || titreEncart(vac);
      grille.push(["", `${vac ? "HORS VACANCES" : "VACANCES"} — ${t}`], []);
      fusions.push({ s: { r: grille.length - 2, c: 1 }, e: { r: grille.length - 2, c: 5 } });
      continue;
    }
    const dates = joursSemaine(b.lundi);
    const js = dates.map((d) => jour(menu, d));
    grille.push(["", ...dates.map((d, n) => enTete(d, n) + (js[n].veg ? " (végétarien)" : ""))]);
    LIGNES.forEach((nom, i) => {
      grille.push([nom, ...dates.map((d, n) => {
        const j = js[n];
        if (estFerme(j, d)) return i === 0 ? "Pas de service" : "";
        if (j.libre) return i === 0 ? (j.texte || "") : "";
        const x = j.lignes[i];
        return x?.t ? x.t + (x.ue ? " *" : "") : "";
      })]);
    });
    grille.push([]);
    dates.forEach((d, n) => {
      const j = js[n];
      if (estFerme(j, d) || j.libre) return;
      j.lignes.forEach((x, i) => {
        if (!x?.t) return;
        const temp = i === LIGNES.length - 1 ? "froid" : x.temp;
        detail.push([serieExcel(d), JOURS[n], LIGNES[i], x.t, (x.l || []).map((k) => label(k)?.l || k).join(", "),
          x.ue ? "Oui" : "", j.veg ? "Oui" : "", TEMPS.find((t) => t.k === temp)?.l || ""]);
      });
    });
  }
  grille.push(["* Aide UE à destination des écoles"]);
  return { grille, fusions, detail };
}

export async function telechargerMenuExcel(menu, nomFichier) {
  const X = await chargerXLSX();
  const { grille, fusions, detail } = feuillesMenu(menu);
  const wb = X.utils.book_new();
  const f1 = X.utils.aoa_to_sheet(grille);
  f1["!cols"] = [{ wch: 16 }, ...Array(5).fill({ wch: 30 })];
  f1["!merges"] = fusions;
  X.utils.book_append_sheet(wb, f1, "Menu");
  const f2 = X.utils.aoa_to_sheet(detail);
  for (let r = 1; r < detail.length; r++) { const c = f2[X.utils.encode_cell({ r, c: 0 })]; if (c) { c.t = "n"; c.z = "dd/mm/yyyy"; } }
  f2["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 38 }, { wch: 26 }, { wch: 9 }, { wch: 11 }, { wch: 20 }];
  X.utils.book_append_sheet(wb, f2, "Détail");
  X.writeFile(wb, nomFichier);
}
