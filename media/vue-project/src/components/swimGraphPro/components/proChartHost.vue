<!--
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
 -->
<template>
  <div
    ref="rootRef"
    class="pro-chart-host"
    :class="[`pro-chart-host-${mode}`, { 'pro-chart-host-process-collapsed': mode === 'pipeline' && !pipelineExpanded }]"
    :data-pro-chart-mode="mode"
    :data-process-count="processCount"
    :data-thread-count="threadCount"
    :data-event-count="eventCount"
    :data-time-min="viewState.minTime"
    :data-time-max="viewState.maxTime"
    :data-view-scale="viewState.scale"
    :data-view-width="viewState.canvasCssWidth"
  >
    <div v-if="mode === 'pipeline'" class="head-container pro-chart-head">
      <pro-title-block :style="{ width: `${layout.processLabelWidth}px` }" />
      <div
        class="right-header-content pro-chart-head-right"
        :style="{ width: `calc(100% - ${layout.processLabelWidth}px)` }"
      >
        <div class="pro-chart-header-slot">
          <slot name="header" />
        </div>
        <div class="pro-chart-timeline-row pro-chart-head-timeline">
          <div ref="timelineContainer" class="pro-chart-timeline-container">
            <swim-graph-timeline ref="timelineComponent" />
          </div>
        </div>
      </div>
    </div>
    <div v-else class="pro-chart-timeline-row">
      <div class="pro-chart-timeline-spacer"></div>
      <div ref="timelineContainer" class="pro-chart-timeline-container">
        <swim-graph-timeline ref="timelineComponent" :single-layer="mode === 'instruction'" />
      </div>
    </div>
    <pro-pipeline-title-bar v-if="mode === 'pipeline'" />
    <div
      ref="swimlaneContainer"
      class="pro-chart-process-container"
      v-show="mode !== 'pipeline' || pipelineExpanded"
      @mouseleave="clearMeasurePreview"
      @scroll="onVerticalScroll"
    >
      <!-- 全局跨 process 连接线画布：依赖线由 swimGraphSession 触发此画布绘制 -->
      <global-connection-canvas
        v-if="!isE2ESwim"
        ref="globalConnectionCanvas"
        :container-width="connectionContainerWidth"
        :container-height="connectionContainerHeight"
      />
      <!-- 全局测距画布：自动测距预览统一画在该图的全局画布 -->
      <global-measure-canvas
        ref="globalMeasureCanvas"
        :container-width="connectionContainerWidth"
        :container-height="connectionContainerHeight"
        :scope-root="swimlaneContainer"
      />
      <swim-graph-processes ref="processesComponent" />
    </div>
    <div class="tooltip" ref="tooltip" :style="tooltipStyle"></div>
    <div class="linetooltip" ref="lineTooltip" :style="lineTooltipStyle"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue';
import type { Ref } from 'vue';
import { throttle } from 'lodash-es';

import SwimDataManager from '../../swimGraph/swimData';
import SwimGraphTimeline from '../../swimGraph/swimGraphTimeline/swimGraphTimeline.vue';
import ProPipelineTitleBar from './proPipelineTitleBar.vue';
import ProTitleBlock from './proTitleBlock.vue';
import SwimGraphProcesses from '../../swimGraph/swimGraphProcesses/swimGraphProcesses.vue';
import GlobalConnectionCanvas from '../../swimGraph/swimGraphProcesses/GlobalConnectionCanvas.vue';
import GlobalMeasureCanvas from '../../swimGraph/swimGraphProcesses/GlobalMeasureCanvas.vue';
import { createSwimGraphCoreState, createSwimGraphSession, type SwimGraphSessionHost } from '../../swimGraph/swimGraphSession';
import { createKeyboardState } from '../../swimGraph/state/swimGraphKeyboardState';
import {
  swimDataManagerKey,
  swimKeyboardStateKey,
  swimThreadCacheKey,
  type SwimThreadCache,
} from '../../swimGraph/swimGraphInstance';
import {
  calculateGridInterval,
  ctxs,
  getDevicePixelRatio,
  updateProcessSize,
} from '../../swimGraph/swimGraphUtils';

import type { ProSwimlaneNode } from 'ext:/converter/proSwimlaneModel';

import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';
import { proSelectionCoordinatorKey } from '../service/pro-selection';
import { SliceMipmap } from '../../swimGraph/swimGraphProcesses/render/mipmapRender';
import {
  buildProChartData,
  getProModelTimeRange,
  type ProChartMode,
} from '../service/pro-chart-adapter';
import {
  calculateProMaxScale,
  calculateProSliderMaxCount,
  PRO_ZOOM_FALLBACK_MAX_SCALE,
} from '../service/pro-zoom-limit';
import {
  proChartRegistryKey,
  proTimelineCoordinatorKey,
  type ProChartController,
} from '../service/pro-chart-controller';
import type { ProTimelineView } from '../types/pro-events';

const props = defineProps<{ mode: ProChartMode }>();

const store = inject(proSwimlaneStoreKey);
const chartRegistry = inject(proChartRegistryKey, null);
const chartCoordinator = inject(proTimelineCoordinatorKey, null);
const root = inject<{ isDarkTheme?: Ref<boolean> } | null>('root', null);
const selectionCoordinator = inject(proSelectionCoordinatorKey, null);

const rootRef = ref<HTMLElement | null>(null);
const timelineContainer = ref<HTMLElement | null>(null);
const swimlaneContainer = ref<HTMLElement | null>(null);
const swimMainView = swimlaneContainer;
const timelineComponent = ref<any>(null);
const processesComponent = ref<any>(null);

const isDarkTheme = computed(() => root?.isDarkTheme?.value ?? (window as any).isAscDark !== false);
const model = computed(() => store?.model.value ?? null);
const pipelineExpanded = computed(() => store?.viewState.pipelineExpanded ?? true);
const proFunctionLanesAlwaysVisible = computed(() => props.mode === 'pipeline');

