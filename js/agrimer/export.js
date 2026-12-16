// France Agrimer : classeur Excel mis en forme (Synthèse, Par école, une feuille par mois au format du classeur d'origine).
import { styles, serie, nomFeuille } from "../xlsx.js";
import { ECOLES, CYCLES, INDICATEURS, bilanAgrimer, jourComplet, jourGrise, libelleMois } from "./calcul.js";
import { daysOfMonth, ferie } from "../dates.js";

const SOMBRE = "1E293B", SOMBRE_TXT = "CBD5E1", LIME = "65A30D", LIME_CLAIR = "ECFCCB", LIME_TXT = "365314";
const GRIS_BORD = "E2E8F0", ZEBRE = "F8FAFC", GRISE = "E5E7EB", GRISE_TXT = "6B7280";
const GROUPES = { "Bourg + Port": { fonce: "4338CA", clair: "EEF2FF", txt: "3730A3" }, Elizaberry: { fonce: "0D9488", clair: "F0FDFA", txt: "115E59" } };
const UN = "0.0";

/** Construit les feuilles. `jours` = documents agrimer ; `mois` = ["AAAA-MM", …] choisis ; options : parEcole, parMois. */
export function construireClasseur(jours, mois, { parEcole = true, parMois = true, edition = new Date() } = {}) {
  const S = styles();
  const bilan = bilanAgrimer(jours, mois);
  const avec = bilan.mois.filter((l) => l.jours > 0);
  const periode = mois.length === 1 ? libelleMois(mois[0]) : `${libelleMois(mois[0])} → ${libelleMois(mois.at(-1))}`;
  const edite = `Édité le ${edition.toLocaleDateString("fr-FR")}`;
  const pris = new Set();
  const feuilles = [];
  const c = (v, s) => ({ v, s });
  const vide = (s) => ({ v: "", s });

  // Styles communs
  const st = {
    titre: S({ b: true, sz: 16, color: "FFFFFF", fill: SOMBRE, v: "center", retrait: 1 }),
    sousTitre: S({ i: true, sz: 10, color: SOMBRE_TXT, fill: SOMBRE, retrait: 1 }),
    note: S({ i: true, sz: 9, color: "64748B" }),
    entete: S({ b: true, color: "FFFFFF", fill: "334155", h: "center", bord: "475569", wrap: true }),
    entGauche: S({ b: true, color: "FFFFFF", fill: "334155", h: "left", bord: "475569", retrait: 1 }),
    mois: (z) => S({ b: true, color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, retrait: 1 }),
    moisVide: (z) => S({ i: true, color: "94A3B8", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, retrait: 1 }),
    entier: (z) => S({ color: "334155", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "center" }),
    nombre: (z) => S({ color: "0F172A", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "right", fmt: UN }),
    tiret: (z) => S({ i: true, color: "CBD5E1", fill: z ? ZEBRE : "FFFFFF", bord: GRIS_BORD, h: "center" }),
    global: S({ b: true, color: LIME_TXT, fill: LIME_CLAIR, bord: "D9F99D", haut: `medium ${LIME}`, retrait: 1 }),
    globalEnt: S({ b: true, color: LIME_TXT, fill: LIME_CLAIR, bord: "D9F99D", haut: `medium ${LIME}`, h: "center" }),
    globalNb: S({ b: true, sz: 12, color: LIME_TXT, fill: LIME_CLAIR, bord: "D9F99D", haut: `medium ${LIME}`, h: "right", fmt: UN }),
  };
  const groupe = (g) => S({ b: true, color: "FFFFFF", fill: GROUPES[g].fonce, h: "center", bord: GROUPES[g].fonce });
  const sousGroupe = (g) => S({ b: true, color: GROUPES[g].txt, fill: GROUPES[g].clair, h: "center", bord: GRIS_BORD, bas: `medium ${GROUPES[g].fonce}` });
  const val = (n, z) => (n == null ? c("—", st.tiret(z)) : c(Math.round(n * 1000) / 1000, st.nombre(z)));

  // ---------- Synthèse ----------
  {
    const L = [], F = ["A1:F1", "A2:F2", "A4:A5", "B4:B5", "C4:D4", "E4:F4"];
    L.push({ ht: 30, cells: [c("France Agrimer — moyennes des effectifs", st.titre), ...Array(5).fill(vide(st.titre))] });
    L.push({ ht: 18, cells: [c(`${periode} · ${edite}`, st.sousTitre), ...Array(5).fill(vide(st.sousTitre))] });
    L.push({ ht: 10, cells: [] });
    L.push({ ht: 20, cells: [c("Mois", st.entGauche), c("Jours saisis", st.entete), c("Bourg + Port", groupe("Bourg + Port")), vide(groupe("Bourg + Port")),
      c("Elizaberry", groupe("Elizaberry")), vide(groupe("Elizaberry"))] });
    L.push({ ht: 20, cells: [vide(st.entGauche), vide(st.entete), ...INDICATEURS.map((i) => c(i.l, sousGroupe(i.groupe)))] });
    bilan.mois.forEach((l, k) => {
      const z = k % 2 === 1;
      L.push({ ht: 19, cells: [c(l.libelle, l.jours ? st.mois(z) : st.moisVide(z)), l.jours ? c(l.jours, st.entier(z)) : c("—", st.tiret(z)),
        ...INDICATEURS.map((i) => val(l[i.k], z))] });
    });
    const g = bilan.global;
    L.push({ ht: 24, cells: [c(`Moyenne globale (${g.nbMois} mois)`, st.global), c(g.jours, st.globalEnt), ...INDICATEURS.map((i) => (g[i.k] == null ? c("—", st.globalEnt) : c(Math.round(g[i.k] * 1000) / 1000, st.globalNb)))] });
    L.push({ ht: 10, cells: [] });
    const notes = [
      "Moyenne du mois = moyenne des jours où le chiffre n'est pas nul (comme le classeur d'origine).",
      "Bourg + Port : Cycle 1 = Bourg C1 + Port C1 ; Cycle 2+3 = Bourg C2 + C3 + Port C2 + C3. Elizaberry : Cycle 1 = C1 ; Cycle 2+3 = C2 + C3.",
      "Moyenne globale = moyenne des moyennes mensuelles (chaque mois compte pareil) ; les mois sans chiffre ne comptent pas.",
    ];
    notes.forEach((t) => { L.push({ cells: [c(t, st.note)] }); F.push(`A${L.length}:F${L.length}`); });
    feuilles.push({ nom: nomFeuille("Synthèse", pris), lignes: L, cols: [26, 13, 15, 15, 15, 15], fusions: F, figer: { lignes: 5 }, onglet: LIME, pied: `France Agrimer · ${periode}` });
  }

  // ---------- Par école ----------
  if (parEcole) {
    const L = [], F = ["A1:G1", "A2:G2"];
    L.push({ ht: 30, cells: [c("France Agrimer — détail par école", st.titre), ...Array(6).fill(vide(st.titre))] });
    L.push({ ht: 18, cells: [c(`${periode} · moyennes par jour servi et effectifs cumulés`, st.sousTitre), ...Array(6).fill(vide(st.sousTitre))] });
    for (const e of ECOLES) {
      L.push({ ht: 12, cells: [] });
      const bandeau = S({ b: true, sz: 13, color: "FFFFFF", fill: e.xl, retrait: 1 });
      L.push({ ht: 24, cells: [c(e.l, bandeau), ...Array(6).fill(vide(bandeau))] }); F.push(`A${L.length}:G${L.length}`);
      const ent = S({ b: true, color: e.xl, fill: e.clair, h: "center", bord: GRIS_BORD, wrap: true });
      const entG = S({ b: true, color: e.xl, fill: e.clair, h: "left", bord: GRIS_BORD, retrait: 1 });
      const r1 = L.length + 1;
      L.push({ ht: 18, cells: [c("Mois", entG), c("Jours servis", ent), c("Moyenne par jour", ent), vide(ent), vide(ent), vide(ent), c("Total servi", ent)] });
      L.push({ ht: 18, cells: [vide(entG), vide(ent), ...CYCLES.map((k) => c(`Cycle ${k}`, ent)), c("Total", ent), vide(ent)] });
      F.push(`A${r1}:A${r1 + 1}`, `B${r1}:B${r1 + 1}`, `C${r1}:F${r1}`, `G${r1}:G${r1 + 1}`);
      bilan.mois.forEach((l, k) => {
        const z = k % 2 === 1, d = l.ecoles[e.k];
        L.push({ ht: 19, cells: [c(l.libelle, d.jours ? st.mois(z) : st.moisVide(z)), d.jours ? c(d.jours, st.entier(z)) : c("—", st.tiret(z)),
          ...["c1", "c2", "c3", "total"].map((x) => val(d.moy?.[x], z)), d.jours ? c(d.totaux.total, st.entier(z)) : c("—", st.tiret(z))] });
      });
      const g = bilan.global.ecoles[e.k];
      const gl = S({ b: true, color: e.xl, fill: e.clair, bord: GRIS_BORD, haut: `medium ${e.xl}`, retrait: 1 });
      const glC = S({ b: true, color: e.xl, fill: e.clair, bord: GRIS_BORD, haut: `medium ${e.xl}`, h: "center" });
      const glN = S({ b: true, sz: 12, color: e.xl, fill: e.clair, bord: GRIS_BORD, haut: `medium ${e.xl}`, h: "right", fmt: UN });
      L.push({ ht: 23, cells: [c("Moyenne globale", gl), c(g.jours, glC),
        ...["c1", "c2", "c3", "total"].map((x) => (g.moy ? c(Math.round(g.moy[x] * 1000) / 1000, glN) : c("—", glC))), c(g.totaux.total, glC)] });
    }
    feuilles.push({ nom: nomFeuille("Par école", pris), lignes: L, cols: [24, 13, 12, 12, 12, 12, 13], fusions: F, unePage: true, onglet: "4F46E5", pied: `France Agrimer · ${periode}` });
  }

  // ---------- Une feuille par mois (jour par jour, disposition du classeur d'origine) ----------
  if (parMois) {
    for (const l of bilan.mois) {
      const [a, m] = l.ym.split("-").map(Number);
      const parDate = new Map(jours.filter((d) => d.date.startsWith(l.ym)).map((d) => [d.date, jourComplet(d)]));
      const dates = daysOfMonth(a, m - 1, [0, 1, 2, 3, 4, 5, 6]);
      const L = [], F = ["A1:Q1", "A2:Q2", "A4:A5", "B4:C4", "D4:E4", "A8:E8", "G8:K8", "M8:Q8"];
      const W = 17;
      const ligne = (cells, ht) => { const t = Array(W).fill(null); cells.forEach(([k, cell]) => { t[k] = cell; }); L.push({ ht, cells: t }); };
      ligne(Array.from({ length: W }, (_, k) => [k, k ? vide(st.titre) : c(`${l.libelle} — effectifs journaliers`, st.titre)]), 30);
      ligne(Array.from({ length: W }, (_, k) => [k, k ? vide(st.sousTitre) : c("Jours grisés : mercredis, week-ends, jours fériés · moyennes calculées sur les jours servis", st.sousTitre)]), 18);
      L.push({ ht: 10, cells: [] });
      const entMois = S({ b: true, color: "FFFFFF", fill: "334155", h: "left", bord: "475569", retrait: 1, wrap: true });
      ligne([[0, c("Moyennes du mois", entMois)], [1, c("Bourg + Port", groupe("Bourg + Port"))], [2, vide(groupe("Bourg + Port"))], [3, c("Elizaberry", groupe("Elizaberry"))], [4, vide(groupe("Elizaberry"))]], 20);
      ligne([[0, vide(entMois)], ...INDICATEURS.map((i, k) => [k + 1, c(i.l, sousGroupe(i.groupe))])], 20);
      ligne([[0, c("moyenne / jour", S({ i: true, color: "475569", bord: GRIS_BORD, retrait: 1 }))], ...INDICATEURS.map((i, k) => [k + 1, l[i.k] == null ? c("—", st.tiret(false)) : c(Math.round(l[i.k] * 1000) / 1000, S({ b: true, sz: 12, color: "0F172A", bord: GRIS_BORD, h: "right", fmt: UN }))])], 22);
      L.push({ ht: 12, cells: [] });
      const blocs = ECOLES.map((e, b) => ({ e, x: b * 6 }));
      ligne(blocs.flatMap(({ e, x }) => { const s = S({ b: true, sz: 12, color: "FFFFFF", fill: e.xl, h: "center" }); return [[x, c(e.l.toUpperCase(), s)], ...[1, 2, 3, 4].map((k) => [x + k, vide(s)])]; }), 22);
      ligne(blocs.flatMap(({ e, x }) => {
        const s = S({ b: true, color: e.xl, fill: e.clair, h: "center", bord: GRIS_BORD, bas: `medium ${e.xl}` });
        return [[x, c("Date", s)], ...CYCLES.map((k) => [x + k, c(`Cycle ${k}`, s)]), [x + 4, c("Total", s)]];
      }), 20);
      dates.forEach((date, r) => {
        const grise = jourGrise(date) || !!ferie(date);
        const j = parDate.get(date);
        const z = r % 2 === 1;
        const fond = grise ? GRISE : z ? ZEBRE : "FFFFFF";
        const sDate = S({ color: grise ? GRISE_TXT : "0F172A", fill: fond, bord: GRIS_BORD, h: "left", fmt: "[$-40C]ddd dd/mm", retrait: 1 });
        const sNb = S({ color: grise ? GRISE_TXT : "0F172A", fill: fond, bord: GRIS_BORD, h: "center" });
        const sTot = S({ b: true, color: grise ? GRISE_TXT : "B91C1C", fill: fond, bord: GRIS_BORD, h: "center" });
        ligne(blocs.flatMap(({ e, x }) => {
          const v = CYCLES.map((k) => j?.[`${e.k}${k}`] || 0);
          const t = v[0] + v[1] + v[2];
          return [[x, c(serie(date), sDate)], ...v.map((n, k) => [x + 1 + k, n ? c(n, sNb) : vide(sNb)]), [x + 4, t ? c(t, sTot) : vide(sTot)]];
        }), 17);
      });
      // Pied de chaque bloc : total du mois, moyenne par jour servi, jours servis.
      const pied = (lib, f, fmt, haut) => ligne(blocs.flatMap(({ e, x }) => {
        const d = l.ecoles[e.k];
        const s = S({ b: true, color: e.xl, fill: e.clair, bord: GRIS_BORD, h: "center", ...(fmt ? { fmt } : {}), ...(haut ? { haut: `medium ${e.xl}` } : {}) });
        const sl = S({ b: true, color: e.xl, fill: e.clair, bord: GRIS_BORD, retrait: 1, ...(haut ? { haut: `medium ${e.xl}` } : {}) });
        return [[x, c(lib, sl)], ...["c1", "c2", "c3", "total"].map((k, i) => { const n = f(d, k); return [x + 1 + i, n === undefined ? vide(s) : n == null ? c("—", s) : c(n, s)]; })];
      }), 20);
      pied("Total du mois", (d, k) => d.totaux[k], null, true);
      pied("Moyenne / jour", (d, k) => (d.moy ? Math.round(d.moy[k] * 1000) / 1000 : null), UN, false);
      pied("Jours servis", (d, k) => (k === "c1" ? d.jours : undefined), null, false);
      F.push(...blocs.map(({ x }) => { const col = (k) => String.fromCharCode(65 + k); return `${col(x + 1)}${L.length}:${col(x + 4)}${L.length}`; }));
      // « Jours servis » : la valeur (colonne Cycle 1) est fusionnée sur la largeur du bloc.
      feuilles.push({ nom: nomFeuille(l.libelle, pris), lignes: L, cols: [15, 9, 9, 9, 9, 2.5, 15, 9, 9, 9, 9, 2.5, 15, 9, 9, 9, 9], fusions: F,
        figer: { lignes: 9 }, unePage: true, onglet: l.jours ? "0EA5E9" : "CBD5E1", pied: `France Agrimer · ${l.libelle}` });
    }
  }
  return { feuilles, S, bilan, avec };
}

/** Nom du fichier : France_Agrimer_2026-09_2026-12.xlsx (ou un seul mois). */
export const nomFichierAgrimer = (mois) => `France_Agrimer_${mois[0]}${mois.length > 1 ? `_${mois.at(-1)}` : ""}.xlsx`;
