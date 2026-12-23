// The scene editor of the Scene layout: solstice-gui (ADR 0012), loaded when
// first shown. The project stays the only state: the scene file goes to the
// editor when the layout is shown, and comes back at every edit (onEdit).
// No DOM built here but the message shown instead of the editor.

const load = async () => {
  const [{ mount }] = await Promise.all([import('solstice-gui'), import('solstice-gui/style.css')]);
  return mount;
};

/**
 * Files the editor gets next to the scene: what a scene refers to (STL,
 * PPM). Not the other YAML files: the scene is chosen in one place, the
 * Scene selector.
 */
export function sceneAssets(files) {
  const assets = Object.create(null);
  for (const [path, bytes] of Object.entries(files)) {
    if (!/\.ya?ml$/i.test(path)) assets[path] = bytes;
  }
  return assets;
}

const sameFiles = (a, b) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((n) => a[n] === b[n]);
};

/**
 * `element` holds the editor, `message` what is said when there is none.
 * `onEdit(path, text)` is called after every edit, undo and redo.
 * `loadMount` is replaced in tests. Returns { show, forget, markSaved }.
 */
export function createSceneEditor({ element, message, project, onEdit, loadMount = load }) {
  const decoder = new TextDecoder();
  let handle = null;
  let path = ''; // the scene in the editor
  let assets = null;
  let stale = false; // another project: even the same text is opened again
  let queue = Promise.resolve();

  const say = (text) => {
    message.textContent = text;
    message.hidden = !text;
    element.hidden = !!text;
  };

  async function sync() {
    const bytes = project.files[project.scene];
    if (!bytes) {
      // Nothing to say of a project still being restored.
      const empty = Object.keys(project.files).length === 0;
      say(empty ? '' : 'No scene file: choose one in the Scene selector of the Editor.');
      element.hidden = true;
      return;
    }
    if (!handle) say('Loading the scene editor…');
    const mount = handle ? null : await loadMount();
    // Read after the load: the project may have changed meanwhile.
    const scene = project.scene;
    if (!project.files[scene]) return sync();
    const yaml = { path: scene, text: decoder.decode(project.files[scene]) };
    const next = sceneAssets(project.files);
    say('');
    if (!handle) {
      handle = mount(element, {
        yaml,
        assets: next,
        runDir: '', // Solstice runs from the project root (solstice.worker.js)
        guardUnsaved: false, // the project is saved in the browser (storage.js)
        onChange: (change) => onEdit(change.path, change.text),
      });
      [path, assets, stale] = [scene, next, false];
      await handle.ready;
    } else if (stale || path !== scene || handle.getText() !== yaml.text) {
      [path, assets, stale] = [scene, next, false];
      // An edit of the file being replaced would come back over the new one.
      element.inert = true;
      try {
        await handle.setYaml(yaml, next);
      } finally {
        element.inert = false;
      }
    } else if (!sameFiles(assets, next)) {
      assets = next;
      await handle.setAssets(next); // text, undo history and selection kept
    }
  }

  return {
    /** The layout is shown, or the project changed under it: the editor follows. */
    show() {
      queue = queue.then(sync).catch((error) => {
        say(`The scene editor could not be loaded (${error.message}). Show it again to retry.`);
      });
      return queue;
    },
    /** Another project replaces this one: its undo history must not cross over. */
    forget() {
      stale = true;
    },
    /** The project is saved: clears the editor's unsaved mark. */
    markSaved() {
      handle?.markSaved();
    },
    get handle() {
      return handle;
    },
  };
}
