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
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildProSwimlaneModel } from '../../../src/converter/proSwimlaneModel';
import { loadProSwimlaneModel, streamProSwimlaneEvents } from '../../../src/converter/proSwimlaneReader';

const dataRoot = process.env.PTO_TEST_DATA_ROOT ?? resolve(__dirname, '../../../../PTO-TestData');
const datasets = ['with_function_softmax', 'with_function_two_loop'];
const fileCandidates = (dataset: string): string[] => [
  resolve(dataRoot, 'pro', dataset, 'pipeline.instructions.perfetto.json'),
  resolve(dataRoot, dataset, 'pipeline.instructions.perfetto.json'),
];
const datasetFile = (dataset: string): string => fileCandidates(dataset).find((candidate) => existsSync(candidate)) ?? fileCandidates(dataset)[0];

describe.each(datasets)('pro fast JSON path on real data: %s', (dataset) => {
  const file = datasetFile(dataset);
  it.skipIf(!existsSync(file))('matches the stream-built model', async () => {
    let parseMode: string | undefined;
    const fastModel = await loadProSwimlaneModel(file, { onParseMode: (mode) => { parseMode = mode; } });
    expect(parseMode).toBe('json');

    const events: any[] = [];
    await streamProSwimlaneEvents(file, (event) => events.push(event));
    const streamModel = buildProSwimlaneModel(events);
    expect(fastModel).toEqual(streamModel);
    expect(fastModel.stats.functions).toBeGreaterThan(0);
    expect(fastModel.stats.dependencies).toBeGreaterThan(0);
  });
});
