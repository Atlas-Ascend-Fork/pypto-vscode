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
  calculateProMaxScale,
  calculateProSliderMaxCount,
  PRO_ZOOM_FALLBACK_MAX_SCALE,
} from '../service/pro-zoom-limit';

describe('pro zoom limit', () => {
  it('uses the legacy single-chart formula for max scale', () => {
    // 单图最大缩放公式：floor((timeRange / canvasWidth) * 1000 * 100)
    expect(calculateProMaxScale(true, 1172, 1086.442)).toBe(92_699);
    expect(calculateProMaxScale(true, 1172.2, 1086.442)).toBe(92_684);
    expect(calculateProMaxScale(true, 1692, 1086.442)).toBe(64_210);
    expect(calculateProMaxScale(true, 1000, 1000)).toBe(100_000);
    expect(calculateProMaxScale(true, 1000, 1000) * 10).toBe(1_000_000);
    // 4096/8192 实际 timeRange；846x699/DPR2 下 pro 图表时间轴物理宽度为 1192。
    expect(calculateProMaxScale(true, 1192, 1086.442)).toBe(91_144);
    expect(calculateProMaxScale(true, 1192, 4309.341)).toBe(361_521);
  });

  it('returns the legacy fallback when canvas/time information is unavailable', () => {
    expect(PRO_ZOOM_FALLBACK_MAX_SCALE).toBe(10);
    expect(calculateProMaxScale(false, 1172.2, 1086.442)).toBe(10);
    expect(calculateProMaxScale(true, 0, 1086.442)).toBe(10);
    expect(calculateProMaxScale(true, 1172.2, 0)).toBe(10);
    expect(calculateProMaxScale(true, Number.NaN, 1086.442)).toBe(10);
    expect(calculateProMaxScale(true, 1172.2, Number.POSITIVE_INFINITY)).toBe(10);
  });

  it('derives slider steps with the same 1.25 ratio as the old view', () => {
    expect(calculateProSliderMaxCount(10)).toBe(10);
    expect(calculateProSliderMaxCount(92_699)).toBe(51);
    expect(calculateProSliderMaxCount(91_144)).toBe(51);
    expect(calculateProSliderMaxCount(361_521)).toBe(57);
    expect(calculateProSliderMaxCount(64_210)).toBe(50);
    expect(calculateProSliderMaxCount(100)).toBe(21);
  });
});
