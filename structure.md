# Structure de Hexmas

```text
hexmas-game-development/
├── e2e/hexmas.spec.ts          # tests Playwright (clavier, tactile, 320 px)
├── public/
│   ├── apple-touch-icon.png    # icône Apple 180 x 180
│   ├── favicon.png             # favicon 32 x 32
│   ├── icon.webp               # icône menu 128 x 128
│   ├── og-image.png            # image Open Graph 1200 x 630
│   └── fonts/                  # Cinzel et Plus Jakarta Sans (OFL)
├── src/
│   ├── App.tsx                 # montage du moteur, HUD et menus
│   ├── components/GameUI.tsx   # menu, HUD, commandes tactiles, pause, fin
│   ├── game/
│   │   ├── AudioSynthesizer.ts # sons et ambiance en Web Audio
│   │   ├── BiomeGenerator.ts   # biomes et obstacles
│   │   ├── GameEngine.ts       # boucle, entrées, états et score
│   │   ├── PlayerWitch.ts      # sorcière et dynamique de vol
│   │   ├── ProjectileManager.ts# sorts, cadeaux et anneaux de glace
│   │   ├── SantaTarget.ts      # traîneau, phases et attaques
│   │   ├── SkyEnvironment.ts   # ciel, aurores et lune
│   │   ├── UIManager.ts        # pont état moteur vers React
│   │   ├── constants.ts        # parcours et biomes
│   │   ├── save.ts             # record local tolérant aux données abîmées
│   │   └── ...                 # particules, géométries, utilitaires
│   ├── game.css                # styles du jeu et des commandes tactiles
│   └── main.tsx                # point d'entrée
├── index.html                  # SEO complet et polices locales
├── package.json
├── playwright.config.ts
├── vite.config.ts
└── vitest.config.mts
```
