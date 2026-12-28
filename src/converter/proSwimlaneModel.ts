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
 * pypto-pro 三层泳道图（函数 / 流水 / 指令）的数据模型与构建器。
 *
 * 输入是 pipeline.instructions.perfetto.json 中的 traceEvents 事件流，输出前端可直接消费的三层行模型。
 * 约束：
 * - 只保留本版本界面需要的字段（见《pypto-pro 三层泳道图需求文档》4.5 / 4.17 节）；
 * - 节点不携带 pid / tid，所属子核、轨道就是它的上下文；
 * - 关联关系留在节点上：function.instructionIds、slice.instructionIds、instruction.sliceIds、instruction.functionId；
 * - 依赖关系输出为 s/f 配对后的边表，需要邻接表时用 buildProDependencyAdjacency 生成。
 */

export type ProCodeKind = 'source' | 'cce';

/** 节点代码字段解析后的“文件:行号”。行号无效（缺失 / 0）时为 null。 */
export interface ProCodeRef {
  file: string;
  line: number | null;
  kind: ProCodeKind;
}

/** 溯源下拉框里的文件（所有节点代码字段去重后的结果）。 */
export interface ProCodeFile {
  file: string;
  kind: ProCodeKind;
}

export interface ProFunctionNode {
  layer: 'function';
  functionId: number;
  name: string;
  ts: number;
  dur: number;
  dslFunction?: string;
  codeRefs: ProCodeRef[];
  instructionIds: number[];
}

export interface ProSliceNode {
  layer: 'pipeline';
  sliceId: number;
  name: string;
  ts: number;
  dur: number;
  instructionIds: number[];
  /** 该切片包含的指令所属的函数节点；由 function.instructionIds 反推。 */
  functionIds: number[];
}

export interface ProInstructionNode {
  layer: 'instruction';
  instructionId: number;
  name: string;
  ts: number;
  dur: number;
  sliceIds: number[];
  /** 由 function.instructionIds 反推；不在任何函数节点内时为空。 */
  functionId?: number;
  dslFunction?: string;
  codeRefs: ProCodeRef[];
}

export interface ProGapNode {
  layer: 'gap';
  fragmentId?: number;
  /** 数据显式提供的函数归属；缺失时不从所属切片反推。 */
  functionId?: number;
  name: string;
  ts: number;
  dur: number;
  sliceIds: number[];
}

export type ProSwimlaneNode = ProFunctionNode | ProSliceNode | ProInstructionNode | ProGapNode;

export type ProTrackKind = 'function' | 'pipeline' | 'instruction';

export interface ProTrack {
  tid: string;
  name: string;
  kind: ProTrackKind;
  events: ProSwimlaneNode[];
}

export interface ProSubcore {
  pid: string;
  name: string;
  tracks: ProTrack[];
}

/** 指令间依赖边（s/f 事件配对后的结果）。 */
export interface ProDependencyFlow {
  id: number;
  sourceInstructionId: number;
  destinationInstructionId: number;
  kind?: string;
  resourceId?: number;
  syncRole?: string;
  certainty?: string;
}

export interface ProSwimlaneStats {
  subcores: number;
  tracks: number;
  functions: number;
  slices: number;
  instructions: number;
  gaps: number;
  dependencies: number;
  codeFiles: number;
}

export interface ProSwimlaneModel {
  format: 'pypto-pro';
  contractVersion: 1;
  subcores: ProSubcore[];
  dependencies: ProDependencyFlow[];
  codeFiles: ProCodeFile[];
  stats: ProSwimlaneStats;
}

export interface ProDependencyAdjacency {
  /** 指令 id → 上游指令 id 列表。 */
  predecessors: Map<number, number[]>;
  /** 指令 id → 下游指令 id 列表。 */
  successors: Map<number, number[]>;
}

