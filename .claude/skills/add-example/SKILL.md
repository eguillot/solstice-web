---
name: add-example
description: Add a bundled example project to the web app (scene, receivers and auxiliary files under web/src/examples, registered in examples/index.js and covered by the e2e test).
---

# Adding an example

1. Put the files in `web/src/examples/` (`<name>.yaml`,
   `<name>_receiver.yaml`, assets under `assets/`). Paths inside the scene are
   relative to the project root (the worker's working directory).
2. Comment the scene header in English: what it shows, units, frame, the sun
   direction to use and the equivalent `solstice` command.
3. Check it with the CLI wrapper from `web/src/examples/`:

   ```sh
   node ../../../wasm/solstice-node.mjs -D <az,el> -n 10000 -R <name>_receiver.yaml <name>.yaml
   ```

   No failed realisations; energy balance closes; geometry looks right
   (`-g format=obj` or the app's 3D view).
   At least one receiver must request a flux map (`per_primitive`) on a
   finely meshed shape: the e2e test requires a map for every example, since
   the map is what a user looks for first in the 3D view.
4. Register it in `web/src/examples/index.js` (`id`, `title`, `scene`,
   `receivers`, `files`, `sun`, `realisations`). Files matching
   `*.{yaml,stl,json}` are bundled automatically; add the extension to the
   glob for other file types. The title follows the order of the others:
   kind of plant, name, size, number of mirrors (checked by the e2e test);
   put it with the plants of the same kind.
5. Add its `id` to the loop in `web/tests/e2e/smoke.mjs`.
6. Write its text in `web/src/examples/about.js`: what it is, what is
   simplified, things to try, origin and licence. It agrees with the header of
   the scene, and what it says to try has been run. Without it, the window
   shows the header.
7. Mention it in the README *Features* section if it shows something new.
8. Third-party scenes: check the license and credit the source in the header.
