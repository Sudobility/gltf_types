import { z } from 'zod';

/**
 * Generic glTF document model overlays used by the edit-op schema.
 *
 * We do not re-type the whole glTF 2.0 spec here — only the pieces ops reference.
 * Elements are addressed by a stable {@link Eid} stored in each element's
 * `extras.eid` (see ../eid), because glTF array indices are unstable under
 * insert/delete.
 */

/** Stable edit id, stored in an element's `extras.eid`. */
export type Eid = string;
export const EidSchema = z.string().min(1);

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

/** glTF rotation is a quaternion [x, y, z, w]. */
export const QuatSchema = z.tuple([
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);
export type Quat = z.infer<typeof QuatSchema>;

/** Decomposed node transform (glTF TRS, Y-up, quaternion rotation). */
export const NodeTransformSchema = z.object({
  t: Vec3Schema,
  r: QuatSchema,
  s: Vec3Schema,
});
export type NodeTransform = z.infer<typeof NodeTransformSchema>;

/** glTF vertex attribute semantics we operate on. */
export const AttrNameSchema = z.enum([
  'POSITION',
  'NORMAL',
  'TANGENT',
  'TEXCOORD_0',
  'TEXCOORD_1',
  'COLOR_0',
  'JOINTS_0',
  'WEIGHTS_0',
]);
export type AttrName = z.infer<typeof AttrNameSchema>;

/** Animation sampler interpolation. */
export const InterpSchema = z.enum(['LINEAR', 'STEP', 'CUBICSPLINE']);
export type Interp = z.infer<typeof InterpSchema>;

/**
 * A PBR metallic-roughness parameter path, e.g. `baseColorFactor`,
 * `metallicFactor`, `roughnessFactor`, `emissiveFactor`. Kept open as a string
 * so KHR material extension paths can be addressed too.
 */
export const MaterialPathSchema = z.string().min(1);
export type MaterialPath = z.infer<typeof MaterialPathSchema>;

/** PBR metallic-roughness parameters (subset; extend as needed). */
export const PbrParamsSchema = z
  .object({
    baseColorFactor: z
      .tuple([z.number(), z.number(), z.number(), z.number()])
      .optional(),
    metallicFactor: z.number().optional(),
    roughnessFactor: z.number().optional(),
    emissiveFactor: Vec3Schema.optional(),
  })
  .partial();
export type PbrParams = z.infer<typeof PbrParamsSchema>;

/**
 * Minimal structural view of a glTF document the eid helpers walk. This is a
 * loose overlay over the real glTF JSON — only arrays we assign eids to.
 */
export interface GltfDoc {
  nodes?: GltfElement[];
  meshes?: GltfElement[];
  materials?: GltfElement[];
  animations?: GltfElement[];
  cameras?: GltfElement[];
  [k: string]: unknown;
}

export interface GltfElement {
  name?: string;
  extras?: { eid?: Eid; [k: string]: unknown };
  [k: string]: unknown;
}

/** glTF element collections that receive stable eids. */
export const EID_COLLECTIONS = [
  'nodes',
  'meshes',
  'materials',
  'animations',
  'cameras',
] as const;
export type EidCollection = (typeof EID_COLLECTIONS)[number];
