import type { EditOp, GltfDoc } from '../index.js';

/**
 * Test fixtures, exposed via the `@sudobility/gltf_types/test` subexport for
 * downstream packages to reuse.
 */

export const sampleTransformOp: EditOp = {
  k: 'node.transform',
  eid: 'node-1',
  transform: { t: [1, 2, 3], r: [0, 0, 0, 1], s: [1, 1, 1] },
};

export const sampleNodeCreateOp: EditOp = {
  k: 'node.create',
  eid: 'node-2',
  parent: null,
  name: 'Cube',
  transform: { t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1] },
};

export const sampleDoc: GltfDoc = {
  nodes: [{ name: 'Root', extras: { eid: 'node-1' } }],
  meshes: [{ name: 'CubeMesh', extras: { eid: 'mesh-1' } }],
  materials: [{ name: 'Mat', extras: { eid: 'mat-1' } }],
};
