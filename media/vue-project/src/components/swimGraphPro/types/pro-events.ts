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
 * swimGraphPro 前端组件的交互事件契约。
 * 后端数据契约见 ext:/converter/proSwimlaneModel（前端直接镜像，不另起字段名）。
 * 本文件只定义"图间通信"的接口，具体交互实现在对应任务里填充：
 *   T12 选中/跨图联动、T11 时间轴同步、T17 溯源高亮。
 */
import type { ProCodeRef } from 'ext:/converter/proSwimlaneModel';

/**
 * 选中节点事件（T12）：流水图/指令图点击节点后发出，驱动另一幅图与函数层三态高亮，
 * 时段框起止为节点 ts/dur。退出选中（点击空白/Esc）时传 null。
 */
export interface ProNodeSelection {
  /** functionId / sliceId / instructionId（gap 不可选中）。 */
  nodeId: number;
  layer: 'function' | 'pipeline' | 'instruction';
  name: string;
  ts: number;
  dur: number;
  /** 源码/CCE 位置（溯源高亮输入，T17）。 */
  codeRefs: ProCodeRef[];
}

/** 单幅图当前视野（时间轴起止，单位微秒，与模型 ts/dur 一致）。 */
export interface ProTimelineView {
  startTs: number;
  endTs: number;
}

/**
 * 时间轴同步模式（T11）：本版本只有 1:1 锁定（两图视野始终一致）；
 * 独立探索模式（独立视野、指令图滑杆、联动条、跨图梯形）本版本不做，字段先占位。
 */
export type ProSyncMode = '1:1' | 'independent';

/** 双图共享的联动状态（T11）：目前 1:1 锁定下 pipeline 与 instruction 视野保持相同。 */
export interface ProViewState {
  syncMode: ProSyncMode;
  pipeline: ProTimelineView;
  instruction: ProTimelineView;
  /** 流水图 process 区域收起/展开（流水图标题条箭头按钮控制，全局时间轴保留）。 */
  pipelineExpanded: boolean;
  /** 指令图收起/展开（联动控制条箭头按钮控制）。 */
  instructionExpanded: boolean;
}

/**
 * 溯源面板高亮（T17）：选中节点在某文件中的代码行。
 * 函数节点 → 函数源码行；指令节点 → 指令源码/CCE 行；流水切片 → 切片内所有指令的代码行。
 */
export interface ProTraceHighlight {
  file: string;
  lines: number[];
}

/** 模型加载进度（来自后端 proParseProgress ref）。 */
export interface ProParseProgress {
  phase: 'parsing' | 'parsed';
  loadedEvents?: number;
  subcores?: number;
  tracks?: number;
}