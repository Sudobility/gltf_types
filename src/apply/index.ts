/**
 * Pure, immutable glTF edit-op reducer: apply an {@link EditOp} to a document
 * and return a new document. Framework-free — it depends only on this package's
 * own document/ops/eid modules, so both the client state layer
 * (`@sudobility/blender_lib`) and the authoritative server
 * (`@sudobility/blender_api`) apply the *same* ops the *same* way. Keeping a
 * single reducer here is what guarantees an optimistic client never diverges
 * from a server snapshot it later fetches.
 *
 * glTF refers to nodes by array index, so `scenes[].nodes` and `node.children`
 * hold indices, not eids. The hierarchy ops here keep those index references
 * consistent: creating or duplicating a node registers it under a parent (or a
 * scene root) so it actually renders, and deleting a node (with its subtree)
 * re-indexes every surviving reference instead of leaving dangling indices.
 *
 * It is deterministic: given the same document and op it always produces the
 * same result (no random ids — a deep duplicate derives child eids from the new
 * root eid), which is what lets the client and server stay byte-for-byte in
 * agreement. Ops it does not yet model (mesh/animation, reparent) are returned
 * unchanged, so a client can still fast-forward to a server snapshot.
 */
import type { GltfDoc } from '../document/index.js';
import {
  applyMotionEdit,
  flushMotionEdits,
  remapAnimationNodes,
} from '../world/index.js';
import type { EditOp } from '../ops/index.js';
import { eidOf, resolveEid, withSnapshotIds } from '../eid/index.js';

/** Loose structural views of the glTF records this reducer touches. */
interface NodeRec {
  name?: string;
  children?: number[];
  extras?: { eid?: string; [k: string]: unknown };
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  [k: string]: unknown;
}
interface SceneRec {
  nodes?: number[];
  [k: string]: unknown;
}

function cloneDoc(doc: GltfDoc): GltfDoc {
  return JSON.parse(JSON.stringify(doc)) as GltfDoc;
}

function nodesOf(doc: GltfDoc): NodeRec[] | undefined {
  return Array.isArray(doc.nodes) ? (doc.nodes as NodeRec[]) : undefined;
}

function scenesOf(doc: GltfDoc): SceneRec[] | undefined {
  return Array.isArray(doc.scenes) ? (doc.scenes as SceneRec[]) : undefined;
}

/** Index of the node carrying `eid`, or -1. */
function nodeIndexByEid(doc: GltfDoc, eid: string): number {
  const nodes = nodesOf(doc);
  if (!nodes) return -1;
  return nodes.findIndex((n) => n.extras?.eid === eid);
}

/** Ensure the active scene exists and return it (creating scenes as needed). */
function ensureActiveScene(doc: GltfDoc): SceneRec {
  const sceneIdx = typeof doc.scene === 'number' ? (doc.scene as number) : 0;
  if (!Array.isArray(doc.scenes)) doc.scenes = [];
  const scenes = doc.scenes as SceneRec[];
  while (scenes.length <= sceneIdx) scenes.push({ nodes: [] });
  const scene = scenes[sceneIdx] as SceneRec;
  if (!Array.isArray(scene.nodes)) scene.nodes = [];
  if (typeof doc.scene !== 'number') doc.scene = sceneIdx;
  return scene;
}

/** Register a node index as a child of `srcIdx`'s parent, else a scene root. */
function registerSibling(doc: GltfDoc, newIdx: number, srcIdx: number): void {
  const nodes = nodesOf(doc);
  const parent = nodes?.find(
    (n) => Array.isArray(n.children) && n.children.includes(srcIdx)
  );
  if (parent) {
    parent.children = [...(parent.children ?? []), newIdx];
    return;
  }
  const scene = scenesOf(doc)?.find(
    (s) => Array.isArray(s.nodes) && s.nodes.includes(srcIdx)
  );
  if (scene) {
    scene.nodes = [...(scene.nodes ?? []), newIdx];
    return;
  }
  const active = ensureActiveScene(doc);
  active.nodes = [...(active.nodes ?? []), newIdx];
}

