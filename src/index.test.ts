import { describe, it, expect } from 'vitest';
import {
  EditOpSchema,
  PROTOCOL_VERSION,
  assignEids,
  buildEidIndex,
  isEditOp,
  parseEditOp,
  resolveEid,
} from './index.js';
import type { GltfDoc } from './index.js';
import { sampleDoc, sampleTransformOp } from './test/index.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('gltf_types', () => {
  it('exposes a protocol version', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(1);
  });

  describe('edit-op schema', () => {
    it('parses a valid op', () => {
      expect(parseEditOp(sampleTransformOp)).toEqual(sampleTransformOp);
    });

    it('rejects an unknown op kind', () => {
      expect(isEditOp({ k: 'node.nope', eid: 'x' })).toBe(false);
      expect(() => parseEditOp({ k: 'node.nope' })).toThrow();
    });

    it('rejects a malformed transform', () => {
      expect(
        EditOpSchema.safeParse({
          k: 'node.transform',
          eid: 'n',
          transform: { t: [1, 2], r: [0, 0, 0, 1], s: [1, 1, 1] },
        }).success
      ).toBe(false);
    });
  });

  describe('eid helpers', () => {
    it('assigns eids idempotently and resolves them', () => {
      const doc = clone(sampleDoc);
      assignEids(doc);
      assignEids(doc); // idempotent
      const idx = buildEidIndex(doc);
      expect(idx.get('node-1')).toEqual({ collection: 'nodes', index: 0 });
      expect(resolveEid(doc, 'mesh-1')?.name).toBe('CubeMesh');
    });

    it('fills eids where missing', () => {
      const doc: GltfDoc = { nodes: [{ name: 'A' }, { name: 'B' }] };
      assignEids(doc);
      expect(
        (doc.nodes ?? []).every((n) => typeof n.extras?.eid === 'string')
      ).toBe(true);
    });
  });
});
