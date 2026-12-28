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
 * pypto-pro 三层模型适配到 swimGraph 的 process / thread / event 数据。
 * swimGraph 渲染组件负责绘制、时间轴和交互；这里补齐 process/thread/event 模型需要的字段、
 * 节点颜色、同一轨道内重叠节点的 line/lane2line 以及依赖关系。
 */
import type {
  ProInstructionNode,
  ProSliceNode,
  ProSwimlaneModel,
  ProSwimlaneNode,
  ProTrack,
  ProTrackKind,
} from 'ext:/converter/proSwimlaneModel';
import {
  buildProFunctionSegments,
  getProFunctionColor,
  getProSliceColor,
  PRO_NO_FUNCTION_COLOR,
  type ProColorSet,
} from './pro-function-colors';

export type ProChartMode = 'pipeline' | 'instruction';

export interface ProChartEvent {
  id: string;
  name: string;
  pid: string;
  tid: string;
  threadName: string;
  startTime: number;
  endTime: number;
  duration: number;
  ph: string;
  line: number;
  args: Record<string, any>;
  color: {
    dark: { base: string; light: string };
    light: { base: string; light: string };
  };
  dependencies: { predecessors: string[]; successors: string[] };
  renderStartTime: number;
  renderEndTime: number;
  renderDuration: number;
  [key: string]: any;
}

export interface ProChartThread {
  tid: string;
  threadName: string;
  kind: ProTrackKind;
  eventIds: string[];
  events: ProChartEvent[];
  isCounter: false;
}

export interface ProChartProcess {
  pid: string;
  processName: string;
  type: string;
  subcoreIndex: number;
  threads: Map<string, ProChartThread>;
  isRendered: boolean;
}

export interface ProChartData {
  processes: Record<string, ProChartProcess>;
  lane2line: Record<string, number>;
  timeInfo: { minTime: number; maxTime: number };
  tsScale: number;
}

export interface ProChartAdapterResult {
  data: ProChartData;
  processKeys: string[];
  threadCount: number;
  eventCount: number;
  timeRange: { minTime: number; maxTime: number };
  regionCount: number;
}

type ColorSet = ProColorSet;

function getSliceFunctionIds(
  node: ProSliceNode,
  instructionById: ReadonlyMap<number, ProInstructionNode>,
): number[] {
  const functionIds = new Set<number>();
  for (const instructionId of node.instructionIds) {
    const instruction = instructionById.get(instructionId);
    if (instruction?.functionId !== undefined) {
      functionIds.add(instruction.functionId);
    }
  }
  if (functionIds.size === 0) {
    for (const functionId of node.functionIds) {
      functionIds.add(functionId);
    }
  }
  return Array.from(functionIds).sort((a, b) => a - b);
}

function getEventColor(node: ProSwimlaneNode, sliceFunctionIds: readonly number[] = []): ColorSet {
  if (node.layer === 'function') {
    return getProFunctionColor(node.functionId);
  }
  if (node.layer === 'pipeline') {
    return getProSliceColor(sliceFunctionIds);
  }
  if (node.functionId !== undefined) {
    return getProFunctionColor(node.functionId);
  }
  return PRO_NO_FUNCTION_COLOR;
}

function getNodeName(node: ProSwimlaneNode): string {
  return node.name ?? '';
}

const PRO_LANE_MICROSECONDS_TO_NANOSECONDS = 1000;

/**
 * 事件行分配使用整数纳秒时间：模型节点以小数微秒提供 ts / dur，先按单图 process.ts 的口径
 * 取整为纳秒（dur 单独取整，结束时间为 start + dur），首尾相接的节点时间精确相等。
 * 只有行分配使用该时间，事件自身的 startTime / endTime 及显示、选择、时段框仍沿用微秒。
 */
function getLaneTimes(event: ProChartEvent): { start: number; duration: number } {
  return {
    start: Math.round(event.startTime * PRO_LANE_MICROSECONDS_TO_NANOSECONDS),
    duration: Math.round(event.duration * PRO_LANE_MICROSECONDS_TO_NANOSECONDS),
  };
}

function assignEventLines(events: ProChartEvent[]): number {
  const laneEvents = events
    .map((event) => ({ event, ...getLaneTimes(event) }))
    .sort((a, b) => a.start - b.start);
  const laneEnds: number[] = [];
  for (const item of laneEvents) {
    const end = item.start + item.duration;
    let lane = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (item.duration === 0 && item.start === laneEnds[i]) {
        continue;
      }
      if (item.start >= laneEnds[i]) {
        lane = i;
        laneEnds[i] = end;
        break;
      }
    }
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    }
    item.event.line = lane;
  }
  return Math.max(1, laneEnds.length);
}

