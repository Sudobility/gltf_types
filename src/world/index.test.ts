import { describe, it, expect } from 'vitest';
import {
  applyOps,
  type GltfDoc,
  type EditOp,
  poseKeyOps,
  zoomKeyOp,
  worldTracks,
} from '../index.js';

describe('world timeline snapshots', () => {
  const baseline: GltfDoc = {
    asset: { version: '2.0' },
    nodes: [{ extras: { eid: 'car' } }],
    scene: 0,
    scenes: [{ nodes: [0] }],
  };
  const ops: EditOp[] = [
    { k: 'node.create', eid: 'rig', parent: null },
    { k: 'node.create', eid: 'lens', parent: 'rig', camera: 'glass' },
    ...poseKeyOps('car', 'translation', 24, [4, 0, 0]),
    ...poseKeyOps('car', 'translation', 0, [0, 0, 0]),
    ...poseKeyOps('rig', 'translation', 24, [2, 0, 0]),
    ...poseKeyOps('lens', 'rotation', 24, [0, 1, 0, 0]),
    zoomKeyOp('glass', 24, 0.65),
  ];
  it('writes all four independent channels to a reloadable glTF, preserving the original', () => {
    const snapshot = JSON.parse(JSON.stringify(applyOps(baseline, ops)));
    expect(baseline.nodes).toHaveLength(1);
    expect(snapshot.nodes[1].children).toEqual([2]);
    expect(snapshot.nodes[2].camera).toBe(0);
    expect(
      snapshot.animations[0].channels.map((c: { target: unknown }) => c.target)
    ).toEqual([
      { node: 0, path: 'translation' },
      { node: 1, path: 'translation' },
      { node: 2, path: 'rotation' },
      {
        path: 'pointer',
        extensions: {
          KHR_animation_pointer: { pointer: '/cameras/0/perspective/yfov' },
        },
      },
    ]);
    expect(snapshot.accessors[0].max).toEqual([1]);
    expect(worldTracks(snapshot)[0]?.keys.map((k) => k.frame)).toEqual([0, 24]);
    expect(applyOps(applyOps(baseline, ops.slice(0, 4)), ops.slice(4))).toEqual(
      snapshot
    );
  });
  it('overwrites a key in place and remaps surviving animation targets after deletion', () => {
    const doc = applyOps(baseline, ops);
    const edited = applyOps(doc, [
      ...poseKeyOps('rig', 'translation', 24, [9, 0, 0]),
      { k: 'node.delete', eid: 'car' },
    ]);
    expect(worldTracks(edited).find((t) => t.target === 'rig')?.keys).toEqual([
      { frame: 24, value: [9, 0, 0] },
    ]);
    expect(edited.buffers).toHaveLength(4);
    expect(edited.animations?.[0]?.channels).toMatchObject([
      { target: { node: 0 } },
      { target: { node: 1 } },
      { target: { path: 'pointer' } },
    ]);
  });
});
