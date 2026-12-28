// The scene editor (solstice-gui, ADR 0012): the scene file edited as a tree,
// forms and a 3D view, in its own layout mode. The project stays the only
// state: every edit is handed to `onEdit`, and `sync` gives the editor the
// project as it is when the mode is shown. No live synchronisation with the
// text editor, one of the two being on screen at a time.
import { isYamlName } from './project.js';

const decoder = new TextDecoder();

/** Load solstice-gui (its own chunks: only when the mode is first shown). */
export async function loadSolsticeGui() {
  const [{ mount }] = await Promise.all([import('solstice-gui'), import('solstice-gui/style.css')]);
  return mount;
}

/**
 * The files the scene may refer to (STL, images…). The other YAML files are
 * left out: the scene is chosen in one place, the app's Scene selector.
 */
export function sceneAssets(files) {
  const assets = Object.create(null);
  for (const [path, bytes] of Object.entries(files)) if (!isYamlName(path)) assets[path] = bytes;
  return assets;
}

const sameAssets = (a, b) => {
  const paths = Object.keys(a);
  return paths.length === Object.keys(b).length && paths.every((path) => a[path] === b[path]);
};
const sameSun = (a, b) => a?.azimuth === b?.azimuth && a?.elevation === b?.elevation;

/**
 * The scene editor in `host`; `note` is shown instead of it when there is
 * nothing to edit. `onEdit(path, text)` is called after every edit, undo or
 * redo; `onSun(sun)` when the user sets the sun direction in the editor (null:
 * unset), returning whether the run form took it. `load` returns
 * solstice-gui's `mount` (replaced in tests). `unavailable()` says why the
 * editor cannot be used here, null if it can.
 */
export function createSceneEditor(
  host,
  note,
  { onEdit, onSun = () => false, load = loadSolsticeGui, unavailable = () => null },
) {
  let gui = null; // solstice-gui's handle, once mounted
  let wanted = null; // the project given by the last sync
  let mounting = null;
  // What the editor was given: { path, text, assets, sun }, its edits included.
  let given = null;
  let giving = false; // our own setSun, which solstice-gui reports too
  let stale = false; // another project: even the same text is opened again
  let opening = 0; // the last setYaml: the previous ones no longer count
  let opened = null; // settles when the editor holds the last text given
  // Solstice's errors in the scene file: { path, text, list, select }, for the
  // text it ran on; select: the first one's node, when the mode is next shown.
  let run = null;

  function show(message) {
    note.textContent = message;
    note.hidden = !message;
    host.hidden = Boolean(message);
  }

  /** Give the editor what changed, and only that: its undo history survives. */
  function update() {
    const { path, text, assets, sun } = wanted;
    if (stale || path !== given.path || text !== given.text) {
      // Until the new text is there, an edit would be one of the old text.
      opening += 1;
      const mine = opening;
      host.inert = true;
      const done = () => {
        if (mine === opening) host.inert = false;
      };
      opened = gui.setYaml({ path, text }, assets).then(done, done);
    } else if (!sameAssets(assets, given.assets)) {
      gui.setAssets(assets);
    }
    // The form's direction, when it changed: one set in the editor that the
    // form did not take stays, but not for another project; one unset there
    // comes back.
    if (stale || !sameSun(sun, given.sun) || (sun && !gui.getSun())) {
      giving = true;
      try {
        gui.setSun(sun);
      } finally {
        giving = false;
      }
    }
    given = wanted;
    stale = false;
  }

  /**
   * List the errors of the run in the editor, once it holds its text; none if
   * it is not the text Solstice ran on, whose lines they give.
   */
  async function listErrors({ reveal = false } = {}) {
    const mine = opening;
    await opened;
    if (mine !== opening) return; // another text since, with its own call
    const current = run && run.path === given.path && run.text === given.text;
    gui.setDiagnostics(current ? run.list : []);
    if (!current || !reveal || !run.select) return;
    run.select = false;
    const [first] = run.list;
    // The place itself, else the YAML nodes around it, innermost first.
    if (first) [first, ...first.by].some((e) => gui.selectAt(e.line, e.column) !== null);
  }

  async function mountEditor() {
    show('Loading the scene editor…');
    const mount = await load();
    if (!wanted) return;
    show('');
    given = wanted;
    stale = false;
    gui = mount(host, {
      yaml: { path: given.path, text: given.text },
      assets: given.assets,
      sun: given.sun,
      runDir: '', // the worker runs Solstice from the project's root
      guardUnsaved: false, // the app saves the project
      onChange({ path, text }) {
        given = { ...given, text };
        onEdit(path, text);
      },
      onSunChange(sun) {
        if (!giving && onSun(sun)) given = { ...given, sun };
      },
    });
    opened = gui.ready;
  }

  /**
   * Show the scene of the project: { files, scene }, with the sun direction of
   * the run, { azimuth, elevation } or null. To be called when the mode is
   * shown, and when the project is replaced while it is.
   */
  async function sync({ files, scene }, sun = null) {
    const reason = unavailable();
    if (reason) {
      show(reason);
      return;
    }
    const bytes = scene ? files[scene] : undefined;
    if (!bytes) {
      wanted = null;
      show('No scene file. Choose one as Scene in the Editor.');
      return;
    }
    wanted = { path: scene, text: decoder.decode(bytes), assets: sceneAssets(files), sun };
    if (!gui) {
      try {
        mounting ??= mountEditor();
        await mounting;
      } catch (error) {
        show(`The scene editor could not be loaded (${error.message}). Show it again to retry.`);
        return;
      } finally {
        mounting = null;
      }
    }
    if (!gui || !wanted) return;
    show('');
    update();
    await listErrors({ reveal: true });
  }

  return {
    sync,
    /** Another project replaces this one: its undo history must not cross over. */
    forget() {
      stale = true;
      run = null;
    },
    /**
     * The errors of a Solstice run (parseSolsticeErrors) in its scene file, of
     * content `bytes`: they replace those of the previous run. With `select`,
     * the node of the first one is selected when the mode is next shown.
     */
    showErrors(path, bytes, errors, { select = false } = {}) {
      const list = errors.filter((e) => e.file === path);
      run = { path, text: decoder.decode(bytes), list, select };
      if (gui) listErrors();
    },
    /**
     * Hand over what is typed and still waits for a pause: in a large scene,
     * solstice-gui reports it up to 0.5 s later (its followTyping option).
     */
    flush() {
      if (!gui || !given || host.inert) return; // inert: it holds another text
      const text = gui.getText();
      if (text === null || text === given.text) return;
      given = { ...given, text };
      onEdit(given.path, text);
    },
    /** The project was saved: the editor's "unsaved" mark goes. */
    saved: () => gui?.markSaved(),
    /** solstice-gui's handle (tests, debugging). */
    get gui() {
      return gui;
    },
  };
}
