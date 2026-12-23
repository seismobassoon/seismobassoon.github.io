# geoPiano
Un clavier, plusieurs sons. Pour l'instant : GEOSCOPE (Idaho 2020 / jour calme, 24 stations) et la flûte flexOPT.

## Mettre en ligne
1. Copier tout ce dossier tel quel, par exemple dans `static/geopiano/` du site (Hugo). Pas de compilation.
2. Rien à régler : `data-sons` (balise body d'index.html) contient déjà le lien Dropbox public du fichier de sons.
   Le .wav (4,6 Mo) reste dans Dropbox, pas dans GitHub. Ne pas le déplacer ni supprimer son lien.
3. Liens possibles : `/geopiano/?lang=fr`, `/geopiano/?source=flute`, `/geopiano/?source=geoscope&lang=ja`.
   Langues : en fr ja de no zh pt ru it es (mêmes codes que le playground).

## Fichiers
- index.html, piano.css, piano.js (clavier, choix du son), site-nav.js (en-tête du site : retour, mode sombre, langues, menu)
- sources/ : un son = NOM.js (panneau, textes) + NOM-sound.js (le son). Mode d'emploi pour en ajouter un : début de piano.js.
- L'en-tête partage les réglages du site : `pref-theme` (mode sombre) et `playground-lang` (langue du playground).
- Le menu est copié du site dans site-nav.js : le mettre à jour là si le menu du site change.