const SOURCE_CODE_EXTENSIONS = ['.py'];
const EMPTY_CODE_REFS: ProCodeRef[] = [];

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function toInt(value: unknown): number | undefined {
  const num = toNumber(value);
  if (num === undefined || !Number.isInteger(num)) {
    return undefined;
  }
  return num;
}

function toText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return undefined;
}

function toIntArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: number[] = [];
  for (const item of value) {
    const num = toInt(item);
    if (num !== undefined) {
      result.push(num);
    }
  }
  return result;
}

function isSourceCodeFile(file: string): boolean {
  const lower = file.toLowerCase();
  return SOURCE_CODE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function classifyCodeFile(file: string): ProCodeKind {
  return isSourceCodeFile(file) ? 'source' : 'cce';
}

/**
 * 解析代码字段（args.code / args.source）。
 * 支持多行调用栈：每行一个“文件:行号”；行号缺失或 <= 0 时记为 null（无有效行号）。
 */
export function parseCodeRefs(raw: unknown): ProCodeRef[] {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return [];
  }
  const refs: ProCodeRef[] = [];
  for (const lineText of raw.split(/\r?\n/)) {
    const trimmed = lineText.trim();
    if (trimmed === '') {
      continue;
    }
    let file = trimmed;
    let line: number | null = null;
    const match = trimmed.match(/^(.*):(\d+)$/);
    if (match) {
      file = match[1].trim();
      const parsedLine = Number(match[2]);
      line = Number.isInteger(parsedLine) && parsedLine > 0 ? parsedLine : null;
    }
    if (file === '') {
      continue;
    }
    refs.push({ file, line, kind: classifyCodeFile(file) });
  }
  return refs;
}

export function buildProDependencyAdjacency(flows: readonly ProDependencyFlow[]): ProDependencyAdjacency {
  const predecessors = new Map<number, number[]>();
  const successors = new Map<number, number[]>();
  for (const flow of flows) {
    const predList = predecessors.get(flow.destinationInstructionId) ?? [];
    predList.push(flow.sourceInstructionId);
    predecessors.set(flow.destinationInstructionId, predList);

    const succList = successors.get(flow.sourceInstructionId) ?? [];
    succList.push(flow.destinationInstructionId);
    successors.set(flow.sourceInstructionId, succList);
  }
  return { predecessors, successors };
}

interface TrackDraft {
  tid: string;
  name?: string;
  kind: ProTrackKind;
  sortIndex?: number;
  events: ProSwimlaneNode[];
}

interface SubcoreDraft {
  pid: string;
  name?: string;
  sortIndex?: number;
  tracks: Map<string, TrackDraft>;
}

interface FlowPayload {
  sourceInstructionId?: number;
  destinationInstructionId?: number;
  kind?: string;
  resourceId?: number;
  syncRole?: string;
  certainty?: string;
}

interface FlowDraft {
  start?: FlowPayload;
  finish?: FlowPayload;
}

function trackKindOfTid(tid: string): ProTrackKind {
  if (tid.startsWith('fn:')) {
    return 'function';
  }
  if (tid.endsWith('.instr')) {
    return 'instruction';
  }
  return 'pipeline';
}

function defaultTrackName(tid: string, kind: ProTrackKind): string {
  if (kind === 'function' && tid.startsWith('fn:')) {
    return tid.slice('fn:'.length);
  }
  return tid;
}

function compareByIndexThenName(indexA: number | undefined, nameA: string, indexB: number | undefined, nameB: string): number {
  const sortA = indexA ?? Number.POSITIVE_INFINITY;
  const sortB = indexB ?? Number.POSITIVE_INFINITY;
  if (sortA !== sortB) {
    return sortA - sortB;
  }
  if (nameA < nameB) {
    return -1;
  }
  if (nameA > nameB) {
    return 1;
  }
  return 0;
}

/**
 * 逐事件喂入 traceEvents，最后 build() 得到三层模型。
 * 该构建器只保留需求需要的字段，原始事件对象不会被引用（构建后可回收）。
 */
