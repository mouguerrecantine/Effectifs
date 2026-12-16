// Export Excel d'un menu, en couleurs (mêmes teintes que l'affiche du menu).
//   Feuille « Menu »   : la grille comme sur l'affiche (une ligne d'en-tête « Lundi 30 nov. | Mardi 1 déc. … » par semaine,
//                        puis Entrée, Plat, Accompagnement ×2, Dessert, Goûter ; « * » = Aide UE). Même disposition que
//                        le classeur habituel : le fichier peut être réimporté avec « Importer Excel ».
//   Feuille « Détail » : une ligne par plat (date, repas, plat, labels, Aide UE, végétarien, température Epack), filtrable.
// SheetJS (version gratuite) n'écrit pas les couleurs : le fichier .xlsx est donc écrit ici directement
// (XML OpenXML + zip sans compression), avec une vraie feuille de styles.
import { LIGNES, JOURS, TEMPS, label, blocs, joursSemaine, jour, estFerme, vacances, titreDefaut, titreEncart } from "./modele.js";

const MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateD = (iso) => new Date(`${iso}T00:00:00`);
const enTete = (iso, n) => { const d = dateD(iso); return `${JOURS[n]} ${d.getDate()} ${MOIS_C[d.getMonth()]}`; };
const serieExcel = (iso) => { const [a, m, j] = iso.split("-").map(Number); return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000; };

// Couleurs des journées (celles de l'affiche : en-tête, texte, fond pastel, bordure) — lundi … vendredi
const JOUR_COUL = [
  { fond: "FFE8DC", texte: "C2410C", clair: "FFF6F1", bord: "FBD9C7" },
  { fond: "FFF1C2", texte: "A16207", clair: "FFFBEA", bord: "F8E3A1" },
  { fond: "E0F2FE", texte: "0369A1", clair: "F3FAFF", bord: "C4E4FA" },
  { fond: "EDE9FE", texte: "6D28D9", clair: "F8F6FF", bord: "DDD5FB" },
  { fond: "FCE7F3", texte: "BE185D", clair: "FFF5FA", bord: "F6CFE3" },
];
const VEG = { fond: "22C55E", texte: "FFFFFF", clair: "F0FDF4", bord: "86EFAC" };
const TEMP_COUL = { chaud: ["FEE2E2", "B91C1C"], froid: ["E0F2FE", "0369A1"], surgele: ["F1F5F9", "334155"], ambiant: ["F3F4F6", "4B5563"] };

