import { describe, it, expect } from 'vitest';
import type { EditOp } from '../ops/index.js';
import type { GltfDoc } from '../document/index.js';
import { applyOp, applyOps } from './index.js';

const baseline = (): GltfDoc => ({
  scene: 0,
  scenes: [{ nodes: [0, 1] }],
  nodes: [
    { name: 'Cube', mesh: 0, extras: { eid: 'n-cube' } },
    { name: 'Light', extras: { eid: 'n-light' } },
  ],
  meshes: [{ name: 'Cube', extras: { eid: 'm-cube' } }],
  materials: [{ name: 'Mat', extras: { eid: 'm-1' } }],
});

/** A two-level hierarchy: parent 'p' with child 'c' (indices via children). */
const hierarchy = (): GltfDoc => ({
  scene: 0,
  scenes: [{ nodes: [0, 2] }],
  nodes: [
    { name: 'Parent', children: [1], extras: { eid: 'p' } },
    { name: 'Child', extras: { eid: 'c' } },
    { name: 'Other', extras: { eid: 'o' } },
  ],
});

type NodeView = {
  name?: string;
  mesh?: number;
  children?: number[];
  extras?: { eid?: string };
};
const nodeByEid = (doc: GltfDoc, eid: string) =>
  (doc.nodes as NodeView[]).find((n) => n.extras?.eid === eid);
const idxByEid = (doc: GltfDoc, eid: string) =>
  (doc.nodes as NodeView[]).findIndex((n) => n.extras?.eid === eid);
const sceneRoots = (doc: GltfDoc): number[] =>
  (doc.scenes as { nodes: number[] }[])[0]?.nodes ?? [];

const transform = (eid: string, x: number): EditOp => ({
  k: 'node.transform',
  eid,
  transform: { t: [x, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1] },
});

describe('applyOp', () => {
  it('sets a node transform without mutating the input', () => {
    const doc = baseline();
    const next = applyOp(doc, transform('n-cube', 3));
    const moved = next.nodes?.find((n) => n.extras?.eid === 'n-cube') as {
      translation?: number[];
    };
    expect(moved.translation).toEqual([3, 0, 0]);
    expect(
      (
        doc.nodes?.find((n) => n.extras?.eid === 'n-cube') as {
          translation?: number[];
        }
      ).translation
    ).toBeUndefined();
  });

  it('renames, creates, and deletes nodes', () => {
    let doc = baseline();
    doc = applyOp(doc, { k: 'node.rename', eid: 'n-light', name: 'Sun' });
    expect(doc.nodes?.find((n) => n.extras?.eid === 'n-light')?.name).toBe(
      'Sun'
    );

    doc = applyOp(doc, {
      k: 'node.create',
      eid: 'n-new',
      parent: null,
      name: 'New',
    });
    expect(doc.nodes?.some((n) => n.extras?.eid === 'n-new')).toBe(true);

    doc = applyOp(doc, { k: 'node.delete', eid: 'n-cube' });
    expect(doc.nodes?.some((n) => n.extras?.eid === 'n-cube')).toBe(false);
  });

  it('registers a created root node in the active scene', () => {
    const doc = applyOp(baseline(), {
      k: 'node.create',
      eid: 'n-new',
      parent: null,
      name: 'New',
    });
    const idx = idxByEid(doc, 'n-new');
    expect(sceneRoots(doc)).toContain(idx);
  });

  it('registers a created child under its parent', () => {
    const doc = applyOp(hierarchy(), {
      k: 'node.create',
      eid: 'n-kid',
      parent: 'p',
      name: 'Kid',
    });
    const kidIdx = idxByEid(doc, 'n-kid');
    expect(nodeByEid(doc, 'p')?.children).toContain(kidIdx);
    // Not added as a scene root.
    expect(sceneRoots(doc)).not.toContain(kidIdx);
  });

  it('resolves a created node mesh eid to its array index', () => {
    const doc = applyOp(baseline(), {
      k: 'node.create',
      eid: 'n-inst',
      parent: null,
      mesh: 'm-cube',
      name: 'Inst',
    });
    expect(nodeByEid(doc, 'n-inst')?.mesh).toBe(0);
  });

  it('sets a PBR factor under pbrMetallicRoughness (glTF-correct)', () => {
    const doc = applyOp(baseline(), {
      k: 'material.setParam',
      eid: 'm-1',
      path: 'roughnessFactor',
      value: 0.25,
    });
    const mat = doc.materials?.find((m) => m.extras?.eid === 'm-1') as {
      pbrMetallicRoughness?: { roughnessFactor?: number };
      roughnessFactor?: number;
    };
    expect(mat.pbrMetallicRoughness?.roughnessFactor).toBe(0.25);
    expect(mat.roughnessFactor).toBeUndefined();
  });

  it('sets a non-PBR material param at the material root', () => {
    const doc = applyOp(baseline(), {
      k: 'material.setParam',
      eid: 'm-1',
      path: 'emissiveFactor',
      value: [1, 0, 0],
    });
    const mat = doc.materials?.find((m) => m.extras?.eid === 'm-1') as {
      emissiveFactor?: number[];
    };
    expect(mat.emissiveFactor).toEqual([1, 0, 0]);
  });

  it('returns the doc unchanged for an unmodeled op', () => {
    const doc = baseline();
    const next = applyOp(doc, {
      k: 'mesh.normals.recompute',
      primitive: 'p-1',
    });
    expect(next).toEqual(doc);
  });
});

