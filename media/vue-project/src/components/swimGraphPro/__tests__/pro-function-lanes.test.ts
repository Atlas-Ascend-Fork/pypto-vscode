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
import { describe, expect, it } from 'vitest';

import type { ProSwimlaneModel } from 'ext:/converter/proSwimlaneModel';
import { buildProChartData } from '../service/pro-chart-adapter';
import { getProFunctionColor, PRO_NO_FUNCTION_COLOR } from '../service/pro-function-colors';
import { isThreadVisibleInProcess } from '../../swimGraph/swimGraphUtils';

function createModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 3, functions: 1, slices: 1, instructions: 1, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0',
      name: 'core0',
      tracks: [
        {
          tid: 'fn',
          name: 'fn',
          kind: 'function',
          events: [{ layer: 'function', functionId: 1, name: 'fn', ts: 0, dur: 1, codeRefs: [], instructionIds: [10] }],
        },
        {
          tid: 'MTE2',
          name: 'MTE2',
          kind: 'pipeline',
          events: [{ layer: 'pipeline', sliceId: 1, name: 'slice', ts: 0, dur: 1, instructionIds: [10], functionIds: [1] }],
        },
        {
          tid: 'MTE2.instr',
          name: 'MTE2.instr',
          kind: 'instruction',
          events: [{ layer: 'instruction', instructionId: 10, name: 'ins', ts: 0, dur: 1, sliceIds: [1], functionId: 1, codeRefs: [] }],
        },
      ],
    }],
  };
}

describe('pro function lane visibility', () => {
  it('keeps track kind on adapted pro threads', () => {
    const pipeline = buildProChartData(createModel(), 'pipeline');
    const process = pipeline.data.processes.proPipeline0;
    expect(process.subcoreIndex).toBe(0);
    expect(Array.from(process.threads.values()).map((thread) => thread.kind)).toEqual(['function', 'pipeline']);

    const instruction = buildProChartData(createModel(), 'instruction');
    const instructionProcess = instruction.data.processes.proInstruction0;
    expect(Array.from(instructionProcess.threads.values()).map((thread) => thread.kind)).toEqual(['instruction']);
  });

  it('shows only function lanes while a process is collapsed in pro pipeline mode', () => {
    const functionThread = { kind: 'function' };
    const channelThread = { kind: 'pipeline' };
    expect(isThreadVisibleInProcess(functionThread, false, true)).toBe(true);
    expect(isThreadVisibleInProcess(channelThread, false, true)).toBe(false);
    expect(isThreadVisibleInProcess(channelThread, true, true)).toBe(true);
    expect(isThreadVisibleInProcess(functionThread, false, false)).toBe(false);
  });
});


function createContiguousFunctionModel(): ProSwimlaneModel {
  const events = [
    { layer: 'function' as const, functionId: 12, name: 'softmax_tile_group_kernel', ts: 2.392, dur: 1.649, codeRefs: [], instructionIds: [] },
    { layer: 'function' as const, functionId: 13, name: 'tile_id=15', ts: 4.041, dur: 0.006, codeRefs: [], instructionIds: [] },
    { layer: 'function' as const, functionId: 14, name: 'softmax_tile_group_kernel', ts: 4.047, dur: 0.946, codeRefs: [], instructionIds: [] },
    { layer: 'function' as const, functionId: 15, name: 'tile_id=111', ts: 4.999, dur: 0.947, codeRefs: [], instructionIds: [] },
  ];
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 1, functions: 4, slices: 0, instructions: 0, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core1.veccore1',
      name: 'core1.veccore1',
      tracks: [{ tid: 'fn', name: 'softmax_tile_group_kernel', kind: 'function', events }],
    }],
  };
}

function createOverlappingFunctionModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 1, functions: 2, slices: 0, instructions: 0, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0.veccore0',
      name: 'core0.veccore0',
      tracks: [{
        tid: 'fn', name: 'fn', kind: 'function',
        events: [
          { layer: 'function', functionId: 1, name: 'fn-a', ts: 0, dur: 1, codeRefs: [], instructionIds: [] },
          { layer: 'function', functionId: 2, name: 'fn-b', ts: 0.5, dur: 1, codeRefs: [], instructionIds: [] },
        ],
      }],
    }],
  };
}

function createOutOfOrderOverlapModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 1, functions: 2, slices: 0, instructions: 0, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0.veccore0',
      name: 'core0.veccore0',
      tracks: [{
        tid: 'fn', name: 'fn', kind: 'function',
        events: [
          { layer: 'function', functionId: 1, name: 'late', ts: 0.5, dur: 1, codeRefs: [], instructionIds: [] },
          { layer: 'function', functionId: 2, name: 'early', ts: 0, dur: 2, codeRefs: [], instructionIds: [] },
        ],
      }],
    }],
  };
}

function createZeroDurationBoundaryModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 1, functions: 3, slices: 0, instructions: 0, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0.veccore0',
      name: 'core0.veccore0',
      tracks: [{
        tid: 'fn', name: 'fn', kind: 'function',
        events: [
          { layer: 'function', functionId: 1, name: 'first', ts: 0, dur: 1, codeRefs: [], instructionIds: [] },
          { layer: 'function', functionId: 2, name: 'zero-at-boundary', ts: 1, dur: 0, codeRefs: [], instructionIds: [] },
          { layer: 'function', functionId: 3, name: 'second', ts: 1, dur: 1, codeRefs: [], instructionIds: [] },
        ],
      }],
    }],
  };
}

function createColorModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 3, functions: 2, slices: 3, instructions: 3, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0',
      name: 'core0',
      tracks: [
        {
          tid: 'fn',
          name: 'fn',
          kind: 'function',
          events: [
            {
              layer: 'function', functionId: 1, name: 'fn-a', ts: 0, dur: 2, dslFunction: 'alpha',
              codeRefs: [], instructionIds: [10],
            },
            {
              layer: 'function', functionId: 2, name: 'fn-b', ts: 4, dur: 2, dslFunction: 'alpha',
              codeRefs: [], instructionIds: [11],
            },
          ],
        },
        {
          tid: 'MTE2',
          name: 'MTE2',
          kind: 'pipeline',
          events: [
            { layer: 'pipeline', sliceId: 1, name: 'slice1', ts: 0, dur: 2, instructionIds: [10], functionIds: [1] },
            { layer: 'pipeline', sliceId: 2, name: 'slice2', ts: 4, dur: 2, instructionIds: [11], functionIds: [2] },
            { layer: 'pipeline', sliceId: 3, name: 'slice3', ts: 8, dur: 2, instructionIds: [12], functionIds: [] },
          ],
        },
        {
          tid: 'MTE2.instr',
          name: 'MTE2.instr',
          kind: 'instruction',
          events: [
            {
              layer: 'instruction', instructionId: 10, name: 'ins10', ts: 0, dur: 1, sliceIds: [1],
              functionId: 1, dslFunction: 'different-name', codeRefs: [],
            },
            {
              layer: 'instruction', instructionId: 11, name: 'ins11', ts: 4, dur: 1, sliceIds: [2],
              functionId: 2, dslFunction: 'alpha', codeRefs: [],
            },
            {
              layer: 'instruction', instructionId: 12, name: 'ins12', ts: 8, dur: 1, sliceIds: [3],
              dslFunction: 'alpha', codeRefs: [],
            },
          ],
        },
      ],
    }],
  };
}

function createSegmentModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 2, functions: 0, slices: 1, instructions: 8, gaps: 0, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0',
      name: 'core0',
      tracks: [
        {
          tid: 'MTE2',
          name: 'MTE2',
          kind: 'pipeline',
          events: [{
            layer: 'pipeline', sliceId: 10, name: 'multi-slice', ts: 0, dur: 10,
            instructionIds: [100, 101, 102, 103, 104, 105, 106, 107], functionIds: [1, 2],
          }],
        },
        {
          tid: 'MTE2.instr',
          name: 'MTE2.instr',
          kind: 'instruction',
          events: [
            { layer: 'instruction', instructionId: 106, name: 'clip-start', ts: -1, dur: 2, sliceIds: [10], functionId: 1, codeRefs: [] },
            { layer: 'instruction', instructionId: 100, name: 'fn1a', ts: 1, dur: 1, sliceIds: [10], functionId: 1, codeRefs: [] },
            { layer: 'instruction', instructionId: 101, name: 'fn2a', ts: 2, dur: 2, sliceIds: [10], functionId: 2, codeRefs: [] },
            { layer: 'instruction', instructionId: 102, name: 'fn2b', ts: 4, dur: 1, sliceIds: [10], functionId: 2, codeRefs: [] },
            { layer: 'instruction', instructionId: 103, name: 'fn1b', ts: 5, dur: 1, sliceIds: [10], functionId: 1, codeRefs: [] },
            { layer: 'instruction', instructionId: 105, name: 'no-fn', ts: 6, dur: 1, sliceIds: [10], dslFunction: 'alpha', codeRefs: [] },
            { layer: 'instruction', instructionId: 104, name: 'clip-end', ts: 8, dur: 4, sliceIds: [10], functionId: 2, codeRefs: [] },
            { layer: 'instruction', instructionId: 107, name: 'outside-end', ts: 11, dur: 1, sliceIds: [10], functionId: 1, codeRefs: [] },
          ],
        },
      ],
    }],
  };
}

