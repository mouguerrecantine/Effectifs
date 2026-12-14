// Import d'un menu Excel (.xlsx / .xlsm, modèle « Menus du mois ») dans le créateur de menus.
// Lecteur maison (zip + XML) : pas de SheetJS en lecture (règle du projet), et il faut voir les couleurs
// de fond (végétarien = vert, Aide UE = bleu) et les images ancrées sur les cases (labels).
//
// Modèle attendu : une ligne d'en-tête par semaine (« Lundi 30 | Mardi 1 | … ») puis 6 lignes de plats
// (entrée, plat, accompagnement ×2, dessert, goûter). « * » en fin de plat = Aide UE. Un encart « VACANCES »
// = les semaines absentes du fichier sont des vacances.

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi"];
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const sansAccent = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Empreintes SHA-256 des logos de labels du modèle Excel actuel (secours si la légende n'est pas trouvée). */
const EMPREINTES = {
  cfcf04da51fd1d95db6d5ec42ad8114dc5ed7f67557448031a11c5d392eb33f8: "maison",
  e7c1fa9b56bba20957314347af10e62389b7aa5fcd57f35142a040a5712f7979: "bio",
  "01b6d087398e937db0c5c10e4eeb37f29a18023b5106c8b913724dd62db92c64": "biolocal",
  d63debff9c613dfafd72134f69a4e4e4096e4004487a16173aa10dc2c1b7edcb: "poisson",
  a06ae2efc8fef72e150a8be748805ef916842f41dbd8f716a791eda94736c11b: "herriko",
};
/** Textes de la légende du bas → label (l'image posée à côté apprend son empreinte). */
function labelDeLegende(texte) {
  const t = sansAccent(texte).replace(/\s+/g, " ").trim();
  if (/fait maison/.test(t)) return "maison";
  if (/bio ?(&|et) ?local/.test(t)) return "biolocal";
  if (/poisson/.test(t)) return "poisson";
  if (/herriko/.test(t)) return "herriko";
  if (/^bio$/.test(t)) return "bio";
  return null;
}

export class ErreurImport extends Error {}

// ---------- Zip ----------
async function lireZip(buffer) {
  const v = new DataView(buffer), u8 = new Uint8Array(buffer);
  let fin = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new ErreurImport("Ce fichier n'est pas un classeur Excel récent (.xlsx). Dans Excel : Fichier › Enregistrer sous › « Classeur Excel (.xlsx) ».");
  const nb = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const fichiers = new Map();
  const dec = new TextDecoder();
  for (let k = 0; k < nb; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const methode = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true);
    const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nom = dec.decode(u8.subarray(p + 46, p + 46 + ln));
    fichiers.set(nom, async () => {
      const debut = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const brut = u8.subarray(debut, debut + taille);
      if (methode === 0) return brut;
      if (methode !== 8) throw new ErreurImport("Compression du fichier non prise en charge.");
      const flux = new Blob([brut]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(flux).arrayBuffer());
    });
    p += 46 + ln + le + lc;
  }
  return fichiers;
}

const xml = (octets) => new DOMParser().parseFromString(new TextDecoder().decode(octets), "application/xml");
const tous = (n, tag) => [...n.getElementsByTagNameNS("*", tag)];
const un = (n, tag) => n.getElementsByTagNameNS("*", tag)[0] || null;
/** Chemin relatif d'une relation (« ../media/image1.png » depuis « xl/drawings/ »). */
function resoudre(dossier, cible) {
  if (cible.startsWith("/")) return cible.slice(1);
  const parts = dossier.split("/").filter(Boolean);
  for (const s of cible.split("/")) { if (s === "..") parts.pop(); else if (s !== ".") parts.push(s); }
  return parts.join("/");
}
async function relations(zip, chemin) {
  const i = chemin.lastIndexOf("/");
  const dossier = chemin.slice(0, i), rels = `${dossier}/_rels/${chemin.slice(i + 1)}.rels`;
  const out = new Map();
  if (!zip.has(rels)) return out;
  for (const r of tous(xml(await zip.get(rels)()), "Relationship")) out.set(r.getAttribute("Id"), { type: r.getAttribute("Type") || "", cible: resoudre(dossier, r.getAttribute("Target") || "") });
  return out;
}

