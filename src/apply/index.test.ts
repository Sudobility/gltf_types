import { describe, it, expect } from 'vitest';
import type { EditOp } from '../ops/index.js';
import type { GltfDoc } from '../document/index.js';
import { applyOp, applyOps } from './index.js';

const baseline = (): GltfDoc => ({
  nodes: [
    { name: 'Cube', extras: { eid: 'n-cube' } },
    { name: 'Light', extras: { eid: 'n-light' } },
  ],
  materials: [{ name: 'Mat', extras: { eid: 'm-1' } }],
});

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

  it('sets a material parameter by path', () => {
    const doc = applyOp(baseline(), {
      k: 'material.setParam',
      eid: 'm-1',
      path: 'roughnessFactor',
      value: 0.25,
    });
    const mat = doc.materials?.find((m) => m.extras?.eid === 'm-1') as {
      roughnessFactor?: number;
    };
    expect(mat.roughnessFactor).toBe(0.25);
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
