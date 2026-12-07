# 0008 — Compute sun positions in the app (NREL SPA) and pass them as `-D`

- Status: accepted
- Date: 2026-12-07

## Context

Users give a site and UTC times rather than sun directions. The Solstice
built here can compute positions itself (`-L`, `-T`, `-A psa|meeus`, Star-CEM
0.1), but:

- neither method accounts for refraction (≈ 0.01° at 45° of elevation, up to
  0.5° at the horizon);
- `meeus` has a sidereal time bug in Star-CEM 0.1 that puts the sun 0.3–0.7°
  off (OPEN_QUESTIONS Q8), and rule 1 forbids patching it;
- users of solar plant software expect the reference ephemerides (NREL SPA,
  SG2), validated to ±0.0003°.

Rule 4 / ADR 0004 say the app talks to Solstice only as a user would: command
line, input and output files.

## Decision

- The app carries its own ephemeris, the NREL Solar Position Algorithm (Reda &
  Andreas, NREL/TP-560-34302), in `web/src/spa.js`: plain JavaScript, no new
  dependency (rule 6 does not apply). It is the default algorithm of the
  *Location & time* mode.
- The positions reach Solstice as `-D azimuth,elevation`, one per time, with
  +X east and +Y north, the frame of `-L`. Solstice is still driven as a CLI
  (ADR 0004): `-D` is what a user would type after computing the positions
  with any ephemeris.
- Refraction (standard atmosphere) is on by default, the apparent sun being
  what the mirrors see, and can be turned off to compare with `psa`, `meeus`
  or other tools. Night is judged on the same elevation as the one sent.
- Night times are left out before running. The parsed blocks get their time
  and location back from the computed plan, only when their header direction
  matches the `-D` sent, so a reordering cannot mislabel a block.
- `psa` and `meeus` stay available, computed by Solstice; `meeus` is labelled
  *inaccurate*.
- Validation: the report's test case, pvlib's SPA (440 cases), JPL Horizons
  (132 cases, with the measured UT1 − UTC), in `npm test`.

## Consequences

- A run is reproducible natively with the `-D` values shown in the results.
  A user who reproduces it with `solstice -L … -T …` gets Star-CEM's `psa`
  positions instead (0.007° away, no refraction), not the app's.
- The output files of an `spa` run have `#--- Sun direction` headers, not
  `#--- Sun location and time`: time and location are known to the app only.
- One more piece of numerical code to maintain in the app (periodic term
  tables from the report, via pvlib, BSD-3 notice kept). SG2 could be added
  later behind the same `-D` interface.
