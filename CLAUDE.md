# CLAUDE.md — @sudobility/gltf_types

Generic glTF document model + edit-op schema (Zod). Foundation package of the Blender web
viewer/editor; **no Blender concepts** (keep it reusable for any glTF). Part of the design in
the `blender_plans` repo.

## Stack
- TypeScript (strict), ESM.
- Runtime peers include `zod`.
- Build: `vite build && tsc -p tsconfig.build.json` → `dist/` (two entries: `index`, `test`).
- Test: `vitest`. Lint: eslint. Format: prettier.
- Published `@sudobility/gltf_types` to GitHub Packages via `Sudobility/workflows` unified CI.

## Layout
- `src/document/` — typed glTF overlays + Zod schemas (`Vec3`, `Quat`, `NodeTransform`, …).
- `src/ops/` — `EditOpSchema` discriminated union + `parseEditOp`/`isEditOp`.
- `src/eid/` — stable-id helpers (`assignEids`, `buildEidIndex`, `resolveEid`).
- `src/test/` — fixtures (the `./test` subexport).

## Rules
- Keep Blender-specific types OUT of this package (they live in `blender_types`).
- Zod schemas are the source of truth; export TS types via `z.infer`.
- Bump `PROTOCOL_VERSION` (src/index.ts) on breaking op-schema changes.

## Git policy
Do not commit/push unless explicitly asked in the turn.
