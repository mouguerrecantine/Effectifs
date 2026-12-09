// Export « Canva » : la page menu (rendu d'export, blanc) convertie en PowerPoint (.pptx) A4 paysage.
// Canva importe les .pptx en gardant tout modifiable : chaque case colorée devient une forme, chaque texte
// une zone de texte (polices Fredoka / Inter, disponibles dans Canva), chaque logo une image, aux mêmes positions.
// Bibliothèque : PptxGenJS 4.0.1 (js/vendor/pptxgen.bundle.js, chargée à la demande).
import { h } from "../ui.js";

const LARGEUR = 11.69, HAUTEUR = 8.27; // A4 paysage en pouces

async function chargerPptx() {
  if (!window.PptxGenJS) await new Promise((ok, ko) => document.head.append(h("script", { src: "js/vendor/pptxgen.bundle.js", onload: ok, onerror: ko })));
  return window.PptxGenJS;
}

/** « rgb(12, 34, 56) » / « rgba(…, 0.5) » → { hex: "0C2238", alpha: 0.5 } (null si transparent). */
function couleur(css) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(css || "");
  if (!m) return null;
  let a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : Number(m[4]);
  if (a < 0.03) return null;
  const hex = [m[1], m[2], m[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("").toUpperCase();
  return { hex, alpha: a };
}
const premiereCouleur = (img) => couleur((/rgba?\([^)]*\)/.exec(img || "") || [""])[0]);
const police = (ff) => {
  const p = (ff || "").split(",")[0].replace(/["']/g, "").trim();
  return /fredoka/i.test(p) ? "Fredoka" : /inter|system-ui|sans-serif/i.test(p) ? "Inter" : p || "Inter";
};
const estGras = (w) => Number(w) >= 600 || w === "bold";
const unionRects = (rects) => {
  const l = [...rects].filter((r) => r.width > 0 && r.height > 0);
  if (!l.length) return null;
  const x1 = Math.min(...l.map((r) => r.left)), y1 = Math.min(...l.map((r) => r.top));
  const x2 = Math.max(...l.map((r) => r.right)), y2 = Math.max(...l.map((r) => r.bottom));
  return { left: x1, top: y1, width: x2 - x1, height: y2 - y1, lignes: new Set(l.map((r) => Math.round(r.top))).size };
};

/** Image d'une balise <img> → data URL PNG (garde la transparence). */
async function imageEnPng(img) {
  if (/^data:image\/(png|jpe?g)/.test(img.src)) return img.src;
  await img.decode().catch(() => {});
  const k = Math.min(1, 1200 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * k));
  c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * k));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}
/** Icône SVG en ligne → PNG (couleur « currentColor » remplacée par la couleur calculée). */
async function svgEnPng(svg, largeur, hauteur) {
  const clone = svg.cloneNode(true);
  const col = getComputedStyle(svg).color;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(Math.round(largeur * 4)));
  clone.setAttribute("height", String(Math.round(hauteur * 4)));
  const src = new XMLSerializer().serializeToString(clone).replace(/currentColor/g, col);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = Math.round(largeur * 4); c.height = Math.round(hauteur * 4);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}
const sansPrefixe = (url) => url.replace(/^data:/, "");

/**
 * Convertit la page `el` (déjà dans le document, à sa taille réelle) et télécharge `nomFichier` (.pptx).
 */
