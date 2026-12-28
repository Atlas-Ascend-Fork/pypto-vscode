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

import { buildProSwimlaneModel } from '../../../src/converter/proSwimlaneModel';

function makeGapEvents(): any[] {
  return [
    { ph: 'M', pid: 'core0.veccore0', name: 'process_name', args: { name: 'core0.veccore0' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'thread_name', args: { name: 'MTE2.instr' } },
    {
      ph: 'X', cat: 'pypto.gap', pid: 'core0.veccore0', tid: 'MTE2.instr', name: '', ts: 1, dur: 1,
      args: { fragment_id: 1, slice_ids: [9], function_id: 7 },
    },
    {
      ph: 'X', cat: 'pypto.gap', pid: 'core0.veccore0', tid: 'MTE2.instr', name: '', ts: 2, dur: 1,
      args: { fragment_id: 2, slice_ids: [9], functionId: 8 },
    },
    {
      ph: 'X', cat: 'pypto.gap', pid: 'core0.veccore0', tid: 'MTE2.instr', name: '', ts: 3, dur: 1,
      args: { fragment_id: 3, slice_ids: [9] },
    },
  ];
}

describe('pro gap functionId parsing', () => {
  it('keeps only explicit functionId values', () => {
    const model = buildProSwimlaneModel(makeGapEvents());
    const gaps = model.subcores[0].tracks[0].events;
    expect(gaps.map((node) => node.layer)).toEqual(['gap', 'gap', 'gap']);
    expect(gaps[0]).toMatchObject({ fragmentId: 1, functionId: 7, sliceIds: [9] });
    expect(gaps[1]).toMatchObject({ fragmentId: 2, functionId: 8, sliceIds: [9] });
    expect((gaps[2] as any).functionId).toBeUndefined();
  });

  it('does not infer functionId from gap sliceIds', () => {
    const events = makeGapEvents();
    const model = buildProSwimlaneModel(events);
    const gaps = model.subcores[0].tracks[0].events;
    expect((gaps[2] as any).functionId).toBeUndefined();
    expect((gaps[2] as any).sliceIds).toEqual([9]);
  });
});
