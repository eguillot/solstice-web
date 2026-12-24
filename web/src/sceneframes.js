// Frames of the objects of a Solstice scene file, for the orientation marker
// of the flux map reader: where the local axes of each entity, and of each
// shape of its geometry, point in the scene. Read from the YAML (with the
// grammar the editor already uses) and composed as Solstice does
// (sanim_node.c, solstice_entity.c, solstice_object.c): an entity's
// transform is its rotation then its translation, in its parent's frame;
// `rotation: [a, b, c]` in degrees is Rx(a)·Ry(b)·Rz(c) (rsys
// d33_rotation). Entities under an `x_pivot` or a `zx_pivot` are turned by
// Solstice for each sun direction: their frame is not computed here (rule 1:
// no second implementation of Solstice), only flagged as moved by a pivot.
// No DOM.
import { yamlLanguage } from '@codemirror/lang-yaml';

/** Solstice's shapes, keys of an object of a geometry. */
const SHAPES = [
  'cuboid',
  'cylinder',
  'sphere',
  'plane',
  'parabol',
  'parabolic-cylinder',
  'hyperbol',
  'hemisphere',
  'quadricxy',
  'stl',
];

function scalar(text) {
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return Number(text);
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^(null|~)?$/i.test(text)) return null;
  return text;
}

function unquote(text) {
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'");
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(1, -1);
  }
}

/**
 * The value of a YAML document (the first of `text`): mappings as objects,
 * sequences as arrays, scalars as numbers, booleans, null or strings;
 * aliases resolved to their anchored value, `<<` merge keys applied. Throws
 * on a syntax error.
 */
export function parseYaml(text) {
  const tree = yamlLanguage.parser.parse(text);
  const anchors = new Map();
  const src = (node) => text.slice(node.from, node.to);
  const children = (node) => {
    const out = [];
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.type.isError) throw new SyntaxError(`YAML syntax error at offset ${c.from}`);
      if (c.name !== 'Comment') out.push(c);
    }
    return out;
  };
  const value = (node) => {
    if (!node) return null;
    switch (node.name) {
      case 'Anchored': {
        const [anchor, ...rest] = children(node);
        const v = value(rest[0]);
        anchors.set(src(anchor).slice(1), v);
        return v;
      }
      case 'Alias': {
        const name = src(node).slice(1);
        if (!anchors.has(name)) throw new SyntaxError(`Unknown alias *${name}`);
        return anchors.get(name);
      }
      case 'Tagged':
        return value(children(node).at(-1));
      // One name for every plain scalar before @lezer/yaml 1.1, one per type
      // since (AUD-18); scalar() decides the type from the text in both.
      case 'Literal':
      case 'IntLiteral':
      case 'FloatLiteral':
      case 'BoolLiteral':
      case 'NullLiteral':
        return scalar(src(node).trim());
      case 'QuotedLiteral':
        return unquote(src(node));
      case 'BlockLiteral':
        return children(node)
          .filter((c) => c.name === 'BlockLiteralContent')
          .map(src)
          .join('');
      case 'BlockSequence':
      case 'FlowSequence':
        return children(node)
          .filter((c) => c.name === 'Item')
          .map((item) => value(children(item)[0]));
      case 'BlockMapping':
      case 'FlowMapping': {
        const out = {};
        for (const pair of children(node).filter((c) => c.name === 'Pair')) {
          const parts = children(pair);
          const key = parts.find((c) => c.name === 'Key');
          const colon = parts.findIndex((c) => c.name === ':');
          const v = colon >= 0 ? value(parts[colon + 1]) : null;
          const k = key ? value(children(key)[0]) : null;
          if (k === '<<') {
            for (const m of Array.isArray(v) ? v : [v]) Object.assign(out, m);
          } else out[String(k)] = v;
        }
        return out;
      }
      case 'Item':
      case 'Key':
        return value(children(node)[0]);
      default:
        throw new SyntaxError(`Unexpected YAML node ${node.name}`);
    }
  };
  const top = tree.topNode;
  const doc = children(top).find((c) => c.name === 'Document');
  if (!doc) return null;
  return value(children(doc)[0]);
}

