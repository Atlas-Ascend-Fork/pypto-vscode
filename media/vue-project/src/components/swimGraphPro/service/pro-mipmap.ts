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

/**
 * pro 泳道图的 mipmap 覆盖范围。
 * 函数、通道和指令轨道使用同一套 5px 聚合口径，事件数量不参与判定。
 */
import { MIPMAP_PIXEL_THRESHOLD, SliceMipmap } from '../../swimGraph/swimGraphProcesses/render/mipmapRender';

export const PRO_MIPMAP_PIXEL_THRESHOLD = MIPMAP_PIXEL_THRESHOLD;

export interface ProMipmapThreadLike {
  eventIds?: string[];
  isCounter?: boolean;
  _sliceMipmap?: unknown;
}

export function shouldInitializeProMipmapThread(thread: ProMipmapThreadLike | null | undefined): boolean {
  return !!thread
    && !thread.isCounter
    && !thread._sliceMipmap
    && Array.isArray(thread.eventIds)
    && thread.eventIds.length > 0;
}

export function getProThreadMaxRenderDuration(events: any[]): number {
  let max = 0;
  for (const event of events) {
    if (!event) {
      continue;
    }
    const start = event.renderStartTime ?? event.startTime ?? 0;
    const end = event.renderEndTime ?? event.endTime ?? 0;
    if (Number.isFinite(start) && Number.isFinite(end)) {
      max = Math.max(max, end - start);
    }
  }
  return max;
}

export function initializeProThreadMipmap(thread: any, events: any[]): boolean {
  if (!shouldInitializeProMipmapThread(thread) || !Array.isArray(events) || events.length === 0) {
    return false;
  }
  thread._sliceMipmap = new SliceMipmap(events);
  thread._proMipmapVisual = true;
  thread._proMipmapPixelThreshold = PRO_MIPMAP_PIXEL_THRESHOLD;
  thread._maxRenderDuration = getProThreadMaxRenderDuration(events);
  return true;
}
