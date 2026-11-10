// Tableaux du bilan (mêmes données pour l'écran, l'export Excel et le rapport PDF).
import { MOIS, REPAS, GOUTERS, MERCREDI, VACANCES, PERIODES } from "./metier.js";
import { short } from "./dates.js";

const SC = "var(--c-scolaire)", MER = "var(--c-mercredis)", VAC = "var(--c-vacances)", GO = "var(--c-gouters)";
const PIQ = "var(--c-piquenique)", ENC = "var(--c-encadrement)";

/** Construit les tableaux à partir d'un bilan (calcul.js) et des données de l'année. */
export function tableaux(b, data) {
  const t = b.totaux;
  const m = b.parMois;
  const repas = {
    head: ["Mois", "Jours écoles", ...REPAS.map((c) => c.l), "Total écoles", "Jours mercredis", "Repas mercredis", "Total période scolaire"],
    rows: MOIS.map((nom, i) => [nom, m[i].scolaire.jours, ...REPAS.map((c) => m[i].scolaire[c.k]), m[i].scolaire.repas,
      m[i].mercredis.jours, m[i].mercredis.repas, m[i].scolaire.repas + m[i].mercredis.repas]),
    foot: ["Total", t.joursScolaire, ...REPAS.map((c) => t.scolaire[c.k]), t.repasScolaire, t.joursMercredis, t.repasMercredis, t.repasPeriodeScolaire],
    totalCols: [2 + REPAS.length, 5 + REPAS.length],
    tints: [null, ...Array(1 + REPAS.length).fill(SC), null, MER, MER, null],
  };
  const gouters = {
    head: ["Mois", ...GOUTERS.map((c) => c.l), "Total écoles", "Mercredis", "Vacances", "Total"],
    rows: MOIS.map((nom, i) => [nom, ...GOUTERS.map((c) => m[i].scolaire[c.k]), m[i].scolaire.gouters, m[i].mercredis.gouters,
      m[i].vacances.gouters, m[i].scolaire.gouters + m[i].mercredis.gouters + m[i].vacances.gouters]),
    foot: ["Total", ...GOUTERS.map((c) => t.scolaire[c.k]), t.goutersScolaire, t.goutersMercredis, t.goutersVacances, t.goutersTotal],
    totalCols: [5, 8],
    tints: [null, GO, GO, GO, GO, null, MER, VAC, null],
  };
  const mercredis = {
    head: ["Mois", "Jours", ...MERCREDI.map((c) => c.l), "Total repas", "Goûters"],
    rows: MOIS.map((nom, i) => [nom, m[i].mercredis.jours, ...MERCREDI.map((c) => m[i].mercredis[c.k]), m[i].mercredis.repas, m[i].mercredis.gouters]),
    foot: ["Total", t.joursMercredis, ...MERCREDI.map((c) => t.mercredis[c.k]), t.repasMercredis, t.goutersMercredis],
    totalCols: [7],
    tints: [null, MER, MER, MER, MER, ENC, ENC, null, GO],
  };
  const vacances = {
    head: ["Période", "Dates", "Jours", ...VACANCES.map((c) => c.l), "Total repas", "Goûters"],
    rows: PERIODES.map((p) => {
      const v = b.parPeriode[p.k];
      const per = data.periodes.find((x) => x.periode === p.k);
      return [p.l, per ? `${short(per.debut)} → ${short(per.fin)}` : "—", v.jours, ...VACANCES.map((c) => v[c.k]), v.repas, v.gouters];
    }),
    foot: ["Total", "", t.joursVacances, ...VACANCES.map((c) => t.vacances[c.k]), t.repasVacances, t.goutersVacances],
    totalCols: [11],
    tints: [null, null, VAC, VAC, VAC, VAC, VAC, PIQ, PIQ, ENC, ENC, null, GO],
  };
  return { repas, gouters, mercredis, vacances };
}