// 3×3 matrices as arrays of rows; a frame is { R, t }: x_parent = R x + t.
const mul = (a, b) =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const apply = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
const IDENTITY = {
  R: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  t: [0, 0, 0],
};

/** Solstice's rotation [a, b, c] (degrees): Rx(a)·Ry(b)·Rz(c). */
export function solsticeRotation([a = 0, b = 0, c = 0] = []) {
  const [c1, c2, c3] = [a, b, c].map((d) => Math.cos((d * Math.PI) / 180));
  const [s1, s2, s3] = [a, b, c].map((d) => Math.sin((d * Math.PI) / 180));
  // rsys d33_rotation, column-major there, rows here.
  return [
    [c2 * c3, -c2 * s3, s2],
    [c1 * s3 + c3 * s1 * s2, c1 * c3 - s1 * s2 * s3, -c2 * s1],
    [s1 * s3 - c1 * c3 * s2, c1 * s2 * s3 + c3 * s1, c1 * c2],
  ];
}

function local(transform) {
  const t = transform?.translation;
  return {
    R: solsticeRotation(transform?.rotation),
    t: Array.isArray(t) ? [0, 1, 2].map((k) => Number(t[k]) || 0) : [0, 0, 0],
  };
}

/** `parent` then `child`: the child's frame in the parent's parent. */
const compose = (parent, child) => ({
  R: mul(parent.R, child.R),
  t: apply(parent.R, child.t).map((v, k) => v + parent.t[k]),
});

/**
 * Frames of the entities of a parsed scene (parseYaml), by path (the
 * receiver names of Solstice: `parent.child.grandchild`): { name, path,
 * parent (path or null), frame ({ R, t }: local axes are the columns of R;
 * null when moved by a pivot), pivot (the path of the pivot that moves it,
 * itself included, or null), objects: [{ shape, frame }] (the shapes of its
 * geometry) }.
 */
export function sceneFrames(scene) {
  const out = new Map();
  const visit = (entity, parent, parentFrame, pivot) => {
    if (!entity || typeof entity !== 'object' || entity.name === undefined) return;
    const path = parent ? `${parent}.${entity.name}` : String(entity.name);
    const own = entity.x_pivot || entity.zx_pivot ? path : null;
    const moved = pivot ?? own;
    const frame = moved || !parentFrame ? null : compose(parentFrame, local(entity.transform));
    const geometry = Array.isArray(entity.geometry) ? entity.geometry : [];
    const objects = geometry
      .filter((o) => o && typeof o === 'object')
      .map((o) => ({
        shape: SHAPES.find((s) => o[s] !== undefined) ?? 'shape',
        frame: frame && compose(frame, local(o.transform)),
      }));
    out.set(path, { name: String(entity.name), path, parent, frame, pivot: moved, objects });
    // Children below a pivot are moved by it.
    for (const child of Array.isArray(entity.children) ? entity.children : [])
      visit(child, path, frame ?? (moved ? null : parentFrame), moved);
  };
  for (const item of Array.isArray(scene) ? scene : []) {
    if (item && typeof item === 'object' && item.entity) visit(item.entity, null, IDENTITY, null);
  }
  return out;
}

/**
 * Frames to offer for the receiver `path`, from the receiver up to the
 * scene: its shapes, then the entity and each parent. [{ label, axes (the
 * three local axes in the scene, or null when moved by a pivot), note }].
 */
export function receiverFrames(frames, path) {
  const out = [];
  let entity = frames.get(path);
  if (!entity) return out;
  const axes = (frame) => frame && [0, 1, 2].map((k) => frame.R.map((row) => row[k]));
  const note = (e) => (e.pivot ? `moved by the pivot ${e.pivot}` : null);
  entity.objects.forEach((o, i) => {
    const several = entity.objects.length > 1 ? ` ${i + 1}` : '';
    out.push({
      label: `${entity.name}: its ${o.shape}${several}`,
      axes: axes(o.frame),
      note: note(entity),
    });
  });
  while (entity) {
    out.push({ label: entity.name, axes: axes(entity.frame), note: note(entity) });
    entity = entity.parent ? frames.get(entity.parent) : null;
  }
  return out;
}