function isNodeIncluded(node: ProSwimlaneNode, mode: ProChartMode): boolean {
  if (mode === 'pipeline') {
    return node.layer === 'function' || node.layer === 'pipeline';
  }
  return node.layer === 'instruction' || node.layer === 'gap';
}

function getNodeId(node: ProSwimlaneNode, processKey: string, index: number): string {
  if (node.layer === 'function') {
    return `${processKey}@function:${node.functionId}`;
  }
  if (node.layer === 'pipeline') {
    return `${processKey}@slice:${node.sliceId}`;
  }
  if (node.layer === 'gap') {
    return `${processKey}@gap:${node.fragmentId ?? index}`;
  }
  return `${processKey}@instruction:${node.instructionId}`;
}

function buildEventArgs(
  node: ProSwimlaneNode,
  instructionById: ReadonlyMap<number, ProInstructionNode>,
  sliceFunctionIds: readonly number[] = [],
): Record<string, any> {
  const args: Record<string, any> = { wrapId: -1 };
  if (node.layer === 'function') {
    args.function_id = node.functionId;
    args.dsl_function = node.dslFunction;
    args.instruction_ids = node.instructionIds;
  } else if (node.layer === 'pipeline') {
    args.slice_id = node.sliceId;
    args.instruction_ids = node.instructionIds;
    args.function_ids = [...sliceFunctionIds];
    if (sliceFunctionIds.length >= 2) {
      const segments = buildProFunctionSegments(node, instructionById);
      if (segments.length > 0) {
        args.function_segments = segments;
      }
    }
  } else if (node.layer === 'instruction') {
    args.instruction_id = node.instructionId;
    args.dsl_function = node.dslFunction;
    args.slice_ids = node.sliceIds;
    args.function_id = node.functionId;
  } else {
    args.fragment_id = node.fragmentId;
    args.slice_ids = node.sliceIds;
    args.function_id = node.functionId;
  }
  return args;
}

function buildEvent(
  node: ProSwimlaneNode,
  track: ProTrack,
  processKey: string,
  threadKey: string,
  eventId: string,
  instructionById: ReadonlyMap<number, ProInstructionNode>,
  sliceFunctionIds: readonly number[] = [],
): ProChartEvent {
  const startTime = node.ts;
  const endTime = node.ts + node.dur;
  return {
    id: eventId,
    name: getNodeName(node),
    pid: processKey,
    tid: threadKey,
    threadName: track.name,
    startTime,
    endTime,
    duration: node.dur,
    ph: 'X',
    line: 0,
    args: buildEventArgs(node, instructionById, sliceFunctionIds),
    color: getEventColor(node, sliceFunctionIds),
    dependencies: { predecessors: [], successors: []},
    renderStartTime: startTime,
    renderEndTime: endTime,
    renderDuration: node.dur,
  };
}

function scanInstructionSliceMap(model: ProSwimlaneModel): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (const subcore of model.subcores) {
    for (const track of subcore.tracks) {
      if (track.kind !== 'instruction') {
        continue;
      }
      for (const node of track.events) {
        if (node.layer === 'instruction') {
          map.set(node.instructionId, node.sliceIds);
        }
      }
    }
  }
  return map;
}

export function getProModelTimeRange(model: ProSwimlaneModel): { minTime: number; maxTime: number } {
  let minTime = Number.POSITIVE_INFINITY;
  let maxTime = Number.NEGATIVE_INFINITY;
  for (const subcore of model.subcores) {
    for (const track of subcore.tracks) {
      for (const node of track.events) {
        minTime = Math.min(minTime, node.ts);
        maxTime = Math.max(maxTime, node.ts + node.dur);
      }
    }
  }
  if (!Number.isFinite(minTime) || !Number.isFinite(maxTime)) {
    return { minTime: 0, maxTime: 1 };
  }
  if (maxTime <= minTime) {
    return { minTime, maxTime: minTime + 1 };
  }
  return { minTime, maxTime };
}

function addDependency(eventById: Map<string, ProChartEvent>, sourceId: string, destinationId: string): void {
  if (!sourceId || !destinationId || sourceId === destinationId) {
    return;
  }
  const source = eventById.get(sourceId);
  const destination = eventById.get(destinationId);
  if (!source || !destination) {
    return;
  }
  if (!source.dependencies.successors.includes(destinationId)) {
    source.dependencies.successors.push(destinationId);
  }
  if (!destination.dependencies.predecessors.includes(sourceId)) {
    destination.dependencies.predecessors.push(sourceId);
  }
}

