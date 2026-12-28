/**
 * Copyright (c) 2025-2026 Huawei Technologies Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { describe, it, expect } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildProSwimlaneModel,
  buildProDependencyAdjacency,
  parseCodeRefs,
  type ProFunctionNode,
  type ProInstructionNode,
  type ProSliceNode,
} from '../../../src/converter/proSwimlaneModel';
import {
  canUseFastJsonProSwimlaneParse,
  isProSwimlaneFile,
  isProSwimlaneHeadText,
  loadProSwimlaneModel,
  readFileHeadText,
  streamProSwimlaneEvents,
} from '../../../src/converter/proSwimlaneReader';

function makeEvents(): any[] {
  return [
    { ph: 'M', pid: 'core0.cubecore', name: 'process_name', args: { name: 'core0.cubecore' } },
    { ph: 'M', pid: 'core0.cubecore', name: 'process_sort_index', args: { sort_index: 0 } },
    { ph: 'M', pid: 'core0.veccore0', name: 'process_name', args: { name: 'core0.veccore0' } },
    { ph: 'M', pid: 'core0.veccore0', name: 'process_sort_index', args: { sort_index: 1 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_name', args: { name: 'foo' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_sort_index', args: { sort_index: 0 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2', name: 'thread_name', args: { name: 'MTE2' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2', name: 'thread_sort_index', args: { sort_index: 102 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'thread_name', args: { name: 'MTE2.instr' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'thread_sort_index', args: { sort_index: 103 } },
    {
      ph: 'X', cat: 'pypto.function', pid: 'core0.veccore0', tid: 'fn:foo', name: 'i=0', ts: 10, dur: 5,
      args: { function_id: 7, dsl_function: 'foo', instruction_ids: [100, 101], source: '/data/x/test_foo.py:12' },
    },
    {
      ph: 'X', cat: 'pypto.busy', pid: 'core0.veccore0', tid: 'MTE2', name: 'MTE2 · i=0', ts: 10, dur: 5,
      args: { slice_id: 3, instructions: [{ id: 100 }, { id: 101 }], instruction_count: 2 },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · LOAD · foo', ts: 12, dur: 1,
      args: { instruction_id: 101, slice_ids: [3], dsl_function: 'foo', code: '/data/x/test_foo.py:20' },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · MOVE · foo', ts: 11, dur: 1,
      args: { instruction_id: 100, slice_ids: [3], dsl_function: 'foo', code: '/data/x/test_foo.py:21\n/build/kernel.cpp:99' },
    },
    {
      ph: 'X', cat: 'pypto.gap', pid: 'core0.veccore0', tid: 'MTE2.instr', name: '', ts: 13, dur: 0.5,
      args: { fragment_id: 500, slice_ids: [3] },
    },
    {
      ph: 's', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 11, name: 'mutex 1',
      args: {
        kind: 'buffer_order', resource_id: 1, source_instruction_id: 100, destination_instruction_id: 101,
        sync_role: 'forward', certainty: 'ir_mutex_ring',
      },
    },
    {
      ph: 'f', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 12, name: 'mutex 1', bp: 'e',
      args: {
        kind: 'buffer_order', resource_id: 1, source_instruction_id: 100, destination_instruction_id: 101,
        sync_role: 'forward', certainty: 'ir_mutex_ring',
      },
    },
    {
      ph: 's', cat: 'pypto.dependency', id: 6, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 12, name: 'mutex 2',
      args: { kind: 'buffer_order', resource_id: 2, source_instruction_id: 100, destination_instruction_id: 101 },
    },
  ];
}

function allNodes(model: ReturnType<typeof buildProSwimlaneModel>) {
  return model.subcores.flatMap((subcore) => subcore.tracks.flatMap((track) => track.events));
}

describe('proSwimlaneModel', () => {
  it('builds three-layer subcores, tracks and nodes', () => {
    const model = buildProSwimlaneModel(makeEvents());

    expect(model.format).toBe('pypto-pro');
    expect(model.stats).toEqual({
      subcores: 2, tracks: 3, functions: 1, slices: 1, instructions: 2, gaps: 1, dependencies: 1, codeFiles: 2,
    });
    expect(model.subcores.map((subcore) => subcore.pid)).toEqual(['core0.cubecore', 'core0.veccore0']);
    const vec = model.subcores[1];
    expect(vec.tracks.map((track) => [track.tid, track.kind, track.name, track.events.length])).toEqual([
      ['fn:foo', 'function', 'foo', 1],
      ['MTE2', 'pipeline', 'MTE2', 1],
      ['MTE2.instr', 'instruction', 'MTE2.instr', 3],
    ]);

    const fn = vec.tracks[0].events[0] as ProFunctionNode;
    expect(fn).toMatchObject({ functionId: 7, name: 'i=0', ts: 10, dur: 5, dslFunction: 'foo', instructionIds: [100, 101] });
    expect(fn.codeRefs).toEqual([{ file: '/data/x/test_foo.py', line: 12, kind: 'source' }]);

    const slice = vec.tracks[1].events[0] as ProSliceNode;
    expect(slice).toMatchObject({ sliceId: 3, instructionIds: [100, 101], functionIds: [7] });

    const instructionTrack = vec.tracks[2].events;
    expect(instructionTrack.map((node) => node.ts)).toEqual([11, 12, 13]);
    const first = instructionTrack[0] as ProInstructionNode;
    expect(first).toMatchObject({ instructionId: 100, functionId: 7, sliceIds: [3] });
    expect(first.codeRefs).toEqual([
      { file: '/data/x/test_foo.py', line: 21, kind: 'source' },
      { file: '/build/kernel.cpp', line: 99, kind: 'cce' },
    ]);
    expect(instructionTrack[2]).toMatchObject({ layer: 'gap', fragmentId: 500, sliceIds: [3], name: '' });
  });

  it('keeps only paired dependencies and builds adjacency', () => {
    const model = buildProSwimlaneModel(makeEvents());
    expect(model.dependencies).toEqual([
      {
        id: 5, sourceInstructionId: 100, destinationInstructionId: 101, kind: 'buffer_order',
        resourceId: 1, syncRole: 'forward', certainty: 'ir_mutex_ring',
      },
    ]);
    const adjacency = buildProDependencyAdjacency(model.dependencies);
    expect(adjacency.predecessors.get(101)).toEqual([100]);
    expect(adjacency.successors.get(100)).toEqual([101]);
    expect(adjacency.successors.get(101)).toBeUndefined();
  });

  it('collects unique code files', () => {
    const model = buildProSwimlaneModel(makeEvents());
    expect(model.codeFiles).toEqual([
      { file: '/build/kernel.cpp', kind: 'cce' },
      { file: '/data/x/test_foo.py', kind: 'source' },
    ]);
  });

  it('parses code refs including windows paths, invalid lines and multi-line stacks', () => {
    expect(parseCodeRefs('C:\\proj\\a.py:7')).toEqual([{ file: 'C:\\proj\\a.py', line: 7, kind: 'source' }]);
    expect(parseCodeRefs('/x/a.py:0\n/x/a.cpp')).toEqual([
      { file: '/x/a.py', line: null, kind: 'source' },
      { file: '/x/a.cpp', kind: 'cce', line: null },
    ]);
    expect(parseCodeRefs(undefined)).toEqual([]);
    expect(parseCodeRefs('')).toEqual([]);
    expect(allNodes(buildProSwimlaneModel(makeEvents()))).toHaveLength(5);
  });
});

describe('proSwimlaneReader', () => {
  it('detects pro swimlane head text', () => {
    const proHead = '{"displayTimeUnit":"ns","traceEvents":[{"ph":"M","name":"process_name"},{"cat":"pypto.function"}';
    expect(isProSwimlaneHeadText(proHead)).toBe(true);
    expect(isProSwimlaneHeadText('{"traceEvents":[{"cat":"event","name":"x"}]}')).toBe(false);
    expect(isProSwimlaneHeadText('{"tasks":[{"cat":"pypto.busy"}]}')).toBe(false);
    expect(isProSwimlaneHeadText('{"pypto_instruction_map_version":9,"traceEvents":[]}')).toBe(true);
    expect(isProSwimlaneHeadText('{"pypto_instruction_map_version":9}')).toBe(false);
  });

  it('detects a formatted pro file when the first pypto.* event is beyond the head window', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-swimlane-formatted-'));
    try {
      const events = Array.from({ length: 600 }, (_, index) => ({
        ph: 'M',
        pid: 'core0.cubecore',
        name: 'thread_name',
        args: { name: `fn:${index}` },
      }));
      const file = join(dir, 'formatted.json');
      await writeFile(
        file,
        JSON.stringify(
          { displayTimeUnit: 'ns', traceEvents: events, pypto_instruction_map_version: 9 },
          null,
          2,
        ),
        'utf8',
      );

      const head = await readFileHeadText(file);
      expect(head).toContain('"traceEvents"');
      expect(isProSwimlaneHeadText(head)).toBe(false);
      expect(await isProSwimlaneFile(file)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('streams traceEvents from a file and builds the model', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-swimlane-'));
    try {
      const events = makeEvents();
      const file = join(dir, 'pipeline.instructions.perfetto.json');
      await writeFile(file, JSON.stringify({ displayTimeUnit: 'ns', traceEvents: events, pypto_kernel: 'foo' }), 'utf8');

      expect(await isProSwimlaneFile(file)).toBe(true);
      const seen: any[] = [];
      const count = await streamProSwimlaneEvents(file, (event) => {
        seen.push(event);
      });
      expect(count).toBe(events.length);
      expect(seen).toHaveLength(events.length);

      const model = await loadProSwimlaneModel(file);
      expect(model.stats).toEqual({
        subcores: 2, tracks: 3, functions: 1, slices: 1, instructions: 2, gaps: 1, dependencies: 1, codeFiles: 2,
      });

      const notProFile = join(dir, 'merged_swimlane.json');
      await writeFile(notProFile, JSON.stringify({ traceEvents: [{ cat: 'event', name: 'x' }] }), 'utf8');
      expect(await isProSwimlaneFile(notProFile)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('builds the same model from the JSON fast path and the stream path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-swimlane-'));
    try {
      const events = makeEvents();
      const file = join(dir, 'pipeline.instructions.perfetto.json');
      await writeFile(file, JSON.stringify({ displayTimeUnit: 'ns', traceEvents: events, pypto_kernel: 'foo' }), 'utf8');

      let parseMode: string | undefined;
      let eventCount = 0;
      const fastModel = await loadProSwimlaneModel(file, {
        onParseMode: (mode) => { parseMode = mode; },
        onEvent: (_event, count) => { eventCount = count; },
      });
      expect(parseMode).toBe('json');
      expect(eventCount).toBe(events.length);

      const streamedEvents: any[] = [];
      await streamProSwimlaneEvents(file, (event) => streamedEvents.push(event));
      expect(streamedEvents).toEqual(events);
      const streamModel = buildProSwimlaneModel(streamedEvents);
      expect(fastModel).toEqual(streamModel);
      expect(fastModel.stats).toEqual({
        subcores: 2, tracks: 3, functions: 1, slices: 1, instructions: 2, gaps: 1, dependencies: 1, codeFiles: 2,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the stream path when JSON.parse fails', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-swimlane-'));
    try {
      const file = join(dir, 'broken.json');
      await writeFile(file, '{"traceEvents":[', 'utf8');
      let parseMode: string | undefined;
      await expect(loadProSwimlaneModel(file, { onParseMode: (mode) => { parseMode = mode; } }))
        .rejects.toThrow();
      expect(parseMode).toBe('stream');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the stream path when the JSON structure is invalid', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-swimlane-'));
    try {
      const file = join(dir, 'not-pro.json');
      await writeFile(file, JSON.stringify({ displayTimeUnit: 'ns', traceEvents: 'not-an-array' }), 'utf8');
      let parseMode: string | undefined;
      await expect(loadProSwimlaneModel(file, { onParseMode: (mode) => { parseMode = mode; } }))
        .rejects.toThrow('Top-level object should be an array.');
      expect(parseMode).toBe('stream');
      await expect(streamProSwimlaneEvents(file, () => undefined)).rejects.toThrow('Top-level object should be an array.');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('requires the fast JSON path to stay below the V8 string safety limit', () => {
    expect(canUseFastJsonProSwimlaneParse(500 * 1024 * 1024)).toBe(true);
    expect(canUseFastJsonProSwimlaneParse(500 * 1024 * 1024 + 1)).toBe(false);
    expect(canUseFastJsonProSwimlaneParse(1_581_493_534)).toBe(false);
    expect(canUseFastJsonProSwimlaneParse(Number.MAX_SAFE_INTEGER)).toBe(false);
  });
});
