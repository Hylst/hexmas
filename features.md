# Fonctionnalités de Hexmas

## Version 1.2.0

- ✅ Quatre quartiers liés aux biomes avec plancher de PV : le traîneau ne tombe qu'au lac gelé
- ✅ Pression par quartier : cadeaux piégés en ville, esquive en forêt, ondes de glace à la montagne, tempête de clochettes au lac
- ✅ Trois difficultés au menu, persistées dans `hexmas-v2` : Lutin, Sorcière et Tempête
- ✅ Records séparés par difficulté et migration douce de `hexmas-best-score`
- ✅ HUD segmenté en quatre quartiers avec état verrouillé et retour au tir bloqué
- ✅ 22 tests Vitest et 10 E2E Playwright (sélection persistée, plancher et déblocage, victoire au lac, aube, toast lisible en 320 x 568, hors ligne, responsive)

## Version 1.1.0

- ✅ PWA installable : manifeste, icones 192/512/maskable, service worker avec precache du jeu et hors ligne apres la premiere visite
- ✅ Cache versionne par hash du contenu et purge des anciens caches a l'activation, sans rechargement force
- ✅ Zones sures et unites dynamiques sur six commandes tactiles, HUD et panneau de lancement, `pointercancel` libere les commandes tactiles
- ✅ 11 tests Vitest et 6 E2E Playwright (hors ligne, matrice mobile et paysage, bureau 1920 x 1080)

## Version 1.0.0

- [x] Action-arcade 3D au balai sur quatre biomes
- [x] Traîneau du Père Noël en trois phases, cadeaux piégés et ondes de glace
- [x] Anneaux de mana, potions de soin, boost magique et cœurs
- [x] Contrôles clavier, souris et boutons tactiles à l'écran
- [x] HUD, pause, écran de fin et record local robuste
- [x] Sons et ambiance synthétisés en Web Audio
- [x] Polices locales Cinzel et Plus Jakarta Sans (OFL)
- [x] Crédits visibles et mention prototype 100 % vibe codé
- [x] Tests Vitest et Playwright (clavier, tactile, 320 x 568)

## Pistes

- [ ] Mode sans fin et classement local des parcours
- [ ] Mode Escale éclair sur un seul biome
