/**
 * @sudobility/gltf_types
 *
 * Generic glTF document model + edit-op schema (Zod). The shared vocabulary for
 * the Blender web viewer/editor stack. No Blender concepts — reusable for any
 * glTF tooling.
 */

/** Edit-op protocol version. Bumped on breaking op-schema changes. */
export const PROTOCOL_VERSION = 1;

export * from './document/index.js';
export * from './ops/index.js';
export * from './eid/index.js';
export * from './apply/index.js';
export * from './world/index.js';
