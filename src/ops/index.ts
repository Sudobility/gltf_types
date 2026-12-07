import { z } from 'zod';
import {
  AttrNameSchema,
  EidSchema,
  InterpSchema,
  MaterialPathSchema,
  NodeTransformSchema,
  PbrParamsSchema,
} from '../document/index.js';

/**
 * Generic glTF edit-op catalog. Ops are intents the editor emits; they carry no
 * Blender concepts. See blender_plans/03-gltf-edit-op-schema.md.
 *
 * Grouped: scene/hierarchy, materials, animation, mesh geometry (Phase 4).
 */

const Json: z.ZodType<unknown> = z.unknown();
const AttrRef = z
  .object({ accessor: EidSchema })
  .or(z.object({ inline: z.array(z.number()) }));
const AttrSet = z.record(AttrNameSchema, AttrRef);

/** Topology edit payload (Phase 4 — kept open until modeling ops are specced). */
const TopologyEdit = z.object({ kind: z.string() }).catchall(z.unknown());

// ── scene graph / hierarchy ────────────────────────────────────────────────
const NodeCreate = z.object({
  k: z.literal('node.create'),
  eid: EidSchema,
  parent: EidSchema.nullable(),
  transform: NodeTransformSchema.optional(),
  name: z.string().optional(),
  mesh: EidSchema.optional(),
  camera: EidSchema.optional(),
  light: EidSchema.optional(),
});
const NodeDelete = z.object({ k: z.literal('node.delete'), eid: EidSchema });
const NodeReparent = z.object({
  k: z.literal('node.reparent'),
  eid: EidSchema,
  parent: EidSchema.nullable(),
  keepWorld: z.boolean(),
});
const NodeTransformOp = z.object({
  k: z.literal('node.transform'),
  eid: EidSchema,
  transform: NodeTransformSchema,
});
const NodeRename = z.object({
  k: z.literal('node.rename'),
  eid: EidSchema,
  name: z.string(),
});
const NodeDuplicate = z.object({
  k: z.literal('node.duplicate'),
  eid: EidSchema,
  newEid: EidSchema,
  deep: z.boolean(),
});

// ── materials ──────────────────────────────────────────────────────────────
const MaterialCreate = z.object({
  k: z.literal('material.create'),
  eid: EidSchema,
  name: z.string().optional(),
  pbr: PbrParamsSchema.optional(),
});
const MaterialSetParam = z.object({
  k: z.literal('material.setParam'),
  eid: EidSchema,
  path: MaterialPathSchema,
  value: Json,
});
const MaterialAssign = z.object({
  k: z.literal('material.assign'),
  node: EidSchema,
  primitive: z.number().int().nonnegative(),
  material: EidSchema.nullable(),
});
const MaterialDelete = z.object({
  k: z.literal('material.delete'),
  eid: EidSchema,
});

// ── animation ──────────────────────────────────────────────────────────────
const AnimCreate = z.object({
  k: z.literal('anim.create'),
  eid: EidSchema,
  name: z.string().optional(),
});
const AnimDelete = z.object({ k: z.literal('anim.delete'), eid: EidSchema });
const AnimChannelAdd = z.object({
  k: z.literal('anim.channel.add'),
  anim: EidSchema,
  eid: EidSchema,
  target: EidSchema,
  path: z.enum(['translation', 'rotation', 'scale', 'weights']),
  interp: InterpSchema,
});
const AnimChannelRemove = z.object({
  k: z.literal('anim.channel.remove'),
  eid: EidSchema,
});
const KeyInsert = z.object({
  k: z.literal('key.insert'),
  channel: EidSchema,
  frame: z.number(),
  value: Json,
  interp: InterpSchema.optional(),
  inTangent: Json.optional(),
  outTangent: Json.optional(),
});
const KeyMove = z.object({
  k: z.literal('key.move'),
  channel: EidSchema,
  from: z.number(),
  to: z.number(),
  value: Json.optional(),
});
const KeyDelete = z.object({
  k: z.literal('key.delete'),
  channel: EidSchema,
  frame: z.number(),
});

// ── mesh geometry (Phase 4; shapes provisional) ────────────────────────────
const MeshCreate = z.object({
  k: z.literal('mesh.create'),
  eid: EidSchema,
  name: z.string().optional(),
});
const MeshPrimitiveAdd = z.object({
  k: z.literal('mesh.primitive.add'),
  mesh: EidSchema,
  eid: EidSchema,
  attributes: AttrSet,
  indices: AttrRef.optional(),
  mode: z.number().int().optional(),
});
const MeshVertexUpdate = z.object({
  k: z.literal('mesh.vertex.update'),
  primitive: EidSchema,
  attribute: AttrNameSchema,
  range: z.tuple([z.number().int(), z.number().int()]),
  data: z.array(z.number()),
});
const MeshTopologyEdit = z.object({
  k: z.literal('mesh.topology.edit'),
  primitive: EidSchema,
  edit: TopologyEdit,
});
const MeshUvUpdate = z.object({
  k: z.literal('mesh.uv.update'),
  primitive: EidSchema,
  set: z.number().int().nonnegative(),
  range: z.tuple([z.number().int(), z.number().int()]),
  data: z.array(z.number()),
});
const MeshNormalsRecompute = z.object({
  k: z.literal('mesh.normals.recompute'),
  primitive: EidSchema,
});

export const EditOpSchema = z.discriminatedUnion('k', [
  NodeCreate,
  NodeDelete,
  NodeReparent,
  NodeTransformOp,
  NodeRename,
  NodeDuplicate,
  MaterialCreate,
  MaterialSetParam,
  MaterialAssign,
  MaterialDelete,
  AnimCreate,
  AnimDelete,
  AnimChannelAdd,
  AnimChannelRemove,
  KeyInsert,
  KeyMove,
  KeyDelete,
  MeshCreate,
  MeshPrimitiveAdd,
  MeshVertexUpdate,
  MeshTopologyEdit,
  MeshUvUpdate,
  MeshNormalsRecompute,
]);

export type EditOp = z.infer<typeof EditOpSchema>;
export type EditOpKind = EditOp['k'];

/** Parse/validate an unknown value as an EditOp (throws on failure). */
export const parseEditOp = (value: unknown): EditOp =>
  EditOpSchema.parse(value);

/** Type guard: true when `value` is a valid EditOp. */
export const isEditOp = (value: unknown): value is EditOp =>
  EditOpSchema.safeParse(value).success;