function createGapModel(): ProSwimlaneModel {
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [],
    dependencies: [],
    stats: { subcores: 1, tracks: 1, functions: 1, slices: 0, instructions: 1, gaps: 2, dependencies: 0, codeFiles: 0 },
    subcores: [{
      pid: 'core0',
      name: 'core0',
      tracks: [{
        tid: 'MTE2.instr',
        name: 'MTE2.instr',
        kind: 'instruction',
        events: [
          { layer: 'gap', functionId: 5, fragmentId: 1, name: '', ts: 0, dur: 1, sliceIds: [9] },
          { layer: 'gap', fragmentId: 2, name: '', ts: 1, dur: 1, sliceIds: [9] },
          {
            layer: 'instruction', instructionId: 20, name: 'ins20', ts: 2, dur: 1,
            sliceIds: [9], dslFunction: 'alpha', codeRefs: [],
          },
        ],
      }],
    }],
  };
}

describe('pro functionId colors and slice segments', () => {
  it('maps function, single-function slice, and instruction colors by functionId across charts', () => {
    const model = createColorModel();
    const pipeline = buildProChartData(model, 'pipeline');
    const process = pipeline.data.processes.proPipeline0;
    const threads = Array.from(process.threads.values());
    const functionEvents = threads.find((thread) => thread.kind === 'function')!.events;
    const sliceEvents = threads.find((thread) => thread.kind === 'pipeline')!.events;
    const fn1 = functionEvents.find((event) => event.args.function_id === 1)!;
    const fn2 = functionEvents.find((event) => event.args.function_id === 2)!;
    const slice1 = sliceEvents.find((event) => event.args.slice_id === 1)!;
    const slice2 = sliceEvents.find((event) => event.args.slice_id === 2)!;
    const slice3 = sliceEvents.find((event) => event.args.slice_id === 3)!;

    expect(fn1.color).toEqual(getProFunctionColor(1));
    expect(slice1.color).toEqual(getProFunctionColor(1));
    expect(fn2.color).toEqual(getProFunctionColor(2));
    expect(slice2.color).toEqual(getProFunctionColor(2));
    expect(fn2.color).not.toEqual(fn1.color);
    expect(slice3.color).toEqual(PRO_NO_FUNCTION_COLOR);
    expect(slice1.args.function_segments).toBeUndefined();
    expect(slice3.args.function_segments).toBeUndefined();

    const instruction = buildProChartData(model, 'instruction');
    const instructionEvents = Array.from(instruction.data.processes.proInstruction0.threads.values())[0].events;
    const ins10 = instructionEvents.find((event) => event.args.instruction_id === 10)!;
    const ins11 = instructionEvents.find((event) => event.args.instruction_id === 11)!;
    const ins12 = instructionEvents.find((event) => event.args.instruction_id === 12)!;
    expect(ins10.color).toEqual(getProFunctionColor(1));
    expect(ins11.color).toEqual(getProFunctionColor(2));
    expect(ins10.color).not.toEqual(ins11.color);
    expect(ins12.color).toEqual(PRO_NO_FUNCTION_COLOR);
  });

  it('builds sorted, clipped, non-stretching multi-function segments and empty holes', () => {
    const pipeline = buildProChartData(createSegmentModel(), 'pipeline');
    const slice = Array.from(pipeline.data.processes.proPipeline0.threads.values())[0].events[0];
    expect(slice.color).toEqual(PRO_NO_FUNCTION_COLOR);
    const segments = slice.args.function_segments;
    expect(segments.map((segment: any) => [segment.functionId, segment.startTime, segment.endTime])).toEqual([
      [1, 0, 2],
      [2, 2, 5],
      [1, 5, 6],
      [2, 8, 10],
    ]);
    expect(segments[0].color).toEqual(getProFunctionColor(1));
    expect(segments[1].color).toEqual(getProFunctionColor(2));
    expect(segments[2].color).toEqual(getProFunctionColor(1));
    expect(segments[3].color).toEqual(getProFunctionColor(2));
    expect(segments.reduce((total: number, segment: any) => total + segment.endTime - segment.startTime, 0)).toBe(8);
  });

  it('keeps functionId coloring for explicit gap and gray for implicit gap or no-function instruction', () => {
    const model = createGapModel();
    const instruction = buildProChartData(model, 'instruction');
    const events = Array.from(instruction.data.processes.proInstruction0.threads.values())[0].events;
    const explicitGap = events.find((event) => event.args.fragment_id === 1)!;
    const implicitGap = events.find((event) => event.args.fragment_id === 2)!;
    const noFunctionInstruction = events.find((event) => event.args.instruction_id === 20)!;
    expect(explicitGap.color).toEqual(getProFunctionColor(5));
    expect(explicitGap.args.function_id).toBe(5);
    expect(implicitGap.color).toEqual(PRO_NO_FUNCTION_COLOR);
    expect(implicitGap.args.function_id).toBeUndefined();
    expect(noFunctionInstruction.color).toEqual(PRO_NO_FUNCTION_COLOR);
  });
});


