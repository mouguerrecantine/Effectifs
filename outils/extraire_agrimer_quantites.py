#!/usr/bin/env python3
"""Reprise du classeur des quantités France Agrimer (« CALCULATEUR JEF ») → fichier JSON importable (Paramètres > Importer).

Usage : python3 outils/extraire_agrimer_quantites.py CALCULATEUR_JEF.xlsx donnees-agrimer-quantites.json

Feuille unique, en-têtes ligne 2, une date de livraison par ligne, ligne « TOTAL » à la fin :
  Bourg      A = date, B Légumes frais, C Fruits frais, D Fruit frais découpé et emballé, (E vide),
             F Lait liquide nature, G Yaourt nature, H Fromages blancs / petits suisses, I Autres fromages
  Elizaberry J = date, K/L/M puis O/P/Q/R (mêmes produits)
  Port       (pas de date, pas de chiffres) : ignoré
Corrections : une date d'Elizaberry qui tombe un samedi/dimanche ou casse l'ordre des dates alors que la date du Bourg
de la même ligne est un jour d'école est remplacée par celle du Bourg (ex. 05/09 et 06/09 tapés au lieu de 05/10 et 06/10).
Lignes sans aucune quantité ignorées ; deux lignes de même date et même école sont additionnées (signalé).
"""
import datetime
import json
import sys

import openpyxl

PRODUITS = ("leg", "fru", "dec", "lait", "yao", "fbl", "fro")
BLOCS = (("b", 1, (2, 3, 4, 6, 7, 8, 9)), ("e", 10, (11, 12, 13, 15, 16, 17, 18)))


def quantite(v):
    try:
        return max(0.0, round(float(v or 0), 3))
    except (TypeError, ValueError):
        return 0.0


def jour(v):
    if isinstance(v, datetime.datetime):
        return v.date()
    if isinstance(v, datetime.date):
        return v
    return None


def main(src, dst):
    ws = openpyxl.load_workbook(src, data_only=True).worksheets[0]
    lignes, corrections, doublons = {}, [], []
    precedente = {"b": None, "e": None}
    for r in range(3, ws.max_row + 1):
        if str(ws.cell(r, 1).value or "").strip().upper().startswith("TOTAL"):
            break
        bourg = jour(ws.cell(r, 1).value)
        for ecole, col_date, cols in BLOCS:
            d = jour(ws.cell(r, col_date).value)
            if ecole == "e" and d and bourg and d != bourg and bourg.weekday() < 5:
                hors_ordre = precedente["e"] and d < precedente["e"]
                if d.weekday() >= 5 or hors_ordre:
                    corrections.append(f"ligne {r} : Elizaberry {d:%d/%m/%Y} → {bourg:%d/%m/%Y} (date du Bourg)")
                    d = bourg
            if not d:
                continue
            precedente[ecole] = d
            valeurs = {k: quantite(ws.cell(r, c).value) for k, c in zip(PRODUITS, cols)}
            if not any(valeurs.values()):
                continue
            cle = (ecole, d.isoformat())
            if cle in lignes:
                doublons.append(f"{'Bourg' if ecole == 'b' else 'Elizaberry'} {d:%d/%m/%Y} (ligne {r}) : additionnée")
                for k in PRODUITS:
                    lignes[cle][k] = round(lignes[cle][k] + valeurs[k], 3)
            else:
                lignes[cle] = {"ecole": ecole, "date": d.isoformat(), **valeurs}

    sortie = sorted(lignes.values(), key=lambda x: (x["date"], x["ecole"]))
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"format": "effectifs-v1", "exporte": datetime.datetime.now().isoformat(timespec="seconds"),
                   "agrimerQte": sortie}, f, ensure_ascii=False, indent=1)

    for c in corrections:
        print("Correction :", c)
    for c in doublons:
        print("Doublon :", c)
    for ecole, nom in (("b", "Bourg"), ("e", "Elizaberry")):
        sel = [x for x in sortie if x["ecole"] == ecole]
        tot = {k: round(sum(x[k] for x in sel), 3) for k in PRODUITS}
        print(f"{nom} : {len(sel)} lignes", " · ".join(f"{k} {v:g}" for k, v in tot.items()))
    print(f"→ {dst} ({len(sortie)} lignes)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