/** Register a freshly created node under `parentEid`, or at a scene root. */
function registerUnder(
  doc: GltfDoc,
  newIdx: number,
  parentEid: string | null
): void {
  if (parentEid === null) {
    const active = ensureActiveScene(doc);
    active.nodes = [...(active.nodes ?? []), newIdx];
    return;
  }
  const parentIdx = nodeIndexByEid(doc, parentEid);
  const nodes = nodesOf(doc);
  if (parentIdx < 0 || !nodes) {
    const active = ensureActiveScene(doc);
    active.nodes = [...(active.nodes ?? []), newIdx];
    return;
  }
  const parent = nodes[parentIdx];
  if (!parent) {
    const active = ensureActiveScene(doc);
    active.nodes = [...(active.nodes ?? []), newIdx];
    return;
  }
  parent.children = [...(parent.children ?? []), newIdx];
}

/**
 * Remap every node-index reference (`scenes[].nodes`, `node.children`) through
 * `map`; a `null` result drops that reference (the node was deleted).
 */
function remapNodeRefs(
  doc: GltfDoc,
  map: (old: number) => number | null
): void {
  const nodes = nodesOf(doc);
  if (nodes) {
    for (const n of nodes) {
      if (Array.isArray(n.children)) {
        const next = n.children.map(map).filter((x): x is number => x !== null);
        if (next.length > 0) n.children = next;
        else delete n.children;
      }
    }
  }
  const scenes = scenesOf(doc);
  if (scenes) {
    for (const s of scenes) {
      if (Array.isArray(s.nodes)) {
        s.nodes = s.nodes.map(map).filter((x): x is number => x !== null);
      }
    }
  }
}

function reduceOp(next: GltfDoc, op: EditOp, dirty: Set<string>): GltfDoc {
  switch (op.k) {
    case 'node.transform': {
      const node = resolveEid(next, op.eid) as NodeRec | undefined;
      if (node) {
        delete node.matrix;
        node.translation = [...op.transform.t];
        node.rotation = [...op.transform.r];
        node.scale = [...op.transform.s];
      }
      return next;
    }
    case 'node.rename': {
      const node = resolveEid(next, op.eid);
      if (node) node.name = op.name;
      return next;
    }
    case 'node.create': {
      if (nodeIndexByEid(next, op.eid) >= 0) return next;
      if (!Array.isArray(next.nodes)) next.nodes = [];
      const nodes = next.nodes as NodeRec[];
      const node: NodeRec = { extras: { eid: op.eid } };
      if (op.name !== undefined) node.name = op.name;
      if (op.mesh !== undefined) {
        const meshIdx = indexInCollection(next, 'meshes', op.mesh);
        if (meshIdx >= 0) node.mesh = meshIdx;
      }
      if (op.camera !== undefined) {
        const cameras = (next.cameras ??= []);
        let camera = cameras.findIndex((c) => c.extras?.eid === op.camera);
        if (camera < 0) {
          camera = cameras.length;
          cameras.push({
            type: 'perspective',
            name: op.name,
            extras: { eid: op.camera },
            perspective: { yfov: Math.PI / 3, znear: 0.01 },
          });
        }
        node.camera = camera;
      }
      if (op.transform) {
        node.translation = [...op.transform.t];
        node.rotation = [...op.transform.r];
        node.scale = [...op.transform.s];
      }
      nodes.push(node);
      registerUnder(next, nodes.length - 1, op.parent);
      return next;
    }
    case 'node.duplicate': {
      const nodes = nodesOf(next);
      if (!nodes) return next;
      const srcIdx = nodeIndexByEid(next, op.eid);
      if (srcIdx < 0) return next;

      if (!op.deep) {
        const copy = JSON.parse(JSON.stringify(nodes[srcIdx])) as NodeRec;
        copy.extras = { ...(copy.extras ?? {}), eid: op.newEid };
        // A shallow copy duplicates only this node; it must not re-reference the
        // original's children (that would give a child two parents).
        delete copy.children;
        nodes.push(copy);
        registerSibling(next, nodes.length - 1, srcIdx);
        return next;
      }

      // Deep: duplicate the whole subtree, deriving child eids from newEid so
      // the result is deterministic and collision-free across client/server.
      const subtree: number[] = [];
      const visit = (i: number) => {
        subtree.push(i);
        const ch = nodes[i]?.children;
        if (Array.isArray(ch)) ch.forEach(visit);
      };
      visit(srcIdx);
      const base = nodes.length;
      const oldToNew = new Map<number, number>();
      subtree.forEach((oldIdx, k) => oldToNew.set(oldIdx, base + k));
      for (const oldIdx of subtree) {
        const copy = JSON.parse(JSON.stringify(nodes[oldIdx])) as NodeRec;
        const origEid = eidOf(nodes[oldIdx]);
        copy.extras = {
          ...(copy.extras ?? {}),
          eid:
            oldIdx === srcIdx
              ? op.newEid
              : `${op.newEid}/${origEid ?? String(oldIdx)}`,
        };
        if (Array.isArray(copy.children)) {
          copy.children = copy.children.map((ci) => oldToNew.get(ci) ?? ci);
        }
        nodes.push(copy);
      }
      registerSibling(next, base, srcIdx);
      return next;
    }
    case 'node.delete': {
      const nodes = nodesOf(next);
      if (!nodes) return next;
      const rootIdx = nodeIndexByEid(next, op.eid);
      if (rootIdx < 0) return next;

      // Delete the node and its whole subtree.
      const toDelete = new Set<number>();
      const collect = (i: number) => {
        if (toDelete.has(i)) return;
        toDelete.add(i);
        const ch = nodes[i]?.children;
        if (Array.isArray(ch)) ch.forEach(collect);
      };
      collect(rootIdx);

      const survivors = nodes.map((_, i) => i).filter((i) => !toDelete.has(i));
      const remap = new Map<number, number>();
      survivors.forEach((old, newI) => remap.set(old, newI));
      next.nodes = survivors.map((old) => nodes[old] as NodeRec);
      remapAnimationNodes(next, remap);
      remapNodeRefs(next, (old) =>
        remap.has(old) ? (remap.get(old) as number) : null
      );
      return next;
    }
    case 'material.setParam': {
      const mat = resolveEid(next, op.eid) as
        Record<string, unknown> | undefined;
      if (mat) setMaterialParam(mat, op.path, op.value);
      return next;
    }
    default:
      applyMotionEdit(next, op, dirty);
      return next;
  }
}

