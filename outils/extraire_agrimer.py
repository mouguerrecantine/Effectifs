#!/usr/bin/env python3
"""Reprise du classeur France Agrimer (« CALCULATEUR EFFECTIFS ») → fichier JSON importable (Paramètres > Importer).

Usage : python3 outils/extraire_agrimer.py CALCULATEUR_EFFECTIFS.xlsm donnees-agrimer.json

Chaque feuille de mois a trois blocs à partir de la ligne 9 :
  Bourg      A = date, B/C/D = cycles 1/2/3
  Elizaberry H = date, I/J/K = cycles 1/2/3
  Port       O = date, P/Q/R = cycles 1/2/3
Les jours sont rangés d'après leur vraie date (ex. la feuille « NOVEMBRE 2026 » contenait des jours de décembre).
Seuls les jours avec au moins un chiffre sont repris. Un jour présent dans deux feuilles avec des chiffres
différents est signalé (la dernière feuille l'emporte).
"""
import datetime
import json
import sys

import openpyxl

IGNOREES = {"BASE", "MENU PRINCIPAL", "LISTES", "VACANCES"}
MOIS = ["JANVIER", "FÉVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOÛT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DÉCEMBRE"]
BLOCS = (("b", 1, (2, 3, 4)), ("e", 8, (9, 10, 11)), ("p", 15, (16, 17, 18)))


def nombre(v):
    try:
        return max(0, int(round(float(v or 0))))
    except (TypeError, ValueError):
        return 0


def main(src, dst):
    wb = openpyxl.load_workbook(src, data_only=True)
    jours, conflits, hors_mois = {}, [], []
    for ws in wb.worksheets:
        if ws.title.strip().upper() in IGNOREES:
            continue
        for r in range(9, ws.max_row + 1):
            d = ws.cell(r, 1).value
            if not isinstance(d, datetime.datetime):
                continue
            iso = d.strftime("%Y-%m-%d")
            v = {}
            for pre, col_date, cols in BLOCS:
                autre = ws.cell(r, col_date).value
                if isinstance(autre, datetime.datetime) and autre.date() != d.date():
                    print(f"⚠ {ws.title} ligne {r} : dates différentes entre les blocs ({iso} / {autre.date()})")
                for i, c in enumerate(cols, 1):
                    v[f"{pre}{i}"] = nombre(ws.cell(r, c).value)
            if not any(v.values()):
                continue
            if not ws.title.strip().upper().startswith(MOIS[d.month - 1]):
                hors_mois.append(f"{iso} (feuille « {ws.title} »)")
            if iso in jours and {k: jours[iso][k] for k in v} != v:
                conflits.append(iso)
            jours[iso] = {"date": iso, **v}
    agrimer = sorted(jours.values(), key=lambda x: x["date"])
    with open(dst, "w", encoding="utf-8") as out:
        json.dump({"format": "effectifs-v1", "genere": datetime.datetime.now().isoformat(), "agrimer": agrimer}, out, ensure_ascii=False)
    print(f"{len(agrimer)} jours → {dst}")
    par_mois = {}
    for j in agrimer:
        par_mois[j["date"][:7]] = par_mois.get(j["date"][:7], 0) + 1
    print("jours par mois :", par_mois)
    if hors_mois:
        print("jours rangés dans leur vrai mois (ils étaient dans une autre feuille) :", ", ".join(hors_mois))
    if conflits:
        print("⚠ jours présents deux fois avec des chiffres différents (dernière feuille gardée) :", conflits)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
