# Sun position

The app positions the sun in one of two ways (*Sun* selector of the run
panel):

| Mode | Solstice options | Who computes the direction |
| --- | --- | --- |
| *Directions* | `-D azimuth,elevation` per direction | the user |
| *Location & time*, `spa` (default) | `-D azimuth,elevation` per time | the app (NREL SPA, `web/src/spa.js`) |
| *Location & time*, `psa` or `meeus` | `-A algorithm -L latitude,longitude -T time` per time | Solstice (Star-CEM) |

Solstice runs one computation per `-D` or per `-T`, in the order of the command
line, and writes one output block per computation.

## Conventions

- **`-D`**: azimuth 0° = +X, counter-clockwise (90° = +Y); elevation 90° =
  zenith (`solstice(1)`).
- **`-L`**: latitude in [-90, 90]°, north positive; longitude in [-180, 180]°,
  east positive. With a location, Star-CEM writes the sun vector with **+X =
  east and +Y = north** (`scem_sun_position_to_sun_vector`: azimuth from north,
  clockwise). Model the plant in that frame. This is consistent with `-D` when
  +X is east.
- **`-T`**: UTC, `YYYY-MM-DDThh:mm:ss` (the app also accepts `hh:mm` and adds
  `:00`). There is no time zone or daylight saving handling: convert local time
  to UTC first. The app refuses impossible dates and times (`2026-02-30`,
  `24:00`), which JavaScript's `Date` would silently normalise
  (`web/src/sunargs.js`).

The sun is positioned by the *Sun* selector only. If the free *Options* also
contain `-D`, `-L`, `-T` or `-A` (projects or links made before the selector
existed), Solstice adds those positions to the selector's: the status line
warns and suggests moving them to the selector.

The app shows, for each block, the elevation and the azimuth from north
(compass azimuth, computed from the vector Solstice writes), and the equivalent
`-D azimuth,elevation`, to reproduce the run without a location.

## Algorithms

| *Algorithm* | Computed by | Method | Measured accuracy |
| --- | --- | --- | --- |
| `spa` (default) | the app | NREL Solar Position Algorithm (Reda & Andreas), VSOP87 based, with refraction | ±0.0003° (published), ≈ 0.004° with ΔUT1 unknown |
| `psa` | Solstice, `-A psa` | Plataforma Solar de Almería algorithm (Blanco et al.), no refraction | 0.003–0.005° geometric (see Q7) |
| `meeus` | Solstice, `-A meeus` | Low accuracy method of J. Meeus, *Astronomical Algorithms* | **0.3–0.7°, growing with time** (Star-CEM bug, Q8) |

### `spa`: NREL SPA in the app

Solstice has no ephemeris of its own in its released versions, so the app
carries one: `web/src/spa.js`, written from Reda & Andreas, *Solar position
algorithm for solar radiation applications*, Solar Energy 76 (2004), revised
as NREL/TP-560-34302 (2008). The periodic terms (`spa-tables.js`) were taken
from pvlib (BSD-3), which copies them from the report. Checks
(`web/tests/spa.test.js`):

- the report's test case (Golden, 2003-10-17 19:30:30 UTC) to the printed
  precision, intermediate values included;
- agreement with pvlib's SPA within 1e-7° on 440 cases (11 sites including
  the South pole, the date line and Tromsø, 2000–2050;
  `web/tests/fixtures/spa-pvlib.json`, made by `web/tests/make-spa-fixture.py`;
  pvlib is a test oracle, not a dependency).

Inputs and defaults:

- **ΔUT1** = UT1 − UTC (*ΔUT1, s* field, IERS Bulletin A, |ΔUT1| < 0.9 s).
  Leaving it at 0 moves the sun by up to 0.004°.
- **ΔT** = TT − UT1 from the Espenak–Meeus polynomials (75 s for 2026, about
  6 s above the observed value: < 0.0001° on the sun).
- **Refraction** with a standard atmosphere, 1013.25 hPa and 15 °C, at sea
  level (observer elevation 0). It raises the sun by about 0.01° at 45° of
  elevation and up to 0.5° at the horizon; `psa` and `meeus` ignore it.
- The direction is converted to `-D` with +X = east and +Y = north (as with
  `-L`): `-D azimuth = 90° − azimuth from north`.
- Times at which the refracted sun is below the horizon are **left out** of
  the run and listed in the status line; if every time is a night time, the
  run is refused.

The results show, for each block, the time, the location and `spa`, as with
`-T`; the output files contain `#--- Sun direction` headers, like any `-D` run.

### `psa` and `meeus`: Star-CEM, through Solstice

The revision of Solstice built here (jdpipe fork `f5ee7a7`) links
|Méso|Star>'s [Star-CEM](https://gitlab.com/meso-star/star-cem) 0.1 (2025),
which offers `-A psa` and `-A meeus`. Compared with the app's SPA (refraction
removed, same instants, 2000–2045):

- `psa` stays within 0.003–0.005°, far below the apparent half-angle of the
  sun (0.27°) and mirror slope errors (mrad);
- `meeus` is off by 0.32° in 2000, 0.40° in 2010, 0.54° in 2026 and 0.71° in
  2045. The error comes from the sidereal time constants of Star-CEM 0.1
  (Q8); the app keeps the option, labelled *inaccurate*, since Solstice offers
  it, and does not patch Star-CEM (rule 1). Use `spa` or `psa`.

## Sun below the horizon

With `spa`, night times are left out (above). With `psa` and `meeus`,
Solstice does not refuse a time at which the sun is below the horizon: it
computes a block with light coming from below. The app flags such blocks
(elevation ≤ 0) in the status line and in the results: their figures are
meaningless.

## Output

With `-T`, each block starts with
`#--- Sun location and time: <latitude> <longitude> <time> (<x> <y> <z>)`
instead of `#--- Sun direction: …`, in every mode (simulation, `-g`, `-p`,
`-r`); see [solstice-outputs.md](solstice-outputs.md).
