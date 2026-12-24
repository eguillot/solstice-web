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
- **`-T`**: UTC, `YYYY-MM-DDThh:mm:ss`. Solstice has no time zone handling;
  the app converts the times typed in the *Time zone* field to UTC first (see
  [Local times](#local-times-and-solar-noon)). The app also accepts `hh:mm`
  and adds `:00`, and refuses impossible dates and times (`2026-02-30`,
  `24:00`), which JavaScript's `Date` would silently normalise
  (`web/src/sunargs.js`).

The sun is positioned by the *Sun* selector only. If the free *Options* also
contain `-D`, `-L`, `-T` or `-A` (projects or links made before the selector
existed), a simulation or rendering is refused with a message asking to move
them to the selector: the app splits the selector's positions into several
invocations, where those options would be repeated.

The app shows, for each block, the elevation and the azimuth from north
(compass azimuth, computed from the vector Solstice writes), and the equivalent
`-D azimuth,elevation`, to reproduce the run without a location.

## Algorithms

| *Algorithm* | Computed by | Method | Measured accuracy |
| --- | --- | --- | --- |
| `spa` (default) | the app | NREL Solar Position Algorithm (Reda & Andreas), VSOP87 based, with refraction | ±0.0003° (published), ≈ 0.004° with ΔUT1 unknown |
| `psa` | Solstice, `-A psa` | Plataforma Solar de Almería algorithm (Blanco et al.), no refraction | 0.007° since 2020, 0.009° since 1990 (see Q7) |
| `meeus` | Solstice, `-A meeus` | Low accuracy method of J. Meeus, *Astronomical Algorithms*, no refraction | **0.3–0.7°, growing with time** (Star-CEM 0.1 bug, Q8) |

Accuracies are measured against JPL Horizons without refraction (below).

### `spa`: NREL SPA in the app

Solstice's own algorithms leave refraction out, and its `meeus` is off by
0.3–0.7° (Q8), so the app carries an ephemeris
([ADR 0008](decisions/0008-sun-position-computed-in-the-app.md)):
`web/src/spa.js`, written from Reda & Andreas, *Solar position
algorithm for solar radiation applications*, Solar Energy 76 (2004), revised
as NREL/TP-560-34302 (2008). The periodic terms (`spa-tables.js`) were taken
from pvlib (BSD-3), which copies them from the report. Checks
(`web/tests/spa.test.js`):

- the report's test case (Golden, 2003-10-17 19:30:30 UTC) to the printed
  precision, intermediate values included;
- agreement with pvlib's SPA within 1e-7° on 440 cases (11 sites including
  the South pole, the date line and Tromsø, 2000–2050;
  `web/tests/fixtures/spa-pvlib.json`, made by `web/tests/make-spa-fixture.py`;
  pvlib is a test oracle, not a dependency);
- agreement with [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) (DE
  ephemeris, measured Earth orientation) within 0.0006° on the sky and 0.0003°
  in elevation, on 132 cases (same 11 sites, 1990–2026, apparent positions
  without refraction; the SPA gets the measured UT1 − UTC of the IERS and the
  matching TT − UT1). The largest difference seen is 0.00045°. At 89.99° S,
  1 km from the pole, only the elevation is compared: polar motion, which
  Horizons includes and the SPA does not, moves the local north by up to 1°
  there. `web/tests/fixtures/sun-horizons.json` is made by
  `web/tests/make-horizons-fixture.mjs` (network access to ssd.jpl.nasa.gov
  and datacenter.iers.org; not run by `npm test`).

Inputs and defaults:

- **ΔUT1** = UT1 − UTC (*ΔUT1, s* field, IERS Bulletin A, |ΔUT1| < 0.9 s).
  Leaving it at 0 moves the sun by up to 0.004°.
- **ΔT** = TT − UT1 from the Espenak–Meeus polynomials (75 s for 2026, about
  6 s above the observed value: < 0.0001° on the sun).
- **Refraction** (*Refraction* selector): by default the apparent sun of a
  standard atmosphere, 1013.25 hPa and 15 °C, at sea level (observer
  elevation 0). It raises the sun by about 0.01° at 45° of elevation and up
  to 0.5° at the horizon; `psa` and `meeus` ignore it. *none (geometric)*
  sends the geometric sun instead, for comparisons with `psa`, `meeus` or
  other tools. The results show which (`spa, refraction` or
  `spa, no refraction`).
- The direction is converted to `-D` with +X = east and +Y = north (as with
  `-L`): `-D azimuth = 90° − azimuth from north`.
- Times at which the sun is below the horizon (refracted or geometric, as
  sent) are **left out** of the run and listed in the status line; if every
  time is a night time, the run is refused. `psa` and `meeus` blocks are
  judged on the geometric elevation Solstice computes.

The results show, for each block, the time, the location and `spa`, as with
`-T`; the output files contain `#--- Sun direction` headers, like any `-D` run.
A block gets its time back only if its header direction matches the `-D`
computed for that time (within the 6 significant digits Solstice writes);
otherwise the status line warns. Why the app computes positions itself:
[ADR 0008](decisions/0008-sun-position-computed-in-the-app.md).

### `psa` and `meeus`: Star-CEM, through Solstice

The revision of Solstice built here (jdpipe fork `f5ee7a7`) links
|Méso|Star>'s [Star-CEM](https://gitlab.com/meso-star/star-cem) 0.1 (2025),
which offers `-A psa` and `-A meeus`. `tests/sun-position.mjs` (run by
`tests/reference.sh`) checks them against the Horizons cases (South pole left
out):

- `psa` stays within 0.007° since 2020 (0.009° since 1990: the coefficients
  are fitted for 2020–2050), far below the apparent half-angle of the sun
  (0.27°) and mirror slope errors (mrad);
- `meeus` is off by 0.22° in 1990, 0.32° in 2000, 0.40° in 2010, 0.54° in
  2026 and 0.71° in 2045, because of wrong sidereal time constants in Star-CEM 0.1 (Q8). It is
  **not patched** (rule 1: results match native Solstice); the UI labels it
  *inaccurate*. The test checks this known offset (hour angle error
  0.3136° + 2.39e-5° per day since J2000), so that an upstream fix shows up.
  Use `spa` or `psa`.

## Local times and solar noon

*Times* are read in the *Time zone* field (`web/src/localtime.js`, saved with
the run options and share links):

| Time zone | Example | Meaning |
| --- | --- | --- |
| `UTC` (default, also empty, `Z`, `GMT`) | `UTC` | times are UTC |
| fixed offset, ±14 h | `UTC+2`, `+02:00`, `-0530` | local = UTC + offset, all year |
| IANA zone | `Europe/Paris` | the zone's offsets and daylight saving rules, from the browser (`Intl`) |

- Solstice (`-T`) and the SPA get the UTC times. Results, renderings and file
  names keep the UTC time; the results and the status line show the local
  time first: `2026-06-21 14:00:00 Europe/Paris (12:00:00 UTC, …)`.
- Daylight saving changes: a local time that does not exist (clocks put
  forward, e.g. `2026-03-29T02:30` in Paris) is refused; a local time that
  happens twice (clocks put back) is the first one.
- **Repeatability.** UTC and fixed offsets always give the same UTC times.
  An IANA zone depends on the browser's time zone database (ICU data): rules
  for future dates can change between browser versions (a country dropping
  daylight saving time, for instance), so the same project could send a
  different `-T` to Solstice on another browser or later on. Use UTC or a
  fixed offset for reproducible runs. With an IANA zone, the project and share
  links also store the UTC times computed when they were saved
  (`sun-times-utc`). When the project is opened again, **the saved UTC times
  are used** for `-T` and the SPA, as long as *Times* and *Time zone* are not
  edited: a saved project sends Solstice the same instants wherever and
  whenever it is reopened (the same principle as rule 1). If this browser's
  rules would give other UTC times, the status line warns, on opening and
  after each run, that the local times shown no longer match the instants
  used. This includes a local time that this browser's rules no longer accept
  (skipped by a new daylight saving rule): its saved instant is still used.
  Saved UTC times are untrusted input (share links): they are validated like
  typed times, and an invalid list is ignored with a warning. Editing *Times*
  or *Time zone* recomputes the UTC times with this browser's rules. The results always show the UTC time next to the local
  one.
- **Solar noon** (*Solar noon* button): replaces the times by the solar noon
  of each of their local dates (plain dates such as `2026-06-21` are enough; today if the field is empty or invalid), at
  the location, in the time zone. Solar noon is the upper transit of the
  sun's centre across the local meridian, found by Newton iterations on the
  SPA hour angle: within 1 s of pvlib's `transit_sunrise_sunset`
  (`web/tests/localtime.test.js`).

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