// ---------- Couleurs ----------
const hex = (s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
function teinte([r, g, b], t) {
  if (!t) return [r, g, b];
  return [r, g, b].map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
}
/** Couleur de fond → « vert », « bleu » ou null. */
function famille(rgb) {
  if (!rgb) return null;
  const [r, g, b] = rgb;
  if (g > r + 25 && g > b + 20) return "vert";
  if (b > r + 40 && b > g + 10) return "bleu";
  return null;
}

// ---------- Lecture ----------
/**
 * Analyse le fichier. Renvoie { semaines: [{ jours: [{ j, num, veg, lignes: [{ t, ue, l }] }] }], vacances, mois, labels }.
 * j = 0 (lundi) … 4 (vendredi), num = numéro du jour écrit dans l'en-tête, mois = index du mois lu dans le titre (ou null).
 */
export async function lireMenuExcel(fichier) {
  if (typeof DecompressionStream === "undefined") throw new ErreurImport("Ce navigateur est trop ancien pour lire un fichier Excel : mettez-le à jour.");
  const zip = await lireZip(await fichier.arrayBuffer());
  const lire = async (n) => (zip.has(n) ? xml(await zip.get(n)()) : null);

  // Première feuille du classeur
  const wb = await lire("xl/workbook.xml");
  if (!wb) throw new ErreurImport("Classeur Excel illisible.");
  const relsWb = await relations(zip, "xl/workbook.xml");
  const feuille = un(wb, "sheet");
  const chemin = relsWb.get(feuille?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || feuille?.getAttribute("r:id"))?.cible || "xl/worksheets/sheet1.xml";

  // Textes partagés
  const sst = (await lire("xl/sharedStrings.xml"));
  const textes = sst ? tous(sst, "si").map((si) => tous(si, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("")) : [];

  // Couleurs du thème (ordre Excel : lt1, dk1, lt2, dk2, accent1…6)
  const theme = await lire("xl/theme/theme1.xml");
  let themes = [];
  if (theme) {
    const sch = un(theme, "clrScheme");
    const c = (tag) => { const n = sch && un(sch, tag); const s = n && (un(n, "srgbClr")?.getAttribute("val") || un(n, "sysClr")?.getAttribute("lastClr")); return s ? hex(s) : [255, 255, 255]; };
    themes = [c("lt1"), c("dk1"), c("lt2"), c("dk2"), ...[1, 2, 3, 4, 5, 6].map((i) => c(`accent${i}`))];
  }
  // Styles : fond de chaque style de cellule
  const styles = await lire("xl/styles.xml");
  const fonds = [];
  if (styles) {
    const fills = tous(un(styles, "fills") || styles, "fill").map((f) => {
      const pf = un(f, "patternFill");
      if (!pf || (pf.getAttribute("patternType") || "none") === "none") return null;
      const fg = un(pf, "fgColor");
      if (!fg) return null;
      const tint = Number(fg.getAttribute("tint") || 0);
      if (fg.getAttribute("rgb")) return teinte(hex(fg.getAttribute("rgb").slice(-6)), tint);
      if (fg.getAttribute("theme") !== null) return themes[Number(fg.getAttribute("theme"))] ? teinte(themes[Number(fg.getAttribute("theme"))], tint) : null;
      return null;
    });
    const xfs = un(styles, "cellXfs");
    if (xfs) for (const xf of tous(xfs, "xf")) fonds.push(famille(fills[Number(xf.getAttribute("fillId") || 0)]));
  }

  // Cellules : clé "ligne,colonne" (base 0)
  const ws = await lire(chemin);
  if (!ws) throw new ErreurImport("Feuille du menu introuvable dans le fichier.");
  const cell = new Map();
  const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  for (const c of tous(ws, "c")) {
    const ref = c.getAttribute("r"); if (!ref) continue;
    const r = Number(ref.replace(/\D+/g, "")) - 1, k = colIndex(ref), t = c.getAttribute("t");
    let val = "";
    if (t === "s") val = textes[Number(un(c, "v")?.textContent)] ?? "";
    else if (t === "inlineStr") val = tous(c, "t").map((x) => x.textContent).join("");
    else val = un(c, "v")?.textContent ?? "";
    cell.set(`${r},${k}`, { val: String(val), fond: fonds[Number(c.getAttribute("s") || 0)] || null });
  }
  const txt = (r, k) => (cell.get(`${r},${k}`)?.val || "").replace(/\s+/g, " ").trim();
  const fond = (r, k) => cell.get(`${r},${k}`)?.fond || null;

  // Images ancrées sur les cases
  const images = []; // { r, k, empreinte }
  const relsWs = await relations(zip, chemin);
  for (const rel of relsWs.values()) {
    if (!rel.type.endsWith("/drawing") || !zip.has(rel.cible)) continue;
    const dessin = xml(await zip.get(rel.cible)());
    const relsD = await relations(zip, rel.cible);
    const cache = new Map();
    for (const ancre of [...tous(dessin, "twoCellAnchor"), ...tous(dessin, "oneCellAnchor")]) {
      const de = un(ancre, "from"), blip = un(ancre, "blip");
      if (!de || !blip) continue;
      const id = blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") || blip.getAttribute("r:embed");
      const media = relsD.get(id)?.cible;
      if (!media || !zip.has(media)) continue;
      if (!cache.has(media)) {
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await zip.get(media)()));
        cache.set(media, [...h].map((x) => x.toString(16).padStart(2, "0")).join(""));
      }
      images.push({ r: Number(un(de, "row")?.textContent), k: Number(un(de, "col")?.textContent), empreinte: cache.get(media) });
    }
  }

  // Semaines : lignes d'en-tête « Lundi 30 | Mardi 1 | … »
  const lignesMax = Math.max(0, ...[...cell.keys()].map((x) => Number(x.split(",")[0]))) + 1;
  const colsMax = Math.max(0, ...[...cell.keys()].map((x) => Number(x.split(",")[1]))) + 1;
  const entetes = [];
  for (let r = 0; r < lignesMax; r++) {
    const jours = [];
    for (let k = 0; k < colsMax; k++) {
      const m = /^(lundi|mardi|mercredi|jeudi|vendredi)\s*(\d{1,2})\b/.exec(sansAccent(txt(r, k)));
      if (m) jours.push({ j: JOURS.indexOf(m[1]), num: Number(m[2]), k });
    }
    if (jours.length >= 2) entetes.push({ r, jours });
  }
  if (!entetes.length) throw new ErreurImport("Aucune semaine trouvée : le fichier doit avoir des en-têtes « Lundi 30 », « Mardi 1 »… au-dessus des plats.");

  const casesPlats = new Map(); // "r,k" → ligne (pour poser les labels)
  const semaines = entetes.map((e, n) => {
    const fin = Math.min(e.r + 6, (entetes[n + 1]?.r ?? Infinity) - 1);
    return {
      r: e.r,
      jours: e.jours.map(({ j, num, k }) => {
        const lignes = [];
        let veg = /vegetarien/.test(sansAccent(txt(e.r, k))); // « Mardi 1 déc. (végétarien) » (export Excel de l'app)
        for (let i = 0; i < 6; i++) {
          const r = e.r + 1 + i;
          let t = r <= fin ? txt(r, k) : "";
          let ue = false;
          if (/\*\s*$/.test(t)) { ue = true; t = t.replace(/\s*\*+\s*$/, ""); }
          if (r <= fin && fond(r, k) === "bleu" && i >= 4 && t) ue = true; // fond bleu sur le dessert / goûter = Aide UE
          if (r <= fin && i < 4 && fond(r, k) === "vert") veg = true;
          const x = { t: t.slice(0, 120), l: [], ue };
          lignes.push(x);
          if (r <= fin) casesPlats.set(`${r},${k}`, x);
        }
        return { j, num, veg, lignes };
      }),
    };
  });

  // Labels : empreintes apprises dans la légende (cases hors menus), puis celles du modèle
  const appris = { ...EMPREINTES };
  for (const im of images) {
    if (casesPlats.has(`${im.r},${im.k}`)) continue;
    const lb = labelDeLegende(txt(im.r, im.k));
    if (lb) appris[im.empreinte] = lb;
  }
  let nbLabels = 0;
  for (const im of images) {
    const x = casesPlats.get(`${im.r},${im.k}`), lb = appris[im.empreinte];
    if (x && lb && x.t && !x.l.includes(lb)) { x.l.push(lb); nbLabels++; }
  }

  // Encart vacances, mois du titre
  let vacances = false, mois = null;
  const encarts = new Set(); // lignes des encarts « VACANCES » (pour placer les semaines dans l'ordre du fichier)
  for (const [cle, c] of cell) {
    const t = sansAccent(c.val);
    if (/\bvacances\b/.test(t) && !casesPlats.has(cle)) { vacances = true; encarts.add(Number(cle.split(",")[0])); }
    if (mois === null && /\bmenus?\b/.test(t)) { const i = MOIS.findIndex((m) => new RegExp(`\\b${m}\\b`).test(t)); if (i >= 0) mois = i; }
  }
  return { semaines, vacances, encarts: [...encarts].sort((a, b) => a - b), mois, labels: nbLabels };
}