describe('node.duplicate', () => {
  it('shallow-duplicates a node as a sibling, sharing its mesh', () => {
    const doc = applyOp(baseline(), {
      k: 'node.duplicate',
      eid: 'n-cube',
      newEid: 'n-cube-2',
      deep: false,
    });
    const copy = nodeByEid(doc, 'n-cube-2');
    expect(copy).toBeTruthy();
    expect(copy?.mesh).toBe(0); // shares the source mesh (instancing)
    const copyIdx = idxByEid(doc, 'n-cube-2');
    // Registered in the same scene root list as the source.
    expect(sceneRoots(doc)).toContain(copyIdx);
  });

  it('shallow duplicate does not re-reference the source children', () => {
    const doc = applyOp(hierarchy(), {
      k: 'node.duplicate',
      eid: 'p',
      newEid: 'p2',
      deep: false,
    });
    expect(nodeByEid(doc, 'p2')?.children).toBeUndefined();
    // The original child still has exactly one parent.
    const parents = (doc.nodes as NodeView[]).filter((n) =>
      n.children?.includes(idxByEid(doc, 'c'))
    );
    expect(parents).toHaveLength(1);
  });

  it('deep-duplicates a subtree with derived child eids and remapped indices', () => {
    const doc = applyOp(hierarchy(), {
      k: 'node.duplicate',
      eid: 'p',
      newEid: 'p2',
      deep: true,
    });
    const root = nodeByEid(doc, 'p2');
    expect(root).toBeTruthy();
    // Deep copy got its own child, with a derived eid.
    const childCopy = nodeByEid(doc, 'p2/c');
    expect(childCopy).toBeTruthy();
    const childCopyIdx = idxByEid(doc, 'p2/c');
    expect(root?.children).toEqual([childCopyIdx]);
    // The copied child points at the copy, not the original child index.
    expect(root?.children).not.toContain(idxByEid(doc, 'c'));
  });
});

describe('node.delete keeps index references intact', () => {
  it('re-indexes scene roots and children after deleting a node', () => {
    // Delete node 0 ('n-cube'); 'n-light' shifts from index 1 to 0, and the
    // scene root list must follow — the naive filter would leave [0,1].
    const doc = applyOp(baseline(), { k: 'node.delete', eid: 'n-cube' });
    expect(doc.nodes).toHaveLength(1);
    const lightIdx = idxByEid(doc, 'n-light');
    expect(lightIdx).toBe(0);
    expect(sceneRoots(doc)).toEqual([lightIdx]);
  });

  it('deletes a whole subtree and drops its references', () => {
    const doc = applyOp(hierarchy(), { k: 'node.delete', eid: 'p' });
    // Parent and child gone; only 'o' remains.
    expect(nodeByEid(doc, 'p')).toBeUndefined();
    expect(nodeByEid(doc, 'c')).toBeUndefined();
    expect(nodeByEid(doc, 'o')).toBeTruthy();
    const oIdx = idxByEid(doc, 'o');
    expect(sceneRoots(doc)).toEqual([oIdx]);
    // No surviving child array references a stale index.
    for (const n of doc.nodes as NodeView[]) {
      for (const ci of n.children ?? []) {
        expect(ci).toBeLessThan((doc.nodes as NodeView[]).length);
      }
    }
  });
});

describe('applyOps', () => {
  it('folds a sequence in order (last write wins per node)', () => {
    const doc = applyOps(baseline(), [
      transform('n-cube', 1),
      transform('n-cube', 9),
    ]);
    const n = doc.nodes?.find((x) => x.extras?.eid === 'n-cube') as {
      translation?: number[];
    };
    expect(n.translation).toEqual([9, 0, 0]);
  });
});
