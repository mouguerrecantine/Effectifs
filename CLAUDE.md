# Effectifs — plan de référence du projet (pour Claude)

Site web qui remplace le classeur Excel `Global_effectif.xlsm` de suivi des effectifs
(cantine scolaire + accueil de loisirs/CLSH). Hébergé sur GitHub Pages, données et connexion via Firebase.
Langue de l'interface et du code métier : **français**.
Nom affiché du site : **« Outils cuisine »** (menus, titre d'onglet, connexion). Le dépôt, l'adresse
(`/Effectifs/`), le projet Firebase, le format de sauvegarde `effectifs-v1` et les noms de fichiers exportés gardent « effectifs ».

## 1. Décisions validées avec l'utilisateur

| Sujet | Décision |
|---|---|
| Hébergement | GitHub Pages, dépôt **public** `mouguerrecantine/Effectifs`, branche `main`, racine `/` |
| Données / connexion | Firebase (Spark gratuit) : Firestore + Authentication e-mail/mot de passe |
| Achats EGalim | Outils **réservés au compte acheteur** (`UID_ACHETEUR` = `U6kvmRU7vlNwCJV3xCN8eq5rRDu2` dans `js/metier.js`, `isAcheteur()` des règles) : menu « Achats », onglet du bilan, fournisseurs, écriture/suppression des achats. L'autre compte peut **lire** `achats` (carte « Achats EGalim » du tableau de bord + onglet « Achats EGalim » du bilan avec loupes, feuille Excel, page 6 du PDF ; jamais de bouton de saisie) ; `store.js` (`estAcheteur`) n'écrit jamais d'achats/fournisseurs depuis l'autre compte (import, restauration). Identifié par UID (jamais l'e-mail dans le dépôt public) |
| Récapitulatif fournisseurs | Bloc du menu **réservé au compte acheteur** (comme France Agrimer) : Bourg, Elizaberry |
| France Agrimer | Outil **à part, réservé au compte acheteur** (bloc « France Agrimer » du menu : Tableaux de saisie, Quantités, Bilan). Ses chiffres ne sont **jamais** repris dans le tableau de bord ni le bilan annuel |
| Utilisateurs | **Deux comptes autorisés** (UID `U6kvmRU7vlNwCJV3xCN8eq5rRDu2` et `MoEwhR3kINX6N1ZTkMFUGWtNVXb2`, liste dans `isOwner()` de `firestore.rules`), créés à la main dans la console Firebase. Pas d'inscription depuis le site |
| Bilans | Par **année civile** (2025, 2026, 2027…) — plus d'années scolaires « 2025-2026 » |
| Colonne « Adultes » (repas écoles) | **Retirée** de l'interface (jamais utilisée). Champ `repasAdultes` encore écrit à 0 par `store.js` car exigé par les règles publiées. Les seuls « adultes » restants : pique-nique adultes (vacances) |
| Formules | Celles de l'Excel sont bonnes → reprises telles quelles, tout est **calculé automatiquement** (plus aucune valeur tapée à la main dans les bilans) |
| « Jour travaillé » | **Automatique** : un jour avec au moins une valeur > 0 = 1 jour travaillé. Rien à cocher |
| Écoles / groupes | **Fixes** (pas d'écran de paramétrage) — définis dans `js/metier.js` |
| Erreurs de l'Excel | Corrigées automatiquement par `outils/extraire_excel.py` |
| Bilan | Tableau de bord + comparaison N-1 + export Excel + impression PDF |
| Usage | **Ordinateur** (responsive correct mais non prioritaire) |
| Design | Sobre, moderne, jolies animations, **thème sombre permanent** |

## 2. Stack technique

- **Aucune étape de build** : HTML + CSS + JavaScript (modules ES natifs). GitHub Pages sert les fichiers tels quels.
- Firebase JS SDK **v10.14.1** modulaire, importé depuis `https://www.gstatic.com/firebasejs/10.14.1/…`.
- Chart.js 4.4.1, SheetJS 0.18.5, html2canvas 1.4.1 et PptxGenJS 4.0.1 **copiés dans `js/vendor/`** (pas de CDN tiers ; SheetJS sert uniquement à *écrire* l'export, jamais à lire des fichiers).
- Police Inter (Google Fonts).

## 3. Arborescence

```
index.html               page unique (CSP stricte), charge js/app.js
manifest.webmanifest     nom « Outils cuisine » + icônes pour installer/raccourci (Chrome, Edge)
sw.js                    service worker « réseau d'abord » (toujours la dernière version, copie hors ligne)
version.json             numéro de version — ⚠️ À CHANGER À CHAQUE MISE EN LIGNE (déclenche la mise à jour auto)
assets/icons/            icônes PNG 192/512 (bords arrondis, fond transparent) + apple-touch, générées depuis assets/favicon.svg
css/style.css            design system (variables clair/sombre, animations, impression)
js/app.js                démarrage, auth, mise en page, routeur (#/page), sélecteur d'année
js/firebase-config.js    ⚠️ config Firebase à remplir (valeurs publiques, non secrètes)
js/firebase.js           initializeApp / getAuth / getFirestore
js/auth.js               login, logout, reset mot de passe, messages d'erreur FR
js/store.js              accès Firestore + cache par année, import/export JSON
js/metier.js             écoles, groupes, périodes, règles goûters (constantes fixes)
js/calcul.js             calculs des bilans (fonctions pures, testables sans Firebase)
js/dates.js              dates locales AAAA-MM-JJ, jours fériés français
js/grille.js             grille de saisie type tableur (autosave, totaux live, clavier)
js/ui.js                 h() (création DOM sûre), icônes SVG, toasts, countUp, confirm
js/maj.js                enregistre sw.js + vérifie version.json (5 min, focus) → recharge si nouvelle version
js/sauvegarde.js         sauvegardes serveur (auto 30 j, historique 1 an, restauration) + copie locale JSON (option)
js/tableaux.js           tableaux du bilan (partagés : écran, export Excel, rapport PDF)
js/rapport.js            rapport PDF A4 paysage (5 pages) : construit une div .rapport puis window.print()
css/rapport.css          mise en page du rapport (@page A4 landscape, couleurs papier)
js/menus/modele.js       créateur de menus : semaines du mois, journées, labels, logos, bibliothèque de plats (pur)
js/menus/rendu.js        page menu A4 paysage (même rendu édition / PDF / PNG) + ajustement auto de la taille du texte
js/menus/import-excel.js import d'un menu Excel (.xlsx/.xlsm) : lecteur zip + XML maison (couleurs de fond, images ancrées)
js/menus/export-excel.js export Excel du menu en couleurs : feuille « Menu » (grille, réimportable) + « Détail » (une ligne par plat) ;
                         générateur .xlsx maison (XML OpenXML + zip non compressé, CRC32) car SheetJS CE n'écrit pas les styles
js/menus/canva.js        export « Canva » : page menu → PowerPoint .pptx A4 paysage (formes, zones de texte, images)
js/vendor/pptxgen.bundle.js  PptxGenJS 4.0.1 (MIT, chargé à la demande par canva.js)
js/menus/gemini.js       client Google Gemini partagé (demanderGemini : AI Studio / Vertex, repli de modèle, attentes 429/503)
js/menus/epack.js        Epack : classement des plats par l'IA (Google Gemini, depuis le navigateur) + fichier Excel au format matrice Epack
js/menus/diet.js         Contrôle diet : étiquetage des plats par l'IA (Gemini) + règles appliquées par un algorithme pur (evaluer)
js/views/menus.js        page « Menus » : édition, popups « + », appui long = échanger 2 lignes, images, logos, exports
css/menus.css            styles du menu (couleurs explicites, pas de color-mix : html2canvas) + outils d'édition
assets/menus/            logos des labels (fait maison, bio, bio & local, poisson frais, Herriko) + mairie, Ecocert, TBE
js/vendor/html2canvas.min.js  export PNG du menu (html2canvas 1.4.1, chargé à la demande)
js/achats/egalim.js      achats EGalim (pur) : labels, catégories Ma cantine, type/famille EGalim, indicateurs du Bilan, lignes Ma cantine
js/achats/articles.js    articles déjà achetés (pur) : liste, ajout après une facture, suggestions de la désignation, retrait
js/achats/bilan-achats.js  calcul + onglet « Achats EGalim » du bilan (loupes mois par mois) + feuille Excel
js/views/achats-*.js     Saisie facture, Achats saisis (liste/filtres/suppression), commun (fournisseurs, pastilles)
js/views/ma-cantine.js   export de date à date au format MA CANTINE (Excel, « Enregistrer sous »)
css/achats.css           styles des pages achats + onglet du bilan
outils/extraire_achats.py  reprise de l'historique « Suivi achats » du classeur Indicateurs → JSON importable
js/agrimer/calcul.js     France Agrimer (pur) : écoles, cycles, 4 moyennes du classeur, statsMois, bilanAgrimer, jourGrise
js/agrimer/export.js     classeur Excel France Agrimer (Synthèse, Par école, une feuille par mois au format d'origine)
js/xlsx.js               générateur .xlsx mis en forme générique (styles, police, souligné, bordure par côté, formats de nombre, plusieurs feuilles, figer,
                         pied de page facultatif, images PNG ancrées)
js/views/agrimer-saisie.js, agrimer-bilan.js   pages « Tableaux de saisie » et « Bilan » de France Agrimer
js/agrimer/quantites.js  quantités livrées France Agrimer (pur) : produits, groupes, totaux, années scolaires
js/views/agrimer-quantites.js  page « Quantités » (une ligne par date choisie, Bourg / Elizaberry)
js/agrimer/export-quantites.js  classeur Excel des quantités (Synthèse, Bourg, Elizaberry)
css/agrimer.css          styles France Agrimer (sous-onglets des écoles, bilan, fenêtre d'export)
outils/extraire_agrimer.py reprise du classeur « CALCULATEUR EFFECTIFS » (France Agrimer) → JSON importable
outils/extraire_agrimer_quantites.py reprise du classeur « CALCULATEUR JEF » (quantités France Agrimer) → JSON importable
js/recap/modele.js       récapitulatif fournisseurs (pur) : écoles, qualités, lignes, sous-totaux par forfait, ids fournisseurs
js/recap/export.js       classeur Excel au format « Annexe 1 – Modèle de récapitulatif fournisseur » (un onglet par fournisseur, logo)
js/views/recap-fournisseurs.js  pages « Récapitulatif fournisseurs » Bourg / Elizaberry (renderBourg, renderElizaberry)
css/recap.css            styles du récapitulatif fournisseurs
assets/agrimer/franceagrimer.png  logo FranceAgriMer du modèle (inséré dans l'export Excel)
outils/extraire_recap_fournisseurs.py reprise des classeurs « RECAPITULATIF FOURNISSEURS » (Bourg, Elizaberry) → JSON importable
js/views/*.js            une page = un module exportant render(page, ctx)
firestore.rules          règles de sécurité à coller dans la console (UID à remplacer)
outils/extraire_excel.py conversion du .xlsm → donnees-initiales.json (importable)
```

Contrat d'une vue : `render(page, { year, data, store, auth, acheteur, setSubtitle, reload })` (`acheteur` = compte acheteur connecté) → retourne `null`
ou `{ flush, pending, destroy }` (flush = enregistrer la saisie en attente avant de quitter la page).

## 4. Modèle de données Firestore

Un document **par jour**, identifiant = date `AAAA-MM-JJ` (pas de doublon possible). Jour vide ⇒ document supprimé.

| Collection | Champs (entiers ≥ 0) |
|---|---|
| `scolaire/{date}` | `repasPort, repasEliz, repasBourg, repasAdultes, gouterPort, gouterEliz, gouterBourg, gouterSteMarie` |
| `mercredis/{date}` | `poussins, jaguars, cobra, animateurs, personnel` |
| `vacances/{date}` | `periode` (`hiver/printemps/juillet/aout/toussaint`) + `poussins, jaguars, cobra, passerelle, piqueEnfants, piqueAdultes, animateurs, personnel` |
| `periodes/{annee}-{periode}` | `annee, periode, debut, fin` (dates d'ouverture d'une période de vacances) |
| `sauvegardes/{id}` + `sauvegardesContenu/{id}` | fiche (`date, type, nb, taille`) + `contenu` (Bytes gzip) — voir § 8 |
| `menus/{AAAA-MM}` | `mois, titre, semaines[{lundi, type: menu|vacances}], jours{date: {veg, anniv, ferme?, lignes[6 × {t, l[labels], ue, temp?, doute?, diet?[tags], dietT?}]}}, vacances{lundi: {titre, decor[{id, x, y, w %}]}}` |
| `menusVacances/{AAAA-MM}` | menus des vacances : même format que `menus` |
| `imagesMenus/{id}` + `imagesMenusData/{id}` | images importées (décors, logos) : fiche (`nom, type, largeur, hauteur, taille`) + `data` (Bytes WebP ≤ 1000 px, < 1 Mo) |
| `epackHistorique/{AAAA-MM_AAAAMMJJ-HHMMSS}` | fichiers Epack téléchargés : `mois, date, nb, lignes[{d, m: S|G, p, t}], type?: "vacances"` (≤ 400, création/suppression seulement) |
| `achats/{AAAA-MM-JJ_xxxx}` | une facture (fournisseur + date) : `date, fournisseur, lignes[{c: catégorie, d: désignation, ht: € HT (négatif = avoir), l[labels]}], hist?` (historique repris : lignes `{t: type, f: famille, ht}`), `exporte?` (date du dernier export Ma cantine) — acheteur seulement |
| `agrimer/{AAAA-MM-JJ}` | France Agrimer, un document par jour (3 écoles) : `date, b1, b2, b3` (Bourg cycles 1-3), `e1, e2, e3` (Elizaberry), `p1, p2, p3` (Port) ; jour tout à 0 = supprimé — acheteur seulement |
| `agrimerQte/{b\|e}_{AAAA-MM-JJ}` | France Agrimer, quantités livrées, une ligne par école (b = Bourg, e = Elizaberry) et par date : `ecole, date, leg, fru, dec` (légumes frais, fruits frais, fruit découpé emballé), `lait, yao, fbl, fro` (lait liquide nature, yaourt nature, fromages blancs / petits suisses, autres fromages) — nombres **décimaux** 0–100 000 ; ligne toute à 0 = supprimée — acheteur seulement |
| `recapConfig/params` | Récapitulatif fournisseurs : `fournisseurs[{id, nom (onglet), raison, adresse, siret}]` (≤ 60, identité **commune aux deux écoles**) + `ecoles{b, e: {raison, adresse, siret}}` (destinataires) — acheteur seulement |
| `recapLignes/{b\|e}_{idFournisseur}` | un tableau par école et par fournisseur : `ecole, four, lignes[{p: dénomination, q: qualité, f: n° forfait, d: date AAAA-MM-JJ ou "", r: bordereau, n: quantité, u: KG\|L}]` (≤ 1000, ordre de saisie) — acheteur seulement |
| `achatsConfig/params` | `fournisseurs[]` (≤ 500), `cantineId` (39838 par défaut) |
| `achatsArticles/params` | articles déjà achetés (suggestions de la désignation) : `articles[{d, c, l[labels], p: dernier prix HT, n: nb d'achats, der: date}]` (≤ 3000, une entrée par désignation sans accents/majuscules) — acheteur seulement ; pas dans les sauvegardes (reconstruite depuis les factures si absente) |
| `config/menus` | logos de la mise en page : `gauche, droite, pied` (ids `asset:…` ou `img:<id>`) + `masques` (plats retirés de la bibliothèque) |

Tous les documents ont `date` (string) et `maj` (serverTimestamp). Chargement par année :
`where("date", ">=", "AAAA-01-01")` + `<= "AAAA-12-31"` (index simple, pas d'index composite).
Volume ≈ 450 docs/an → largement dans le quota gratuit.

## 5. Règles de calcul (reprises de l'Excel)

- Repas écoles / jour = Port + Eliz. + Bourg
- Goûters écoles / jour = Port + Eliz. + Bourg + Ste Marie
- Repas mercredi = Poussins + Jaguars + Cobra + Animateurs + Personnel
- **Goûters mercredi = Poussins + Jaguars + Cobra + Animateurs** (formule Excel `SUM(C:F)`)
- Repas vacances = somme des 8 colonnes (pique-niques inclus)
- **Goûters vacances = Poussins + Jaguars + Cobra + Passerelle**
- Jours travaillés = nombre de jours saisis (par activité)
- Total période scolaire = repas écoles + repas mercredis ; moyenne = total / (jours écoles + mercredis) *(formule du bilan 2026-2027)*
- Moyenne goûters / jour = goûters écoles / jours écoles
- Total général = écoles + mercredis + vacances (repas et goûters)
- **Comparaison avec N-1 toujours « à date »** (`comparaison()` dans `calcul.js`) : l'année précédente est coupée au
  **dernier jour saisi** de l'année affichée (ex. saisi jusqu'au 4 déc. 2026 → 2025 du 1/1 au 4 déc.), libellé
  « 2025 au 4 déc. » (`libelleN1`). Vaut pour les chiffres ET la courbe N-1 (nulle après le mois d'arrêt), partout :
  tableau de bord (indicateurs + carte « Comparaison avec N-1 — à date »), bilan annuel (évolutions dans les bandeaux), PDF, Excel.

## 6. Interface

Barre latérale (Vue d'ensemble : Tableau de bord, Bilan annuel | Saisie : Repas & goûters, Mercredis, Vacances | Cuisine : Menus, Menus vacances | Achats (acheteur) | France Agrimer (acheteur) : Tableaux de saisie, Quantités, Bilan | Récapitulatif fournisseurs (acheteur) : Bourg, Elizaberry | Paramètres, Déconnexion)
**Chaque bloc dans une bulle à fine bordure** (`bloc()` de `app.js`, `.nav-bloc`) teintée de sa couleur (`--bloc`), nom du groupe posé sur la ligne ;
le bloc du compte (e-mail en titre) aussi ; panneau défilable si l'écran est trop bas ; sur mobile les bulles disparaissent (`display: contents`).
**Rétractable** : bouton flèche rond (bord du panneau, à mi-hauteur) — clic ou glisser à gauche/droite ; replié, une bande
de 16 px reste visible (clic = rouvrir). Se replie tout seul sur « Menus » et « Menus vacances », puis revient au choix de l'utilisateur ailleurs
(`eff.sidebar.ferme`, classe `body.sb-ferme`). Les Menus se redessinent via ResizeObserver.
+ barre haute (titre, sous-titre, sélecteur d'année ‹ 2026 ›, mémorisé dans localStorage).

1. **Connexion** — e-mail, mot de passe (afficher/masquer), « mot de passe oublié » (e-mail Firebase), fond animé.
2. **Tableau de bord** — 4 indicateurs animés (repas, goûters, jours travaillés, moyenne/jour) avec variation vs N-1,
   graphique empilé repas/mois (écoles, mercredis, vacances) + courbe N-1 (pleine hauteur de la ligne), à droite :
   **compte acheteur** = carte **« Achats EGalim »** (`js/achats/carte-egalim.js`, SVG fait main) : deux anneaux concentriques
   0–100 % (extérieur durables EGalim ambre→orange, intérieur bio vert→cyan) avec un trait blanc au niveau de l'objectif (50 % / 40 %, constantes `OBJECTIF_DURABLE` / `OBJECTIF_BIO` de `egalim.js`, seul endroit où les changer),
   au centre le **coût moyen des denrées par repas** HT (+ TTC), deux tuiles (valeur, objectif, « ✓ objectif atteint » ou
   « encore x pts »), lien vers `#/bilan?onglet=achats` (le bilan lit `?onglet=`) ; mêmes chiffres que l'onglet du bilan (`calculerBilanAchats`) ;
   sans facture = message (+ « Saisir une facture » pour l'acheteur). **Les deux comptes** voient la carte et son lien vers le bilan ; l'autre compte n'a pas de bouton de saisie.
   Puis carte **« Comparaison avec N-1 — à date »** (`carteComparaison` de `views/commun.js` ; déplacée du Bilan annuel à la demande de
   l'utilisateur), dernières saisies.
3. **Repas & goûters** — pastilles de mois, grille lun/mar/jeu/ven (fériés et vacances grisés), totaux live, indicateurs du mois.
4. **Mercredis** — idem, uniquement les mercredis.
5. **Vacances** — pastilles de période ; 1re fois : saisir début/fin → la grille des jours ouvrés se crée ; « Modifier les dates ».
6. **Bilan annuel** — onglets Repas / Goûters / Mercredis / Vacances (tableaux mois par mois ou par période + totaux).
   Bandeaux (choix utilisateur) : Repas = Repas écoles + Total toutes activités (plus de « Repas mercredis » ni
   « Total période scolaire ») ; Mercredis et Vacances = jours, total repas, moyenne (**plus de goûters**, ni carte
   ni colonne — les goûters des mercredis/vacances restent dans l'onglet Goûters). Même chose dans le PDF.
   **Exporter Excel** (Synthèse + Comparaison + 4 feuilles), **Exporter en PDF** = rapport de réunion A4 paysage (`js/rapport.js`) :
   p.1 synthèse (4 indicateurs + évolution vs N-1 à date, repas par mois + courbe N-1, répartition, comparaison N-1
   ou « Chiffres clés » s'il n'y a pas d'année précédente), p.2 Repas, p.3 Goûters, p.4 Mercredis, p.5 Vacances
   (+ graphique par période). Graphiques Chart.js rendus en PNG ×3 hors écran. En-tête/pied/pagination sur chaque page.
   Nom de fichier proposé : `Bilan_effectifs_AAAA` (document.title). Vérif. : `page.pdf({ preferCSSPageSize: true })`
   + contrôle qu'aucune `.r-contenu` ne déborde.
8. **Menus** (groupe « Cuisine ») — barre d'outils en **encarts légers** (fine bordure arrondie, nom du groupe en petites capitales dessous, `groupe()` / `.mn-groupe`) : **Epack** (Générer, Éditer), **Import / export** (Importer Excel + bouton **« Exporter ▾ »** = liste déroulante de tous les exports : PDF, Image PNG, Canva, **Excel**, Fichier Epack ; fermée par clic dehors ou Échap), **Autres** (Contrôler diet, Logos). Créateur de menus scolaires, un menu par mois, historique = tous les mois enregistrés
   (pastille sur les mois qui ont un menu). Semaines = celles dont le jeudi est dans le mois ; chacune « Menu » ou
   « Vacances » (clic dans la barre « Semaines ») ; **4 blocs au maximum** (vacances consécutives = 1 bloc) : la ou les
   dernières semaines en trop sont **masquées automatiquement** (`masquerEnTrop`, type interne `off`, sans pastille ; plus
   d'état « Retirée ») et réapparaissent si la place se libère ; vacances consécutives = un seul encart **blanc** où l'on place ses
   propres images (déplacer, poignée pour agrandir, ×) avec un titre modifiable. Journée = 6 lignes (Entrée, Plat,
   Accompagnement ×2, Dessert, Goûter). Clic sur une case = écrire (suggestions de la **bibliothèque de plats** =
   plats déjà saisis avec leurs labels ; Entrée = ligne suivante). Le champ s'ouvre **dans la case même**.
   Petite poubelle rouge à gauche de chaque suggestion = retirer le plat de la bibliothèque (clés normalisées dans
   `config/menus.masques`, valable sur tous les appareils ; un plat retapé volontairement y revient). « + » d'une ligne : labels (logo ajouté à côté du
   plat), « Aide UE » (ligne bleue + *), vider. « + » de la date : végétarien (journée verte), anniversaire (gâteau, un
   dessin viendra plus tard), pas de service (auto les jours fériés), **journée libre** (vide la journée et la remplace par un texte libre éditable :
   `libre: true, texte`). **Appui long (420 ms) sur une ligne = la déplacer ;
   déposée sur une autre ligne (même autre jour), les deux s'échangent.** Enregistrement auto (0,8 s). En-tête : mairie
   à gauche, à droite Ecocert En Cuisine **niveau 2** (carottes) + **Territoire Bio Engagé** ; bandeau légende toujours en bas
   (+ partenaires, vide par défaut) — réglables via « Logos » (`config/menus`, passé par `normaliserConfig` : l'ancien logo
   « Ecocert bien-être », supprimé, est remplacé par TBE et un logo de l'en-tête n'est pas répété en bas).
   Chaque journée a un **fond pastel** (`--clair`, version plus légère de la couleur de son en-tête, `--bord` assorti ;
   versions sombres en mode création) ; le jour et la date sont **centrés** (en-tête en grille 3 colonnes, pastilles et « + » à droite).
   **Mode création sur fond noir** (`.mn-page.edition`, logos sur pastilles blanches, encart vacances toujours blanc) ;
   l'export reste blanc. Exports : PDF A4 paysage (impression, `Menus_AAAA-MM`), PNG ×3 (html2canvas) et
   **« Exporter Canva »** = `Menus_AAAA-MM.pptx` (`exporterCanva`) : parcourt la page d'export rendue et recrée chaque fond/bordure
   en forme (rectangle arrondi, ellipse, trait du goûter, barre ::after du titre), chaque bloc de texte en zone de texte modifiable
   (police Fredoka/Inter, taille, couleur, gras, exposant ; marge de largeur pour éviter les retours à la ligne), chaque logo et icône
   SVG en image PNG ; Canva importe le .pptx (« Importer un fichier ») en gardant tout éditable. Taille du texte ajustée pour que
   tout tienne (mise en page compacte à 5 semaines). Si les règles ne sont pas publiées : écran + bouton « Copier les
   nouvelles règles » (lit `firestore.rules` servi par le site).
   **Export Excel** (`Menus_AAAA-MM.xlsx`, `telechargerMenuExcel`) : feuille « Menu » = titre, puis par semaine une ligne
   d'en-tête « Lundi 30 nov. | Mardi 1 déc. (végétarien) … » et les 6 lignes (Entrée… Goûter, « * » = Aide UE, « Pas de service »,
   texte des journées libres), encart « VACANCES — titre » ; feuille « Détail » = Date, Jour, Repas, Plat, Labels, Aide UE,
   Journée végétarienne, Température (Epack). **En couleurs** : en-têtes de jour aux couleurs du menu imprimé, cases au fond pastel
   du jour, journée végétarienne en vert, Aide UE en bleu gras, goûter en italique (trait pointillé), encart vacances bleu, légende ;
   « Détail » : en-tête sombre figé + filtres, lignes zébrées, vraies dates, jours colorés, températures en pastilles. Même disposition que le classeur habituel : **réimportable** (vérifié : 90 plats,
   UE et journées végétariennes identiques ; les labels ne reviennent pas, car il n'y a pas de logos dans le fichier).
   **« Importer Excel »** : lit un menu au format du classeur habituel (en-têtes « Lundi 30 | Mardi 1… » puis 6 lignes ;
   « * » ou fond bleu sur dessert/goûter = Aide UE ; fond vert ou « végétarien » dans l'en-tête du jour = journée végétarienne ; logos ancrés sur une case = labels,
   reconnus par empreinte SHA-256 apprise dans la légende du bas (« FAIT MAISON », « Bio »…) ou celles du modèle ; encart
   « VACANCES » = semaines absentes du fichier en vacances). Semaines rattachées au mois affiché par les numéros de jour ;
   si les dates ne correspondent pas toutes : **dans l'ordre du fichier** (1re semaine du fichier = 1re semaine du mois ; un
   encart « VACANCES » entre deux semaines occupe une semaine, après la dernière = semaines restantes en vacances), signalé dans l'aperçu. Aperçu (semaines, plats, labels, UE, végétarien, alerte si des plats seront
   remplacés) puis import ; plats ajoutés à la bibliothèque, températures reprises de la mémoire. **Pas de SheetJS en lecture**
   (`DecompressionStream("deflate-raw")` + `DOMParser`). Ancien format .xls refusé (message « Enregistrer sous .xlsx »).
   **La page A4 occupe toute la largeur disponible** (`ajusterZoom` : CSS `zoom` = largeur de la scène / largeur A4, max 2,2,
   recalculé par ResizeObserver quand le bandeau s'ouvre ou se ferme).
   **Epack** (traçabilité des températures) : « Éditer Epack » = mode Epack : une bulle à gauche de chaque plat (« – » si vide ;
   rouge chaud, bleu clair froid, blanc surgelé, gris ambiant ; badge « ? » = l'IA doute) ; clic = choisir la température
   (`x.temp`, efface `doute`). Goûters **toujours froid**, jamais envoyés à l'IA (bulle fixe). « Générer Epack » : 1) garde les
   températures déjà mises, 2) reprend la **mémoire** (bibliothèque de plats : `temp` du dernier plat identique), 3) envoie toutes
   les lignes restantes **en une seule demande** à **Google Gemini** (seule IA, modèle fixé dans le code) : JSON `{lignes: [{id, jour, rang, plat}]}`, l'IA renvoie la même
   liste avec `temperature` + `doute` (`classerAvecIA`, `generateContent` + `responseSchema` JSON, modèle **`gemini-2.5-flash`**
   en dur dans `cle-api.js` ; en-tête `x-goog-api-key`). Deux adresses Google : AI Studio
   (`generativelanguage.googleapis.com/v1beta/models/…`, clés « AIza… ») et **Vertex AI** (`aiplatform.googleapis.com/v1/publishers/google/models/…`,
   clés « AQ.… », essayée en premier pour elles) ; si une adresse refuse la clé, l'autre est essayée, celle qui marche est
   mémorisée (`eff.iaPoint`). Modèle retiré (404 AI Studio) → « flash » le plus récent de la clé, mémorisé (`eff.iaModeleSecours`) ;
   429/503 → `retryDelay` puis nouvel essai (3 max), limite « par jour » = message dédié ; trois petits points qui sautillent pendant l'appel.
   Exclus : semaines vacances/retirées, jours sans service, journées libres. « Télécharger le fichier Epack » →
   `epack_<mois>_<année>.xlsx` (Feuil1 : en-têtes 2 lignes + fusions, MENU = « Menu Scolaire » / « Gouters », DLC 3, durée 7,
   DLC livraison -1, profils chaud 63/170, froid 0/6, surgelé -20/-8, **ambiant = règle froid 0/6** ; feuille « Worksheet » :
   stickers 2) ; « * » gardé pour l'Aide UE ; lignes sans température exportées en froid (après confirmation). Chaque
   téléchargement est enregistré dans `epackHistorique` (« Historique » : retélécharger, supprimer).
   **« Contrôler diet »** (bouton rouge à côté de « Générer Epack », `js/menus/diet.js`) : l'IA (Gemini, une seule demande)
   étiquette chaque plat (`friture, entree_grasse, crudite, fruit_cru_compote, poisson, viande, viande_noble, legume_cuit,
   feculent, fromage, laitage, dessert_gras`, plusieurs possibles) ; étiquettes **enregistrées dans la ligne** (`diet` + `dietT`
   = `groupe|texte normalisé` : si le texte change, la ligne est renvoyée à l'IA ; sinon réutilisée). Mémoire : un plat
   identique déjà étiqueté (autres mois) n'est pas renvoyé. Puis `evaluer(menu)` (algorithme pur) applique les règles sur le
   **mois affiché**, goûters exclus, semaines « Menu » seulement (partielles comprises), jours servis et non libres :
   friture ≤ 4, entrée grasse (> 15 % lipides) ≤ 4, crudités en entrée ≥ 10, desserts fruit cru/compote ≥ 8, viandes nobles
   ≥ 4, légumes cuits (hors secs) ≥ 10, légumes secs/féculents ≥ 10, fromages ≥ 8, laitages ≥ 6, desserts gras ≤ 4,
   poisson (pané compris) ≥ 1 / semaine, journée végétarienne (bouton vert) ≥ 1 / semaine ; + cohérence : journée marquée
   végétarienne avec viande/poisson = alerte, journée sans viande ni poisson non marquée = info. Bandeau en haut du menu
   (fermable) : alertes rouges, « ✓ N règles respectées » repliable, clic sur une règle = plats concernés surlignés ;
   menu modifié depuis le contrôle (`signatureDiet`) → avertissement + « Recontrôler » (seules les lignes changées partent à l'IA).
9. **Menus vacances** (route `#/menus-vacances`, `renderVacances` de `views/menus.js`) — **exactement le même éditeur** que
   Menus (Epack, diet, import, exports…), menus enregistrés à part dans `menusVacances/{AAAA-MM}` (même format).
   Différences : titre par défaut « Menus des vacances de <mois> », semaines « Menu » ↔ « **Hors vacances** » (encart titré
   « Hors vacances »), et pour un **nouveau** mois les semaines hors des périodes de vacances saisies (`periodes` de l'année)
   sont mises « Hors vacances » d'office (aucune période connue dans le mois = toutes « Menu »). Bibliothèque de plats et
   mémoires (températures, étiquettes diet) **communes** aux deux pages ; logos et images communs. Historique Epack séparé
   (`type: "vacances"` dans `epackHistorique`). Fichiers exportés : `Menus_vacances_AAAA-MM` (.pdf/.png/.pptx).
10. **Achats** (groupe visible du seul acheteur ; routes `achats-saisie`, `achats`, `ma-cantine`, sinon redirection) — reprend le
   tableau CALCUL du « PROGRAMME SAISI DES ACHATS EGALIM ». **Saisie facture** : date, fournisseur (liste + « Nouveau
   fournisseur… »), puis un bloc par catégorie Ma cantine (Désignation, Coût HT, bulle → popup des 10 labels à cocher :
   BIO, LABEL_ROUGE, AOCAOP, IGP, HVE, PECHE_DURABLE, RUP, FERMIER, FRANCE, LOCAL ; aucun ou plusieurs ; type EGalim affiché),
   « + Ajouter une autre catégorie », « Enregistrer et envoyer ». Brouillon gardé dans le navigateur. Avoirs (montants négatifs) acceptés.
   **Désignation = saisie intelligente** (comme la bibliothèque de plats des Menus, `js/achats/articles.js`) : dès 2 lettres, liste « Articles déjà
   achetés » (tous les mots tapés, articles de la catégorie du tableau en premier, puis début de mot, plus achetés, plus récents ; catégorie affichée
   si différente ; labels ; dernier prix) ; ↑/↓ + Entrée ou clic = reprendre la désignation **et ses labels** (et la catégorie si le tableau n'en a pas),
   curseur dans le montant (dernier prix en texte d'aide) ; désignation connue tapée en entier = ses labels si la ligne n'en a pas. Chaque facture envoyée
   ajoute / met à jour ses articles (dernière catégorie, labels, prix ; avoirs ignorés). **Poubelle rouge** à gauche d'une suggestion = retirer l'article
   de la liste (il revient s'il est de nouveau acheté). 1re ouverture : liste construite depuis toutes les factures déjà saisies (lignes historiques exclues).
   Type EGalim : bio > SIQO (LR/AOP/IGP) > HVE/fermier/pêche durable > local > conventionnel (± « ET local ») ;
   **macro corrigée** : FERMIER compte dans « HVE + fermier + pêche durable » ; viande sans FRANCE ni LOCAL = « Viandes et volailles hors FR ».
   **Achats saisis** : filtres (dates, fournisseur, catégorie, type, recherche), total, sélection multiple, suppression.
   **Ma cantine** : période de date à date (raccourcis), aperçu, export `MA_CANTINE_AAAA-MM-JJ.xlsx` feuille « MA CANTINE », import « par ID »
   de Ma cantine, vérifié contre les schémas officiels (`data/schemas/imports/achats_id.json` / `achats_id_old.json` du dépôt public
   `betagouv/ma-cantine`). **Par défaut : la matrice habituelle de la macro** (8 colonnes : cantine_id, description, fournisseur, date, prix_ht,
   famille_produits, caracteristiques, definition_local) — **choix de l'utilisateur** : sa page d'import Ma cantine refuse le nouveau format
   (« 4 colonnes supplémentaires », « categories_egalim au lieu de caracteristiques »), vu le 18/12/2026. **Plus de bouton de choix** (retiré à la demande de l'utilisateur) ;
   le « nouveau format » reste codé dans `egalim.js` (`lignesMaCantine(…, "nouveau")`, `FORMATS_MA_CANTINE.nouveau`) pour le jour où Ma cantine l'exigera (12 colonnes : …, categories_egalim (BIO, LABEL_ROUGE, AOCAOP, IGP, HVE, PECHE_DURABLE, RUP, FERMIER),
   origine (FRANCE si France ou Local), est_circuit_court (NON), est_local (OUI/NON), definition_local (DEPARTEMENT si local), definition_local_km),
   à n'utiliser que si Ma cantine le demande (annoncé obligatoire après la campagne 2027). Ma cantine refuse prix_ht ≤ 0 et rejette alors **tout le fichier** :
   `preparerMaCantine` (egalim.js) déduit chaque avoir des achats de même catégorie et mêmes labels (même facture, puis même fournisseur,
   puis plus gros montant ; description « (avoir déduit) »), signale ceux qui ne peuvent pas l'être (laissés hors du fichier) et écarte les lignes à 0 € ;
   désignation vide = nom de la catégorie ;
   les factures exportées sont marquées « Exportée le … » (avertissement si réexport, option pour les exclure). Lignes
   historiques jamais exportées. Paramètres : carte « Fournisseurs » (ajout, renommage, suppression, cantine_id).
   **Bilan annuel → onglet « Achats EGalim »** (les deux comptes, en lecture ; « Saisir une facture » pour l'acheteur seulement) : formules de la page Bilan du classeur « Indicateurs achats
   bioLocal_egalim » (total HT/TTC ×1,055, coût denrées / repas, bio, bio local, SIQO, HVE…, local, durables ≥ 50 %, bio ≥ 40 % (objectif de l'utilisateur, au lieu des 20 % de la loi),
   viandes/poissons EGalim), du 1er janvier à la **dernière facture saisie** ; nombre de repas = **repas + goûters de toutes les activités
   du site** sur la même période ; **loupe** sur chaque indicateur = détail mois par mois. + feuille Excel « Achats EGalim »
   + **page 6 du PDF**.
11. **France Agrimer** (bloc du menu visible du seul acheteur ; routes `agrimer` et `agrimer-bilan`, sinon redirection ; libellé du menu =
   `nav` de la route) — reprend le classeur « CALCULATEUR EFFECTIFS » (programme fruits et lait à l'école). Outil **à part** : rien dans le bilan général.
   **Tableaux de saisie** : année = sélecteur du haut, pastilles de mois, **sous-onglets Bourg / Elizaberry / Port** (dernier choisi mémorisé,
   `eff.agrimer.ecole`, nombre de jours saisis sur chaque onglet), grille de **tous les jours du mois** (Cycle 1, 2, 3, Total) ; mercredis, samedis,
   dimanches (comme la macro « Nouveau mois »), jours fériés et vacances (`periodes`) **grisés mais saisissables** (cases en pointillés) ;
   **ligne du jour** en couleur légère ambre + étiquette « Aujourd'hui », centrée à l'ouverture avec le curseur dans sa 1re case (`today` /
   `focusToday()` de `grille.js`). **Haut de page fixe** (ordinateur, écran ≥ 821 × 620 px) : mois, indicateurs,
   onglets et résumé ne bougent pas, seul le tableau défile, avec son en-tête (école, Date, Cycles) et la ligne Total toujours visibles
   (classe `.ag-fixe` sur la page, `.main:has(.page.ag-fixe)` en hauteur d'écran dans `css/agrimer.css`). Un document par jour regroupe les 3 écoles : l'enregistrement d'une école garde les chiffres des deux autres.
   Indicateurs du mois en direct = les 4 moyennes + résumé de l'école (moyenne par cycle et du total).
   **Formules** (`js/agrimer/calcul.js`, identiques à l'Excel) : moyenne du mois = moyenne des jours où le chiffre **n'est pas nul** ;
   Bourg + Port Cycle 1 = b1 + p1, Cycle 2+3 = b2 + b3 + p2 + p3 ; Elizaberry Cycle 1 = e1, Cycle 2+3 = e2 + e3 ; **moyenne globale = moyenne
   des moyennes mensuelles** (`MoyenneAutresFeuilles`), mois sans chiffre exclus. Détail par école : moyennes par cycle sur les jours où l'école a des chiffres.
   **Bilan** (pas de sélecteur d'année en haut) : période « Du mois/année au mois/année » + raccourcis (années scolaires sept.→août, années civiles ;
   mémorisée `eff.agrimer.periode`) ; 4 indicateurs globaux, tableau mois par mois (mois vides en « – ») + ligne « Moyenne globale », 3 cartes par école.
   **Exporter Excel** : fenêtre de choix des mois (Toute la période / Mois saisis / Aucun) + options « Par école » et « une feuille par mois » →
   `France_Agrimer_AAAA-MM[_AAAA-MM].xlsx` (`js/agrimer/export.js` + `js/xlsx.js`) : **Synthèse** (bandeau titre, en-têtes groupés colorés,
   lignes zébrées, moyennes **arrondies à l'unité** (effectifs de personnes : pas de décimales, ni à l'écran ni dans l'Excel), ligne globale vert clair, notes sur les formules), **Par école** (un bloc coloré par école : jours, moyennes C1/C2/C3/Total,
   total servi), **une feuille par mois** (disposition d'origine : 3 blocs Bourg / Elizaberry / Port côte à côte, tous les jours, grisés comme la
   saisie, moyennes du mois en haut, total / moyenne / jours servis en bas, en-têtes figés) ; impression A4 une page par feuille, pied de page paginé.
   La moyenne globale du fichier porte sur les mois cochés.
   **Quantités** (route `agrimer-quantites`, `sansAnnee`) — reprend le classeur « CALCULATEUR JEF » (quantités livrées). Pastilles **année scolaire**
   (sept.→août, en cours ± 1, mémorisée `eff.agrimer.qteSaison`), sous-onglets **Bourg / Elizaberry** (pas de Port, choix de l'utilisateur ;
   `eff.agrimer.qteEcole`). « **Ajouter une ligne** » à la **date choisie** (date d'une autre année scolaire = bascule dessus ; date déjà présente =
   ligne mise en avant + message), puis les quantités : Fruits et légumes (Légumes frais, Fruits frais, Fruit frais découpé et emballé) et Produits
   laitiers (Lait liquide nature, Yaourt nature, Fromages blancs / petits suisses, Autres fromages). **Décimales acceptées** (virgule, 3 max), pas
   d'unité affichée (le classeur n'en donne pas). Lignes triées par date, sous-total par mois, ligne TOTAL (= formule `SUM` du classeur),
   indicateurs (total fruits et légumes, total produits laitiers, lignes). Enregistrement auto 0,7 s, poubelle par ligne (confirmation si remplie),
   une ligne restée vide n'est pas enregistrée. Haut de page fixe comme la saisie (`.ag-fixe`). Rien dans le Bilan France Agrimer.
   **Exporter Excel** (bouton à droite des onglets d'école) → `France_Agrimer_quantites_AAAA-AAAA.xlsx` (année scolaire affichée, les deux écoles ;
   `js/agrimer/export-quantites.js` + `js/xlsx.js`) : **Synthèse** (totaux par produit Bourg / Elizaberry / Total, groupés Fruits et légumes /
   Produits laitiers avec sous-totaux et nombre de livraisons ; puis tableau des 12 mois sept.→août, mois vides en « — », total de l'année),
   **Bourg** et **Elizaberry** (comme la page : bandeau à la couleur de l'école, en-têtes groupés colorés, une ligne par livraison « lun. 05/10/2026 »,
   sous-total par mois, TOTAL, total par groupe ; en-têtes et dates figés, A4 paysage). Format de nombre Standard (pas de `#,##0.###`, qui laisse « 114, »).
12. **Récapitulatif fournisseurs** (bloc du menu visible du seul acheteur, couleur `--c-recap` orange ; routes `recap-bourg`, `recap-elizaberry`,
   `sansAnnee`) — reprend les classeurs « RECAPITULATIF FOURNISSEURS » (Annexe 1 FranceAgriMer, programme Lait et Fruits) : un par école.
   **Sous-onglets = fournisseurs** (nombre de lignes saisies, dernier choisi `eff.recap.four`), **« + Fournisseur »** (nom de l'onglet → id
   `idFournisseur`, ajouté pour les deux écoles), « Supprimer ce fournisseur » (confirmation ; ses tableaux des deux écoles aussi).
   Cartes **Identité du fournisseur** (raison sociale, adresse, SIRET, nom de l'onglet — communes aux deux écoles) et **Destinataire de livraison**
   (l'école, commun à tous ses fournisseurs). **Tableau** = colonnes du modèle : Dénomination, Qualité (liste BIO, AOP, AOC, IGP, LABEL ROUGE,
   CONVENTIONNEL, texte libre), N° forfait, Date de livraison, Référence du bordereau, Quantité livrée (décimales), Poids (KG / L) ;
   cases toujours visibles (fond + bordure ; case vide en pointillés avec texte d'aide), « Ajouter une ligne » (en bas) ou « + » d'une ligne (insère dessous ; reprend qualité, forfait, unité de la ligne au-dessus), poubelle
   (confirmation si remplie), Entrée = ligne suivante (crée une ligne à la fin), « Trier par date ». Enregistrement auto 0,8 s (état affiché
   à côté de l'export). **Sous-totaux par forfait** (et par unité, lignes sans quantité exclues) en pastilles sous le tableau.
   **Exporter Excel** → `RECAPITULATIF_FOURNISSEURS_BOURG.xlsx` / `_ELIZABERRY.xlsx` (`js/recap/export.js`) : **même format que les fichiers
   d'origine**, un onglet par fournisseur : logo FranceAgriMer (même position/taille), « Programme Lait et Fruits à l'école », « Annexe 1 »,
   « Modèle de récapitulatif fournisseur » (souligné), blocs Identité (B9:F11) / Destinataire (B13:F15) encadrés (traits moyens), en-têtes ligne 19
   gris EAEAEA, lignes à partir de 20 (au moins jusqu'à 28 + une ligne vide), ligne grise « Sous-totaux par forfait » **suivie d'une ligne par forfait**
   (n° forfait, nombre de livraisons, quantité, unité) ; police Marianne, largeurs de colonnes d'origine, SIRET et n° de bordereau numériques en nombres,
   dates jj/mm/aaaa, A4 paysage ajusté en largeur.
7. **Paramètres** — sauvegardes, import JSON, compte, règles Firebase, et **« Clé API Gemini »** (utilisée par Epack) : saisie par l'utilisateur,
   stockée **uniquement dans le navigateur** (`localStorage` `eff.cleApi.<uid>`, `js/cle-api.js` : `lireCleApi(uid)`),
   jamais envoyée à Firebase ni incluse dans les sauvegardes ; affichage masqué (4 derniers caractères). Pas de choix de
   fournisseur ni de modèle (choix de l'utilisateur : Gemini en dur). L'appel part directement du navigateur (CSP `connect-src` `*.googleapis.com`).

Grille de saisie : Entrée/↓ ligne suivante, ↑, ←/→ entre colonnes ; enregistrement auto 0,7 s après la frappe ;
icône d'état par ligne (spinner → ✓, ou ⚠ + toast) ; enregistrement forcé en quittant la page.

## 7. Design

- Variables CSS dans `:root`. **Thème sombre permanent pour tout le monde** (choix de l'utilisateur) : plus de thème clair
  ni de `prefers-color-scheme` ; seule l'impression repasse en clair (`@media print`).
- Couleurs par activité : écoles `--c-scolaire` (indigo), mercredis `--c-mercredis` (bleu ciel),
  vacances `--c-vacances` (ambre), goûters `--c-gouters` (vert).
- Cartes arrondies 14 px, ombres douces, Inter, chiffres tabulaires.
- Animations : transition de page, cartes en cascade, compteurs animés, lignes de grille qui glissent,
  barres qui se remplissent, flash du total modifié, toasts, blobs animés à la connexion.
  Tout est coupé si `prefers-reduced-motion`.

## 8. Sécurité

- **Règles Firestore** (`firestore.rules`) : lecture/écriture uniquement si `request.auth.uid in [UID autorisés]` ;
  validation stricte de chaque écriture (champs autorisés, entiers 0–5000, id = date, période valide) ; tout le reste refusé.
- Pas d'inscription dans le site ; désactiver aussi la création de compte dans Firebase si l'option est proposée.
- **Recoller les règles depuis l'app** : `blocRegles(uid)` (`views/commun.js`) affiche l'UID du compte connecté et
  « Copier les règles » / « Afficher les règles » (lit `firestore.rules` servi par le site). Présent sur l'écran
  « Accès refusé par Firebase » (toutes les pages), la page Menus et Paramètres. Ajouter un compte = ajouter son UID
  dans `isOwner()`, publier le site, puis recoller les règles dans Firebase.
- Domaines autorisés Firebase Auth : `mouguerrecantine.github.io` (+ `localhost` pour tests).
- CSP stricte dans `index.html` : scripts = self + `https://www.gstatic.com/firebasejs/10.14.1/` seulement ; connexions
  (`connect-src`) limitées à firestore, identitytoolkit, securetoken, generativelanguage et aiplatform `.googleapis.com`
  (pas de joker `*.googleapis.com` : bloque l'envoi de données vers un autre service Google) ; `frame-src` = authDomain.
  ⚠️ Nouveau domaine appelé par le site (ou nouvelle version du SDK Firebase) = l'ajouter à la CSP.
  Vérifié avec le vrai SDK (paquet npm `firebase@10.14.1`, fichiers CDN servis via `page.route`) : connexion, Firestore, Gemini OK.
- Anti-clickjacking : `app.js` refuse de s'afficher dans un iframe (GitHub Pages ne permet pas `frame-ancestors`).
- `noindex`, aucun `innerHTML` avec des données
  (fonction `h()` qui insère du texte ; `html:` réservé aux icônes constantes).
- Audit du 14/12/2026 (tests en direct) : lecture/écriture Firestore refusées sans connexion, protection contre
  l'énumération des e-mails active, connexion anonyme désactivée ; **inscription e-mail encore ouverte côté Firebase**
  (à désactiver dans la console) ; clé Firebase non restreinte (à restreindre aux référents HTTP + 3 API).
- **Aucune donnée dans le dépôt public** : `.gitignore` exclut `*.xlsm`, `*.xlsx`, `donnees*.json`, `sauvegarde*.json`.
- La config Firebase (apiKey…) est publique par nature ; option : restreindre la clé aux référents HTTP dans Google Cloud.
- **Sauvegardes sur le serveur** (`js/sauvegarde.js` + `store.js`) : collections `sauvegardes/{id}` (fiche : date, type
  `auto|manuelle|avant-restauration`, nb, taille) et `sauvegardesContenu/{id}` (export complet JSON **gzip** en Bytes,
  ≈ 7 Ko pour 430 jours ; limite règles < 1 Mo). id = `AAAA-MM-JJ_HH-MM-SS`. **Création/suppression seulement**
  (jamais de modification). Automatique 4 s après l'ouverture si la dernière auto/manuelle a ≥ 30 jours (date en base →
  vaut pour tous les appareils) ; suppression de celles de plus de 365 jours. Paramètres : liste, « Sauvegarder
  maintenant », « Télécharger », « Restaurer » (= `restaurerTout` : remet la base exactement dans l'état de la
  sauvegarde, jours en trop supprimés ; une sauvegarde « avant-restauration » est faite juste avant).
- Copie locale (fichier JSON) : bouton + option mensuelle **désactivée par défaut** (`eff.sauvegarde.auto.v2`, ordinateur).
- Pas de code serveur (forfait Spark) : la sauvegarde mensuelle se déclenche à l'ouverture du site.
- Les sauvegardes incluent les **menus** (`menus` et `menusVacances` dans le JSON, restaurés aussi) ; pas les images importées.
  Firebase Storage n'est pas utilisé (payant sur les nouveaux projets) : images compressées dans Firestore.

## 9. Reprise des données Excel

`python3 outils/extraire_excel.py Global_effectif.xlsm donnees-initiales.json` puis Paramètres > Importer.
Résultat au 06/11/2026 : 247 jours écoles, 65 mercredis, 118 jours de vacances, 10 périodes (janv. 2025 → nov. 2026).
Vérifié : totaux mensuels repas/goûters et total mercredis **identiques à l'Excel**.

Corrections automatiques appliquées :
- Dates tapées sans mois/année (affichées 1900) : Janv-25 (16 jours), Mercredi-25 (8, 15, 22 janv.), Nov-25 (28 nov.).
- Mars-26 : 02/03/**2025** → 02/03/2026.
- Août 2026 saisi en texte (« 03 aout »…) → vraies dates ; la feuille était ignorée par l'Excel.
- Vac Tou-25 contenait 4 jours de la Toussaint **2026** (en double, valeurs légèrement différentes) → version de la feuille Toussaint 2026 gardée.
- Vac Jui-26 contenait les 3, 4 et 5 août (en double avec Août 2026) → retirés de juillet.
  ⇒ les totaux Toussaint 2025 et Juillet 2026 de l'Excel étaient gonflés par ces doublons.
- Goûters mercredis janv.–juil. 2026 tapés à la main dans l'Excel → désormais calculés.
- Colonne « jour travaillé » ignorée (calcul automatique).

France Agrimer : `python3 outils/extraire_agrimer.py CALCULATEUR_EFFECTIFS.xlsm donnees-agrimer.json` puis Paramètres > Importer
(compte acheteur ; l'autre compte reçoit « Ce fichier s'importe depuis le compte administrateur »). Les jours sont rangés par leur **vraie date** :
la feuille « NOVEMBRE 2026 » contenait aussi les 1er–15 décembre (6 jours) → remis en décembre (la moyenne de novembre du classeur mélangeait
les deux mois : 100,06 / 189,63 / 23,5 / 33,5 → nov. 100,2 / 190,2 / 23,7 / 34,1 et déc. 99,8 / 188,7 / 23,2 / 32,5). Résultat : 30 jours
(sept. 9, oct. 5, nov. 10, déc. 6) ; septembre et octobre identiques au classeur. Sauvegardes / restauration incluent `agrimer` et `agrimerQte` (acheteur).

Quantités France Agrimer : `python3 outils/extraire_agrimer_quantites.py CALCULATEUR_JEF.xlsx donnees-agrimer-quantites.json` puis Paramètres > Importer
(compte acheteur). Bourg = colonnes A–I, Elizaberry = J–R, Port ignoré (vide). Correction : 2 dates d'Elizaberry tapées en septembre (05/09 et
06/09/2026, un week-end) au lieu des 05/10 et 06/10 du Bourg sur la même ligne. Résultat au 14/12/2026 : 29 lignes par école, totaux identiques à la
ligne TOTAL du classeur (Bourg : légumes 114, fruits 671,025, yaourt 220, fromages blancs 25, autres fromages 16,5 ; Elizaberry : 36, 256,589, 78,25, 10, 6,8).

Récapitulatif fournisseurs : `python3 outils/extraire_recap_fournisseurs.py RECAP_BOURG.xlsx RECAP_ELIZABERRY.xlsx donnees-recap-fournisseurs.json`
puis Paramètres > Importer (compte acheteur). École reconnue par D13 ; onglets vides « Feuil1/2 » ignorés ; fournisseurs fusionnés par nom d'onglet.
Corrections : date « 07/121/2026 » (Bourg, fraichadour) → 07/12/2026 ; SIRET de Pro à Pro = « 82032 MONTAUBAN CEDEX » (fin de l'adresse) → ajouté à
l'adresse, SIRET à compléter. Résultat au 16/12/2026 : 5 fournisseurs, 59 lignes (Bourg 30, Elizaberry 29). Sauvegardes / restauration incluent
`recapConfig` et `recapLignes` (acheteur).

Historique des achats 2026 : `python3 outils/extraire_achats.py Indicateurs.xlsx donnees-achats.json [PROGRAMME.xlsm]`
puis Paramètres > Importer (lignes marquées historiques, id stable par date + fournisseur → réimport sans doublon).
Le JSON contient aussi `fournisseurs` (ajoutés à `achatsConfig`, sans doublon, noms en minuscules mis en majuscules) ;
un fichier `{format, fournisseurs}` seul est accepté par l'import (récapitulatif « N fournisseurs »).
Corrections : dates en texte (« 0202-03-25 »), année mal tapée (2025 au milieu de 2026 → année du classeur), noms de
fournisseurs normalisés, lignes sans montant ignorées. Résultat : 2 105 lignes, 198 731,44 € HT = total du classeur.

## 9 bis. Mises à jour automatiques (site installé ou non)

- **À chaque commit qui change le site : modifier `version.json` ET `VERSION` dans `js/maj.js`** (même valeur, format
  `AAAA-MM-JJ.n`, ex. `2026-11-06.2`). Le code connaît ainsi sa propre version : si le serveur en annonce une **plus récente**
  (ancienne copie restée en cache, propagation GitHub Pages), il recharge (anti-boucle : 1 essai/min/version, `sessionStorage`).
- `js/maj.js` lit `version.json` (sans cache) au démarrage, toutes les 5 min et au retour sur la fenêtre ;
  si la version a changé : enregistre la saisie en attente (`flush`), toast « Nouvelle version… », recharge.
  Jamais pendant une saisie (curseur dans une case de grille ou un champ rempli) : réessai plus tard.
- `sw.js` : « réseau d'abord » avec `cache: "no-cache"` sur les fichiers du site (évite le cache de 10 min de
  GitHub Pages et les mélanges ancien/nouveau module) ; copie locale seulement si hors ligne ; autres domaines
  (Firebase, polices) non interceptés ; `version.json` jamais mis en cache.
- Nom/icône (manifeste) : Chrome/Edge les mettent à jour seuls sur les applis installées (vérif. au lancement).
- Tests Playwright : `serviceWorkers: 'block'` sinon `page.route` ne voit pas les requêtes servies par le SW.

## 10. Tests

Pas de framework. Test manuel/automatisé avec Playwright en remplaçant (via `page.route`) `js/firebase-config.js`,
`js/auth.js` et `js/store.js` par des maquettes en mémoire chargées depuis `donnees-initiales.json`.
`node --check` sur chaque module. `js/calcul.js` est pur et testable directement dans Node.

## 11. Pistes d'évolution (non demandées)

- Rappel des jours non saisis, saisie rapide « copier la veille ».
- App Check (reCAPTCHA) si besoin de durcir davantage.
- Multi-utilisateurs : remplacer `isOwner()` par une liste d'UID autorisés (collection `admins` ou custom claims).