export class ProSwimlaneBuilder {
  private subcores = new Map<string, SubcoreDraft>();
  private flows = new Map<number, FlowDraft>();
  private codeFileKinds = new Map<string, ProCodeKind>();
  private codeRefCache = new Map<string, ProCodeRef[]>();

  public addEvents(events: Iterable<any>): void {
    for (const event of events) {
      this.addEvent(event);
    }
  }

  public addEvent(event: any): void {
    if (!isRecord(event)) {
      return;
    }
    if (event.ph === 'M') {
      this.addMetadata(event);
      return;
    }
    if (event.ph === 'X') {
      this.addNode(event);
      return;
    }
    if (event.ph === 's' || event.ph === 'f') {
      this.addFlowEvent(event);
    }
  }

  private getSubcore(pid: string): SubcoreDraft {
    let subcore = this.subcores.get(pid);
    if (!subcore) {
      subcore = { pid, tracks: new Map() };
      this.subcores.set(pid, subcore);
    }
    return subcore;
  }

  private getTrack(pid: string, tid: string): TrackDraft {
    const subcore = this.getSubcore(pid);
    let track = subcore.tracks.get(tid);
    if (!track) {
      track = { tid, kind: trackKindOfTid(tid), events: []};
      subcore.tracks.set(tid, track);
    }
    return track;
  }

  private getCodeRefs(raw: unknown): ProCodeRef[] {
    if (typeof raw !== 'string' || raw.trim() === '') {
      return EMPTY_CODE_REFS;
    }
    let refs = this.codeRefCache.get(raw);
    if (!refs) {
      refs = parseCodeRefs(raw);
      this.codeRefCache.set(raw, refs);
      for (const ref of refs) {
        this.codeFileKinds.set(ref.file, ref.kind);
      }
    }
    return refs;
  }

  private addMetadata(event: Record<string, any>): void {
    const pid = toText(event.pid);
    if (!pid) {
      return;
    }
    const name = event.name;
    if (name === 'process_name') {
      const processName = toText(event.args?.name);
      if (processName) {
        this.getSubcore(pid).name = processName;
      }
      return;
    }
    if (name === 'process_sort_index') {
      const sortIndex = toNumber(event.args?.sort_index);
      if (sortIndex !== undefined) {
        this.getSubcore(pid).sortIndex = sortIndex;
      }
      return;
    }
    const tid = toText(event.tid);
    if (!tid) {
      return;
    }
    if (name === 'thread_name') {
      const threadName = toText(event.args?.name);
      if (threadName) {
        this.getTrack(pid, tid).name = threadName;
      }
      return;
    }
    if (name === 'thread_sort_index') {
      const sortIndex = toNumber(event.args?.sort_index);
      if (sortIndex !== undefined) {
        this.getTrack(pid, tid).sortIndex = sortIndex;
      }
    }
  }