function isProcessInViewport(processKey: string): boolean {
  const container = swimlaneContainer.value;
  if (!container) {
    return false;
  }
  const marker = container.querySelector(`[data-process="${processKey}"]`);
  const section = marker?.closest('.process-section') as HTMLElement | null;
  if (!section) {
    return false;
  }
  const containerRect = container.getBoundingClientRect();
  const sectionRect = section.getBoundingClientRect();
  return sectionRect.bottom > containerRect.top && sectionRect.top < containerRect.bottom;
}

function isProcessFullyInViewport(processKey: string): boolean {
  const container = swimlaneContainer.value;
  if (!container) {
    return false;
  }
  const marker = container.querySelector(`[data-process="${processKey}"]`);
  const section = marker?.closest('.process-section') as HTMLElement | null;
  if (!section) {
    return false;
  }
  const containerRect = container.getBoundingClientRect();
  const sectionRect = section.getBoundingClientRect();
  return sectionRect.top >= containerRect.top && sectionRect.bottom <= containerRect.bottom;
}

function shouldRedrawProcess(processKey: string): boolean {
  if (!proFunctionLanesAlwaysVisible.value) {
    return !!processExpanded.get(processKey);
  }
  return isProcessInViewport(processKey);
}

const proRenderedProcesses = new Set<string>();

function markVisibleProcessesRendered(): void {
  if (!proFunctionLanesAlwaysVisible.value) {
    return;
  }
  proRenderedProcesses.clear();
  swimDataManager.getAllProcesses().forEach((_process, key) => {
    if (isProcessFullyInViewport(key)) {
      proRenderedProcesses.add(key);
    }
  });
}

function transformVisibleProcesses(): void {
  if (proFunctionLanesAlwaysVisible.value) {
    proRenderedProcesses.clear();
  }
  session.transform();
  markVisibleProcessesRendered();
}

const processCount = ref(0);
const threadCount = ref(0);
const eventCount = ref(0);

// 每张图各自持有数据管理器、行高缓存和键盘状态；未提供注入时使用模块级单例。
const swimDataManager = SwimDataManager.createInstance();
const threadCache: SwimThreadCache = new Map();
const keyboardState = createKeyboardState();
provide(swimDataManagerKey, swimDataManager);
provide(swimThreadCacheKey, threadCache);
provide(swimKeyboardStateKey, keyboardState);

// 核心状态（viewState/layout/timelineState/选中/依赖高亮）由 session 创建，每张图各自持有一份。
const coreState = createSwimGraphCoreState({ marginRight: 0, isMixMode: false });
const {
  viewState,
  layout,
  timelineState,
  tsScale,
  timeLineX,
  sliderMax,
  processExpanded,
  lane2line,
  tooltip,
  lineTooltip,
  tooltipStyle,
  lineTooltipStyle,
} = coreState;

// dependencyHighlightEvent / isMeasureDragging / measureDragStartX|EndX 等由 coreState 展开后注入子组件。
// 时间轴画布就绪前使用单图缩放上限回退值；initializeData 会按数据覆盖 tsScale。
sliderMax.value = PRO_ZOOM_FALLBACK_MAX_SCALE * 10;
tsScale.value = 1;

const loading = ref(false);
const labelRender = ref(true);
const isPerfSwim = ref(false);
const isMsProf = ref(false);
const isAicpu = ref(false);
const isE2ESwim = ref(false);
const isDeviceView = ref(false);
const isMeasureModel = ref(false);
const isFromPerformanceClick = ref(false);
const noAssociatedObject = ref(false);
const labelColorMode = ref('subGraph');

const pathLockedHighlightEvent = ref<any>(null);
const pathLockedHighlightProcessKey = ref('');
const pathLockedWrapId = ref<any>(null);
const focusedWrapId = ref<any>(null);
const draggingSelection = ref<any>(null);
const draggingSelectionProcessKey = ref<any>(null);
const deviceDataMap = ref(new Map());
const mulDetailsExpanded = ref(false);
const measureDetailsExpanded = ref(false);
const measureDetailsData = ref<any[]>([]);
const rootHashes = ref<any[]>([]);
const leafHashes = ref<any[]>([]);
const leafHashMap = ref(new Map());
const aicpuControlDetailsExpanded = ref(false);
const aicpuScheduleDetailsExpanded = ref(false);
const aicpuCoreDetailsExpanded = ref(false);
const globalMeasureCanvas = ref<any>(null);
const globalConnectionCanvas = ref<any>(null);
const connectionContainerWidth = ref(0);
const connectionContainerHeight = ref(0);
const pathLockedHighlightStyle = reactive({
  visible: false,
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  borderColor: '',
  backgroundColor: '',
  fontColor: '',
  text: '',
  textLeft: 0,
});
const searchResult = ref<any[]>([]);
const currentResultIndex = ref(0);
const isSearchActive = ref(false);
const searchQuery = ref('');
const isCaseSensitive = ref(false);
const pinnedThreads = ref<any[]>([]);
const pinnedThreadsList = ref<any[]>([]);
const userConfig = reactive<{ value: Record<string, any> }>({
  value: {
    kernelColorRending: 'subGraph',
    kernelTextRending: ['taskName'],
    hashOrderRending: '',
    connectionLevel: -1,
  },
});
const textOption = computed(() => userConfig.value.kernelTextRending ?? ['taskName']);
const childContextMap: Record<string, any> = {
  threadEvent: {
    drawEventLine: () => undefined,
    eraseEventLine: () => undefined,
  },
  processHeaderEvent: {
    drawProcessHeadLine: () => undefined,
    eraseProcessHeadLine: () => undefined,
  },
};
const addChildContext = (name: string, ctx: any) => {
  childContextMap[name] = ctx;
};

let resizeObserver: ResizeObserver | null = null;
let resizeRaf = 0;
let lastRootSize = '';

const noop = () => undefined;

