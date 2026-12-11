// Authored channels keep editable frame numbers in glTF extras and standard
// float accessors for interchange. Imported clips and buffers are preserved.
import type { GltfDoc, GltfElement } from '../document/index.js';
import type { EditOp } from '../ops/index.js';

export const WORLD_FPS = 24;
export const WORLD_CLIP = 'world-timeline';
export type MotionPath = 'translation' | 'rotation' | 'scale' | 'yfov';
export interface MotionKey {
  frame: number;
  value: number[];
}
export interface MotionTrack {
  eid: string;
  anim: string;
  target: string;
  path: MotionPath;
  interp: 'LINEAR' | 'STEP';
  keys: MotionKey[];
  storage?: {
    buffer: number;
    timeView: number;
    valueView: number;
    input: number;
    output: number;
  };
}
interface Clip {
  eid: string;
  name: string;
}
interface Timeline {
  clips: Clip[];
  tracks: MotionTrack[];
}
export function worldTracks(doc: GltfDoc): readonly MotionTrack[] {
  return timeline(doc)?.tracks ?? [];
}
function timeline(doc: GltfDoc) {
  return (doc.extras as { worldTimeline?: Timeline } | undefined)
    ?.worldTimeline;
}
function editTimeline(doc: GltfDoc): Timeline {
  const extras = (doc.extras ??= {}) as { worldTimeline?: Timeline };
  return (extras.worldTimeline ??= { clips: [], tracks: [] });
}
export const channelId = (target: string, path: MotionPath) =>
  JSON.stringify([WORLD_CLIP, target, path]);

export function poseKeyOps(
  target: string,
  path: Exclude<MotionPath, 'yfov'>,
  frame: number,
  value: number[]
): EditOp[] {
  const eid = channelId(target, path);
  return [
    { k: 'anim.create', eid: WORLD_CLIP, name: 'World timeline' },
    {
      k: 'anim.channel.add',
      anim: WORLD_CLIP,
      target,
      path,
      eid,
      interp: 'LINEAR',
    },
    { k: 'key.insert', channel: eid, frame, value },
  ];
}

// A perspective camera owns a scalar vertical-field-of-view channel. Its
// stable ID lets existing key.insert messages animate optics as well as TRS.
export function zoomKeyOp(
  camera: string,
  frame: number,
  radians: number
): EditOp {
  return {
    k: 'key.insert',
    channel: channelId(camera, 'yfov'),
    frame,
    value: [radians],
  };
}