/**
 * Rattache les semaines du fichier aux lundis du mois. D'abord d'après les numéros de jour des en-têtes ;
 * si les dates ne correspondent pas toutes (modèle recopié d'un autre mois…), dans l'ordre du fichier :
 * 1re semaine du fichier = 1re semaine du mois, etc. Un encart « VACANCES » placé entre deux semaines
 * occupe une semaine ; s'il est après la dernière, les semaines restantes du mois sont des vacances.
 * Renvoie { placees: [{ lundi, jours }], vacances: [lundis], parOrdre }.
 */
export function placerSemaines(analyse, lundis) {
  const plus = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return d; };
  const parDate = [];
  for (const s of analyse.semaines) {
    const lundi = lundis.find((l) => s.jours.every((j) => plus(l, j.j).getDate() === j.num));
    if (lundi && !parDate.some((o) => o.lundi === lundi)) parDate.push({ lundi, jours: s.jours });
  }
  if (parDate.length === analyse.semaines.length) {
    return { placees: parDate, vacances: analyse.vacances ? lundis.filter((l) => !parDate.some((p) => p.lundi === l)) : [], parOrdre: false };
  }
  // Dans l'ordre du fichier
  const suite = [...analyse.semaines.map((s) => ({ r: s.r, s })), ...(analyse.encarts || []).map((r) => ({ r, vac: true }))].sort((a, b) => a.r - b.r);
  const placees = [], vacances = [];
  let i = 0;
  for (const el of suite) {
    if (i >= lundis.length) break;
    if (el.vac) { if (placees.length) vacances.push(lundis[i++]); } // encart avant toute semaine : ignoré
    else placees.push({ lundi: lundis[i++], jours: el.s.jours });
  }
  if (suite.length && suite.at(-1).vac) while (i < lundis.length) vacances.push(lundis[i++]);
  return { placees, vacances, parOrdre: true };
}