// 详情/AICPU/mix 分支属于 swimGraph 视图，在 pro 双图中不启用，用 no-op 满足 session 的可选 host 回调。
const host: SwimGraphSessionHost = {
  manager: swimDataManager,
  isDarkTheme,
  childContextMap,
  getTimelineComponent: () => timelineComponent,
  isSingleTimeline: () => props.mode === 'instruction',
  getGlobalConnectionCanvas: () => globalConnectionCanvas,
  getGlobalMeasureCanvas: () => globalMeasureCanvas,
  getPinnedThreadsComponent: () => undefined,
  shouldRenderProcess: (processKey: string) => shouldRedrawProcess(processKey),
  isThreeColumn: () => false,
  getUserConfig: () => userConfig,
  updatePanelState: noop,
  highlightAicpu: noop,
  handleMixSubEventClick: noop,
  handleMixNormalEventClick: noop,
  resetMaxScheduleState: noop,
  onSelectEventStart: noop,
  clearResizeFullRenderTimer: noop,
  onRenderDetails: noop,
  onAfterTransform: noop,
};

const session = createSwimGraphSession(coreState, host);
const nodeEventIndex = new Map<string, { eventId: string; processKey: string }>();
const nodeSelectionMap = new Map<string, ProSwimlaneNode>();

function getNodeKey(node: ProSwimlaneNode): string | null {
  if (node.layer === 'function') {
    return `function:${node.functionId}`;
  }
  if (node.layer === 'pipeline') {
    return `pipeline:${node.sliceId}`;
  }
  if (node.layer === 'instruction') {
    return `instruction:${node.instructionId}`;
  }
  return null;
}

function buildNodeEventIndex(): void {
  nodeEventIndex.clear();
  swimDataManager.getAllProcesses().forEach((process, processKey) => {
    process.threads.forEach((thread) => {
      thread.eventIds.forEach((eventId) => {
        const event = swimDataManager.getEventById(eventId);
        const args = event?.args;
        if (!args) {
          return;
        }
        if (args.function_id !== undefined) {
          nodeEventIndex.set(`function:${args.function_id}`, { eventId, processKey });
        }
        if (args.slice_id !== undefined) {
          nodeEventIndex.set(`pipeline:${args.slice_id}`, { eventId, processKey });
        }
        if (args.instruction_id !== undefined) {
          nodeEventIndex.set(`instruction:${args.instruction_id}`, { eventId, processKey });
        }
      });
    });
  });
}

function buildNodeSelectionMap(): void {
  nodeSelectionMap.clear();
  model.value?.subcores.forEach((subcore) => {
    subcore.tracks.forEach((track) => {
      track.events.forEach((node) => {
        const key = getNodeKey(node);
        if (key && !nodeSelectionMap.has(key)) {
          nodeSelectionMap.set(key, node);
        }
      });
    });
  });
}

function getEventNodeKey(event: any): string | null {
  const marker = String(event?.id ?? '').split('@')[1];
  if (!marker) {
    return null;
  }
  if (marker.startsWith('gap:')) {
    return null;
  }
  return marker.replace(/^slice:/, 'pipeline:');
}

// 图表选中的事件同步到共享模型选择，供溯源面板按模型节点的 codeRefs 高亮。
function syncTraceSelection(event: any): void {
  if (!store) {
    return;
  }
  if (!event) {
    store.setSelection(null);
    return;
  }
  const node = nodeSelectionMap.get(getEventNodeKey(event) ?? '');
  if (node) {
    store.selectNode(node);
  } else {
    store.setSelection(null);
  }
}

function findNodeEvent(node: ProSwimlaneNode): { event: any; processKey: string } | null {
  const key = getNodeKey(node);
  const entry = key ? nodeEventIndex.get(key) : undefined;
  if (!entry) {
    return null;
  }
  const event = swimDataManager.getEventById(entry.eventId);
  return event ? { event, processKey: entry.processKey } : null;
}

function getVisibleRange(): ProTimelineView | null {
  const width = viewState.canvasCssWidth;
  const timeRange = viewState.timeRange;
  if (!width || !timeRange || !viewState.scale) {
    return null;
  }
  const visibleStart = viewState.minTime - (viewState.offsetX / (width * viewState.scale)) * timeRange;
  return {
    startTs: visibleStart,
    endTs: visibleStart + timeRange / viewState.scale,
  };
}

function updateZoomLimit(): void {
  const timeline = timelineComponent.value;
  const hasTimelineCanvas = Boolean(timeline?.fixedtimelineCtx && timeline?.fixedtimelineCanvas);
  const canvasWidth = Number(viewState.canvasWidth);
  const timeRange = Number(viewState.timeRange);
  const maxScale = calculateProMaxScale(hasTimelineCanvas, canvasWidth, timeRange);
  sliderMax.value = maxScale * 10;

  const hasValidCanvas = hasTimelineCanvas
    && Number.isFinite(canvasWidth)
    && canvasWidth > 0
    && Number.isFinite(timeRange)
    && timeRange > 0;
  if (hasValidCanvas && viewState.scale > maxScale) {
    const range = getVisibleRange();
    const width = viewState.canvasCssWidth;
    if (range && Number.isFinite(width) && width > 0) {
      const center = (range.startTs + range.endTs) / 2;
      const duration = timeRange / maxScale;
      const latestStart = viewState.maxTime - duration;
      const startTs = Math.max(viewState.minTime, Math.min(latestStart, center - duration / 2));
      const oldScale = viewState.scale;
      const offset = Math.min(
        0,
        Math.max(width - width * maxScale, -((startTs - viewState.minTime) / timeRange) * width * maxScale),
      );
      viewState.scale = maxScale;
      viewState.offsetX = offset;
      viewState.pixelScale = maxScale * getDevicePixelRatio();
      viewState.pixelOffsetX = offset * getDevicePixelRatio();
      viewState.minWidth = 1 / maxScale;
      viewState.scaleChange = maxScale / oldScale;
    }
  }

  coreState.sliderValue.value = Math.min(
    calculateProSliderMaxCount(maxScale),
    calculateProSliderMaxCount(viewState.scale),
  );
}

