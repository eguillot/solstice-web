# Open questions

Facts we rely on but have not fully verified. Reference an entry from the code
with `TODO(verify): Q<n>`. Move answered entries to *Answered* with the source.

## Open

### Q1 — Upstream acceptance of the portability patches

Would |Méso|Star> and the Random123/Embree maintainers accept the patches in
`wasm/patches/`? The Star-SP one (URNG `result_type`) is also a latent bug
with any recent libc++ on native builds.

### Q3 — Radiative path types other than "reaches a receiver"

Only the value 0.5 (blue) has been observed in path dumps. The mapping of 0,
0.75 and 1.0 (red, turquoise, yellow) is inferred from the lookup table order
and the Solstice 0.4 release notes. Needs a scene with occlusions and misses.
See `docs/solstice-outputs.md`.

### Q4 — Thread count and Embree

Embree's internal tasking system sizes its thread pool on the number of
hardware threads, independently of `-t`. With `-t 1` the BVH build may still
use several workers. Is it worth passing `threads=N` to `rtcNewDevice`
(requires a Star-3D change)?

### Q5 — Memory growth cost with pthreads

Emscripten warns that `-pthread` + `ALLOW_MEMORY_GROWTH` can slow down JS
accesses to the heap. Measured impact is negligible for Solstice (all heavy
work is in wasm), but large output files read through `FS.readFile` could be
affected. Consider `-sGROWABLE_ARRAYBUFFERS` once widely supported.

### Q6 — Determinism across thread counts

Native Solstice results depend on the number of threads (per-thread RNG
streams). Same in the browser; is a reproducibility mode (`-t 1` + `-G`)
worth exposing in the UI?

### Q7 — Which PSA coefficients does Star-CEM use, and over which years are they valid?

`scem_psa.c` (Star-CEM 0.1) does not use the coefficients of Blanco-Muriel et
al. (2001), which were fitted for 1999–2015. Its coefficients look like those
of the 2020 update of the algorithm (Blanco, Milidonis & Bonanos, *Solar
Energy*, 2020, fitted for 2020–2050), but this is not stated in the source.
To confirm with |Méso|Star>, together with the treatment of refraction (none
seen in the code). Measured against JPL Horizons (refraction removed,
`tests/sun-position.mjs`), `psa` stays within 0.007° since 2020 and 0.009°
since 1990, which supports the 2020 coefficients.

### Q8 — Star-CEM 0.1 `meeus`: wrong sidereal time constants (to report upstream, not patched here)

`-A meeus` is off by 0.3–0.7°, growing by about 0.009° a year: 0.316° in
2000, 0.40° in 2010, 0.54° in 2026, 0.71° in 2045 (against the NREL SPA,
refraction removed). `sun_position_from_earth_meeus` in `scem_meeus.c`
computes the Greenwich mean sidereal time as

    280.1470 + 360.9856235 * (jd - 2451545)

while Meeus, *Astronomical Algorithms*, eq. 12.4, gives

    280.46061837 + 360.98564736629 * (jd - 2451545)   (+ small T² and T³ terms)

The difference, 0.3136° + 2.39e-5° per day since J2000, reproduces the
measured error at every date. The constants are those of the simplified
sidereal time of Strous (aa.quae.nl, "Position of the Sun"), used with Meeus'
solar coordinates, which they do not match.

