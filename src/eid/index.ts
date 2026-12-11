import {
  EID_COLLECTIONS,
  type Eid,
  type EidCollection,
  type GltfDoc,
  type GltfElement,
} from '../document/index.js';

/**
 * Stable-id helpers. glTF refers to elements by array index, which is unstable
 * under insert/delete. We stamp a stable `eid` into each element's `extras.eid`
 * and resolve ops against it.
 */

/** Read an element's eid, if present. */
export const eidOf = (el: GltfElement | undefined): Eid | undefined =>
  el?.extras?.eid;

type MakeId = () => Eid;

// `crypto` is not in this package's TS lib set (types: []), so reference it defensively.
const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } })
  .crypto;

const defaultMakeId: MakeId = () =>
  // Prefer crypto.randomUUID when available; fall back to a simple unique id.
  typeof maybeCrypto?.randomUUID === 'function'
    ? maybeCrypto.randomUUID()
    : `eid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

/**
 * Assign an eid to every element in the eid-bearing collections that lacks one.
 * Mutates `doc` in place and returns it. Idempotent.
 */
export function assignEids(
  doc: GltfDoc,
  makeId: MakeId = defaultMakeId
): GltfDoc {
  for (const collection of EID_COLLECTIONS) {
    const arr = doc[collection] as GltfElement[] | undefined;
    if (!Array.isArray(arr)) continue;
    for (const el of arr) {
      if (!el.extras) el.extras = {};
      if (!el.extras.eid) el.extras.eid = makeId();
    }
  }
  return doc;
}

export interface EidLocation {
  collection: EidCollection;
  index: number;
}

/** Build a map from eid to its live `{collection, index}` location. */
export function buildEidIndex(doc: GltfDoc): Map<Eid, EidLocation> {
  const index = new Map<Eid, EidLocation>();
  for (const collection of EID_COLLECTIONS) {
    const arr = doc[collection] as GltfElement[] | undefined;
    if (!Array.isArray(arr)) continue;
    arr.forEach((el, i) => {
      const id = eidOf(el);
      if (id) index.set(id, { collection, index: i });
    });
  }
  return index;
}

/** Resolve an eid to its element, or undefined. */
export function resolveEid(doc: GltfDoc, eid: Eid): GltfElement | undefined {
  for (const collection of EID_COLLECTIONS) {
    const arr = doc[collection] as GltfElement[] | undefined;
    if (!Array.isArray(arr)) continue;
    const found = arr.find((el) => eidOf(el) === eid);
    if (found) return found;
  }
  return undefined;
}

// Plain glTF files may have no editor IDs. Normalize a baseline before either
// peer edits it, deriving identical IDs on browser and server during replay.
export function withSnapshotIds(doc: GltfDoc): GltfDoc {
  if (!EID_COLLECTIONS.some((c) => doc[c]?.some((el) => !el.extras?.eid)))
    return doc;
  const normalized = { ...doc };
  const used = new Set(buildEidIndex(doc).keys());
  for (const c of EID_COLLECTIONS) {
    if (!doc[c]) continue;
    normalized[c] = doc[c].map((el, i) => {
      if (el.extras?.eid) return el;
      let eid = 'gltf:' + c + ':' + i;
      while (used.has(eid)) eid += '-';
      used.add(eid);
      return { ...el, extras: { ...el.extras, eid } };
    });
  }
  return normalized;
}