function applyVisibleRange(range: ProTimelineView): void {
  const width = viewState.canvasCssWidth;
  const timeRange = viewState.timeRange;
  if (!width || !timeRange) {
    return;
  }
  const startTs = Math.max(viewState.minTime, Math.min(viewState.maxTime, range.startTs));
  const endTs = Math.max(viewState.minTime, Math.min(viewState.maxTime, range.endTs));
  if (endTs <= startTs) {
    return;
  }
  const scale = Math.max(coreState.initialScale.value || 1, timeRange / (endTs - startTs));
  const minOffset = width - width * scale;
  const offset = Math.min(0, Math.max(minOffset, -((startTs - viewState.minTime) / timeRange) * width * scale));
  const oldScale = viewState.scale;
  viewState.scale = scale;
  viewState.offsetX = offset;
  viewState.pixelScale = scale * getDevicePixelRatio();
  viewState.pixelOffsetX = offset * getDevicePixelRatio();
  viewState.minWidth = 1 / scale;
  viewState.scaleChange = scale / oldScale;
  if (coreState.sliderValue) {
    const sliderMaxValue = calculateProSliderMaxCount(coreState.sliderMax.value / 10);
    coreState.sliderValue.value = Math.min(sliderMaxValue, calculateProSliderMaxCount(scale));
  }
  transformVisibleProcesses();
}

function transformChart(): void {
  transformVisibleProcesses();
  const range = getVisibleRange();
  if (!range) {
    return;
  }
  if (props.mode === 'pipeline') {
    chartCoordinator?.onPipelineViewChanged(range);
  } else {
    chartCoordinator?.onInstructionViewChanged(range);
  }
}

function ensureTimeRangeVisible(startTime: number, endTime: number): void {
  const width = viewState.canvasCssWidth;
  const timeRange = viewState.timeRange;
  if (!width || !timeRange || viewState.scale <= 0) {
    return;
  }
  const scale = viewState.scale;
  const visibleDuration = timeRange / scale;
  const visibleStart = viewState.minTime - (viewState.offsetX / (width * scale)) * timeRange;
  const visibleEnd = visibleStart + visibleDuration;
  if (startTime >= visibleStart && endTime <= visibleEnd) {
    return;
  }
  const duration = Math.max(0, endTime - startTime);
  const desiredStart = duration >= visibleDuration
    ? startTime
    : startTime + (endTime - startTime) / 2 - visibleDuration / 2;
  const clampedStart = Math.max(viewState.minTime, Math.min(viewState.maxTime - visibleDuration, desiredStart));
  const minOffset = width - width * scale;
  const offset = Math.min(0, Math.max(minOffset, -((clampedStart - viewState.minTime) / timeRange) * width * scale));
  if (Math.abs(offset - viewState.offsetX) < 0.01) {
    return;
  }
  viewState.offsetX = offset;
  viewState.pixelOffsetX = offset * getDevicePixelRatio();
  transformChart();
}

function ensureEventVisible(event: any, processKey: string): void {
  const container = swimlaneContainer.value;
  if (!container) {
    return;
  }
  const processSection = container.querySelector(`[data-process="${processKey}"]`)?.closest('.process-section') as HTMLElement | null;
  if (processSection) {
    const containerRect = container.getBoundingClientRect();
    const processRect = processSection.getBoundingClientRect();
    const eventY = (event.renderInfo?.y ?? 0) + (event.renderInfo?.height ?? 0) / 2;
    const processTop = processRect.top - containerRect.top + container.scrollTop;
    container.scrollTop = Math.max(0, processTop + eventY - container.clientHeight / 2);
  }
  const width = viewState.canvasCssWidth;
  const timeRange = viewState.timeRange;
  if (!width || !timeRange || viewState.scale <= 1) {
    return;
  }
  const visibleDuration = timeRange / viewState.scale;
  const visibleStart = viewState.minTime - (viewState.offsetX / (width * viewState.scale)) * timeRange;
  const visibleEnd = visibleStart + visibleDuration;
  const eventStart = event.startTime;
  const eventEnd = event.endTime;
  if (eventStart >= visibleStart && eventEnd <= visibleEnd) {
    return;
  }
  const center = eventStart + (eventEnd - eventStart) / 2;
  const desiredStart = center - visibleDuration / 2;
  const minOffset = width - width * viewState.scale;
  const offset = Math.min(0, Math.max(minOffset, -((desiredStart - viewState.minTime) / timeRange) * width * viewState.scale));
  viewState.offsetX = offset;
  viewState.pixelOffsetX = offset * getDevicePixelRatio();
}

function focusSearchEvent(event: any, processKey: string): void {
  session.selectEvent(null, processKey, false, true, false, true);
  coreState.searchedEvent.value = event;
  coreState.highlightedPaths.clear();
  coreState.highlightedPaths.add(event.id);
  coreState.detailsPanelExpanded.value = false;
  ensureEventVisible(event, processKey);
  session.renderDependencyLines(processKey);
  transformChart();
}

function locateNode(node: ProSwimlaneNode): boolean {
  selectionCoordinator?.clearSelection();
  if (props.mode === 'pipeline' && store && !store.viewState.pipelineExpanded) {
    store.setPipelineExpanded(true);
    nextTick(() => {
      resizeAndTransform();
      locateNode(node);
    });
    return true;
  }
  const found = findNodeEvent(node);
  if (!found) {
    return false;
  }
  if (!processExpanded.get(found.processKey)) {
    processExpanded.set(found.processKey, true);
    nextTick(() => {
      resizeAndTransform();
      focusSearchEvent(found.event, found.processKey);
    });
    return true;
  }
  focusSearchEvent(found.event, found.processKey);
  return true;
}

function selectNode(node: ProSwimlaneNode): boolean {
  const found = findNodeEvent(node);
  if (!found) {
    return false;
  }
  if (selectionCoordinator) {
    selectionCoordinator.handleChartSelect(props.mode, found.event, found.processKey);
    return true;
  }
  session.selectEvent(found.event, found.processKey, true);
  return true;
}