**Not patched here** (owner's decision, rule 1): a given `-A meeus` run must
give the same result in the web build as in native Solstice with Star-CEM
0.1, even though that result is wrong. The UI labels `meeus` *inaccurate* and
defaults to `spa`. `tests/sun-position.mjs` checks the known offset, so that a
Star-CEM upgrade with the fix shows up.

To report to |Méso|Star> (Star-CEM), with the proposed fix: the apparent
sidereal time of Meeus (eq. 12.4 plus the nutation in right ascension, ch. 12
and 22), tried in a local build: within 0.011° of JPL Horizons.

### Q9 — Does Safari on iOS / iPadOS accept the WebAssembly memory of the build?

The build creates a shared `WebAssembly.Memory` of 128 MB growing up to 4 GB
(`-sMAXIMUM_MEMORY=4GB`, needed by pthreads). Some browsers reserve the
whole maximum up front for a shared memory; iOS gives a page far less address
space than a computer, so the instantiation might fail there ("Out of
memory"), whatever the scene. The app shows a clear message if the browser
refuses the memory.

**Accepted on one iPhone** (the owner's, version 0.3.0, December 2026): the 3D
view of the Odeillo example was shown, and Solstice computes its geometry.
Model and iOS version to be noted; other iPhones and iPads not checked.

To find out on another device: open the site, run the tower plant example. If
it fails, a lower `MAXIMUM_MEMORY` (2 GB, 1 GB) for a mobile variant of the
build is the next thing to try (an explicit build change, `docs/WASM_BUILD.md`).

### Q10 — Uncertainty of a flux map sum when a path can cross the map twice

Solstice gives each triangle of a receiver map an estimate E_i and its
standard error SE_i. The estimates are correlated (the same realisations
feed every triangle), so the quadratic sum of the errors is wrong for a sum
of triangles. When a realisation crosses the receiver at most once, it
deposits its weight on one triangle only, the contributions are mutually
exclusive, and with P_i = E_i A_i, s_i = SE_i A_i and N realisations:

    SE(Σ P_i)² = Σ s_i² + (Σ P_i² − (Σ P_i)²) / N

N is the number of realisations Solstice prints, the successful ones: a
failed one is cancelled, counted apart and left out of every estimate
(Solstice-Solver `src/ssol_solver.c`, `src/ssol_estimator.c`; issue #41).

Checked on `fixtures/simulation.txt` (N = 500): 345.300 W from the 5 000
triangles, Solstice's receiver total 345.301 W (the quadratic sum gives
636.6 W). `mapStats()` uses it for the map power, and `roiStats()` for a
region of interest, each triangle weighted by its fraction inside.

Open: a cavity, or a receiver that light comes back to, lets a path cross
the map twice, which adds positive covariances the per-triangle outputs do
not show. The app marks the error as approximate (≈) for curved receivers;
the exact one comes from Solstice with the region declared as a receiver of
its own. Triangles cut by a region's edge, counted by their fraction, are
only approximately covered.

### Q11 — Which side of a curved receiver is `Front`?

Observed (fixture `front-sides.txt`, `docs/solstice-outputs.md`): for a
plane, the side of the dumped triangles' counter-clockwise normal; for a
cylinder, the outside, although its dumped wall triangles point inside. The
flux map reader relies on both.

Working hypothesis, from the source (Solstice-Solver `src/ssol_solver.c`, the
pinned revision): a point is on the front side when `dot(N, dir) < 0`, with
`N`

- for a **mesh** (Solstice `src/solstice_object.c`: `cuboid`, `cylinder`,
  `sphere`, `stl`, through `ssol_mesh_setup`): the ray tracer's geometric
  normal of the triangle, which the cylinder shows to be the *clockwise*
  normal of the dumped triangles;
- for a **punched surface** (`plane`, `parabol`, `parabolic-cylinder`,
  `hyperbol`, `hemisphere`, `quadricxy`, through
  `ssol_punched_surface_setup`): the analytic normal of the quadric
  (`punched_shape_project_point`), whatever the triangles look like; +Z at
  the apex in the local frame of a paraboloid.

It predicts that the front of a cuboid, a sphere or an STL mesh is the side
opposite the dumped counter-clockwise normal (for an STL with facets wound
outward, the usual convention, the *inside*), and that the front of a
paraboloid is the side of its gradient. Not checked yet: a fixture with a
cuboid (or a small STL) and a paraboloid lit from a known side would confirm
it. The reader cannot tell a mesh from a punched surface from the map alone
(the scene says it); until then it shows shapes other than planes and
cylinders projected on their mean plane from the side of the mean normal,
possibly mirrored.

### Q12 — Matte cavities: noisy, underestimated flux (to report upstream, not patched here)

A path that enters an almost closed volume with matte walls bounces many
times. After 64 bounces, then every 16, `trace_radiative_path`
(Solstice-Solver `24639a4`, `src/ssol_solver.c`) ends it once in two, and
doubles the weights of the realisation if it survives, the cosine factor
included, whatever flux the path still carries. When more than half of the
paths survive 16 bounces, the variance has no bound: the mean is usually too
low, and the standard error says little. No error is reported. The cause was
found in solstice-gui (its
[PR 101](https://github.com/eguillot/solstice-gui/pull/101)).

Measured here on the Thémis example (as it was before the front of its tower
was redrawn), `-D 270,45 -n 30000 -t 4`, through the opening of the receiver:

| Reflectivity of the cladding | Incoming flux | Cosine factor |
| --- | --- | --- |
| 0 (as bundled) | 4.891 ± 0.005 MW | 0.9666 ± 0.0001 |
| 0.3 | 3.97 ± 0.18 MW | 0.785 ± 0.035 |

The cosine factor only depends on the heliostats and the sun: it should not
change. Not patched (rule 1). Workaround: a reflectivity of 0 for the walls
of a cavity, where a path stops at once. A cosine factor with a large
standard error is the sign to look for.

To report to |Méso|Star>, with a possible fix: base the probability of
survival on the flux left, or stop a path whose flux is negligible.

## Answered

### Q2 — Is a Solstice cylinder centred on z = 0 or based at z = 0?

**Centred.** In the `heliostat-field` example, a cylinder of height 40
translated by +20 spans z ∈ [0, 40] in the `-g` dump of Solstice 0.11
(checked with this build). Also an open question of solstice-gui (its Q2).

### Q0 — Are OBJ vertex indices global?

**No** for `split=object|geometry`: indices restart after each `---`
separator (`solstice_dump.c`). Handled by `parseObj()`.
