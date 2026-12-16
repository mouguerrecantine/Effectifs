#!/usr/bin/env python3
"""Reprise des classeurs « RECAPITULATIF FOURNISSEURS » (Annexe 1 FranceAgriMer) → fichier JSON importable (Paramètres > Importer).

Usage : python3 outils/extraire_recap_fournisseurs.py RECAP_BOURG.xlsx RECAP_ELIZABERRY.xlsx donnees-recap-fournisseurs.json

Un classeur par école (reconnue d'après la raison sociale du destinataire, cellule D13), un onglet par fournisseur
(les onglets sans titre « Programme Lait et Fruits » sont ignorés) :
  D9 / D10 / D11  raison sociale, adresse, SIRET du fournisseur      D13 / D14 / D15  destinataire (l'école)
  ligne 19 = en-têtes, puis une ligne par livraison jusqu'à « Sous-totaux par forfait » :
  B dénomination, C qualité, D n° forfait, E date, F référence du bordereau, G quantité, H unité (KG ou L)
Corrections : date tapée en texte (« 07/121/2026 » → 07/12/2026), SIRET qui contient la fin de l'adresse (→ ajoutée à l'adresse).
Les fournisseurs portant le même nom d'onglet dans les deux classeurs ne font qu'un (identité commune).
"""
import datetime
import json
import re
import sys

import openpyxl


def texte(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r"\s+", " ", str(v)).strip()


def ident_fournisseur(nom):
    i = re.sub(r"[^a-z0-9]", "", nom.lower())[:20]
    return i or "fournisseur"


def date_iso(v, precedente, corrections, ou):
    if isinstance(v, datetime.datetime):
        return v.date().isoformat()
    if isinstance(v, datetime.date):
        return v.isoformat()
    s = texte(v)
    if not s:
        return ""
    m = re.match(r"^(\d{1,2})[/.-](\d{1,4})[/.-](\d{4})$", s)
    if m:
        j, mo, a = m.groups()
        essais = [mo] if len(mo) <= 2 else [mo[:2], mo[:1], mo[-2:]]
        for x in essais:
            try:
                d = datetime.date(int(a), int(x), int(j))
            except ValueError:
                continue
            if precedente is None or d.isoformat() >= precedente:
                corrections.append(f"{ou} : date « {s} » → {d:%d/%m/%Y}")
                return d.isoformat()
    corrections.append(f"{ou} : date illisible « {s} » laissée vide")
    return ""


def nombre(v, entier=False):
    if v in (None, ""):
        return None
    try:
        n = float(str(v).replace(",", "."))
    except ValueError:
        return None
    if n < 0:
        return None
    return int(round(n)) if entier else round(n, 3)


def lire(chemin, fournisseurs, tableaux, ecoles, corrections):
    wb = openpyxl.load_workbook(chemin, data_only=True)
    ecole = None
    for ws in wb.worksheets:
        if "Programme Lait" not in texte(ws["C2"].value):
            continue
        dest = texte(ws["D13"].value).upper()
        if dest:
            e = "b" if "BOURG" in dest else "e" if "ELIZ" in dest else None
            if e and ecole and e != ecole:
                sys.exit(f"{chemin} : destinataires de deux écoles différentes")
            ecole = e or ecole
            if e and e not in ecoles:
                ecoles[e] = {"raison": texte(ws["D13"].value), "adresse": texte(ws["D14"].value), "siret": texte(ws["D15"].value)}
    if not ecole:
        sys.exit(f"{chemin} : école introuvable (cellule D13 « ECOLE PUBLIQUE BOURG / ELIZABERRY »)")
    for ws in wb.worksheets:
        if "Programme Lait" not in texte(ws["C2"].value):
            continue
        nom = ws.title.strip()
        fid = ident_fournisseur(nom)
        raison, adresse, siret = texte(ws["D9"].value), texte(ws["D10"].value), texte(ws["D11"].value)
        if siret and not re.fullmatch(r"\d{14}", siret.replace(" ", "")):
            corrections.append(f"{nom} : SIRET « {siret} » = fin de l'adresse → ajouté à l'adresse (SIRET à compléter)")
            adresse, siret = f"{adresse} {siret}".strip(), ""
        f = fournisseurs.setdefault(fid, {"id": fid, "nom": nom, "raison": "", "adresse": "", "siret": ""})
        for k, v in (("raison", raison), ("adresse", adresse), ("siret", siret)):
            if v and not f[k]:
                f[k] = v
        lignes, precedente = [], None
        for r in range(20, ws.max_row + 1):
            if texte(ws.cell(r, 2).value).lower().startswith("sous-totaux"):
                break
            vals = [ws.cell(r, c).value for c in range(2, 9)]
            if all(texte(v) == "" for v in vals):
                continue
            ou = f"{'Bourg' if ecole == 'b' else 'Elizaberry'} / {nom} ligne {r}"
            d = date_iso(vals[3], precedente, corrections, ou)
            precedente = d or precedente
            u = texte(vals[6]).upper()
            lignes.append({"p": texte(vals[0]), "q": texte(vals[1]).upper(), "f": nombre(vals[2], True), "d": d,
                           "r": texte(vals[4]), "n": nombre(vals[5]), "u": u if u in ("KG", "L") else ""})
        tableaux.append({"ecole": ecole, "four": fid, "lignes": lignes})
    return ecole


def main(fichiers, dst):
    fournisseurs, tableaux, ecoles, corrections = {}, [], {}, []
    vues = [lire(f, fournisseurs, tableaux, ecoles, corrections) for f in fichiers]
    if len(set(vues)) != len(vues):
        sys.exit("Deux fichiers pour la même école")
    sortie = {"format": "effectifs-v1", "exporte": datetime.datetime.now().isoformat(timespec="seconds"),
              "recapConfig": {"fournisseurs": list(fournisseurs.values()), "ecoles": ecoles}, "recapLignes": tableaux}
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(sortie, fh, ensure_ascii=False, indent=1)
    for c in corrections:
        print("Correction :", c)
    for t in tableaux:
        tot = {}
        for l in t["lignes"]:
            tot[(l["f"], l["u"])] = round(tot.get((l["f"], l["u"]), 0) + (l["n"] or 0), 3)
        print(f"{'Bourg' if t['ecole'] == 'b' else 'Elizaberry':10} {t['four']:12} {len(t['lignes']):3} lignes ",
              " · ".join(f"forfait {f} : {n:g} {u}" for (f, u), n in sorted(tot.items(), key=lambda x: (x[0][0] or 0, x[0][1]))))
    print(f"→ {dst} ({len(fournisseurs)} fournisseurs, {sum(len(t['lignes']) for t in tableaux)} lignes)")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1:-1], sys.argv[-1])