function clearSearchHighlight(): void {
  if (!coreState.searchedEvent.value && coreState.highlightedPaths.size === 0) {
    return;
  }
  coreState.searchedEvent.value = null;
  coreState.highlightedPaths.clear();
  session.renderDependencyLines();
  transformVisibleProcesses();
}

// 事件几何缓存对应的 canvas 宽度；首次布局由 resize 写入，数据重建时清零。
let proEventGeometryWidth = 0;
// 当前 offsetX 对应的 canvas 宽度；宽度变化时按比例调整 offsetX 以保持可见时间范围。
let proViewportWidth = 0;

const PRO_FUNCTION_MIPMAP_EVENT_THRESHOLD = 200;
const PRO_FUNCTION_MIPMAP_PIXEL_THRESHOLD = 5;

function initializeFunctionMipmaps(): void {
  if (!proFunctionLanesAlwaysVisible.value) {
    return;
  }
  swimDataManager.getAllProcesses().forEach((process) => {
    for (const thread of Array.from(process.threads.values())) {
      const mipmapThread = thread as any;
      if (mipmapThread.kind !== 'function' || mipmapThread.eventIds.length <= PRO_FUNCTION_MIPMAP_EVENT_THRESHOLD || mipmapThread._sliceMipmap) {
        continue;
      }
      const events = mipmapThread.eventIds.map((eventId) => swimDataManager.getEventById(eventId)).filter(Boolean);
      mipmapThread._sliceMipmap = new SliceMipmap(events);
      mipmapThread._proMipmapVisual = true;
      mipmapThread._proMipmapPixelThreshold = PRO_FUNCTION_MIPMAP_PIXEL_THRESHOLD;
    }
  });
}

function initializeData(): void {
  if (!model.value) {
    return;
  }
  const result = buildProChartData(model.value, props.mode, getProModelTimeRange(model.value));
  processExpanded.clear();
  lane2line.clear();
  for (const key of result.processKeys) {
    processExpanded.set(key, false);
  }
  threadCache.clear();
  swimDataManager.initializeFromData(result.data, processExpanded, lane2line, false, false);
  initializeFunctionMipmaps();
  buildNodeEventIndex();
  buildNodeSelectionMap();
  tsScale.value = result.data.tsScale;
  viewState.minTime = result.data.timeInfo.minTime;
  viewState.maxTime = result.data.timeInfo.maxTime;
  viewState.timeRange = Math.max(viewState.maxTime - viewState.minTime, 1);
  viewState.canvasCssWidth = 0;
  viewState.canvasWidth = 0;
  proEventGeometryWidth = 0;
  proViewportWidth = 0;
  viewState.clearInfo = {};
  timelineState.startTime = 0;
  timelineState.endTime = 0;
  timeLineX.value = 0;
  processCount.value = result.processKeys.length;
  threadCount.value = result.threadCount;
  eventCount.value = result.eventCount;
  session.resetState();
  updateZoomLimit();
}

function updateConnectionContainerSize(): void {
  const container = swimlaneContainer.value;
  connectionContainerWidth.value = container?.clientWidth ?? 0;
  connectionContainerHeight.value = container?.clientHeight ?? 0;
}

function clearMeasurePreview(): void {
  globalMeasureCanvas.value?.clearPreview?.();
}

function transformVerticalScroll(): void {
  globalMeasureCanvas.value?.clearPreview?.();
  session.transformCanvasOnly();
  swimDataManager.getAllProcesses().forEach((process, processKey) => {
    if (!shouldRedrawProcess(processKey)) {
      return;
    }
    if (proFunctionLanesAlwaysVisible.value && proRenderedProcesses.has(processKey)) {
      return;
    }
    childContextMap.threadEvent?.transformEvents?.(process, processKey);
    const ctx = ctxs[processKey]?.eventCtx;
    if (ctx) {
      childContextMap.threadEvent?.renderProcessText?.(process, ctx, processKey);
    }
    childContextMap.threadEvent?.clearDependencyLines?.(processKey);
    if (proFunctionLanesAlwaysVisible.value && isProcessFullyInViewport(processKey)) {
      proRenderedProcesses.add(processKey);
    }
  });
  globalConnectionCanvas.value?.clearCanvas?.();
  session.renderDependencyLines();
  session.drawDependencyHighlight();
}

const onVerticalScroll = throttle(() => {
  transformVerticalScroll();
}, 32);

// canvas 宽度变化时保持原 scale 与可见时间范围：offsetX 与宽度等比缩放，
// 不改变 zoom/scale，也不修改选中时间范围。
function preserveProVisibleRangeForCanvasWidthChange(): boolean {
  const currentWidth = viewState.canvasCssWidth;
  if (!currentWidth) {
    return false;
  }
  const previousWidth = proViewportWidth;
  proViewportWidth = currentWidth;
  if (!previousWidth || previousWidth === currentWidth) {
    return false;
  }
  viewState.offsetX *= currentWidth / previousWidth;
  viewState.pixelOffsetX = viewState.offsetX * getDevicePixelRatio();
  return true;
}

// canvas 宽度变化会改变事件的逻辑 x/width，需按新宽度重算缓存的事件几何；
// zoom/pan 只改画布变换，不触发重算。
function syncProEventGeometryForCanvasWidthChange(): boolean {
  const currentWidth = viewState.canvasCssWidth;
  if (!currentWidth) {
    return false;
  }
  const widthChanged = proEventGeometryWidth > 0 && proEventGeometryWidth !== currentWidth;
  proEventGeometryWidth = currentWidth;
  if (!widthChanged) {
    return false;
  }
  swimDataManager.getAllProcesses().forEach((process, processKey) => {
    childContextMap.threadEvent?.computeProcessDrawData?.(process, processKey);
  });
  return true;
}

