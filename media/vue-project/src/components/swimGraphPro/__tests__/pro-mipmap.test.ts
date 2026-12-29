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

import {
  getProThreadMaxRenderDuration,
  initializeProThreadMipmap,
  PRO_MIPMAP_PIXEL_THRESHOLD,
  shouldInitializeProMipmapThread,
} from '../service/pro-mipmap';

function createThread(overrides: Record<string, any> = {}): any {
  return {
    tid: 't0',
    threadName: 'compute_qk',
    kind: 'function',
    isCounter: false,
    eventIds: ['e0', 'e1'],
    ...overrides,
  };
}

function createEvents(count: number): any[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `e${index}`,
    startTime: index,
    endTime: index + 0.5,
    renderStartTime: index,
    renderEndTime: index + 0.5,
  }));
}

describe('pro all-lane mipmap policy', () => {
  it('uses the shared 5px threshold', () => {
    expect(PRO_MIPMAP_PIXEL_THRESHOLD).toBe(5);
  });

  it('covers function, pipeline and instruction lanes without an event-count threshold', () => {
    for (const kind of ['function', 'pipeline', 'instruction']) {
      const oneEvent = createThread({ kind, eventIds: ['e0'] });
      const manyEvents = createThread({ kind, eventIds: createEvents(250).map((event) => event.id) });
      expect(shouldInitializeProMipmapThread(oneEvent)).toBe(true);
      expect(shouldInitializeProMipmapThread(manyEvents)).toBe(true);
    }
  });

  it('skips counter lanes, existing mipmaps and empty lanes', () => {
    expect(shouldInitializeProMipmapThread(createThread({ isCounter: true }))).toBe(false);
    expect(shouldInitializeProMipmapThread(createThread({ _sliceMipmap: {} }))).toBe(false);
    expect(shouldInitializeProMipmapThread(createThread({ eventIds: [] }))).toBe(false);
  });

  it('builds one mipmap per thread and marks it as a pro visual lane', () => {
    const thread = createThread({ kind: 'pipeline' });
    const events = createEvents(3);

    expect(initializeProThreadMipmap(thread, events)).toBe(true);
    expect(thread._sliceMipmap).toBeTruthy();
    expect(thread._proMipmapVisual).toBe(true);
    expect(thread._proMipmapPixelThreshold).toBe(5);
    expect(thread._maxRenderDuration).toBeCloseTo(0.5);

    const firstMipmap = thread._sliceMipmap;
    expect(initializeProThreadMipmap(thread, events)).toBe(false);
    expect(thread._sliceMipmap).toBe(firstMipmap);
  });

  it('keeps the empty fallback and computes render duration from the rendered range', () => {
    expect(initializeProThreadMipmap(createThread(), [])).toBe(false);
    expect(getProThreadMaxRenderDuration([
      { renderStartTime: 10, renderEndTime: 12.5, startTime: 0, endTime: 100 },
      { startTime: 3, endTime: 7 },
      null,
    ])).toBeCloseTo(4);
  });
});
