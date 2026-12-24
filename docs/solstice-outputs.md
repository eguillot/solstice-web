# Solstice outputs as parsed by the app

Reference: the `solstice(1)` and `solstice-output(5)` man pages
([doc/](https://gitlab.com/meso-star/solstice/-/tree/master/doc)). This page
records what `web/src/parsers.js` relies on, including behaviours observed on
Solstice 0.11 that the man pages do not spell out. Every point is covered by
`web/tests/parsers.test.js` on real outputs (`web/tests/fixtures/`).

## Common: one block per sun direction

Every mode writes, for each `-D` option (in order), a line

```
#--- Sun direction: <azimuth> <elevation> (<x> <y> <z>)
```

followed by the block for that direction. `(x, y, z)` is the propagation
direction of sunlight (from the sun towards the scene). Azimuth 0° is +X,
counter-clockwise; elevation 90° is the zenith.

With a location and times (`-L lat,lon -T time`, one block per `-T`), the line
is instead

```
#--- Sun location and time: <latitude> <longitude> <YYYY-MM-DDThh:mm:ss> (<x> <y> <z>)
```

with the same vector convention (+X east, +Y north with a location). The
parser derives the elevation, the `-D` azimuth and the azimuth from north from
the vector (`sunAngles()`); a block whose sun is below the horizon (elevation
≤ 0) is still written by Solstice. See [sun-position.md](sun-position.md).

`splitBySun()` cuts the output on both kinds of lines.

Solstice writes a block's header line when it starts that computation and
the rest of the block when it ends it, and prints nothing in between. Each
sun position starts from a fresh random generator (`solstice_solve()`), so
the blocks do not depend on each other: invocations of consecutive sun
positions, outputs concatenated, give byte for byte the output of one
invocation with every position (checked on simulations, `-L`/`-T`,
renderings, and 100 positions in 32 invocations). The app
relies on this for its progress (`progress.js`), except with `-G`, whose
random state goes from one position to the next.

## Simulation (default mode)

```
<#global> <#receivers> <#primaries> <#realisations> <#failed>
<global results>                    # #global lines (currently 7): E SE
<per receiver results>              # one line per receiver
<per primary results>               # one line per primary
<receiver x primary results>        # #receivers * #primaries lines
<receiver maps>                     # ASCII VTK, receivers with per_primitive
```

- Global results, in order: potential flux, absorbed flux, cosine factor,
  shadow loss, missing loss, materials loss, atmospheric loss.
  Energy balance: `potential × cos ≈ absorbed + shadow + missing + materials + atmospheric`.
- Receiver line: `name id area` then front side then back side, 11 estimates
  each (`E SE` pairs): incoming, in-if-no-mat-loss, in-if-no-atm-loss,
  in-mat-loss, in-atm-loss, absorbed, abs-if-no-mat-loss, abs-if-no-atm-loss,
  abs-mat-loss, abs-atm-loss, efficiency. A non-receiving side is all `-1`
  (`side.valid === false`).
- Primary line: `name id area #samples cos(E SE) shadow(E SE)`.
- Receiver × primary line: `receiver-id primary-id` then front and back sides,
  10 estimates each (no efficiency).
- Receiver maps follow the results inside the same sun block. Cell arrays are
  `SCALARS <Side>_faces_<Incoming|Absorbed>_flux double 2`: **two components
  per cell, the estimate and its standard error**. Values are flux densities
  (W/m²).
- The sum over the triangles of estimate × area is the receiver's total for
  that quantity and side (checked on the fixture: 14 790 W, the receiver's
  back incoming flux). Its standard error is not the quadratic sum of the
  triangles' ones, which are correlated; when a path crosses the map once it
  is √(Σ s_i² + (Σ P_i² − (Σ P_i)²) / N), with P_i = E_i A_i, s_i = SE_i A_i
  (345.300 W against Solstice's 345.301 W on the fixture, OPEN_QUESTIONS Q10).
- A virtual receiver absorbs nothing: use `per_primitive: INCOMING` for it.
- Which side is `Front`: for a **plane**, the side the counter-clockwise
  normal of the dumped triangles points to. For a **cylinder** it is the
  **outside**, although the wall triangles are wound with their normals
  pointing inside (fixture `front-sides.txt`, `front-sides/scene.yaml`: a
  mirror lights a plane and a horizontal tube from below; the plane's flux is
  on its back side, the tube's on its front side). The app therefore takes a
  cylinder's front as its outside whatever the winding. The solver's rule
  (front when the hit normal faces the incoming ray: analytic quadric normal
  for punched surfaces such as the plane, the triangle's geometric normal for
  meshes such as the cylinder, cuboid, sphere and STL) explains both; other
  primitives are not checked by a fixture yet (OPEN_QUESTIONS Q11).

## Geometry (`-g format=obj[:split=…]`)

One OBJ per sun direction (pivots depend on the sun). Lines: `# root-name`,
`g <entity.path>`, `usemtl <type>` with type in `dielectric | matte | mirror |
thin_dielectric | virtual` (front material), `v`, `f`.

**Quirk:** with `split=object` (used by the app) or `split=geometry`, Solstice
writes several OBJ documents separated by a line `---`, and vertex indices
**restart at 1 after each `---`** (`solstice_dump.c`). A standard OBJ loader
would connect faces to the wrong vertices. `parseObj()` resets its index base
on `---`; files without `---` are standard (global indices).

## Radiative paths (`-p default`)

One ASCII VTK `POLYDATA` per sun direction: `POINTS`, `LINES` (one polyline per
path), `CELL_DATA` with `SCALARS Radiative_path_type float 1` /
`LOOKUP_TABLE path_type`, then the table itself
`LOOKUP_TABLE path_type 5` (RGBA rows). The colour of a path is
`table[round(value × (n − 1))]`. With the 5-entry table, 0.5 → blue
(reaches a receiver); by the table order and the Solstice 0.4 release notes,
0.75 → turquoise (misses the receivers), 1.0 → yellow (occluded before a
primary) and 0 → red (unforeseen medium). Only 0.5 has been observed so far
(open question Q3).

The segments from the sun and to infinity have lengths set by the `srlen` and
`irlen` sub-options (scene-size relative by default).

## Rendering (`-r …`)

One **ASCII PPM (`P3`)** image per sun direction, maxval 255. `parsePpm()` also
reads binary `P6` (passed as a latin1 string) for robustness.

Sub-options used by the app: `img=WxH`, `spp=N`, `rmode=draft|pt`,
`pos=x,y,z`, `tgt=x,y,z`, `up=x,y,z`, `fov=deg` (horizontal, in [30, 120]).

## Error messages (standard error)

Solstice reports input errors on its standard error, one per line, as

```
<file>:<line>:<column>: <message>
<tab>by <file>:<line>:<column>
```

with 1-based lines and columns, `<file>` as given on the command line or in
the scene (relative to the working directory), and one `by` line per
enclosing YAML node, innermost first. Examples (fixture
`web/tests/fixtures/solstice-errors.txt`, from
`web/tests/make-fixtures.sh`):

```
tower-plant.yaml:10:5: did not find expected key.
tower-plant.yaml:9:10: invalid floating point number `abc'.
	by tower-plant.yaml:9:5
	by tower-plant.yaml:8:3
```

Quirks:

- A libyaml syntax error points where libyaml noticed it, often the line
  *after* the mistake (`dni 900` on line 9 gives line 10 above).
- Some errors carry no location (`Could not open the list of receivers
  `missing.yaml'.`): `parseSolsticeErrors()` leaves them out; they stay in
  the log.

`parseSolsticeErrors()` returns `[{file, line, column, message, by}]`; the
app keeps those whose file is in the project and marks them in the editor
(ADR 0009).

## Not parsed (yet)

- `-G` RNG state files (binary, passed through untouched),
- `-v` verbose messages (shown in the log only).
