# Reference sun positions computed by pvlib's SPA (pvlib.spa.solar_position_numpy)
# for web/tests/fixtures/spa-pvlib.json, used by tests/spa.test.js. pvlib is a
# test oracle only, not a dependency of the app:
#
#   python3 -m venv /tmp/venv && /tmp/venv/bin/pip install pvlib
#   /tmp/venv/bin/python web/tests/make-spa-fixture.py
import json, os
import numpy as np, pvlib, pvlib.spa as spa
rng = np.random.default_rng(20261207)
sites = [  # name, lat, lon, elevation m
  ('Toulouse', 43.605, 1.445, 150), ('Odeillo', 42.497, 2.035, 1580), ('Almeria PSA', 37.091, -2.358, 500),
  ('Golden', 39.742476, -105.1786, 1830.14), ('Ouarzazate', 30.99, -6.86, 1150), ('Atacama', -24.0, -69.9, 2500),
  ('Dunhuang', 40.06, 94.43, 1100), ('Equator', 0.0, 0.0, 0), ('Tromso', 69.65, 18.96, 10), ('Date line', -17.7, 179.9, 0),
  ('South pole', -90.0, 0.0, 2835),
]
cases = []
for name, lat, lon, elev in sites:
  t = rng.uniform(946684800, 2524608000, 40)  # 2000-01-01 .. 2050-01-01 UTC
  t = np.floor(t)
  for unix in t:
    dt = 69.0  # fixed: both sides use the same delta T
    p, T = float(rng.uniform(800, 1030)), float(rng.uniform(-10, 35))
    cases.append(dict(site=name, unix=int(unix), latitude=lat, longitude=lon, elevation=elev, pressure=round(p, 2),
                      temperature=round(T, 2), deltaT=dt))
    # recompute with the rounded inputs
    out = spa.solar_position_numpy(np.array([unix]), lat, lon, elev, cases[-1]['pressure'], cases[-1]['temperature'], dt, 0,
                                   numthreads=1, sst=False, esd=False)
    cases[-1].update(zenith=float(out[0][0]), azimuth=float(out[4][0]), apparentElevation=float(out[2][0]))
# solar_position_numpy returns (zenith, zenith without refraction, elevation,
# elevation without refraction, azimuth, equation of time).
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'spa-pvlib.json')
with open(out, 'w') as f:
  json.dump(dict(source=f'pvlib {pvlib.__version__} pvlib.spa.solar_position_numpy (tests/make-spa-fixture.py)',
                 cases=cases), f, separators=(',', ':'))
  f.write('\n')
print(len(cases), 'cases written to', out)