// ---------- Feuille de styles (chaque combinaison police / fond / bordure / alignement = un style) ----------
function registreStyles() {
  const fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const index = (liste, xml) => { let i = liste.indexOf(xml); if (i < 0) { liste.push(xml); i = liste.length - 1; } return i; };
  const cache = new Map();
  /** st = { b, i, sz, color, fill, h, v, wrap, bord, haut (style du trait du haut), date } → index du style. */
  function s(st = {}) {
    const cle = JSON.stringify(st);
    if (cache.has(cle)) return cache.get(cle);
    const font = `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}<sz val="${st.sz || 11}"/><color rgb="FF${st.color || "1F2937"}"/><name val="Calibri"/><family val="2"/></font>`;
    const fill = st.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>` : fills[0];
    const c = st.bord ? `<color rgb="FF${st.bord}"/>` : "";
    const trait = (cote, style) => (st.bord ? `<${cote} style="${style}">${c}</${cote}>` : `<${cote}/>`);
    const border = `<border>${trait("left", "thin")}${trait("right", "thin")}${trait("top", st.haut || "thin")}${trait("bottom", "thin")}<diagonal/></border>`;
    const align = `<alignment horizontal="${st.h || "general"}" vertical="${st.v || "center"}"${st.wrap ? ' wrapText="1"' : ""}/>`;
    const xf = `<xf numFmtId="${st.date ? 164 : 0}" fontId="${index(fonts, font)}" fillId="${index(fills, fill)}" borderId="${index(borders, border)}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${st.date ? ' applyNumberFormat="1"' : ""}>${align}</xf>`;
    const i = index(xfs, xf);
    cache.set(cle, i);
    return i;
  }
  s.xml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="${fonts.length}">${fonts.join("")}</fonts>
<fills count="${fills.length}">${fills.join("")}</fills>
<borders count="${borders.length}">${borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  return s;
}

// ---------- Contenu des deux feuilles ----------
// Une cellule = { v: texte ou nombre, s: index de style } ; une ligne = { cells: [...], ht?: hauteur }.
function construire(menu, S) {
  const vac = !!menu.vac;
  const menuL = [], fusions = [];
  const vide = (s) => ({ v: "", s });
  menuL.push({ ht: 32, cells: [{ v: menu.titre || titreDefaut(menu.mois, vac), s: S({ b: true, sz: 20, color: "E11D48", h: "center" }) }] });
  fusions.push("A1:F1");
  menuL.push({ ht: 8, cells: [] });

  const sLabel = (gouter) => S({ b: true, sz: 10, color: gouter ? "92400E" : "475569", fill: gouter ? "FEF3C7" : "F1F5F9", h: "right", bord: "CBD5E1", haut: gouter ? "dashed" : "thin" });
  const detail = [];
  for (const b of blocs(menu)) {
    if (b.type === "vacances") {
      const t = vacances(menu, b.cle).titre || titreEncart(vac);
      const st = S({ b: true, sz: 16, color: "2563EB", fill: "EFF6FF", h: "center", bord: "BFDBFE" });
      const r = menuL.length + 1;
      menuL.push({ ht: 40, cells: [vide(null), { v: `${vac ? "HORS VACANCES" : "VACANCES"} — ${t}`, s: st }, vide(st), vide(st), vide(st), vide(st)] });
      fusions.push(`B${r}:F${r}`);
      menuL.push({ ht: 10, cells: [] });
      continue;
    }
    const dates = joursSemaine(b.lundi);
    const js = dates.map((d) => jour(menu, d));
    const coul = js.map((j, n) => (j.veg ? VEG : JOUR_COUL[n]));
    menuL.push({ ht: 24, cells: [vide(null), ...dates.map((d, n) => {
      const ferme = estFerme(js[n], d);
      return { v: enTete(d, n) + (js[n].veg ? " (végétarien)" : ""),
        s: S({ b: true, sz: 12, color: ferme ? "94A3B8" : coul[n].texte, fill: ferme ? "F1F5F9" : coul[n].fond, h: "center", bord: ferme ? "E2E8F0" : coul[n].bord }) };
    })] });
    LIGNES.forEach((nom, i) => {
      const gouter = i === LIGNES.length - 1;
      menuL.push({ ht: gouter ? 26 : 30, cells: [{ v: nom, s: sLabel(gouter) }, ...dates.map((d, n) => {
        const j = js[n], c = coul[n];
        if (estFerme(j, d)) return { v: i === 0 ? "Pas de service" : "", s: S({ i: true, color: "94A3B8", fill: "F8FAFC", h: "center", wrap: true, bord: "E2E8F0" }) };
        if (j.libre) return { v: i === 0 ? (j.texte || "") : "", s: S({ i: true, b: true, color: c.texte === "FFFFFF" ? "15803D" : c.texte, fill: c.clair, h: "center", wrap: true, bord: c.bord }) };
        const x = j.lignes[i];
        const ue = !!(x?.t && x.ue);
        return { v: x?.t ? x.t + (ue ? " *" : "") : "",
          s: S({ b: ue, i: gouter && !ue, sz: 11, color: ue ? "1E3A8A" : gouter ? "78350F" : "1F2937", fill: ue ? "DBEAFE" : c.clair, h: "center", wrap: true, bord: ue ? "BFDBFE" : c.bord, haut: gouter ? "dashed" : "thin" }) };
      })] });
    });
    menuL.push({ ht: 10, cells: [] });
    // Détail : une ligne par plat
    dates.forEach((d, n) => {
      const j = js[n];
      if (estFerme(j, d) || j.libre) return;
      j.lignes.forEach((x, i) => {
        if (!x?.t) return;
        const temp = i === LIGNES.length - 1 ? "froid" : x.temp;
        detail.push({ d, n, i, x, veg: !!j.veg, temp });
      });
    });
  }
  menuL.push({ cells: [{ v: "* Aide UE à destination des écoles", s: S({ i: true, sz: 10, color: "1D4ED8" }) }] });
  const r = menuL.length + 1;
  menuL.push({ cells: [{ v: "Ces menus sont susceptibles de changer en fonction des cours et des arrivages.", s: S({ i: true, sz: 9, color: "94A3B8" }) }] });
  fusions.push(`A${r}:F${r}`);

  // Feuille « Détail »
  const tete = S({ b: true, color: "FFFFFF", fill: "1E293B", h: "center", bord: "1E293B" });
  const detL = [{ ht: 22, cells: ["Date", "Jour", "Repas", "Plat", "Labels", "Aide UE", "Journée végétarienne", "Température (Epack)"].map((v) => ({ v, s: tete })) }];
  detail.forEach((l, k) => {
    const zebre = k % 2 ? "F8FAFC" : "FFFFFF";
    const base = { fill: zebre, bord: "E2E8F0" };
    const tc = TEMP_COUL[l.temp];
    detL.push({ cells: [
      { v: serieExcel(l.d), s: S({ ...base, date: true, h: "center" }) },
      { v: JOURS[l.n], s: S({ ...base, b: true, color: JOUR_COUL[l.n].texte }) },
      { v: LIGNES[l.i], s: S({ ...base, color: l.i === LIGNES.length - 1 ? "92400E" : "475569" }) },
      { v: l.x.t, s: S({ ...base, b: l.i === 1 }) },
      { v: (l.x.l || []).map((kk) => label(kk)?.l || kk).join(", "), s: S({ ...base, color: "15803D", wrap: true }) },
      l.x.ue ? { v: "Oui", s: S({ b: true, color: "1D4ED8", fill: "DBEAFE", h: "center", bord: "E2E8F0" }) } : { v: "", s: S({ ...base }) },
      l.veg ? { v: "Oui", s: S({ b: true, color: "15803D", fill: "DCFCE7", h: "center", bord: "E2E8F0" }) } : { v: "", s: S({ ...base }) },
      tc ? { v: TEMPS.find((t) => t.k === l.temp)?.l || "", s: S({ b: true, color: tc[1], fill: tc[0], h: "center", bord: "E2E8F0" }) } : { v: "", s: S({ ...base }) },
    ] });
  });
  return { menuL, fusions, detL };
}

/** Tableaux de valeurs seules (sans styles) des deux feuilles : pratique pour les tests. */
export function feuillesMenu(menu) {
  const { menuL, detL } = construire(menu, registreStyles());
  const valeurs = (lignes) => lignes.map((l) => l.cells.map((c) => c.v));
  return { grille: valeurs(menuL), detail: valeurs(detL) };
}

// ---------- Écriture OpenXML ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const colL = (k) => String.fromCharCode(65 + k);

function feuilleXml(lignes, { cols, fusions = [], figer = false, filtre = null, paysage = true }) {
  const rows = lignes.map((l, r) => {
    const cells = l.cells.map((c, k) => {
      if (!c) return "";
      const ref = `${colL(k)}${r + 1}`, s = c.s != null ? ` s="${c.s}"` : "";
      if (typeof c.v === "number") return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
      if (c.v === "" || c.v == null) return c.s != null ? `<c r="${ref}"${s}/>` : "";
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}"${l.ht ? ` ht="${l.ht}" customHeight="1"` : ""}>${cells}</row>`;
  }).join("");
  const vue = figer
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${vue}<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows}</sheetData>${filtre ? `<autoFilter ref="${filtre}"/>` : ""}${fusions.length ? `<mergeCells count="${fusions.length}">${fusions.map((f) => `<mergeCell ref="${f}"/>`).join("")}</mergeCells>` : ""}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${paysage ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

/** Construit le classeur complet : { "chemin": "contenu XML" }. */
export function classeurMenu(menu) {
  const S = registreStyles();
  const { menuL, fusions, detL } = construire(menu, S);
  const filtre = `A1:H${detL.length}`;
  return {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Menu" sheetId="1" r:id="rId1"/><sheet name="Détail" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'Détail'!$A$1:$H$${detL.length}</definedName></definedNames></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": feuilleXml(menuL, { cols: [16, 30, 30, 30, 30, 30], fusions }),
    "xl/worksheets/sheet2.xml": feuilleXml(detL, { cols: [12, 11, 16, 40, 26, 10, 22, 22], figer: true, filtre }),
    "xl/styles.xml": S.xml(),
  };
}

// ---------- Zip (sans compression : simple et lu par tous les tableurs) ----------
const TABLE_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u8) => { let c = 0xffffffff; for (const b of u8) c = TABLE_CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zipper(fichiers) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let pos = 0;
  for (const [nom, contenu] of Object.entries(fichiers)) {
    const n = enc.encode(nom), d = contenu instanceof Uint8Array ? contenu : enc.encode(contenu), crc = crc32(d);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, 0, true);
    loc.setUint32(14, crc, true); loc.setUint32(18, d.length, true); loc.setUint32(22, d.length, true); loc.setUint16(26, n.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, d.length, true); cen.setUint32(24, d.length, true); cen.setUint16(28, n.length, true);
    cen.setUint32(42, pos, true);
    parts.push(new Uint8Array(loc.buffer), n, d);
    central.push(new Uint8Array(cen.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const tailleCentral = central.reduce((t, u) => t + u.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  const nb = Object.keys(fichiers).length;
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, nb, true); fin.setUint16(10, nb, true);
  fin.setUint32(12, tailleCentral, true); fin.setUint32(16, pos, true);
  return new Blob([...parts, ...central, new Uint8Array(fin.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function telechargerMenuExcel(menu, nomFichier) {
  const blob = zipper(classeurMenu(menu));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomFichier;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