function resizeCanvasesAndProcesses(): boolean {
  if (!timelineComponent.value || !swimlaneContainer.value) {
    updateZoomLimit();
    return false;
  }
  timelineComponent.value.resizeCanvases();
  preserveProVisibleRangeForCanvasWidthChange();
  const containerRect = swimlaneContainer.value.getBoundingClientRect();
  if (!containerRect.width) {
    updateZoomLimit();
    return false;
  }
  swimDataManager.getAllProcesses().forEach((process, processKey) => {
    updateProcessSize(process, processKey, containerRect, layout, lane2line, viewState, false, swimDataManager, threadCache, {
      processExpanded,
      proFunctionLanesAlwaysVisible: proFunctionLanesAlwaysVisible.value,
    });
  });
  preserveProVisibleRangeForCanvasWidthChange();
  syncProEventGeometryForCanvasWidthChange();
  updateZoomLimit();
  return true;
}

function resizeAndTransform(): void {
  updateConnectionContainerSize();
  if (resizeCanvasesAndProcesses()) {
    transformVisibleProcesses();
    return;
  }
  // process 区域隐藏时仍重绘时间轴，头部时间尺保持可见。
  session.renderTwoTimeline();
}

function resizeProcessAndTransform(processKey: string, preserveFunctionLanes = false): void {
  updateConnectionContainerSize();
  if (!timelineComponent.value || !swimlaneContainer.value) {
    return;
  }
  const containerRect = swimlaneContainer.value.getBoundingClientRect();
  if (!containerRect.width) {
    updateZoomLimit();
    session.renderTwoTimeline();
    return;
  }
  const process = swimDataManager.getProcess(processKey);
  const canvasCache = preserveFunctionLanes && proFunctionLanesAlwaysVisible.value
    ? childContextMap.threadEvent?.captureProcessCanvasCache?.(processKey)
    : null;
  if (process) {
    updateProcessSize(process, processKey, containerRect, layout, lane2line, viewState, false, swimDataManager, threadCache, {
      processExpanded,
      proFunctionLanesAlwaysVisible: proFunctionLanesAlwaysVisible.value,
    });
  }
  preserveProVisibleRangeForCanvasWidthChange();
  const widthChanged = syncProEventGeometryForCanvasWidthChange();
  session.transformCanvasOnly();
  if (process) {
    if (canvasCache && !widthChanged) {
      childContextMap.threadEvent?.restoreProcessCanvasCache?.(processKey, canvasCache);
      if (processExpanded.get(processKey)) {
        childContextMap.threadEvent?.renderProcessChannels?.(process, processKey);
      }
    } else {
      childContextMap.threadEvent?.transformEvents?.(process, processKey);
      const eventCtx = ctxs[processKey]?.eventCtx;
      if (eventCtx) {
        childContextMap.threadEvent?.renderProcessText?.(process, eventCtx, processKey);
      }
    }
  }
  if (proFunctionLanesAlwaysVisible.value && isProcessFullyInViewport(processKey)) {
    proRenderedProcesses.add(processKey);
  }
  globalConnectionCanvas.value?.clearCanvas?.();
  session.renderDependencyLines();
  session.drawDependencyHighlight();
  updateZoomLimit();
  timelineComponent.value?.flagRender?.();
}

function renderAll(): void {
  const timeline = timelineComponent.value;
  void timeline?.initCanvases?.();
  updateConnectionContainerSize();
  if (resizeCanvasesAndProcesses()) {
    if (proFunctionLanesAlwaysVisible.value) {
      proRenderedProcesses.clear();
    }
    session.render();
    markVisibleProcessesRendered();
    return;
  }
  // process 区域隐藏时仍重绘时间轴。
  session.renderTwoTimeline();
}

async function setProcessExpanded(processKey: string, expanded: boolean): Promise<void> {
  if (!processExpanded.has(processKey)) {
    return;
  }
  const changed = (processExpanded.get(processKey) ?? false) !== expanded;
  if (changed) {
    processExpanded.set(processKey, expanded);
  }
  await nextTick();
  if (changed) {
    resizeAndTransform();
    if (coreState.proSelection.active) {
      refreshSelectionRendering();
    }
  }
  await nextTick();
}

function scrollToThreadName(processKey: string, threadName: string): boolean {
  const container = swimlaneContainer.value;
  if (!container) {
    return false;
  }
  const processSection = container.querySelector(`[data-process="${processKey}"]`)?.closest('.process-section') as HTMLElement | null;
  if (!processSection) {
    return false;
  }
  const labels = Array.from(processSection.querySelectorAll('.thread-label-item')) as HTMLElement[];
  const target = labels.find((label) => label.textContent?.trim() === threadName)
    ?? labels.find((label) => (label.textContent ?? '').includes(threadName));
  const containerRect = container.getBoundingClientRect();
  if (target) {
    const targetRect = target.getBoundingClientRect();
    const targetTop = targetRect.top - containerRect.top + container.scrollTop;
    container.scrollTop = Math.max(0, targetTop - (container.clientHeight - targetRect.height) / 2);
  } else {
    const processRect = processSection.getBoundingClientRect();
    const processTop = processRect.top - containerRect.top + container.scrollTop;
    container.scrollTop = Math.max(0, processTop);
  }
  return !!target;
}

function refreshSelectionRendering(): void {
  if (proFunctionLanesAlwaysVisible.value) {
    proRenderedProcesses.clear();
  }
  swimDataManager.getAllProcesses().forEach((_process, key) => {
    if (processExpanded.get(key) || proFunctionLanesAlwaysVisible.value) {
      if (childContextMap.threadEvent?.refreshSelectionColors) {
        childContextMap.threadEvent.refreshSelectionColors(key);
      } else {
        childContextMap.threadEvent?.changeNodeColor?.(key, false);
      }
    }
  });
  session.renderDependencyLines();
}

function toggleProcess(processKey: string): void {
  const expanded = processExpanded.get(processKey) ?? false;
  processExpanded.set(processKey, !expanded);
  const process = swimDataManager.getProcess(processKey);
  const hasFunctionLanes = !!process && Array.from(process.threads.values()).some((thread) => thread.kind === 'function');
  nextTick(() => {
    requestAnimationFrame(() => {
      resizeProcessAndTransform(processKey, hasFunctionLanes);
      if (coreState.proSelection.active) {
        refreshSelectionRendering();
      }
    });
  });
}

