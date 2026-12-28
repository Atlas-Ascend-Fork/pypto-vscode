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
import { generateColorList, getColorByString } from '@/utils/color-list';
import type { ProInstructionNode, ProSliceNode } from 'ext:/converter/proSwimlaneModel';

export interface ProColorSet {
  dark: { base: string; light: string };
  light: { base: string; light: string };
}

export interface ProFunctionSegment {
  functionId: number;
  startTime: number;
  endTime: number;
  color: ProColorSet;
}

const darkPalette = generateColorList(360, true);
const lightPalette = generateColorList(360, false);
const SEGMENT_EPSILON = 1e-9;

export const PRO_NO_FUNCTION_COLOR: ProColorSet = {
  dark: { base: '#5f5f5f', light: '#808080' },
  light: { base: '#b8b8b8', light: '#d6d6d6' },
};

export function getProFunctionColor(functionId: number): ProColorSet {
  const key = `pro-function:${functionId}`;
  const dark = getColorByString(key, darkPalette.baseColorList, darkPalette.lightColorList);
  const light = getColorByString(key, lightPalette.baseColorList, lightPalette.lightColorList);
  return {
    dark: {
      base: dark.baseColor ?? '#666666',
      light: dark.lightColor ?? '#666666',
    },
    light: {
      base: light.baseColor ?? '#666666',
      light: light.lightColor ?? '#666666',
    },
  };
}

export function getProSliceColor(functionIds: readonly number[]): ProColorSet {
  return functionIds.length === 1 ? getProFunctionColor(functionIds[0]) : PRO_NO_FUNCTION_COLOR;
}

export function buildProFunctionSegments(
  slice: ProSliceNode,
  instructionById: ReadonlyMap<number, ProInstructionNode>,
): ProFunctionSegment[] {
  const sliceStart = slice.ts;
  const sliceEnd = slice.ts + slice.dur;
  if (!(sliceEnd > sliceStart)) {
    return [];
  }
  const segments: ProFunctionSegment[] = [];
  for (const instructionId of slice.instructionIds) {
    const instruction = instructionById.get(instructionId);
    if (!instruction || instruction.functionId === undefined) {
      continue;
    }
    const startTime = Math.max(sliceStart, instruction.ts);
    const endTime = Math.min(sliceEnd, instruction.ts + instruction.dur);
    if (!(endTime > startTime)) {
      continue;
    }
    segments.push({
      functionId: instruction.functionId,
      startTime,
      endTime,
      color: getProFunctionColor(instruction.functionId),
    });
  }
  segments.sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime || a.functionId - b.functionId);
  const merged: ProFunctionSegment[] = [];
  for (const segment of segments) {
    const previous = merged[merged.length - 1];
    if (previous
      && previous.functionId === segment.functionId
      && segment.startTime <= previous.endTime + SEGMENT_EPSILON) {
      previous.endTime = Math.max(previous.endTime, segment.endTime);
      continue;
    }
    merged.push({ ...segment });
  }
  return merged;
}
