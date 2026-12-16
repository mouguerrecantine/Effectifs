// France Agrimer (programme « fruits et lait à l'école ») : effectifs par école et par cycle, moyennes.
// Fonctions pures, reprises du classeur « CALCULATEUR EFFECTIFS » :
//   - un document par jour : { date, b1, b2, b3, e1, e2, e3, p1, p2, p3 } (b = Bourg, e = Elizaberry, p = Port ; 1/2/3 = cycle)
//   - moyennes du mois = moyenne des jours où le chiffre concerné n'est pas nul (formules SUMPRODUCT / AVERAGEIF) :
//       Bourg + Port  : Cycle 1 = b1 + p1          Cycle 2+3 = b2 + b3 + p2 + p3
//       Elizaberry    : Cycle 1 = e1               Cycle 2+3 = e2 + e3
//   - moyenne globale = moyenne des moyennes mensuelles (fonction MoyenneAutresFeuilles : chaque mois pèse pareil) ;
//     ici, seuls les mois qui ont des chiffres comptent (un mois vide n'abaisse pas la moyenne).

export const ECOLES = [
  { k: "b", l: "Bourg", couleur: "#818cf8", xl: "4F46E5", clair: "EEF2FF" },
  { k: "e", l: "Elizaberry", couleur: "#2dd4bf", xl: "0D9488", clair: "F0FDFA" },
  { k: "p", l: "Port", couleur: "#fbbf24", xl: "D97706", clair: "FFFBEB" },
];
export const CYCLES = [1, 2, 3];
export const CHAMPS = ECOLES.flatMap((e) => CYCLES.map((c) => `${e.k}${c}`));

/** Les 4 moyennes « officielles » du classeur. */
export const INDICATEURS = [
  { k: "bp1", groupe: "Bourg + Port", l: "Cycle 1", f: (j) => j.b1 + j.p1 },
  { k: "bp23", groupe: "Bourg + Port", l: "Cycle 2+3", f: (j) => j.b2 + j.b3 + j.p2 + j.p3 },
  { k: "e1", groupe: "Elizaberry", l: "Cycle 1", f: (j) => j.e1 },
  { k: "e23", groupe: "Elizaberry", l: "Cycle 2+3", f: (j) => j.e2 + j.e3 },
];

const MOIS_L = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
export const libelleMois = (ym) => `${MOIS_L[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Jour complet (champs manquants = 0). */
export const jourComplet = (d) => ({ date: d.date, ...Object.fromEntries(CHAMPS.map((k) => [k, Math.max(0, Math.trunc(Number(d?.[k]) || 0))])) });
export const totalEcole = (j, e) => j[`${e}1`] + j[`${e}2`] + j[`${e}3`];
export const jourRempli = (j) => CHAMPS.some((k) => j[k] > 0);

/** Moyenne des valeurs non nulles (null s'il n'y en a aucune). */
export function moyenneNonNulle(valeurs) {
  const v = valeurs.filter((x) => x);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
const moyenne = (valeurs) => { const v = valeurs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** Statistiques d'un mois (jours = documents du mois). */
export function statsMois(jours) {
  const js = jours.map(jourComplet);
  const res = { jours: js.filter(jourRempli).length };
  for (const ind of INDICATEURS) res[ind.k] = moyenneNonNulle(js.map(ind.f));
  // Détail par école : jours où l'école a des chiffres ; moyennes par cycle et du total ; totaux (portions).
  res.ecoles = Object.fromEntries(ECOLES.map(({ k }) => {
    const servis = js.filter((j) => totalEcole(j, k) > 0);
    const n = servis.length;
    const somme = (c) => servis.reduce((a, j) => a + j[`${k}${c}`], 0);
    const t = { c1: somme(1), c2: somme(2), c3: somme(3) };
    t.total = t.c1 + t.c2 + t.c3;
    return [k, { jours: n, totaux: t,
      moy: n ? { c1: t.c1 / n, c2: t.c2 / n, c3: t.c3 / n, total: t.total / n } : null }];
  }));
  return res;
}

/** Liste des mois « AAAA-MM » de `debut` à `fin` inclus. */
export function moisEntre(debut, fin) {
  const out = [];
  let [a, m] = debut.split("-").map(Number);
  const [af, mf] = fin.split("-").map(Number);
  while (a < af || (a === af && m <= mf)) {
    out.push(`${a}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; a++; }
  }
  return out;
}

/**
 * Bilan d'une liste de mois. `jours` = documents (toutes dates) ; `mois` = ["AAAA-MM", …].
 * Renvoie { mois: [{ ym, libelle, ...statsMois }], global }.
 */
export function bilanAgrimer(jours, mois) {
  const lignes = mois.map((ym) => ({ ym, libelle: libelleMois(ym), ...statsMois(jours.filter((d) => d.date.startsWith(ym))) }));
  const avec = lignes.filter((l) => l.jours > 0);
  const global = { jours: avec.reduce((a, l) => a + l.jours, 0), nbMois: avec.length };
  for (const ind of INDICATEURS) {
    global[ind.k] = moyenne(avec.map((l) => l[ind.k]));
    global[`n_${ind.k}`] = avec.filter((l) => l[ind.k] != null).length;
  }
  global.ecoles = Object.fromEntries(ECOLES.map(({ k }) => {
    const ls = avec.map((l) => l.ecoles[k]).filter((e) => e.jours);
    const tot = (c) => ls.reduce((a, e) => a + e.totaux[c], 0);
    return [k, {
      jours: ls.reduce((a, e) => a + e.jours, 0),
      totaux: { c1: tot("c1"), c2: tot("c2"), c3: tot("c3"), total: tot("total") },
      moy: ls.length ? Object.fromEntries(["c1", "c2", "c3", "total"].map((c) => [c, moyenne(ls.map((e) => e.moy[c]))])) : null,
    }];
  }));
  return { mois: lignes, global };
}

/** Jour « grisé » dans la saisie (comme la macro « Nouveau mois » : mercredi, samedi, dimanche). */
export const jourGrise = (iso) => [0, 3, 6].includes(new Date(`${iso}T00:00:00`).getDay());