function getDisplayName(event: any): string {
  const displayName = event?.name ?? '';
  const option = userConfig.value.kernelTextRending ?? ['taskName'];
  if (option.length === 1 && option[0] === 'taskName') {
    return displayName.split('(')[0].trim();
  }
  if (option.length === 1 && option[0] === 'taskLabel') {
    const label = displayName.match(/\((?<label>[^)]+)\)/)?.[1]?.trim();
    return label ?? '';
  }
  return displayName;
}

function leftmove(step = 30, forceTransform = false): void {
  if (viewState.scale === 1 && !forceTransform) {
    return;
  }
  const timeLineEndX = Math.abs(timeLineX.value ?? 0);
  const canvasWidth = viewState.canvasCssWidth;
  if (canvasWidth > timeLineEndX - step) {
    step = timeLineEndX - canvasWidth;
  }
  viewState.offsetX -= step;
  viewState.pixelOffsetX = viewState.offsetX * getDevicePixelRatio();
  transformChart();
}

function rightmove(step = 30, forceTransform = false): void {
  if (viewState.scale === 1 && !forceTransform) {
    return;
  }
  viewState.offsetX += step;
  if (viewState.offsetX > 0) {
    viewState.offsetX = 0;
  }
  viewState.pixelOffsetX = viewState.offsetX * getDevicePixelRatio();
  transformChart();
}

function handleWheel(event: WheelEvent): void {
  timelineComponent.value?.handleWheel?.(event);
}

function changeScale(zoomFactor: number, centerPositionX: number, needRender = true, isManual = true): void {
  timelineComponent.value?.changeScale?.(zoomFactor, centerPositionX, needRender, isManual);
}

function flagRender(): void {
  timelineComponent.value?.flagRender?.();
}

function getTimelineCanvas(): any {
  return timelineComponent.value?.timelineCanvas;
}

function pinnedDrawLine(): void {
  // TODO(T12): 接回置顶线程辅助线。
}

function pinnedEraseLine(): void {
  // TODO(T12): 接回置顶线程辅助线。
}

const methods = {
  postMessage: noop,
  render: session.render,
  renderFixedTimeline: session.renderFixedTimeline,
  renderTimeline: session.renderTimeline,
  renderTwoTimeline: session.renderTwoTimeline,
  calculateGridInterval,
  toggleDetailsPanel: noop,
  toggleDetailsCores: noop,
  toggleProcess,
  selectEvent: (
    event: any,
    processKey?: string,
    showkernelDetail?: boolean,
    forceExec?: boolean,
    pathLocked?: boolean,
    skipDependency?: boolean,
  ) => {
    if (selectionCoordinator) {
      selectionCoordinator.handleChartSelect(props.mode, event, processKey);
      return;
    }
    return session.selectEvent(event, processKey, showkernelDetail, forceExec, pathLocked, skipDependency);
  },
  findEventAtPosition: session.findEventAtPosition,
  timeToX: session.timeToX,
  exportRender: noop,
  xToTime: session.xToTime,
  xToFixedTime: session.xToFixedTime,
  durationToWidth: session.durationToWidth,
  renderDependencyLines: session.renderDependencyLines,
  resizeMeasure: noop,
  renderEvent: session.renderEvent,
  transform: transformChart,
  transformVerticalScroll,
  measureDetailGet: noop,
  processThreadEventSearch: noop,
  processAICPUThreadEventSearch: noop,
  processAicpuThreadCoreEventSearch: noop,
  processThreadEventSearchWithOriginalThreadName: noop,
  calculateAndAddAICPUusage: noop,
  calculateAndAddCoreWaitTime: noop,
  calculateAndAddCoreExecutTime: noop,
  highlightPinnedEvent: noop,
  getDisplayName,
  changeScale,
  resetState: session.resetState,
  resetMaxScheduleState: noop,
  findWrapAtPosition: () => null,
  setHashOrderTipColor: noop,
  isCoreUtilizationSupported: () => false,
  getTimelineCanvas,
  handleWheel,
  flagRender,
  leftmove,
  rightmove,
  postMessageInfo: noop,
  clearHeadState: noop,
  dynamicWidthStyle: '',
  resetsearchState: noop,
  showDependencies: noop,
  scrollToEvent: noop,
  highlightDependencyEvent: noop,
  pinnedDrawLine,
  pinnedEraseLine,
  overflowText: noop,
  guideRestore: noop,
  showMaxScheduleEvent: noop,
  drawMeasureTime: noop,
  setMeasureDragHeight: noop,
  autoExpandkernelProcess: noop,
  onToggleSwimFullscreenFunction: noop,
  canvasStatusReset: noop,
  resizeCanvas: noop,
  // 全局画布通过 threadEvent 注册的绘制回调绘制，这里转交给 swimGraphThreadEvents 注册的实现。
  fillTextInfo: (...args: any[]) => childContextMap.threadEvent?.fillTextInfo?.(...args),
  changeNodeColor: (...args: any[]) => childContextMap.threadEvent?.changeNodeColor?.(...args),
  drawClickWrapContainner: (...args: any[]) => childContextMap.threadEvent?.drawClickWrapContainner?.(...args),
  renderDimmedNodesInWrap: (...args: any[]) => childContextMap.threadEvent?.renderDimmedNodesInWrap?.(...args),
  drawEventThread: (...args: any[]) => childContextMap.threadEvent?.drawEventThread?.(...args),
  showTooltip: (...args: any[]) => childContextMap.threadEvent?.showTooltip?.(...args),
  renderThreadText: (...args: any[]) => childContextMap.threadEvent?.renderThreadText?.(...args),
};

let chartRegistered = false;