export async function exporterCanva(el, nomFichier) {
  const Pptx = await chargerPptx();
  const pptx = new Pptx();
  pptx.defineLayout({ name: "A4_PAYSAGE", width: LARGEUR, height: HAUTEUR });
  pptx.layout = "A4_PAYSAGE";
  pptx.title = nomFichier.replace(/\.pptx$/, "");
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };

  const base = el.getBoundingClientRect();
  const k = LARGEUR / base.width;                 // pouces par pixel
  const pt = (px) => Math.max(1, Math.round(px * k * 72 * 10) / 10);
  const pos = (r) => ({ x: (r.left - base.left) * k, y: (r.top - base.top) * k, w: r.width * k, h: r.height * k });
  const range = document.createRange();
  const taches = []; // éléments ajoutés dans l'ordre du document (images asynchrones)

  /** Fond, bordure et coins arrondis d'un élément → forme. */
  function boite(n, cs, r) {
    const fond = couleur(cs.backgroundColor) || (/gradient/.test(cs.backgroundImage) ? premiereCouleur(cs.backgroundImage) : null);
    const bw = ["Top", "Right", "Bottom", "Left"].map((c) => parseFloat(cs[`border${c}Width`]) || 0);
    const bordCol = couleur(cs.borderTopColor);
    const bordComplet = bw.every((w) => w > 0 && Math.abs(w - bw[0]) < 0.1) && bordCol && cs.borderTopStyle !== "none";
    if (fond || bordComplet) {
      const p = pos(r);
      let rayon = cs.borderTopLeftRadius.endsWith("%") ? Math.min(r.width, r.height) * parseFloat(cs.borderTopLeftRadius) / 100 : parseFloat(cs.borderTopLeftRadius) || 0;
      const rond = rayon >= Math.min(r.width, r.height) / 2 - 0.5 && Math.abs(r.width - r.height) < 1.5;
      rayon = Math.min(rayon, Math.min(r.width, r.height) / 2);
      const o = {
        ...p,
        fill: fond ? { color: fond.hex, transparency: Math.round((1 - fond.alpha) * 100) } : { type: "none" },
        line: bordComplet ? { color: bordCol.hex, width: Math.max(0.25, bw[0] * k * 72), dashType: cs.borderTopStyle === "dashed" ? "dash" : "solid" } : { type: "none" },
      };
      if (rond) taches.push(() => slide.addShape(pptx.ShapeType.ellipse, o));
      else if (rayon > 0.4) taches.push(() => slide.addShape(pptx.ShapeType.roundRect, { ...o, rectRadius: rayon * k }));
      else taches.push(() => slide.addShape(pptx.ShapeType.rect, o));
    } else if (bw[0] > 0 && bordCol && cs.borderTopStyle !== "none") {
      // Bordure du haut seule (séparateur du goûter)
      const p = pos(r);
      taches.push(() => slide.addShape(pptx.ShapeType.line, { x: p.x, y: p.y, w: p.w, h: 0, line: { color: bordCol.hex, width: Math.max(0.25, bw[0] * k * 72), dashType: cs.borderTopStyle === "dashed" ? "dash" : "solid" } }));
    }
    // Trait décoratif ::after (sous le titre)
    const ap = getComputedStyle(n, "::after");
    if (ap.content && ap.content !== "none" && ap.display === "block") {
      const f = couleur(ap.backgroundColor) || premiereCouleur(ap.backgroundImage);
      const w = parseFloat(ap.width), hh = parseFloat(ap.height);
      if (f && w > 0 && hh > 0) {
        const p = { x: (r.left + r.width / 2 - w / 2 - base.left) * k, y: (r.bottom - hh - base.top) * k, w: w * k, h: hh * k };
        taches.push(() => slide.addShape(pptx.ShapeType.roundRect, { ...p, fill: { color: f.hex }, line: { type: "none" }, rectRadius: (hh / 2) * k }));
      }
    }
  }

  const visible = (cs) => cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.02;
  const aUneBoite = (cs) => couleur(cs.backgroundColor) || /gradient/.test(cs.backgroundImage) || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none");
  /** Bloc de texte pur : du texte, aucune image, aucun sous-élément avec un fond (ils ont leur propre forme). */
  function blocTexte(n) {
    if (!n.textContent.trim()) return false;
    for (const d of n.querySelectorAll("*")) {
      if (/^(IMG|SVG|BUTTON|svg)$/.test(d.tagName)) return false;
      if (aUneBoite(getComputedStyle(d))) return false;
      const ap = getComputedStyle(d, "::after"); // trait décoratif (sous le titre) : l'élément doit être visité
      if (ap.content && ap.content !== "none" && ap.display === "block") return false;
    }
    return true;
  }

  /** Texte d'un bloc → une zone de texte (plusieurs « runs » si plusieurs styles). */
  function texte(n, cs) {
    const runs = [];
    const marcheur = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    let precedentParent = null;
    for (let t = marcheur.nextNode(); t; t = marcheur.nextNode()) {
      const p = t.parentElement, s = getComputedStyle(p);
      if (!visible(s)) continue;
      let txt = t.textContent.replace(/\s+/g, " ");
      if (s.textTransform === "uppercase") txt = txt.toUpperCase();
      if (!txt.trim() && !runs.length) continue;
      // éléments voisins dans un conteneur flex avec un espacement : on remet une espace
      if (runs.length && precedentParent && precedentParent !== p && !/\s$/.test(runs.at(-1).text) && !/^\s/.test(txt)) {
        const parent = p.parentElement, ps = parent && getComputedStyle(parent);
        if (ps && /flex/.test(ps.display) && parseFloat(ps.columnGap) > 0) runs.at(-1).text += " ";
      }
      runs.push({ text: txt, options: {
        fontFace: police(s.fontFamily), fontSize: pt(parseFloat(s.fontSize)), color: couleur(s.color)?.hex || "1E293B",
        bold: estGras(s.fontWeight), italic: s.fontStyle === "italic", superscript: p.tagName === "SUP" || undefined,
      } });
      precedentParent = p;
    }
    if (!runs.length) return;
    runs[0].text = runs[0].text.replace(/^\s+/, "");
    runs[runs.length - 1].text = runs.at(-1).text.replace(/\s+$/, "");
    range.selectNodeContents(n);
    const u = unionRects(range.getClientRects());
    if (!u) return;
    const fs = parseFloat(cs.fontSize);
    const align = /center/.test(cs.textAlign) || /center/.test(cs.justifyContent) || /center/.test(getComputedStyle(n.parentElement).justifyContent) ? "center" : cs.textAlign === "right" || cs.textAlign === "end" ? "right" : "left";
    // Marge pour que le texte ne passe pas à la ligne si la police est un peu plus large ailleurs
    const extra = u.lignes > 1 ? u.width * 0.06 : Math.max(u.width * 0.18, fs * 2);
    const x = align === "left" ? u.left : align === "right" ? u.left - extra : u.left - extra / 2;
    const p = pos({ left: x, top: u.top, width: u.width + extra, height: u.height });
    const lh = parseFloat(cs.lineHeight);
    taches.push(() => slide.addText(runs, {
      ...p, align, valign: "middle", margin: 0, fit: "none", wrap: u.lignes > 1,
      lineSpacing: u.lignes > 1 && lh ? pt(lh) : undefined,
    }));
  }

  async function visiter(n) {
    const cs = getComputedStyle(n);
    if (!visible(cs)) return;
    const r = n.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5) return;
    if (n.tagName === "IMG") {
      const data = await imageEnPng(n).catch(() => null);
      if (data) { const p = pos(r); taches.push(() => slide.addImage({ data: sansPrefixe(data), ...p })); }
      return;
    }
    if (n.tagName.toLowerCase() === "svg") {
      const data = await svgEnPng(n, r.width, r.height).catch(() => null);
      if (data) { const p = pos(r); taches.push(() => slide.addImage({ data: sansPrefixe(data), ...p })); }
      return;
    }
    if (n !== el) boite(n, cs, r);
    if (blocTexte(n)) { texte(n, cs); return; }
    for (const c of n.childNodes) {
      if (c.nodeType === 1) await visiter(c);
      else if (c.nodeType === 3 && c.textContent.trim()) {
        // texte isolé à côté d'autres éléments : sa propre zone de texte
        const span = document.createElement("span");
        c.replaceWith(span); span.append(c);
        texte(span, getComputedStyle(span));
      }
    }
  }

  await visiter(el);
  for (const t of taches) t();
  await pptx.writeFile({ fileName: nomFichier });
}