  private addNode(event: Record<string, any>): void {
    const cat = event.cat;
    const pid = toText(event.pid);
    const tid = toText(event.tid);
    if (!pid || !tid) {
      return;
    }
    const args = isRecord(event.args) ? event.args : {};
    const ts = toNumber(event.ts) ?? 0;
    const dur = toNumber(event.dur) ?? 0;
    const name = typeof event.name === 'string' ? event.name : '';

    if (cat === 'pypto.function') {
      const functionId = toInt(args.function_id);
      if (functionId === undefined) {
        return;
      }
      const node: ProFunctionNode = {
        layer: 'function',
        functionId,
        name,
        ts,
        dur,
        codeRefs: this.getCodeRefs(args.source),
        instructionIds: toIntArray(args.instruction_ids),
      };
      const dslFunction = toText(args.dsl_function);
      if (dslFunction) {
        node.dslFunction = dslFunction;
      }
      this.getTrack(pid, tid).events.push(node);
      return;
    }

    if (cat === 'pypto.busy') {
      const sliceId = toInt(args.slice_id);
      if (sliceId === undefined) {
        return;
      }
      const instructionIds = Array.isArray(args.instructions)
        ? args.instructions.map((item: any) => toInt(item?.id)).filter((id: number | undefined): id is number => id !== undefined)
        : [];
      const node: ProSliceNode = {
        layer: 'pipeline',
        sliceId,
        name,
        ts,
        dur,
        instructionIds,
        functionIds: [],
      };
      this.getTrack(pid, tid).events.push(node);
      return;
    }

    if (cat === 'pypto.instruction') {
      const instructionId = toInt(args.instruction_id);
      if (instructionId === undefined) {
        return;
      }
      const node: ProInstructionNode = {
        layer: 'instruction',
        instructionId,
        name,
        ts,
        dur,
        sliceIds: toIntArray(args.slice_ids),
        codeRefs: this.getCodeRefs(args.code),
      };
      const dslFunction = toText(args.dsl_function);
      if (dslFunction) {
        node.dslFunction = dslFunction;
      }
      this.getTrack(pid, tid).events.push(node);
      return;
    }

    if (cat === 'pypto.gap') {
      const node: ProGapNode = {
        layer: 'gap',
        name,
        ts,
        dur,
        sliceIds: toIntArray(args.slice_ids),
      };
      const fragmentId = toInt(args.fragment_id);
      if (fragmentId !== undefined) {
        node.fragmentId = fragmentId;
      }
      const functionId = toInt(args.function_id ?? args.functionId);
      if (functionId !== undefined) {
        node.functionId = functionId;
      }
      this.getTrack(pid, tid).events.push(node);
    }
  }

  private addFlowEvent(event: Record<string, any>): void {
    const flowId = toInt(event.id);
    if (flowId === undefined) {
      return;
    }
    const args = isRecord(event.args) ? event.args : {};
    const payload: FlowPayload = {};
    const sourceInstructionId = toInt(args.source_instruction_id ?? args.source_fragment_id);
    const destinationInstructionId = toInt(args.destination_instruction_id ?? args.destination_fragment_id);
    const kind = toText(args.kind);
    const resourceId = toInt(args.resource_id);
    const syncRole = toText(args.sync_role);
    const certainty = toText(args.certainty);
    if (sourceInstructionId !== undefined) {
      payload.sourceInstructionId = sourceInstructionId;
    }
    if (destinationInstructionId !== undefined) {
      payload.destinationInstructionId = destinationInstructionId;
    }
    if (kind !== undefined) {
      payload.kind = kind;
    }
    if (resourceId !== undefined) {
      payload.resourceId = resourceId;
    }
    if (syncRole !== undefined) {
      payload.syncRole = syncRole;
    }
    if (certainty !== undefined) {
      payload.certainty = certainty;
    }

    let draft = this.flows.get(flowId);
    if (!draft) {
      draft = {};
      this.flows.set(flowId, draft);
    }
    if (event.ph === 's') {
      draft.start = payload;
    } else {
      draft.finish = payload;
    }
  }

