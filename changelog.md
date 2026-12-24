# Changelog

## 1.2.0 (24/12/2026)

- Quatre quartiers liés aux biomes : plancher de PV à 75 %, 50 %, 25 % puis 0 % au lac, le traîneau ne tombe plus en ville.
- Attaques par quartier : cadeaux piégés, cadeaux plus rapides et esquive en forêt, ondes de glace à la montagne, tempête de trois anneaux au lac.
- Trois difficultés au menu : Lutin (300 PV), Sorcière (400 PV) et Tempête (520 PV), avec cadence, esquive et record propres.
- Sauvegarde versionnée `hexmas-v2` avec migration de `hexmas-best-score` vers le record Sorcière, lecture tolérante aux données abîmées.
- HUD à quatre segments, quartier et attaque affichés, état verrouillé et toast unique quand un tir est absorbé au plancher, lisible et sans débordement en 320 x 568 ; difficulté visible en pause et en fin de partie.
- Tests : 22 tests Vitest et 10 E2E Playwright, dont sélection de difficulté persistée, plancher et déblocage en forêt, victoire au lac, aube, toast de blocage en 320 x 568 et hors ligne.

## 1.1.0 (24/12/2026)

- PWA installable et hors ligne : manifeste, icones 192, 512 et maskable, service worker genere au build qui precache le HTML, les icones, les polices et les ressources locales du jeu ; cache versionne par hash et purge des anciens caches a l'activation.
- Zones sures `env(safe-area-inset-*)` et unites dynamiques sur six commandes tactiles, HUD et panneau de lancement, liberation des entrees tactiles sur `pointercancel`.
- Tests : 11 tests Vitest dont 4 sur le manifeste et le service worker, 6 E2E Playwright dont un rechargement hors ligne et une matrice 360 x 640, 412 x 915, 768 x 1024, 844 x 390 et 915 x 412 plus bureau 1280 x 720 et 1920 x 1080 ; build environ 890 Ko (242 Ko gzip).


## 1.0.0 - 2026-12-15

- Reprise de l'archive `hexmas-3d-game-development-max.zip` sous le nom Hexmas.
- Polices Cinzel et Plus Jakarta Sans auto-hébergées, plus aucune requête Google Fonts.
- Base `/hexmas/`, SEO complet, icônes et image Open Graph.
- Commandes tactiles à l'écran (piloter, tirer, boost) vérifiées en 390 x 844 et 320 x 568.
- Record local tolérant aux valeurs corrompues, tests Vitest et Playwright, CI.
- Crédits visibles et mention prototype 100 % vibe codé.
