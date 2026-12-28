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

/** 画布或时间信息无效时的最大缩放回退倍数。 */
export const PRO_ZOOM_FALLBACK_MAX_SCALE = 10;

/**
 * pro 最大缩放倍数：按时间范围与时间轴物理画布宽度计算。
 * 画布上下文、物理画布宽度或时间范围无效时回退到 10 倍。
 */
export function calculateProMaxScale(hasTimelineCanvas: boolean, canvasWidth: number, timeRange: number): number {
  if (!hasTimelineCanvas || !Number.isFinite(canvasWidth) || canvasWidth <= 0 || !Number.isFinite(timeRange) || timeRange <= 0) {
    return PRO_ZOOM_FALLBACK_MAX_SCALE;
  }
  const maxScale = Math.floor((timeRange / canvasWidth) * 1000 * 100);
  return maxScale > 0 ? maxScale : PRO_ZOOM_FALLBACK_MAX_SCALE;
}

/** 滑块档位数（1.25 倍一档）。 */
export function calculateProSliderMaxCount(maxScale: number): number {
  return Math.max(0, Math.round(Math.log(Math.max(1, maxScale)) / Math.log(1.25)));
}