  public build(): ProSwimlaneModel {
    const subcores: ProSubcore[] = [];
    const functionsById = new Map<number, ProFunctionNode>();
    const instructionsById = new Map<number, ProInstructionNode>();
    const slices: ProSliceNode[] = [];
    let trackCount = 0;

    const subcoreDrafts = [...this.subcores.values()].sort((a, b) => compareByIndexThenName(a.sortIndex, a.pid, b.sortIndex, b.pid));
    for (const subcoreDraft of subcoreDrafts) {
      const trackDrafts = [...subcoreDraft.tracks.values()].sort((a, b) =>
        compareByIndexThenName(a.sortIndex, a.tid, b.sortIndex, b.tid)
      );
      const tracks: ProTrack[] = [];
      for (const trackDraft of trackDrafts) {
        const events = [...trackDraft.events].sort((a, b) => a.ts - b.ts);
        for (const node of events) {
          if (node.layer === 'function') {
            functionsById.set(node.functionId, node);
          } else if (node.layer === 'instruction') {
            instructionsById.set(node.instructionId, node);
          } else if (node.layer === 'pipeline') {
            slices.push(node);
          }
        }
        tracks.push({
          tid: trackDraft.tid,
          name: trackDraft.name ?? defaultTrackName(trackDraft.tid, trackDraft.kind),
          kind: trackDraft.kind,
          events,
        });
        trackCount++;
      }
      subcores.push({
        pid: subcoreDraft.pid,
        name: subcoreDraft.name ?? subcoreDraft.pid,
        tracks,
      });
    }

    // 函数 → 指令（数据里只有这一方向），这里补出 指令 → 函数 供前端按函数高亮/切片反查。
    for (const fn of functionsById.values()) {
      for (const instructionId of fn.instructionIds) {
        const instruction = instructionsById.get(instructionId);
        if (instruction && instruction.functionId === undefined) {
          instruction.functionId = fn.functionId;
        }
      }
    }
    for (const slice of slices) {
      const functionIds = new Set<number>();
      for (const instructionId of slice.instructionIds) {
        const instruction = instructionsById.get(instructionId);
        if (instruction?.functionId !== undefined) {
          functionIds.add(instruction.functionId);
        }
      }
      slice.functionIds = [...functionIds].sort((a, b) => a - b);
    }

    const dependencies: ProDependencyFlow[] = [];
    for (const [flowId, draft] of [...this.flows.entries()].sort((a, b) => a[0] - b[0])) {
      if (!draft.start || !draft.finish) {
        continue;
      }
      const sourceInstructionId = draft.start.sourceInstructionId ?? draft.finish.sourceInstructionId;
      const destinationInstructionId = draft.start.destinationInstructionId ?? draft.finish.destinationInstructionId;
      if (sourceInstructionId === undefined || destinationInstructionId === undefined) {
        continue;
      }
      if (!instructionsById.has(sourceInstructionId) || !instructionsById.has(destinationInstructionId)) {
        continue;
      }
      const flow: ProDependencyFlow = { id: flowId, sourceInstructionId, destinationInstructionId };
      const kind = draft.start.kind ?? draft.finish.kind;
      const resourceId = draft.start.resourceId ?? draft.finish.resourceId;
      const syncRole = draft.start.syncRole ?? draft.finish.syncRole;
      const certainty = draft.start.certainty ?? draft.finish.certainty;
      if (kind !== undefined) {
        flow.kind = kind;
      }
      if (resourceId !== undefined) {
        flow.resourceId = resourceId;
      }
      if (syncRole !== undefined) {
        flow.syncRole = syncRole;
      }
      if (certainty !== undefined) {
        flow.certainty = certainty;
      }
      dependencies.push(flow);
    }

    const codeFiles: ProCodeFile[] = [...this.codeFileKinds.entries()]
      .map(([file, kind]) => ({ file, kind }))
      .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));

    let functions = 0;
    let slicesCount = 0;
    let instructions = 0;
    let gaps = 0;
    for (const subcore of subcores) {
      for (const track of subcore.tracks) {
        for (const node of track.events) {
          if (node.layer === 'function') {
            functions++;
          } else if (node.layer === 'pipeline') {
            slicesCount++;
          } else if (node.layer === 'instruction') {
            instructions++;
          } else if (node.layer === 'gap') {
            gaps++;
          }
        }
      }
    }

    return {
      format: 'pypto-pro',
      contractVersion: 1,
      subcores,
      dependencies,
      codeFiles,
      stats: {
        subcores: subcores.length,
        tracks: trackCount,
        functions,
        slices: slicesCount,
        instructions,
        gaps,
        dependencies: dependencies.length,
        codeFiles: codeFiles.length,
      },
    };
  }
}

export function buildProSwimlaneModel(events: Iterable<any>): ProSwimlaneModel {
  const builder = new ProSwimlaneBuilder();
  builder.addEvents(events);
  return builder.build();
}
