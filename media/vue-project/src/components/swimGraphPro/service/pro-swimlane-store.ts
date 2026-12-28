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
 * swimGraphPro 前端数据 store（T08/T06）：与后端 SwimGraphProServer 的消息通道对齐。
 * - 模型数据经 getProSwimData 的分片包流装载（init 先行结构 → events 逐轨道 → dependencies → done）；
 * - 前端字段直接镜像 ext:/converter/proSwimlaneModel，不另起字段名；
 * - 选中（T12）、时间轴联动（T11）、溯源高亮（T17）的共享状态先在这里定义，
 *   图间事件由 swimGraphPro.vue 通过 provide/inject 下发给子组件。
 */
import { computed, reactive, ref, type ComputedRef, type InjectionKey, type Ref } from 'vue';

import type { ProCodeRef, ProSwimlaneModel, ProSwimlaneNode } from 'ext:/converter/proSwimlaneModel';
import { createProSwimlaneAssembler, type ProSwimDataPackage } from 'ext:/converter/proSwimlaneProtocol';
import type { ProCodeFileReadResult } from 'ext:/view/servers/view-server-interface';

import type { ProNodeSelection, ProViewState } from '../types/pro-events';

/** 溯源面板需要的后端接口（由顶层组件经 provide 注入，实际是 useViewServer<IProViewServer>）。 */
export interface ProTraceServer {
  getCodeFile: (message: { paramObj: { file: string } }) => Promise<ProCodeFileReadResult>;
}

export const proTraceServerKey: InjectionKey<ProTraceServer> = Symbol('proTraceServer');

/** 后端 getProSwimData 返回的 Web ReadableStream 的宽松类型（与现有 swimGraph 流式读取一致）。 */
interface ProModelStream {
  getReader: () => {
    read: () => Promise<{ done: boolean; value?: ProSwimDataPackage }>;
  };
}

/** 数据加载需要的最小 server 接口（实际由 useViewServer<IProViewServer> 提供）。 */
export interface ProServerApis {
  getOtherData: () => Promise<{ swimPath: string; title: string; fileSize: number } | undefined>;
  getProSwimData: () => Promise<ProModelStream>;
}

export interface ProSwimlaneStore {
  loading: Ref<boolean>;
  loadingText: Ref<string>;
  error: Ref<string>;
  model: Ref<ProSwimlaneModel | null>;
  meta: Ref<{ swimPath: string; title: string; fileSize: number } | null>;
  timeRange: ComputedRef<{ minTs: number; maxTs: number }>;
  selection: Ref<ProNodeSelection | null>;
  viewState: ProViewState;
  loadModel: (server: ProServerApis) => Promise<void>;
  /** T12：点击节点/空白时调用；null 表示退出选中。 */
  setSelection: (selection: ProNodeSelection | null) => void;
  /** 流水图 process 区域收起/展开。 */
  setPipelineExpanded: (expanded: boolean) => void;
  /** T11：指令图收起/展开。 */
  setInstructionExpanded: (expanded: boolean) => void;
  /** 选中模型节点；流水切片的 codeRefs 由选中联动协调器按 instructionIds 聚合后传入。 */
  selectNode: (node: ProSwimlaneNode, codeRefs?: ProCodeRef[]) => void;
}

export const proSwimlaneStoreKey: InjectionKey<ProSwimlaneStore> = Symbol('proSwimlaneStore');

export function useProSwimlaneStore(): ProSwimlaneStore {
  const loading = ref(false);
  const loadingText = ref('');
  const error = ref('');
  const model = ref<ProSwimlaneModel | null>(null);
  const meta = ref<{ swimPath: string; title: string; fileSize: number } | null>(null);
  const selection = ref<ProNodeSelection | null>(null);

  // TODO(T11)：1:1 锁定下两图视野必须保持一致；独立探索模式本版本不做。
  const viewState = reactive<ProViewState>({
    syncMode: '1:1',
    pipeline: { startTs: 0, endTs: 0 },
    instruction: { startTs: 0, endTs: 0 },
    pipelineExpanded: true,
    instructionExpanded: true,
  });

  const timeRange = computed(() => {
    let minTs = Number.POSITIVE_INFINITY;
    let maxTs = Number.NEGATIVE_INFINITY;
    const current = model.value;
    if (!current) {
      return { minTs: 0, maxTs: 0 };
    }
    for (const subcore of current.subcores) {
      for (const track of subcore.tracks) {
        for (const node of track.events) {
          minTs = Math.min(minTs, node.ts);
          maxTs = Math.max(maxTs, node.ts + node.dur);
        }
      }
    }
    return Number.isFinite(minTs) ? { minTs, maxTs } : { minTs: 0, maxTs: 0 };
  });

  const loadModel = async (server: ProServerApis): Promise<void> => {
    loading.value = true;
    error.value = '';
    loadingText.value = 'receiveTraceData'; // 复用现有 i18n key（组件内 $t 翻译）
    try {
      const other = await server.getOtherData();
      if (other) {
        meta.value = other;
      }
      // TODO(T07)：大文件分片下发时在包流中透传进度（配合后端 proParseProgress ref）。
      const assembler = createProSwimlaneAssembler();
      const stream = await server.getProSwimData();
      const reader = stream.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done || !value) {
          break;
        }
        assembler.add(value);
      }
      const assembled = assembler.build();
      if (!assembled) {
        error.value = 'proSwimGraph.loadFailed';
        return;
      }
      model.value = assembled;
      const range = timeRange.value;
      viewState.pipeline = { startTs: range.minTs, endTs: range.maxTs };
      viewState.instruction = { startTs: range.minTs, endTs: range.maxTs };
      viewState.pipelineExpanded = true;
      viewState.instructionExpanded = true;
    } catch (err) {
      error.value = (err as Error)?.message ?? String(err);
    } finally {
      loading.value = false;
    }
  };

  const setSelection = (next: ProNodeSelection | null): void => {
    selection.value = next;
  };

  const setPipelineExpanded = (expanded: boolean): void => {
    viewState.pipelineExpanded = expanded;
  };

  const setInstructionExpanded = (expanded: boolean): void => {
    viewState.instructionExpanded = expanded;
  };

  const selectNode = (node: ProSwimlaneNode, codeRefs?: ProCodeRef[]): void => {
    if (node.layer === 'gap') {
      return;
    }
    let nodeId = 0;
    if (node.layer === 'function') {
      nodeId = node.functionId;
    } else if (node.layer === 'pipeline') {
      nodeId = node.sliceId;
    } else {
      nodeId = node.instructionId;
    }
    const resolvedCodeRefs = codeRefs ?? (node.layer === 'pipeline' ? [] : node.codeRefs);
    setSelection({ nodeId, layer: node.layer, name: node.name, ts: node.ts, dur: node.dur, codeRefs: resolvedCodeRefs });
  };

  return {
    loading,
    loadingText,
    error,
    model,
    meta,
    timeRange,
    selection,
    viewState,
    loadModel,
    setSelection,
    setPipelineExpanded,
    setInstructionExpanded,
    selectNode,
  };
}