describe('pro chart event line assignment', () => {
  it('assigns consecutive function events to one row after integer nanosecond normalization', () => {
    const chart = buildProChartData(createContiguousFunctionModel(), 'pipeline');
    const process = chart.data.processes.proPipeline0;
    const thread = Array.from(process.threads.values()).find((item) => item.kind === 'function')!;
    expect(thread.events.map((event) => event.line)).toEqual([0, 0, 0, 0]);
    expect(chart.data.lane2line[`proPipeline0@${thread.tid}`]).toBe(1);
  });

  it('keeps event times and chart time range in microseconds for display and selection', () => {
    const chart = buildProChartData(createContiguousFunctionModel(), 'pipeline');
    const process = chart.data.processes.proPipeline0;
    const events = Array.from(process.threads.values()).find((item) => item.kind === 'function')!.events;
    expect(chart.data.tsScale).toBe(1);
    expect(chart.data.timeInfo).toEqual({ minTime: 2.392, maxTime: 5.946 });
    expect(events.map((event) => [event.startTime, event.endTime])).toEqual([
      [2.392, 4.041],
      [4.041, 4.047000000000001],
      [4.047, 4.992999999999999],
      [4.999, 5.946],
    ]);
  });

  it('still assigns separate rows to genuinely overlapping events', () => {
    const chart = buildProChartData(createOverlappingFunctionModel(), 'pipeline');
    const process = chart.data.processes.proPipeline0;
    const thread = Array.from(process.threads.values()).find((item) => item.kind === 'function')!;
    expect(thread.events.map((event) => event.line)).toEqual([0, 1]);
    expect(chart.data.lane2line[`proPipeline0@${thread.tid}`]).toBe(2);
  });

  it('assigns rows in ascending start order when track events are not sorted', () => {
    const chart = buildProChartData(createOutOfOrderOverlapModel(), 'pipeline');
    const process = chart.data.processes.proPipeline0;
    const events = Array.from(process.threads.values()).find((item) => item.kind === 'function')!.events;
    expect(events.map((event) => [event.args.function_id, event.line])).toEqual([[1, 1], [2, 0]]);
  });

  it('matches the single-graph zero-duration boundary rule', () => {
    const chart = buildProChartData(createZeroDurationBoundaryModel(), 'pipeline');
    const process = chart.data.processes.proPipeline0;
    const events = Array.from(process.threads.values()).find((item) => item.kind === 'function')!.events;
    expect(events.map((event) => [event.args.function_id, event.line])).toEqual([[1, 0], [2, 1], [3, 0]]);
  });
});
