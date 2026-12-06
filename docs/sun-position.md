# Sun position

The app positions the sun in one of two ways (*Sun* selector of the run
panel):

| Mode | Solstice options | Who computes the direction |
| --- | --- | --- |
| *Directions* | `-D azimuth,elevation` per direction | the user |
| *Location & time* | `-A algorithm -L latitude,longitude -T time` per time | Solstice (Star-CEM) |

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

## Algorithms (`-A`)

Solstice has no ephemeris of its own in its released versions. The revision
built here (jdpipe fork `f5ee7a7`) links |Méso|Star>'s
[Star-CEM](https://gitlab.com/meso-star/star-cem) 0.1 (2025), which offers:

| `-A` | Method | Expected accuracy |
| --- | --- | --- |
| `psa` (default) | Blanco et al., Plataforma Solar de Almería algorithm | ≈ 0.01° (see Q7) |
| `meeus` | Low accuracy method of J. Meeus, *Astronomical Algorithms* (eccentricity, true anomaly) | ≈ 0.01° |

Both are well below the apparent half-angle of the sun (0.27°) and the slope
errors of usual mirrors (mrad), so they are adequate for plant simulations.
They are **not** at the level of full VSOP87 based ephemerides (NREL SPA by
Reda & Andreas, ±0.0003°; SG2 by Blanc & Wald, Mines Paris / Sophia
Antipolis). A JavaScript ephemeris of that class, passing `-D` to Solstice, is
on the roadmap (M2) for users who need it and to cross-check `psa`.

## Sun below the horizon

Solstice does not refuse a time at which the sun is below the horizon: it
computes a block with light coming from below. The app flags such blocks
(elevation ≤ 0) in the status line and in the results: their figures are
meaningless.

## Output

With `-T`, each block starts with
`#--- Sun location and time: <latitude> <longitude> <time> (<x> <y> <z>)`
instead of `#--- Sun direction: …`, in every mode (simulation, `-g`, `-p`,
`-r`); see [solstice-outputs.md](solstice-outputs.md).
