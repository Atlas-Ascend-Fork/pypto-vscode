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
 * pro 双图（流水图/指令图）中每张图的控制入口与跨图协调接口。
 * chart host 注册 controller，顶层工具栏只通过 controller 访问当前 session/viewState；
 * 时间轴变化由 controller 通知协调器，按 syncMode 同步流水图或被指令图跟随。
 */
import { computed, shallowRef, type ComputedRef, type InjectionKey, type Ref, type ShallowRef } from 'vue';

import type { ProSwimlaneNode } from 'ext:/converter/proSwimlaneModel';
import type { createSwimGraphSession, SwimGraphCoreState } from '../../swimGraph/swimGraphSession';

import type { ProChartMode } from './pro-chart-adapter';
import type { ProSwimlaneStore } from './pro-swimlane-store';
import type { ProSyncMode, ProTimelineView } from '../types/pro-events';

export type ProChartSession = ReturnType<typeof createSwimGraphSession>;

/** 单张泳道图对顶层暴露的控制面。 */
export interface ProChartController {
  readonly mode: ProChartMode;
  readonly session: ProChartSession;
  readonly coreState: SwimGraphCoreState;
  readonly viewState: SwimGraphCoreState['viewState'];
  readonly timelineComponent: Ref<any>;
  readonly timelineContainer: Ref<HTMLElement | null>;
  readonly swimlaneContainer: Ref<HTMLElement | null>;
  getVisibleRange: () => ProTimelineView | null;
  applyVisibleRange: (range: ProTimelineView) => void;
  transform: () => void;
  changeScale: (zoomFactor: number, centerPositionX: number, needRender?: boolean, isManual?: boolean) => void;
  leftmove: (step?: number, forceTransform?: boolean) => void;
  rightmove: (step?: number, forceTransform?: boolean) => void;
  handleWheel: (event: WheelEvent) => void;
  locateNode: (node: ProSwimlaneNode) => boolean;
  selectNode: (node: ProSwimlaneNode) => boolean;
  getNodeEvent: (node: ProSwimlaneNode) => { event: any; processKey: string } | null;
  setProcessExpanded: (processKey: string, expanded: boolean) => Promise<void>;
  scrollToThreadName: (processKey: string, threadName: string) => boolean;
  refreshSelectionRendering: () => void;
  ensureTimeRangeVisible: (startTime: number, endTime: number) => void;
  clearSearchHighlight: () => void;
  getTimelineCanvas: () => any;
  getDisplayName: (event: any) => string;
  toggleProcess: (processKey: string) => void;
}

/** 当前挂载中的两张图；指令图收起后 instruction 为空。 */
export interface ProChartRegistry {
  readonly pipeline: ShallowRef<ProChartController | null>;
  readonly instruction: ShallowRef<ProChartController | null>;
  register: (controller: ProChartController) => void;
  unregister: (controller: ProChartController) => void;
  get: (mode: ProChartMode) => ProChartController | undefined;
}

export const proChartRegistryKey: InjectionKey<ProChartRegistry> = Symbol('proChartRegistry');

export function createProChartRegistry(): ProChartRegistry {
  const pipeline = shallowRef<ProChartController | null>(null);
  const instruction = shallowRef<ProChartController | null>(null);
  const controllers = new Map<ProChartMode, ProChartController>();

  const register = (controller: ProChartController): void => {
    controllers.set(controller.mode, controller);
    if (controller.mode === 'pipeline') {
      pipeline.value = controller;
    } else {
      instruction.value = controller;
    }
  };

  const unregister = (controller: ProChartController): void => {
    if (controllers.get(controller.mode) !== controller) {
      return;
    }
    controllers.delete(controller.mode);
    if (controller.mode === 'pipeline' && pipeline.value === controller) {
      pipeline.value = null;
    }
    if (controller.mode === 'instruction' && instruction.value === controller) {
      instruction.value = null;
    }
  };

  return {
    pipeline,
    instruction,
    register,
    unregister,
    get: (mode) => controllers.get(mode),
  };
}

/**
 * 视图协调器：流水图面板（顶层缩放、流水图平移/缩放）和指令图自身视野分开通知。
 * 1:1 锁定时任一图视图变化会应用到另一图；独立探索模式预留为各图只更新自己的 store 视野。
 */
export interface ProTimelineCoordinator {
  readonly syncMode: ComputedRef<ProSyncMode>;
  onChartRegistered: (controller: ProChartController) => void;
  onPipelineViewChanged: (range: ProTimelineView | null) => void;
  onInstructionViewChanged: (range: ProTimelineView | null) => void;
}

export const proTimelineCoordinatorKey: InjectionKey<ProTimelineCoordinator> = Symbol('proTimelineCoordinator');

export function createProTimelineCoordinator(
  store: ProSwimlaneStore,
  registry: ProChartRegistry,
): ProTimelineCoordinator {
  const syncMode = computed(() => store.viewState.syncMode);
  let applying = false;

  const setStoreRange = (mode: ProChartMode, range: ProTimelineView): void => {
    store.viewState[mode] = { startTs: range.startTs, endTs: range.endTs };
  };

  const applyToChart = (mode: ProChartMode, range: ProTimelineView): void => {
    const target = registry.get(mode);
    if (!target || applying) {
      return;
    }
    applying = true;
    try {
      target.applyVisibleRange(range);
    } finally {
      applying = false;
    }
  };

  const applyToInstruction = (range: ProTimelineView): void => {
    setStoreRange('instruction', range);
    applyToChart('instruction', range);
  };

  const applyToPipeline = (range: ProTimelineView): void => {
    setStoreRange('pipeline', range);
    applyToChart('pipeline', range);
  };

  const onPipelineViewChanged = (range: ProTimelineView | null): void => {
    if (!range || applying) {
      return;
    }
    setStoreRange('pipeline', range);
    if (syncMode.value === '1:1') {
      applyToInstruction(range);
    }
  };

  const onInstructionViewChanged = (range: ProTimelineView | null): void => {
    if (!range || applying) {
      return;
    }
    setStoreRange('instruction', range);
    if (syncMode.value === '1:1') {
      applyToPipeline(range);
    }
  };

  const onChartRegistered = (controller: ProChartController): void => {
    const range = controller.getVisibleRange();
    if (!range) {
      return;
    }
    if (controller.mode === 'pipeline') {
      setStoreRange('pipeline', range);
      if (syncMode.value === '1:1') {
        applyToInstruction(range);
      }
      return;
    }
    setStoreRange('instruction', range);
    if (syncMode.value === '1:1') {
      const pipelineRange = registry.get('pipeline')?.getVisibleRange() ?? store.viewState.pipeline;
      applyToInstruction(pipelineRange);
    }
  };

  return {
    syncMode,
    onChartRegistered,
    onPipelineViewChanged,
    onInstructionViewChanged,
  };
}
