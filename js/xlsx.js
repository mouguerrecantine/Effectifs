// Petit générateur de classeurs .xlsx mis en forme (SheetJS CE n'écrit pas les styles) : OpenXML + zip non compressé.
// Utilisé par France Agrimer. Une feuille = { nom, lignes: [{ cells: [{ v, s } | null], ht? }], cols: [largeurs],
//   fusions?: ["A1:F1"], figer?: { lignes, colonnes }, paysage?, unePage? (impression sur une page), onglet? (couleur), pied? (texte du pied de page ;
//   false = aucun pied de page), images?: [{ data: Uint8Array (PNG), col, row, dx, dy, cx, cy }] (ancre en cellule 0-indexée, décalage et taille en EMU) }.
// Une cellule : v = texte, nombre, ou Date (convertie en numéro de série Excel) ; s = index renvoyé par styles().
import { zipper } from "./menus/export-excel.js";

/** Registre des styles : s({ b, i, u, sz, font, color, fill, h, v, wrap, bord, haut, bas, gauche, droite, fmt, retrait }) → index.
 *  bord = couleur des traits fins sur les 4 côtés ; haut / bas / gauche / droite = "style couleur" (ex. "medium 000000") pour un côté. */
export function styles() {
  const fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const formats = []; // formats de nombre personnalisés (id 164 et suivants)
  const index = (liste, xml) => { let i = liste.indexOf(xml); if (i < 0) { liste.push(xml); i = liste.length - 1; } return i; };
  const cache = new Map();
  function s(st = {}) {
    const cle = JSON.stringify(st);
    if (cache.has(cle)) return cache.get(cle);
    const font = `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.u ? '<u/>' : ""}<sz val="${st.sz || 11}"/><color rgb="FF${st.color || "1F2937"}"/><name val="${esc(st.font || "Calibri")}"/><family val="2"/></font>`;
    const fill = st.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>` : fills[0];
    const trait = (cote, style, couleur) => (style ? `<${cote} style="${style}"><color rgb="FF${couleur}"/></${cote}>` : `<${cote}/>`);
    const b = st.bord; // couleur des traits fins (toutes les faces)
    const cote = (v) => (v ? v.split(" ") : null); // "style couleur"
    const haut = cote(st.haut), bas = cote(st.bas), gauche = cote(st.gauche), droite = cote(st.droite);
    const border = `<border>${gauche ? trait("left", gauche[0], gauche[1] || b || "9CA3AF") : trait("left", b && "thin", b)}`
      + `${droite ? trait("right", droite[0], droite[1] || b || "9CA3AF") : trait("right", b && "thin", b)}`
      + `${haut ? trait("top", haut[0], haut[1] || b || "9CA3AF") : trait("top", b && "thin", b)}`
      + `${bas ? trait("bottom", bas[0], bas[1] || b || "9CA3AF") : trait("bottom", b && "thin", b)}<diagonal/></border>`;
    const align = `<alignment horizontal="${st.h || "general"}" vertical="${st.v || "center"}"${st.wrap ? ' wrapText="1"' : ""}${st.retrait ? ` indent="${st.retrait}"` : ""}/>`;
    let fmtId = 0;
    if (st.fmt) fmtId = 164 + index(formats, st.fmt);
    const xf = `<xf numFmtId="${fmtId}" fontId="${index(fonts, font)}" fillId="${index(fills, fill)}" borderId="${index(borders, border)}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${fmtId ? ' applyNumberFormat="1"' : ""}>${align}</xf>`;
    const i = index(xfs, xf);
    cache.set(cle, i);
    return i;
  }
  s.xml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
${formats.length ? `<numFmts count="${formats.length}">${formats.map((f, k) => `<numFmt numFmtId="${164 + k}" formatCode="${esc(f)}"/>`).join("")}</numFmts>` : ""}
<fonts count="${fonts.length}">${fonts.join("")}</fonts>
<fills count="${fills.length}">${fills.join("")}</fills>
<borders count="${borders.length}">${borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  return s;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
/** Lettre(s) de colonne : 0 → A, 25 → Z, 26 → AA. */
export const colonne = (k) => (k < 26 ? "" : String.fromCharCode(64 + Math.floor(k / 26))) + String.fromCharCode(65 + (k % 26));
/** Date « AAAA-MM-JJ » → numéro de série Excel. */
export const serie = (iso) => { const [a, m, j] = iso.split("-").map(Number); return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000; };
/** Nom de feuille valide (31 caractères, sans : \ / ? * [ ]), unique dans `pris`. */
export function nomFeuille(nom, pris = new Set()) {
  const base = String(nom).replace(/[:\\/?*[\]]/g, "-").slice(0, 31) || "Feuille";
  let n = base, k = 2;
  while (pris.has(n.toLowerCase())) n = `${base.slice(0, 27)} (${k++})`;
  pris.add(n.toLowerCase());
  return n;
}

function feuilleXml(f) {
  const rows = f.lignes.map((l, r) => {
    const cells = (l.cells || []).map((c, k) => {
      if (!c) return "";
      const ref = `${colonne(k)}${r + 1}`, s = c.s != null ? ` s="${c.s}"` : "";
      if (typeof c.v === "number" && Number.isFinite(c.v)) return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
      if (c.v === "" || c.v == null || typeof c.v === "number") return c.s != null ? `<c r="${ref}"${s}/>` : "";
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}"${l.ht ? ` ht="${l.ht}" customHeight="1"` : ""}>${cells}</row>`;
  }).join("");
  const fg = f.figer;
  const pane = fg && (fg.lignes || fg.colonnes)
    ? `<pane${fg.colonnes ? ` xSplit="${fg.colonnes}"` : ""}${fg.lignes ? ` ySplit="${fg.lignes}"` : ""} topLeftCell="${colonne(fg.colonnes || 0)}${(fg.lignes || 0) + 1}" activePane="${fg.lignes && fg.colonnes ? "bottomRight" : fg.lignes ? "bottomLeft" : "topRight"}" state="frozen"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr>${f.onglet ? `<tabColor rgb="FF${f.onglet}"/>` : ""}<pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="${f.grille ? 1 : 0}"${f.actif ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>
<cols>${f.cols.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rows}</sheetData>${f.fusions?.length ? `<mergeCells count="${f.fusions.length}">${f.fusions.map((x) => `<mergeCell ref="${x}"/>`).join("")}</mergeCells>` : ""}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${f.paysage ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="${f.unePage ? 1 : 0}"/>
${f.pied === false ? "" : `<headerFooter><oddFooter>${esc(`&L&8${f.pied || ""}&R&8Page &P / &N`)}</oddFooter></headerFooter>`}${f.images?.length ? '<drawing r:id="rId1"/>' : ""}
</worksheet>`;
}

/** Fichiers OpenXML du classeur : { chemin: contenu }. */
export function fichiersClasseur(feuilles, S) {
  const n = feuilles.length;
  const ids = feuilles.map((_, k) => k + 1);
  const fichiers = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ids.map((k) => `<Override PartName="/xl/worksheets/sheet${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${feuilles.map((f, k) => `<sheet name="${esc(f.nom)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ids.map((k) => `<Relationship Id="rId${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k}.xml"/>`).join("")}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  };
  feuilles.forEach((f, k) => { fichiers[`xl/worksheets/sheet${k + 1}.xml`] = feuilleXml({ ...f, actif: k === 0 }); });
  // Images (logos) : un dessin par feuille, chaque image distincte écrite une seule fois dans xl/media.
  const medias = new Map();
  feuilles.forEach((f, k) => {
    if (!f.images?.length) return;
    const rels = f.images.map((im, i) => {
      if (!medias.has(im.data)) { medias.set(im.data, `image${medias.size + 1}.png`); fichiers[`xl/media/${medias.get(im.data)}`] = im.data; }
      return `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${medias.get(im.data)}"/>`;
    });
    fichiers[`xl/drawings/drawing${k + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${f.images.map((im, i) =>
  `<xdr:oneCellAnchor><xdr:from><xdr:col>${im.col}</xdr:col><xdr:colOff>${im.dx || 0}</xdr:colOff><xdr:row>${im.row}</xdr:row><xdr:rowOff>${im.dy || 0}</xdr:rowOff></xdr:from><xdr:ext cx="${im.cx}" cy="${im.cy}"/>`
  + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Image ${i + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
  + `<xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
  + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${im.cx}" cy="${im.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`).join("")}</xdr:wsDr>`;
    fichiers[`xl/drawings/_rels/drawing${k + 1}.xml.rels`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
    fichiers[`xl/worksheets/_rels/sheet${k + 1}.xml.rels`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${k + 1}.xml"/></Relationships>`;
  });
  if (medias.size || feuilles.some((f) => f.images?.length)) {
    fichiers["[Content_Types].xml"] = fichiers["[Content_Types].xml"]
      .replace('<Default Extension="xml" ContentType="application/xml"/>', '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>')
      .replace("</Types>", feuilles.map((f, k) => (f.images?.length ? `<Override PartName="/xl/drawings/drawing${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : "")).join("") + "</Types>");
  }
  fichiers["xl/styles.xml"] = S.xml(); // après les feuilles : tous les styles sont enregistrés
  return fichiers;
}

/** Télécharge le classeur. */
export function telechargerClasseur(feuilles, S, nomFichier) {
  const url = URL.createObjectURL(zipper(fichiersClasseur(feuilles, S)));
  const a = document.createElement("a");
  a.href = url; a.download = nomFichier;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