function records(doc: GltfDoc, name: string): GltfElement[] {
  return (doc[name] ??= []) as GltfElement[];
}
function floatUri(values: Float32Array): string {
  const bytes = new Uint8Array(values.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return (
    'data:application/octet-stream;base64,' +
    (globalThis as unknown as { btoa(s: string): string }).btoa(binary)
  );
}
function writeSamples(doc: GltfDoc, track: MotionTrack) {
  const buffers = records(doc, 'buffers'),
    views = records(doc, 'bufferViews'),
    accessors = records(doc, 'accessors');
  const storage = (track.storage ??= {
    buffer: buffers.length,
    timeView: views.length,
    valueView: views.length + 1,
    input: accessors.length,
    output: accessors.length + 1,
  });
  const times = track.keys.map((k) => k.frame / WORLD_FPS);
  const values = Float32Array.from([
    ...times,
    ...track.keys.flatMap((k) => k.value),
  ]);
  buffers[storage.buffer] = {
    byteLength: values.byteLength,
    uri: floatUri(values),
  };
  views[storage.timeView] = {
    buffer: storage.buffer,
    byteLength: times.length * 4,
  };
  views[storage.valueView] = {
    buffer: storage.buffer,
    byteOffset: times.length * 4,
    byteLength: values.byteLength - times.length * 4,
  };
  accessors[storage.input] = {
    bufferView: storage.timeView,
    componentType: 5126,
    count: times.length,
    type: 'SCALAR',
    min: [values[0]],
    max: [values[times.length - 1]],
  };
  accessors[storage.output] = {
    bufferView: storage.valueView,
    componentType: 5126,
    count: times.length,
    type:
      track.path === 'yfov'
        ? 'SCALAR'
        : track.path === 'rotation'
          ? 'VEC4'
          : 'VEC3',
  };
}
function materializeClip(doc: GltfDoc, clip: Clip, tracks: MotionTrack[]) {
  const animations = records(doc, 'animations');
  const index = animations.findIndex((a) => a.extras?.eid === clip.eid);
  const channels = [],
    samplers = [];
  for (const track of tracks) {
    if (track.anim !== clip.eid || !track.storage || !track.keys.length)
      continue;
    const optics = track.path === 'yfov';
    const targetIndex =
      (optics ? doc.cameras : doc.nodes)?.findIndex(
        (n) => n.extras?.eid === track.target
      ) ?? -1;
    if (targetIndex < 0) continue;
    const target = optics
      ? {
          path: 'pointer',
          extensions: {
            KHR_animation_pointer: {
              pointer: `/cameras/${targetIndex}/perspective/yfov`,
            },
          },
        }
      : { node: targetIndex, path: track.path };
    if (optics) {
      const used = (doc.extensionsUsed ??= []) as string[];
      if (!used.includes('KHR_animation_pointer'))
        used.push('KHR_animation_pointer');
    }
    channels.push({
      sampler: samplers.length,
      target,
      extras: { eid: track.eid },
    });
    samplers.push({
      input: track.storage.input,
      output: track.storage.output,
      interpolation: track.interp,
    });
  }
  if (!channels.length) {
    if (index >= 0) animations.splice(index, 1);
    return;
  }
  animations[index < 0 ? animations.length : index] = {
    name: clip.name,
    extras: { eid: clip.eid },
    channels,
    samplers,
  };
}
export function applyMotionEdit(
  doc: GltfDoc,
  op: EditOp,
  dirty: Set<string>
): void {
  if (op.k === 'anim.create') {
    const t = editTimeline(doc);
    if (
      !t.clips.some((c) => c.eid === op.eid) &&
      !doc.animations?.some((a) => a.extras?.eid === op.eid)
    )
      t.clips.push({ eid: op.eid, name: op.name ?? 'Animation' });
    return;
  }
  if (op.k === 'anim.channel.add') {
    const t = timeline(doc);
    if (
      !t?.clips.some((c) => c.eid === op.anim) ||
      t.tracks.some((c) => c.eid === op.eid) ||
      op.path === 'weights' ||
      op.interp === 'CUBICSPLINE' ||
      !doc.nodes?.some((n) => n.extras?.eid === op.target)
    )
      return;
    t.tracks.push({
      eid: op.eid,
      anim: op.anim,
      target: op.target,
      path: op.path,
      interp: op.interp,
      keys: [],
    });
    return;
  }
  if (op.k !== 'key.insert' && op.k !== 'key.delete' && op.k !== 'key.move')
    return;
  let track = timeline(doc)?.tracks.find((t) => t.eid === op.channel);
  if (!track && op.k === 'key.insert') {
    const camera = doc.cameras?.find(
      (c) =>
        c.type === 'perspective' &&
        c.extras?.eid &&
        channelId(c.extras.eid, 'yfov') === op.channel
    );
    if (!camera?.extras?.eid) return;
    applyMotionEdit(
      doc,
      { k: 'anim.create', eid: WORLD_CLIP, name: 'World timeline' },
      dirty
    );
    track = {
      eid: op.channel,
      anim: WORLD_CLIP,
      target: camera.extras.eid,
      path: 'yfov',
      interp: 'LINEAR',
      keys: [],
    };
    editTimeline(doc).tracks.push(track);
  }
  if (!track) return;
  const frame = op.k === 'key.move' ? op.to : op.frame;
  if (!Number.isFinite(frame) || frame < 0) return;
  const source =
    op.k === 'key.move'
      ? track.keys.find((k) => k.frame === op.from)
      : undefined;
  if (op.k === 'key.move' && !source) return;
  if (op.k === 'key.delete')
    track.keys = track.keys.filter((k) => k.frame !== frame);
  else {
    const value = op.value ?? source?.value;
    const size = track.path === 'rotation' ? 4 : track.path === 'yfov' ? 1 : 3;
    if (
      !Array.isArray(value) ||
      value.length !== size ||
      !value.every((v) => typeof v === 'number' && Number.isFinite(v))
    )
      return;
    if (track.path === 'yfov' && (value[0] <= 0 || value[0] >= Math.PI)) return;
    track.keys = track.keys.filter((k) => k.frame !== frame && k !== source);
    track.keys.push({ frame, value: [...value] });
    track.keys.sort((a, b) => a.frame - b.frame);
  }
  dirty.add(track.eid);
}
export function flushMotionEdits(doc: GltfDoc, dirty: Set<string>) {
  const t = timeline(doc);
  if (!t || !dirty.size) return;
  const changedClips = new Set<string>();
  for (const track of t.tracks) {
    if (!dirty.has(track.eid)) continue;
    if (track.keys.length) writeSamples(doc, track);
    changedClips.add(track.anim);
  }
  for (const clip of t.clips)
    if (changedClips.has(clip.eid)) materializeClip(doc, clip, t.tracks);
}

export function remapAnimationNodes(doc: GltfDoc, remap: Map<number, number>) {
  const t = timeline(doc);
  if (t) {
    t.tracks = t.tracks.filter(
      (track) =>
        track.path === 'yfov' ||
        doc.nodes?.some((n) => n.extras?.eid === track.target)
    );
  }
  for (const anim of [...(doc.animations ?? [])]) {
    if (t?.clips.some((c) => c.eid === anim.extras?.eid)) continue;
    const channels = anim.channels as
      { target: { node?: number } }[] | undefined;
    if (!channels) continue;
    anim.channels = channels.filter((ch) => {
      if (ch.target.node === undefined) return true;
      const idx = remap.get(ch.target.node);
      if (idx === undefined) return false;
      ch.target.node = idx;
      return true;
    });
    if (!(anim.channels as unknown[]).length)
      doc.animations = doc.animations?.filter((a) => a !== anim);
  }
  if (t) for (const clip of t.clips) materializeClip(doc, clip, t.tracks);
}
