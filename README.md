# Solstice Web

[Solstice](https://gitlab.com/meso-star/solstice), le simulateur Monte-Carlo de
centrales solaires à concentration de |Méso|Star>, **compilé en WebAssembly et
exécuté entièrement dans le navigateur** : aucun serveur de calcul, aucune
installation. Le moteur est le vrai code C de Solstice (et de sa pile
Star-Engine : Embree, Star-3D, Solstice-Solver…), pas une réécriture.

![Vue 3D : champ d'héliostats, chemins radiatifs](docs/screenshot-view.png)

## Ce que fait l'application

- **Édition du projet** : fichier de scène (`solstice-input(5)`), fichier des
  récepteurs (`solstice-receiver(5)`), fichiers annexes (STL, spectres…)
  importés depuis le disque. Le projet est conservé dans le navigateur
  (localStorage).
- **Simulation Monte-Carlo** (`solstice -n … -D … -R …`) multi-thread, avec
  une ou plusieurs directions du soleil et les options en ligne de commande
  habituelles (`-I`, `-L`, `-T`, `-A`…).
- **Résultats** : grandeurs globales avec leur écart-type et le bilan
  d'énergie, résultats par récepteur (faces avant/arrière), par primaire et
  primaire × récepteur ; export CSV et sortie brute.
- **Vue 3D** (three.js) de la géométrie générée par Solstice (`-g`), des
  **cartes de flux** des récepteurs (`per_primitive`) et des **chemins
  radiatifs** échantillonnés (`-p`).
- **Rendu d'image** (`-r`) en lancer de rayons (`draft`) ou en path tracing
  Monte-Carlo (`pt`), avec reprise du point de vue de la vue 3D.

Trois exemples sont fournis : une mini centrale à tour avec carte de flux, le
champ d'héliostats avec STL de [solstice-gui](https://github.com/eguillot/solstice-gui)
et le cas de référence *beam down* de Solstice.

## Performances

Sur un portable 4 cœurs (Chromium) : 10⁶ réalisations sur la mini centrale à
tour en ~2,6 s, carte de flux comprise. Le module `solstice.wasm` pèse 3,8 Mo
(~0,9 Mo compressé en gzip).

## Architecture

```
navigateur
 ├─ page (main.js) ── éditeur, résultats, vue 3D (three.js)
 └─ Web Worker par exécution (solstice.worker.js)
     └─ solstice.mjs / solstice.wasm      ← Solstice + dépendances, Emscripten
         ├─ MEMFS : fichiers du projet, sorties (-o)
         └─ pthreads (workers imbriqués) : threads OpenMP + tâches Embree
```

Chaque action (géométrie, simulation, chemins, rendu) lance `solstice` comme
en ligne de commande dans un worker neuf ; ses sorties texte sont analysées
par `web/src/parsers.js` (formats de `solstice-output(5)`, OBJ, VTK, PPM).

### Portage WebAssembly (`wasm/build.sh`)

Le script reproduit la chaîne de build native de
[solstice-scripts/solstice-build](https://github.com/eguillot/solstice-scripts/tree/master/solstice-build)
(Star-Build 583cb3f + forks *jdpipe* de solstice, solstice-anim,
solstice-solver et libyaml, mêmes révisions) avec Emscripten 7.0.3 :

| Composant | Version | Adaptation |
|---|---|---|
| RSys, Star-SP, Star-3DUT, Star-STL, Star-CPR, Polygon, Star-SF, Star-CEM | tags Star-Build | Makefiles POSIX, `CC=emcc`, bibliothèques statiques ; pas de RNG AES-NI |
| Embree | 4.4.0 | support Emscripten natif d'Embree (chemins SSE2 → SIMD128 WebAssembly), tâches internes sur pthreads, inclusions manquantes pour libc++ récent |
| Clipper2 | 1.1.1 | correctifs de Star-Build + `<iterator>` |
| Random123 | 1.14.0 | architecture `__wasm__` autorisée |
| Solstice-Solver, Solstice | forks jdpipe | OpenMP via le runtime libomp livré avec Emscripten ≥ 7 |
| libyaml | fork jdpipe | autotools via `emconfigure` |

Points notables :

- **Vrai multi-thread** : Emscripten 7 fournit un portage de libomp ; les
  boucles `#pragma omp` de Solstice tournent sur des Web Workers partageant la
  mémoire (SharedArrayBuffer). Le malloc par défaut (dlmalloc, verrou global)
  sérialisait les threads : **mimalloc** donne ×2,3 sur 4 threads.
- **Symboles internes** : le build natif masque les symboles cachés avec
  `objcopy --localize-hidden`, ce que `llvm-objcopy` ne sait pas faire en
  WebAssembly. Les trois collisions réelles (`mesh_create`, `log_error`,
  `log_warning`) sont renommées à la compilation et le script échoue si un
  nouveau doublon apparaît.
- Les correctifs sources sont dans `wasm/patches/` ; ils sont minimes et ne
  touchent pas aux algorithmes.

### Validation

`tests/reference.sh` compile nativement le pilote de test de Solstice
(`src/test_solstice_simulation.c`) et rejoue les **9 cas de référence**
(`yaml/*.ref`) avec le module WebAssembly exécuté par Node.js : chaque
estimation Monte-Carlo doit recouper la référence dans son intervalle
d'incertitude. Les 9 cas passent. Les parseurs ont leurs tests unitaires
(`web/tests`).

## Développement

Prérequis : `git`, `make`, `cmake`, `autoconf`, `automake`, `libtool`,
`pkg-config`, Node.js ≥ 20. Le script installe lui-même emsdk 7.0.3 (ou
utilise `EMSDK` s'il est défini).

```bash
./wasm/build.sh
```

```bash
./tests/reference.sh
```

```bash
cd web && npm install && npm run dev
```

Le module produit (`web/public/solstice/`) s'utilise aussi en ligne de
commande, comme le binaire natif :

```bash
node wasm/solstice-node.mjs -D 270,55 -n 100000 -R recv.yaml scene.yaml
```

### Déploiement

`.github/workflows/pages.yml` construit le module, rejoue les tests de
référence, construit l'application et la publie sur GitHub Pages (à activer
dans *Settings → Pages → Source : GitHub Actions*).

Le multi-thread WebAssembly exige l'**isolation cross-origin** (en-têtes
`Cross-Origin-Opener-Policy: same-origin` et
`Cross-Origin-Embedder-Policy: require-corp`). Les serveurs `vite dev` et
`vite preview` les envoient ; sur un hébergement statique qui ne permet pas de
les configurer (GitHub Pages), `public/coi-serviceworker.js` les ajoute et la
page se recharge une fois au premier chargement.

## Limites connues

- La mémoire WebAssembly 32 bits est plafonnée à 4 Go.
- Les fichiers référencés par la scène (STL, spectres) doivent être importés
  dans le projet avec le même chemin relatif.
- Le premier chargement télécharge ~4 Mo ; les exécutions suivantes
  réutilisent le cache du navigateur.

## Licence

Solstice et ses bibliothèques sont des logiciels libres de |Méso|Star> et du
CNRS (GPL v3+ pour Solstice). Ce dépôt, qui distribue une version compilée de
Solstice, est sous **GPL v3 ou ultérieure** (voir `LICENSE`). Embree
(Apache 2.0), Clipper2 (BSL 1.0), Random123 (BSD), libyaml (MIT) et three.js
(MIT) conservent leurs licences respectives.
