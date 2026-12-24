# Hexmas

**La poursuite sur balai : action-arcade 3D au balai dans quatre biomes de Noël.**

Joue sur : [games.hylst.fr/hexmas/](https://games.hylst.fr/hexmas/)

## Comment jouer

Gâchez la tournée du Père Noël : rattrapez le traîneau, esquivez les
cadeaux piégés, les ondes de glace et la tempête de clochettes. Les
anneaux d'ombre rendent du mana, les fioles vertes rendent un cœur, le
boost magique consomme du mana.

## Contrôles

| Action | Clavier / souris | Tactile |
| --- | --- | --- |
| Piloter | ZQSD, WASD, flèches ou souris | Flèches à l'écran |
| Lancer un sort | Clic gauche ou Entrée | Bouton Tirer |
| Boost magique | Clic droit ou Espace | Bouton Boost |
| Pause | P ou Échap | Bouton Pause |
| Son | M | Bouton Son |

## PWA et hors ligne

- `public/manifest.webmanifest` : nom, icones 192, 512 et maskable, mode autonome.
- `scripts/build-sw.mjs` : genere `dist/sw.js` apres le build avec un cache versionne par hash du contenu.
- Le service worker precache le jeu complet ; apres une premiere visite en ligne, le jeu se relance hors ligne.
- `src/pwa.ts` enregistre le service worker en production, sans bloquer le demarrage.

## Commandes

```bash
npm ci
npm run dev
npm run build
npm run typecheck
npm test
npm run test:e2e
```

Le build écrit `dist/index.html`, servi sur https://games.hylst.fr/hexmas/.

## Crédits

Créé par Geoffroy Streit (Hylst), avec l'aide d'une IA. Graphismes générés
par IA, sons synthétisés par IA. Prototype 100 % vibe codé, issu de
l'archive `hexmas-3d-game-development-max.zip`. Polices Cinzel et Plus
Jakarta Sans auto-hébergées sous licence OFL.

## Licence

AGPL-3.0-or-later. Voir `LICENSE`.