/** Resolve an eid to its index within a named eid-bearing collection, or -1. */
function indexInCollection(
  doc: GltfDoc,
  collection: 'meshes' | 'materials' | 'cameras',
  eid: string
): number {
  const arr = doc[collection];
  if (!Array.isArray(arr)) return -1;
  return (arr as { extras?: { eid?: string } }[]).findIndex(
    (el) => el.extras?.eid === eid
  );
}

/**
 * Write a PBR parameter. The common metallic-roughness factors live under
 * `pbrMetallicRoughness` in glTF; a bare path writes there, while a dotted or
 * top-level path (e.g. `emissiveFactor`) writes at the material root.
 */
const PBR_FACTORS = new Set([
  'baseColorFactor',
  'metallicFactor',
  'roughnessFactor',
]);
function setMaterialParam(
  mat: Record<string, unknown>,
  path: string,
  value: unknown
): void {
  if (PBR_FACTORS.has(path)) {
    const pbr =
      (mat.pbrMetallicRoughness as Record<string, unknown> | undefined) ?? {};
    pbr[path] = value;
    mat.pbrMetallicRoughness = pbr;
    return;
  }
  mat[path] = value;
}

export function applyOps(doc: GltfDoc, ops: readonly EditOp[]): GltfDoc {
  const baseline = withSnapshotIds(doc);
  if (!ops.length) return baseline;
  const next = cloneDoc(baseline);
  const dirty = new Set<string>();
  for (const op of ops) reduceOp(next, op, dirty);
  flushMotionEdits(next, dirty);
  return next;
}

export function applyOp(doc: GltfDoc, op: EditOp): GltfDoc {
  return applyOps(doc, [op]);
}