function attachDependencies(
  model: ProSwimlaneModel,
  mode: ProChartMode,
  eventById: Map<string, ProChartEvent>,
  instructionEventByNodeId: Map<number, string>,
  sliceEventByNodeId: Map<number, string>,
  instructionSliceIds: Map<number, number[]>,
): void {
  const add = (sourceId: string, destinationId: string) => {
    addDependency(eventById, sourceId, destinationId);
  };
  for (const dep of model.dependencies) {
    if (mode === 'instruction') {
      const sourceId = instructionEventByNodeId.get(dep.sourceInstructionId);
      const destinationId = instructionEventByNodeId.get(dep.destinationInstructionId);
      if (sourceId && destinationId) {
        add(sourceId, destinationId);
      }
      continue;
    }
    const sourceSlices = instructionSliceIds.get(dep.sourceInstructionId) ?? [];
    const destinationSlices = instructionSliceIds.get(dep.destinationInstructionId) ?? [];
    for (const sourceSlice of sourceSlices) {
      const sourceId = sliceEventByNodeId.get(sourceSlice);
      if (!sourceId) {
        continue;
      }
      for (const destinationSlice of destinationSlices) {
        const destinationId = sliceEventByNodeId.get(destinationSlice);
        if (destinationId) {
          add(sourceId, destinationId);
        }
      }
    }
  }
}

export function buildProChartData(
  model: ProSwimlaneModel,
  mode: ProChartMode,
  timeRange: { minTime: number; maxTime: number } = getProModelTimeRange(model),
): ProChartAdapterResult {
  const data: ProChartData = {
    processes: {},
    lane2line: {},
    timeInfo: { minTime: timeRange.minTime, maxTime: timeRange.maxTime },
    tsScale: 1,
  };
  const processKeys: string[] = [];
  const eventById = new Map<string, ProChartEvent>();
  const instructionEventByNodeId = new Map<number, string>();
  const sliceEventByNodeId = new Map<number, string>();
  const instructionSliceIds = scanInstructionSliceMap(model);
  const instructionById = new Map<number, ProInstructionNode>();
  for (const subcore of model.subcores) {
    for (const track of subcore.tracks) {
      for (const node of track.events) {
        if (node.layer === 'instruction') {
          instructionById.set(node.instructionId, node);
        }
      }
    }
  }
  let threadCount = 0;
  let eventCount = 0;
  let regionCount = 0;

  model.subcores.forEach((subcore, subcoreIndex) => {
    const processKey = `pro${mode === 'pipeline' ? 'Pipeline' : 'Instruction'}${subcoreIndex}`;
    const threads = new Map<string, ProChartThread>();
    let threadIndex = 0;
    for (const track of subcore.tracks) {
      if (mode === 'pipeline' && track.kind !== 'function' && track.kind !== 'pipeline') {
        continue;
      }
      if (mode === 'instruction' && track.kind !== 'instruction') {
        continue;
      }
      const threadKey = `t-${threadIndex}`;
      threadIndex += 1;
      threadCount += 1;
      const events: ProChartEvent[] = [];
      track.events.forEach((node, nodeIndex) => {
        if (!isNodeIncluded(node, mode)) {
          return;
        }
        const eventId = getNodeId(node, processKey, nodeIndex);
        const sliceFunctionIds = node.layer === 'pipeline'
          ? getSliceFunctionIds(node, instructionById)
          : [];
        const event = buildEvent(node, track, processKey, threadKey, eventId, instructionById, sliceFunctionIds);
        events.push(event);
        eventById.set(eventId, event);
        eventCount += 1;
        regionCount += 1;
        if (node.layer === 'instruction') {
          instructionEventByNodeId.set(node.instructionId, eventId);
        } else if (node.layer === 'pipeline') {
          sliceEventByNodeId.set(node.sliceId, eventId);
        }
      });
      const lineCount = assignEventLines(events);
      data.lane2line[`${processKey}@${threadKey}`] = lineCount;
      threads.set(threadKey, {
        tid: threadKey,
        threadName: track.name,
        kind: track.kind,
        eventIds: events.map((event) => event.id),
        events,
        isCounter: false,
      });
    }
    data.processes[processKey] = {
      pid: processKey,
      processName: subcore.name,
      type: 'kernel',
      subcoreIndex,
      threads,
      isRendered: true,
    };
    processKeys.push(processKey);
  });

  attachDependencies(model, mode, eventById, instructionEventByNodeId, sliceEventByNodeId, instructionSliceIds);

  return {
    data,
    processKeys,
    threadCount,
    eventCount,
    timeRange,
    regionCount,
  };
}
