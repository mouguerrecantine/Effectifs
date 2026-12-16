#!/usr/bin/env python3
"""Reprise des achats de l'ancien classeur « Indicateurs achats bio/local EGAlim » (feuille « Suivi achats »).

Usage : python3 outils/extraire_achats.py Indicateurs_achats_biolocal_EGAlim2026.xlsx donnees-achats.json [PROGRAMME_SAISI_DES_ACHATS.xlsm]
(le 3e fichier, facultatif, ajoute sa liste de fournisseurs à celle du classeur Indicateurs)
Puis : site > Paramètres > Importer des données > choisir donnees-achats.json.

Chaque ligne (date, fournisseur, type, coût HT, catégorie) devient une ligne « historique » : sans désignation
ni labels, elle compte dans le bilan EGalim mais pas dans l'export Ma cantine. Les lignes d'une même date et
d'un même fournisseur sont regroupées en une facture (identifiant stable : réimporter le fichier ne crée pas de doublon).
"""
import datetime
import hashlib
import json
import sys

import openpyxl


def propre(nom):
    """Espaces normalisés ; un nom tapé tout en minuscules (« zuzen ») passe en majuscules comme les autres."""
    nom = " ".join(str(nom).split())
    return nom.upper() if nom == nom.lower() else nom


def fournisseurs(wb):
    return [str(r[0]).strip() for r in wb["Fournisseurs"].iter_rows(min_row=2, max_col=1, values_only=True) if r[0] and str(r[0]).strip()]


def main(src, dst, programme=None):
    wb = openpyxl.load_workbook(src, data_only=True)
    ws = wb["Suivi achats"]
    annee = ws["B9"].value.year if isinstance(ws["B9"].value, datetime.datetime) else datetime.date.today().year
    # Noms officiels des fournisseurs (onglet « Fournisseurs ») : « fraichadour » → « FRAICHADOUR »
    liste = fournisseurs(wb) + (fournisseurs(openpyxl.load_workbook(programme, data_only=True)) if programme else [])
    noms = {}
    for f in liste:
        noms.setdefault(f.upper(), propre(f))
    factures, ignorees, corrigees = {}, [], []
    for n, row in enumerate(ws.iter_rows(min_row=15, max_col=5, values_only=True), start=15):
        date, fournisseur, typ, ht, fam = row
        if date is None and fournisseur is None and ht is None:
            continue
        if isinstance(date, str):  # date tapée en texte, ex. « 0202-03-25 » → 25/03 de l'année du classeur
            try:
                j = datetime.datetime.strptime("2000-" + date.strip()[-5:], "%Y-%m-%d")
                date = datetime.datetime(annee, j.month, j.day)
                corrigees.append(n)
            except ValueError:
                pass
        if not isinstance(date, datetime.datetime) or not isinstance(ht, (int, float)):
            ignorees.append(n)
            continue
        if date.year != annee:  # année mal tapée (2025 au milieu des factures 2026) → année du classeur
            date = date.replace(year=annee)
            corrigees.append(n)
        d = date.strftime("%Y-%m-%d")
        f = str(fournisseur or "").strip()
        f = noms.get(f.upper(), propre(f))
        cle = (d, f.upper())
        fac = factures.setdefault(cle, {
            "id": f"{d}_h{hashlib.sha1(f.upper().encode()).hexdigest()[:10]}",
            "date": d, "fournisseur": f, "hist": True, "lignes": [],
        })
        fac["lignes"].append({"t": str(typ or "conventionnel").strip(), "f": str(fam or "Autres").strip(), "ht": round(float(ht), 2)})
    achats = sorted(factures.values(), key=lambda x: x["id"])
    nb = sum(len(x["lignes"]) for x in achats)
    with open(dst, "w", encoding="utf-8") as out:
        json.dump({"format": "effectifs-v1", "genere": datetime.datetime.now().isoformat(), "achats": achats,
                   "fournisseurs": sorted(set(noms.values()) | {x["fournisseur"] for x in achats}, key=str.upper)}, out, ensure_ascii=False)
    print(f"{nb} lignes en {len(achats)} factures → {dst}")
    print(f"total HT : {sum(l['ht'] for x in achats for l in x['lignes']):.2f} €")
    if corrigees:
        print("dates corrigées (texte ou année mal tapée, lignes) :", corrigees)
    if ignorees:
        print("lignes ignorées (pas de date ou de montant) :", ignorees)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    main(*sys.argv[1:])
