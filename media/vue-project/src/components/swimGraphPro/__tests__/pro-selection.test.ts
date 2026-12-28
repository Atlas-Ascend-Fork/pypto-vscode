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
import { buildProSelectionIndex, computeProSelection } from '../service/pro-selection';

function createModel(): ProSwimlaneModel {
  const codeRefs = (line: number) => [{ file: 'kernel.py', line, kind: 'source' as const }];
  return {
    format: 'pypto-pro',
    contractVersion: 1,
    codeFiles: [{ file: 'kernel.py', kind: 'source' }],
    dependencies: [
      { id: 1, sourceInstructionId: 10, destinationInstructionId: 20 },
      { id: 2, sourceInstructionId: 20, destinationInstructionId: 21 },
      { id: 3, sourceInstructionId: 21, destinationInstructionId: 30 },
    ],
    stats: { subcores: 1, tracks: 3, functions: 2, slices: 3, instructions: 5, gaps: 0, dependencies: 3, codeFiles: 1 },
    subcores: [{
      pid: 'core0',
      name: 'core0',
      tracks: [
        {
          tid: 'fn',
          name: 'fnTrack',
          kind: 'function',
          events: [
            { layer: 'function', functionId: 1, name: 'fn1', ts: 0, dur: 3, codeRefs: codeRefs(1), instructionIds: [10, 11, 20] },
            { layer: 'function', functionId: 2, name: 'fn2', ts: 3, dur: 2, codeRefs: codeRefs(2), instructionIds: [21, 30] },
          ],
        },
        {
          tid: 'MTE3',
          name: 'MTE3',
          kind: 'pipeline',
          events: [
            { layer: 'pipeline', sliceId: 100, name: 'slice100', ts: 0, dur: 1, instructionIds: [10, 11], functionIds: [1] },
            { layer: 'pipeline', sliceId: 101, name: 'slice101', ts: 1, dur: 1, instructionIds: [20], functionIds: [1] },
            { layer: 'pipeline', sliceId: 102, name: 'slice102', ts: 2, dur: 3, instructionIds: [21, 30], functionIds: [2] },
          ],
        },
        {
          tid: 'MTE3.instr',
          name: 'MTE3.instr',
          kind: 'instruction',
          events: [
            {
              layer: 'instruction', instructionId: 10, name: 'i10', ts: 0, dur: 0.4,
              sliceIds: [100], functionId: 1, codeRefs: codeRefs(10),
            },
            {
              layer: 'instruction', instructionId: 11, name: 'i11', ts: 0.4, dur: 0.4,
              sliceIds: [100], functionId: 1, codeRefs: codeRefs(11),
            },
            {
              layer: 'instruction', instructionId: 20, name: 'i20', ts: 1, dur: 0.4,
              sliceIds: [101], functionId: 1, codeRefs: codeRefs(20),
            },
            { layer: 'instruction', instructionId: 21, name: 'i21', ts: 2, dur: 1, sliceIds: [102], functionId: 2, codeRefs: codeRefs(21) },
            { layer: 'instruction', instructionId: 30, name: 'i30', ts: 3, dur: 1, sliceIds: [102], functionId: 2, codeRefs: codeRefs(30) },
          ],
        },
      ],
    }],
  };
}

function selectionFor(layer: 'pipeline' | 'function' | 'instruction', id: number) {
  const model = createModel();
  const index = buildProSelectionIndex(model);
  const clicked = layer === 'pipeline'
    ? index.slices.get(id)
    : layer === 'function'
      ? index.functions.get(id)
      : index.instructions.get(id);
  if (!clicked) {
    throw new Error(`missing ${layer} ${id}`);
  }
  return computeProSelection(index, clicked as any, layer === 'instruction' ? 'instruction' : 'pipeline');
}

describe('pro selection coordinator computations', () => {
  it('derives slice sets from instruction IDs and instruction-level dependency chains', () => {
    const result = selectionFor('pipeline', 100);
    expect([...result.pipeline.selectedIds].sort()).toEqual([
      'proPipeline0@function:1',
      'proPipeline0@slice:100',
    ]);
    expect([...result.pipeline.relatedIds].sort()).toEqual([
      'proPipeline0@slice:101',
      'proPipeline0@slice:102',
    ]);
    expect([...result.instruction.selectedIds].sort()).toEqual([
      'proInstruction0@instruction:10',
      'proInstruction0@instruction:11',
    ]);
    expect(result.instruction.relatedIds.size).toBe(0);
    expect(result.pipeline.dependencyEdges).toEqual([
      ['proPipeline0@slice:100', 'proPipeline0@slice:101'],
      ['proPipeline0@slice:101', 'proPipeline0@slice:102'],
    ]);
    expect(result.targetInstructionTracks).toEqual(['MTE3.instr']);
    expect(result.codeRefs.map((ref) => ref.line)).toEqual([10, 11]);
  });

  it('derives instruction click dependency chain and pipeline slices by ID', () => {
    const result = selectionFor('instruction', 20);
    expect([...result.instruction.selectedIds]).toEqual(['proInstruction0@instruction:20']);
    expect([...result.instruction.relatedIds].sort()).toEqual([
      'proInstruction0@instruction:10',
      'proInstruction0@instruction:21',
      'proInstruction0@instruction:30',
    ]);
    expect([...result.pipeline.selectedIds].sort()).toEqual([
      'proPipeline0@function:1',
      'proPipeline0@slice:101',
    ]);
    expect(result.pipeline.relatedIds.size).toBe(0);
    expect(result.targetPipelineTracks).toEqual(['MTE3']);
    expect(result.instruction.dependencyEdges.length).toBeGreaterThan(0);
  });

  it('derives function click instructions and slices from model fields', () => {
    const result = selectionFor('function', 1);
    expect([...result.pipeline.selectedIds].sort()).toEqual([
      'proPipeline0@function:1',
      'proPipeline0@slice:100',
      'proPipeline0@slice:101',
    ]);
    expect([...result.instruction.selectedIds].sort()).toEqual([
      'proInstruction0@instruction:10',
      'proInstruction0@instruction:11',
      'proInstruction0@instruction:20',
    ]);
    expect(result.pipeline.relatedIds.size).toBe(0);
    expect(result.instruction.relatedIds.size).toBe(0);
    expect(result.targetInstructionTracks).toEqual(['MTE3.instr']);
  });
});
