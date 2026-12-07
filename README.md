# @sudobility/gltf_types

Generic glTF **document model** + **edit-op schema** (Zod) — the shared vocabulary for the
Blender web viewer/editor stack. No Blender concepts; reusable for any glTF tooling.

## Install

```sh
bun add @sudobility/gltf_types
```

Requires a `.npmrc` with `@sudobility:registry=https://npm.pkg.github.com` and a
`read:packages` token.

## Exports

- `.` — document model (`Vec3`, `Quat`, `NodeTransform`, `Eid`, `GltfDoc`…), the `EditOp`
  union + `EditOpSchema`, `parseEditOp`/`isEditOp`, eid helpers (`assignEids`,
  `buildEidIndex`, `resolveEid`, `eidOf`), and `PROTOCOL_VERSION`.
- `./test` — fixtures for downstream tests.

## What's here

- **Document model** (`src/document`) — typed overlays for the glTF pieces ops reference.
- **Edit-op schema** (`src/ops`) — the discriminated-union op catalog (scene/hierarchy,
  materials, animation, mesh geometry) as Zod schemas; see
  [spec](https://github.com/Sudobility/blender_plans) `03-gltf-edit-op-schema.md`.
- **Eid helpers** (`src/eid`) — stable ids stamped into `extras.eid`, since glTF array
  indices are unstable under insert/delete.

## Scripts

`build` · `test:unit` · `test:watch` · `lint` · `format` · `typecheck`
