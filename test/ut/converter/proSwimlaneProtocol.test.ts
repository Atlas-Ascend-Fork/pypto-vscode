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

import { buildProSwimlaneModel } from '../../../src/converter/proSwimlaneModel';
import {
  assembleProSwimlaneModel,
  createProSwimlaneAssembler,
  splitProSwimlaneModel,
  type ProSwimDataPackage,
} from '../../../src/converter/proSwimlaneProtocol';

function makeEvents(): any[] {
  return [
    { ph: 'M', pid: 'core0.veccore0', name: 'process_name', args: { name: 'core0.veccore0' } },
    { ph: 'M', pid: 'core0.veccore0', name: 'process_sort_index', args: { sort_index: 1 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_name', args: { name: 'foo' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_sort_index', args: { sort_index: 0 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'thread_name', args: { name: 'MTE2.instr' } },
    {
      ph: 'X', cat: 'pypto.function', pid: 'core0.veccore0', tid: 'fn:foo', name: 'i=0', ts: 10, dur: 5,
      args: { function_id: 7, dsl_function: 'foo', instruction_ids: [100, 101, 102], source: '/data/x/test_foo.py:12' },
    },
    { ph: 'X', cat: 'pypto.busy', pid: 'core0.veccore0', tid: 'MTE2', name: 'MTE2 · i=0', ts: 10, dur: 5, args: { slice_id: 3, instructions: [{ id: 100 }] } },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · MOVE · foo', ts: 11, dur: 1,
      args: { instruction_id: 100, slice_ids: [3], code: '/data/x/test_foo.py:21' },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · LOAD · foo', ts: 12, dur: 1,
      args: { instruction_id: 101, slice_ids: [3], code: '/data/x/test_foo.py:20' },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · ADD · foo', ts: 13, dur: 1,
      args: { instruction_id: 102, slice_ids: [3], code: '/data/x/test_foo.py:22' },
    },
    {
      ph: 's', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 11, name: 'mutex 1',
      args: { kind: 'buffer_order', source_instruction_id: 100, destination_instruction_id: 101 },
    },
    {
      ph: 'f', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 12, name: 'mutex 1', bp: 'e',
      args: { kind: 'buffer_order', source_instruction_id: 100, destination_instruction_id: 101 },
    },
  ];
}

describe('proSwimlaneProtocol', () => {
  it('splits a model into init/events/dependencies/done packages and assembles it back', () => {
    const model = buildProSwimlaneModel(makeEvents());
    const packages = splitProSwimlaneModel(model, 2);

    expect(packages[0].type).toBe('init');
    expect(packages[packages.length - 1]).toEqual({ type: 'done' });

    const init = packages[0] as Extract<ProSwimDataPackage, { type: 'init' }>;
    expect(init.stats).toEqual(model.stats);
    expect(init.codeFiles).toEqual(model.codeFiles);
    for (const subcore of init.subcores) {
      for (const track of subcore.tracks) {
        expect(track.events).toEqual([]);
      }
    }

    const eventsPackages = packages.filter((pkg) => pkg.type === 'events');
    const eventCounts = eventsPackages.map((pkg) => (pkg as Extract<ProSwimDataPackage, { type: 'events' }>).events.length);
    // 指令轨道 3 条指令按 2 条/包切分为 2 包，函数/流水/指令各轨道另有 1 包
    expect(eventCounts).toEqual(expect.arrayContaining([2, 1]));

    const rebuilt = assembleProSwimlaneModel(packages);
    expect(rebuilt).toEqual(model);
  });

  it('assembler tolerates out-of-order events packages and empty streams', () => {
    const model = buildProSwimlaneModel(makeEvents());
    const packages = splitProSwimlaneModel(model, 2);
    const init = packages.find((pkg) => pkg.type === 'init') as Extract<ProSwimDataPackage, { type: 'init' }>;
    const events = packages.filter((pkg) => pkg.type === 'events');
    const dependencies = packages.find((pkg) => pkg.type === 'dependencies');

    const assembler = createProSwimlaneAssembler();
    expect(assembler.build()).toBeNull();
    // 乱序喂包：events 先于 init、且不按轨道顺序到达
    assembler.add(events[2]);
    assembler.add({ type: 'done' });
    assembler.add(events[0]);
    assembler.add(init);
    assembler.add(dependencies!);
    assembler.add(events[3]);
    assembler.add(events[1]);
    expect(assembler.build()).toEqual(model);
  });
});