const controller: ProChartController = {
  mode: props.mode,
  session,
  coreState,
  viewState,
  timelineComponent,
  timelineContainer,
  swimlaneContainer,
  getVisibleRange,
  applyVisibleRange,
  transform: transformChart,
  changeScale,
  leftmove,
  rightmove,
  handleWheel,
  locateNode,
  selectNode,
  getNodeEvent: findNodeEvent,
  setProcessExpanded,
  scrollToThreadName,
  refreshSelectionRendering,
  ensureTimeRangeVisible,
  clearSearchHighlight,
  getTimelineCanvas,
  getDisplayName,
  toggleProcess,
};

function registerChart(): void {
  if (chartRegistered) {
    return;
  }
  chartRegistered = true;
  chartRegistry?.register(controller);
  chartCoordinator?.onChartRegistered(controller);
}

function unregisterChart(): void {
  if (!chartRegistered) {
    return;
  }
  chartRegistered = false;
  chartRegistry?.unregister(controller);
}

const state = {
  ...coreState,
  swimlaneContainer,
  swimMainView,
  timelineContainer,
  globalMeasureCanvas,
  globalConnectionCanvas,
  loading,
  isDarkTheme,
  mulDetailsExpanded,
  measureDetailsData,
  rootHashes,
  leafHashes,
  leafHashMap,
  isThreeColumn: false,
  proFunctionLanesAlwaysVisible,
  isPerfSwim,
  isMsProf,
  hideProcessLabelTwo: true,
  kernelColorRending: labelColorMode,
  labelRender,
  childContextMap,
  isAicpu,
  isE2ESwim,
  isMeasureModel,
  measureDetailsExpanded,
  isFromPerformanceClick,
  focusedWrapId,
  pathLockedWrapId,
  pathLockedHighlightStyle,
  pathLockedHighlightEvent,
  pathLockedHighlightProcessKey,
  draggingSelection,
  draggingSelectionProcessKey,
  deviceDataMap,
  isDeviceView,
  noAssociatedObject,
  aicpuControlDetailsExpanded,
  aicpuScheduleDetailsExpanded,
  aicpuCoreDetailsExpanded,
};
provide('swimGraphState', state);
provide('swimGraphMethods', methods);
provide('swimGraphContext', { addChildContext });
provide('swimGraphCfg', { userConfig, textOption });
provide('swimGraphSearch', { searchResult, currentResultIndex, isSearchActive, searchQuery, isCaseSensitive });
provide('swimGraphPinnedState', {
  pinnedThreads,
  pinnedThreadsList,
  pinThread: noop,
  unpinThread: noop,
});

initializeData();

watch(
  () => coreState.selectedEvent.value,
  (event) => {
    if (!selectionCoordinator) {
      syncTraceSelection(event);
    }
  }
);

watch(
  () => store?.model.value,
  () => {
    initializeData();
    nextTick(() => {
      renderAll();
      if (chartRegistered) {
        chartCoordinator?.onChartRegistered(controller);
      }
    });
  }
);
watch(isDarkTheme, () => {
  nextTick(() => {
    renderAll();
  });
});
watch(pipelineExpanded, (expanded) => {
  if (props.mode !== 'pipeline' || !expanded) {
    return;
  }
  nextTick(() => {
    resizeAndTransform();
  });
});

onMounted(() => {
  const initialRect = rootRef.value?.getBoundingClientRect();
  lastRootSize = `${Math.round(initialRect?.width ?? 0)}x${Math.round(initialRect?.height ?? 0)}`;
  nextTick(() => {
    renderAll();
    registerChart();
    requestAnimationFrame(() => {
      renderAll();
      if (chartRegistered) {
        chartCoordinator?.onChartRegistered(controller);
      }
    });
  });
  if (rootRef.value) {
    resizeObserver = new ResizeObserver(() => {
      const rect = rootRef.value?.getBoundingClientRect();
      const size = `${Math.round(rect?.width ?? 0)}x${Math.round(rect?.height ?? 0)}`;
      if (size === lastRootSize) {
        return;
      }
      lastRootSize = size;
      if (resizeRaf) {
        cancelAnimationFrame(resizeRaf);
      }
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        resizeAndTransform();
      });
    });
    resizeObserver.observe(rootRef.value);
  }
});

onBeforeUnmount(() => {
  onVerticalScroll.cancel();
  unregisterChart();
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (resizeRaf) {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = 0;
  }
  swimDataManager.getAllProcesses().forEach((_process, key) => {
    delete ctxs[key];
  });
  threadCache.clear();
});

defineExpose({ controller });

</script>

<style>
@import url('../../swimGraph/css/common.css');
</style>

<style scoped>
.pro-chart-host-pipeline.pro-chart-host-process-collapsed {
  flex: 0 0 auto;
}

.pro-chart-host {
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  background: var(--devui-swim-global-bg, #1e1e1e);
}

.pro-chart-head {
  display: flex;
  flex-direction: row;
  flex: 0 0 auto;
  height: 121px;
  min-width: 0;
  align-items: stretch;
}

.pro-chart-head-right {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.pro-chart-header-slot {
  flex: 0 0 60px;
  min-height: 0;
}

.pro-chart-timeline-row {
  flex: 0 0 60px;
  height: 60px;
  display: flex;
  min-width: 0;
  overflow: hidden;
}

.pro-chart-head .pro-chart-head-timeline {
  flex: 0 0 61px;
  height: 61px;
  min-height: 61px;
}

.pro-chart-host-instruction .pro-chart-timeline-row {
  flex-basis: 24px;
  height: 24px;
}

.pro-chart-timeline-spacer {
  flex: 0 0 250px;
  width: 250px;
}

.pro-chart-timeline-container {
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
}

.pro-chart-process-container {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  background: var(--devui-swim-global-bg);
}

.pro-chart-host :deep(.thread-events) {
  flex: 1 1 0;
  min-width: 0;
}

.pro-chart-head :deep(.swim-search .dp-category-search-dropdown) {
  display: none !important;
}

:deep(.thread-labels) {
  flex: 0 0 250px;
  width: 250px !important;
}

:deep(.thread-labels-loop::after) {
  width: 250px;
}

.pro-chart-host :deep(.thread-events:focus) {
  outline: none;
}
</style>
