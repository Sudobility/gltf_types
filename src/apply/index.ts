/**
 * Pure, immutable glTF edit-op reducer: apply an {@link EditOp} to a document
 * and return a new document. Framework-free — it depends only on this package's
 * own document/ops/eid modules, so both the client state layer
 * (`@sudobility/blender_lib`) and the authoritative server
 * (`@sudobility/blender_api`) apply the *same* ops the *same* way. Keeping a
 * single reducer here is what guarantees an optimistic client never diverges
 * from a server snapshot it later fetches.
 *
 * This scaffold implements the common object-level ops; mesh/animation ops
 * follow the same pattern (resolve eid → mutate a clone → return). Ops it does
 * not yet model are returned unchanged, so a client can still fast-forward to a
 * server snapshot.
 */
import type { GltfDoc } from '../document/index.js';
import type { EditOp } from '../ops/index.js';
import { resolveEid } from '../eid/index.js';

function cloneDoc(doc: GltfDoc): GltfDoc {
  return JSON.parse(JSON.stringify(doc)) as GltfDoc;
}

export function applyOp(doc: GltfDoc, op: EditOp): GltfDoc {
  const next = cloneDoc(doc);

  switch (op.k) {
    case 'node.transform': {
      const node = resolveEid(next, op.eid) as
        | { translation?: number[]; rotation?: number[]; scale?: number[] }
        | undefined;
      if (node) {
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
      next.nodes ??= [];
      next.nodes.push({
        name: op.name,
        extras: { eid: op.eid },
        ...(op.transform
          ? {
              translation: [...op.transform.t],
              rotation: [...op.transform.r],
              scale: [...op.transform.s],
            }
          : {}),
      });
      return next;
    }
    case 'node.delete': {
      if (Array.isArray(next.nodes)) {
        next.nodes = next.nodes.filter(
          (n) => (n.extras as { eid?: string } | undefined)?.eid !== op.eid
        );
      }
      return next;
    }
    case 'material.setParam': {
      const mat = resolveEid(next, op.eid) as
        Record<string, unknown> | undefined;
      if (mat) mat[op.path] = op.value;
      return next;
    }
    default:
      return next;
  }
}

export function applyOps(doc: GltfDoc, ops: readonly EditOp[]): GltfDoc {
  return ops.reduce(applyOp, doc);
}
