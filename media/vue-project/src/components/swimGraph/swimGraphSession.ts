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
 * 泳道图的核心状态与行为。
 * - 调用方各自创建 core state 与 session；swimGraphComplete 与 pro 双图各持有一份；
 * - host 提供视图差异（时间轴、全局画布、详情/性能等）以及 AICPU/mix 分支；
 * - 命中测试、选中态、依赖线、时间轴绘制和核心 transform 在这里共用。
 */
import { reactive, ref } from 'vue';
import type { Ref } from 'vue';

import type SwimDataManager from './swimData';
import { ARROW_WIDTH } from './swimGraphProcesses/render/eventRender';
import {
  calculateGridInterval,
  calculateHighlightedPaths,
  ctxs,
  drawDependencyHighlightEvent,
  drawMeasureArrow,
  formatTimeWithUnit,
  getCanvasCSSHeight,
  getCanvasCSSWidth,
  getDevicePixelRatio,
  NARROW_WIDTH_THRESHOLD,
  SNAP_THRESHOLD,
  TimelineWithUnit,
} from './swimGraphUtils';

export interface SwimGraphCoreState {
  viewState: any;
  layout: any;
  timelineState: any;
  tsScale: Ref<number>;
  timeLineX: Ref<number | null>;
  sliderValue: Ref<number>;
  sliderMax: Ref<number>;
  initialScale: Ref<number>;
  processExpanded: Map<string, boolean>;
  lane2line: Map<string, number>;
  selectedEvent: Ref<any>;
  lastSelected: Ref<any>;
  canvasclickedEvent: Ref<any>;
  pathLockedEvent: Ref<any>;
  searchedEvent: Ref<any>;
  dependencyHighlightEvent: Ref<any>;
  highlightedPaths: Set<string>;
  mixRelatedPaths: Set<string>;
  proSelection: {
    active: boolean;
    selectedIds: Set<string>;
    relatedIds: Set<string>;
    channelSubcoreIndex: number;
  };
  proDependencyEdges: Ref<Array<[string, string]> | null>;
  tooltip: Ref<any>;
  lineTooltip: Ref<any>;
  tooltipStyle: any;
  lineTooltipStyle: any;
  isMixMode: Ref<boolean>;
  isPathLockStatus: Ref<boolean>;
  isLockStatus: Ref<boolean>;
  isMaxSchedule: Ref<boolean>;
  isMeasureDragging: Ref<boolean>;
  measureDragStartX: Ref<number>;
  measureDragEndX: Ref<number>;
  freezeVisibleRange: Ref<boolean>;
  detailsPanelExpanded: Ref<boolean>;
  dependencyLinesInfo: Ref<any[]>;
  globalDependencyLinesInfo: Ref<any[]>;
}

export interface SwimGraphSessionHost {
  [key: string]: any;
  manager: SwimDataManager;
  isDarkTheme: Ref<boolean>;
  childContextMap: Record<string, any>;
  getTimelineComponent: () => any;
  /** 指令图单层时间轴：只绘制主刻度/时间标签，不绘制纳秒行。 */
  isSingleTimeline?: () => boolean;
  getGlobalConnectionCanvas: () => any;
  getGlobalMeasureCanvas?: () => any;
  getPinnedThreadsComponent?: () => any;
  /** 折叠时仍有可见轨道的进程（如 pro 流水图常显的函数泳道）。 */
  shouldRenderProcess?: (processKey: string) => boolean;
  isThreeColumn: () => boolean;
  getUserConfig: () => any;
  getStartEventId?: () => any;
  getEndEventId?: () => any;
  updatePanelState?: (event: any, processKey: string, showkernelDetail: boolean) => void;
  highlightAicpu?: (process: any, processKey: string, isResize?: boolean) => void;
  handleMixSubEventClick?: (event: any, processKey: string, pathLocked: boolean) => void;
  handleMixNormalEventClick?: (event: any, processKey: string) => void;
  resetMaxScheduleState?: () => void;
  onSelectEventStart?: () => void;
  clearResizeFullRenderTimer?: () => void;
  onRenderDetails?: () => void;
  onAfterTransform?: (needClean: boolean) => void;
  /**
   * 'host' 时 transform 后的依赖线/高亮/时间轴 flag 等后处理由 onAfterTransform 负责。
   * 调用方可在 onAfterTransform 中处理延迟重绘、AICPU、三栏与选中框逻辑。
   */
  transformPostProcessing?: 'host';
  nextSelectEventToken?: () => number;
  isSelectEventTokenCurrent?: (token: number) => boolean;
}

export function createSwimGraphCoreState(options: { marginRight?: number; isMixMode?: boolean } = {}): SwimGraphCoreState {
  const viewState = reactive({
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    minTime: 0,
    maxTime: 0,
    timeRange: 0,
    canvasCssWidth: 0,
    canvasWidth: 0,
    clearInfo: {} as Record<string, any>,
    windowWidth: window.innerWidth,
    depMode: 'all',
    scaleChange: 1,
    pixelOffsetX: 0,
    pixelScale: getDevicePixelRatio(),
    offsetXChange: 0,
    minWidth: 1,
  });
  const layout = reactive({
    processLabelWidth: 250,
    eventHeight: 16,
    processHeaderHeight: 30,
    threadHeight: 24,
    counterHeight: 24,
    eventMargin: 2,
    processMargin: 5,
    marginRight: options.marginRight ?? 10,
  });
  const timelineState = reactive({
    startTime: 0,
    endTime: 0,
    startTimeX: 0,
    endTimeX: 0,
    isInLeftTag: false,
    isInRightTag: false,
    isOnTag: false,
    isOutTag: false,
    startTimeDecimal: 0,
    endTimeDecimal: 0,
  });
  return {
    viewState,
    layout,
    timelineState,
    tsScale: ref(1000),
    timeLineX: ref<number | null>(null),
    sliderValue: ref(0),
    sliderMax: ref(100),
    initialScale: ref(1),
    processExpanded: reactive(new Map<string, boolean>()),
    lane2line: reactive(new Map<string, number>()),
    selectedEvent: ref<any>(null),
    lastSelected: ref<any>(null),
    canvasclickedEvent: ref<any>(null),
    pathLockedEvent: ref<any>(null),
    searchedEvent: ref<any>(null),
    dependencyHighlightEvent: ref<any>(null),
    highlightedPaths: reactive(new Set<string>()),
    mixRelatedPaths: reactive(new Set<string>()),
    proSelection: reactive({
      active: false,
      selectedIds: new Set<string>(),
      relatedIds: new Set<string>(),
      channelSubcoreIndex: -1,
    }),
    proDependencyEdges: ref<Array<[string, string]> | null>(null),
    tooltip: ref<any>(null),
    lineTooltip: ref<any>(null),
    tooltipStyle: reactive({ display: 'none', left: '0px', top: '0px' }),
    lineTooltipStyle: reactive({ display: 'none', left: '0px', top: '0px' }),
    isMixMode: ref(options.isMixMode ?? true),
    isPathLockStatus: ref(false),
    isLockStatus: ref(false),
    isMaxSchedule: ref(false),
    isMeasureDragging: ref(false),
    measureDragStartX: ref(0),
    measureDragEndX: ref(0),
    freezeVisibleRange: ref(false),
    detailsPanelExpanded: ref(false),
    dependencyLinesInfo: ref<any[]>([]),
    globalDependencyLinesInfo: ref<any[]>([]),
  };
}

export function createSwimGraphSession(state: SwimGraphCoreState, host: SwimGraphSessionHost) {
  const {
    viewState,
    layout,
    timelineState,
    tsScale,
    timeLineX,
    sliderValue,
    processExpanded,
    lane2line,
    selectedEvent,
    lastSelected,
    canvasclickedEvent,
    pathLockedEvent,
    searchedEvent,
    dependencyHighlightEvent,
    highlightedPaths,
    mixRelatedPaths,
    isMixMode,
    isPathLockStatus,
    isLockStatus,
    isMaxSchedule,
    isMeasureDragging,
    measureDragStartX,
    measureDragEndX,
    freezeVisibleRange,
    detailsPanelExpanded,
  } = state;

  const manager = host.manager;
  const childContextMap = host.childContextMap;
  let fallbackSelectEventToken = 0;
  let frozenStartTime = 0;
  let frozenEndTime = 0;

  const nextSelectEventToken = (): number => {
    if (host.nextSelectEventToken) {
      return host.nextSelectEventToken();
    }
    fallbackSelectEventToken += 1;
    return fallbackSelectEventToken;
  };
  const isSelectEventTokenCurrent = (token: number): boolean => {
    if (host.isSelectEventTokenCurrent) {
      return host.isSelectEventTokenCurrent(token);
    }
    return token === fallbackSelectEventToken;
  };

  const shouldRenderProcess = (processKey: string): boolean => (
    processExpanded.get(processKey) || Boolean(host.shouldRenderProcess?.(processKey))
  );
  const getGlobalConnectionCanvas = () => host.getGlobalConnectionCanvas?.();
  const getGlobalMeasureCanvas = () => host.getGlobalMeasureCanvas?.();
  // 时间轴组件可能以 ref 或组件实例传入；这里两种都兼容。
  const getTimelineComponent = () => {
    const candidate = host.getTimelineComponent?.();
    return candidate && typeof candidate === 'object' && 'value' in candidate ? candidate.value : candidate;
  };
  const getPinnedThreadsComponent = () => host.getPinnedThreadsComponent?.();
  const isThreeColumn = () => Boolean(host.isThreeColumn?.());
  const getUserConfig = () => host.getUserConfig?.();

  /* ---------------- timeline ---------------- */
  const fixedTimeToX = (time: number): number => {
    if (!getTimelineComponent()?.fixedtimelineCanvas) {
      return 0;
    }
    const canvasWidth = viewState.canvasCssWidth;
    const relativeTime = time - viewState.minTime;
    const normalizedTime = relativeTime / viewState.timeRange;
    return layout.processLabelWidth + normalizedTime * canvasWidth;
  };

  const xToFixedTime = (x: number): number | null => {
    if (!getTimelineComponent()?.fixedtimelineCanvas) {
      return null;
    }
    const canvasWidth = getCanvasCSSWidth(getTimelineComponent().fixedtimelineCanvas);
    const xWithoutLabel = x - layout.processLabelWidth;
    const normalizedTime = xWithoutLabel / canvasWidth;
    return viewState.minTime + normalizedTime * viewState.timeRange;
  };

  const timeToX = (time: number): number => {
    if (!getTimelineComponent()?.timelineCanvas) {
      return 0;
    }
    const canvasWidth = viewState.canvasCssWidth;
    const relativeTime = time - viewState.minTime;
    const normalizedTime = relativeTime / viewState.timeRange;
    return layout.processLabelWidth + normalizedTime * canvasWidth * viewState.scale + viewState.offsetX;
  };

  const xToTime = (x: number): number => {
    if (!getTimelineComponent()?.timelineCanvas) {
      return 0;
    }
    const canvasWidth = getCanvasCSSWidth(getTimelineComponent().timelineCanvas);
    const adjustedX = x - layout.processLabelWidth - viewState.offsetX;
    const normalizedTime = adjustedX / (canvasWidth * viewState.scale);
    return viewState.minTime + normalizedTime * viewState.timeRange;
  };

  const durationToWidth = (duration: number): number => {
    if (!getTimelineComponent()?.timelineCanvas) {
      return 0;
    }
    const canvasWidth = viewState.canvasCssWidth;
    return (duration / viewState.timeRange) * canvasWidth * viewState.scale;
  };

  const xToTimeValue = (time: number): string => {
    const timeDelta = time - viewState.minTime;
    if (timeDelta < 0) {
      return '000 000 000';
    }
    const timeInNs = Math.round((timeDelta * 1000) / tsScale.value);
    return timeInNs.toString().padStart(9, '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  };

  const drawFixedTimelineSlider = (
    ctx: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    startTimex: number,
    endTimex: number,
  ): void => {
    ctx.strokeStyle = host.isDarkTheme.value ? 'rgba(255, 255, 255)' : 'rgba(25, 25, 25)';
    ctx.lineWidth = 6;
    const startx = startTimex;
    let endx = endTimex;
    if (endx - startx < 3) {
      endx += 3;
    }
    if (endx >= viewState.canvasCssWidth) {
      endx = viewState.canvasCssWidth;
    }
    const canvasCSSHeight = getCanvasCSSHeight(canvas);
    ctx.beginPath();
    ctx.moveTo(startx, 0);
    ctx.lineTo(startx, canvasCSSHeight / 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endx, 0);
    ctx.lineTo(endx, canvasCSSHeight / 3);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startx, canvasCSSHeight / 3);
    ctx.lineTo(startx, canvasCSSHeight);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endx, 0);
    ctx.lineTo(endx, canvasCSSHeight);
    ctx.stroke();
  };

  const drawMeasureTimeTip = (ctx: CanvasRenderingContext2D, rect: any, value: any, unit: string): void => {
    ctx.fillStyle = 'rgba(49, 122, 247, 1)';
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '9px sans-serif';
    let displayValue = value;
    if (unit === 'ns' && value < 1) {
      displayValue = '<1';
    }
    const text = `${displayValue}${unit}`;
    const textWidth = ctx.measureText(text).width;
    const textStart = rect.x + ((rect.width - textWidth) / 2);
    ctx.fillText(text, textStart, 25);
  };

  const drawMeasureTimeRange = (ctx: CanvasRenderingContext2D, startx: number, endx: number): void => {
    let startX = startx;
    let endX = endx;
    if (endx > viewState.canvasCssWidth) {
      endX = viewState.canvasCssWidth;
    }
    if (startx > endx) {
      startX = endx;
      endX = startx;
    }
    const range = Math.abs(endx - startx);
    const timerange = Math.abs(xToTime(endx) - xToTime(startx));
    const { value, unit } = formatTimeWithUnit((timerange * 1000) / tsScale.value);
    const RectWidth = 46;
    const RectHigh = 12;
    ctx.strokeStyle = 'rgba(49, 122, 247, 1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, 10);
    ctx.lineTo(startX, 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(endX, 10);
    ctx.lineTo(endX, 30);
    ctx.stroke();
    const distance = (range - RectWidth) / 2;
    const rect = { x: startX + distance, y: 15, width: RectWidth, height: RectHigh };
    if (range < RectWidth + 10) {
      rect.x = startX - 40;
      if (startX < 40) {
        rect.x = endX + 5;
      }
      drawMeasureTimeTip(ctx, rect, value, unit);
      return;
    }
    drawMeasureTimeTip(ctx, rect, value, unit);
    drawMeasureArrow(ctx, startX, endX, distance);
  };

  const renderFixedTimeline = (): void => {
    const component = getTimelineComponent();
    if (!component?.fixedtimelineCtx || !component.fixedtimelineCanvas || !viewState.canvasCssWidth) {
      return;
    }
    const ctx = component.fixedtimelineCtx;
    const canvas = component.fixedtimelineCanvas;
    ctx.clearRect(0, 0, viewState.canvasCssWidth, canvas.offsetHeight);
    ctx.fillStyle = host.isDarkTheme.value ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, 0, viewState.canvasCssWidth, canvas.offsetHeight);
    ctx.strokeStyle = host.isDarkTheme.value ? '#3e3e42' : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(viewState.canvasCssWidth, 20);
    ctx.stroke();

    let lastx = 0;
    let distance = 0;
    const canvasWidth = viewState.canvasCssWidth;
    const timePerPixel = viewState.timeRange / canvasWidth;
    const gridInterval = calculateGridInterval(timePerPixel);
    const timelinePerPixel = viewState.timeRange / (canvasWidth * viewState.scale);
    const startTime = viewState.minTime + Math.abs(viewState.offsetX * timelinePerPixel);
    const startTimex = fixedTimeToX(startTime) - layout.processLabelWidth;
    const endTime = startTime + canvasWidth * timelinePerPixel;
    const endTimex = fixedTimeToX(endTime) - layout.processLabelWidth;
    const endSecondTimex = timeToX(viewState.maxTime) - layout.processLabelWidth;
    timelineState.startTime = startTime;
    timelineState.startTimeDecimal = startTime;
    timelineState.startTimeX = startTimex;
    timelineState.endTime = endTime;
    timelineState.endTimeDecimal = endTime;
    timelineState.endTimeX = endTimex;
    timeLineX.value = endSecondTimex;
    for (let time = viewState.minTime; time <= viewState.maxTime; time += gridInterval) {
      const x = fixedTimeToX(time) - layout.processLabelWidth;
      if (x >= 0 && x <= canvasWidth) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
        distance = x - lastx;
        const segmentWidth = distance / 10;
        for (let i = 1; i < 10; i++) {
          const segmentX = x + i * segmentWidth;
          ctx.beginPath();
          ctx.moveTo(segmentX, 20);
          ctx.lineTo(segmentX, 10);
          ctx.stroke();
        }
        const { value, unit } = TimelineWithUnit(
          (viewState.timeRange * 1000) / tsScale.value,
          ((time - viewState.minTime) * 1000) / tsScale.value,
        );
        ctx.fillStyle = host.isDarkTheme.value ? '#cccccc' : 'rgba(25, 25, 25, 1)';
        ctx.font = '14px Arial';
        if (x < startTimex || x > endTimex) {
          ctx.fillStyle = host.isDarkTheme.value ? 'rgba(102, 102, 102, 0.8)' : '#cccccc';
        }
        ctx.fillText(`${value}${unit}`, x + 2, 15);
      }
      lastx = x;
    }
    for (let i = 1; i < 10; i++) {
      const segmentx = i * (distance / 10);
      ctx.beginPath();
      ctx.moveTo(segmentx, 20);
      ctx.lineTo(segmentx, 10);
      ctx.stroke();
    }
    if (isMeasureDragging.value && viewState.scale === 1) {
      const measureStartTimeX = measureDragStartX.value - layout.processLabelWidth;
      const measureEndTimeX = measureDragEndX.value - layout.processLabelWidth;
      drawFixedTimelineSlider(ctx, canvas, measureStartTimeX, measureEndTimeX);
      return;
    }
    drawFixedTimelineSlider(ctx, canvas, startTimex, endTimex);
  };

  const renderTimeline = (): void => {
    const component = getTimelineComponent();
    if (!component?.timelineCtx || !component.timelineCanvas || !viewState.canvasCssWidth) {
      return;
    }
    const ctx = component.timelineCtx;
    const canvas = component.timelineCanvas;
    ctx.clearRect(0, 0, viewState.canvasCssWidth, canvas.offsetHeight);
    ctx.fillStyle = host.isDarkTheme.value ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, 0, viewState.canvasCssWidth, canvas.offsetHeight);
    ctx.strokeStyle = host.isDarkTheme.value ? '#3e3e42' : 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;

    const singleTimeline = host.isSingleTimeline?.() === true;
    const timelineTimeRange = timelineState.endTime - timelineState.startTime;
    const canvasWidth = viewState.canvasCssWidth;
    const timePerPixel = timelineTimeRange / canvasWidth;
    const gridInterval = calculateGridInterval(timePerPixel);
    const timelinePoints: Array<{ time: number; x: number }> = [];
    for (let time = timelineState.startTime; time <= timelineState.endTime; time += gridInterval) {
      let x = timeToX(time) - layout.processLabelWidth;
      if (x < 0) {
        x = 0;
      }
      if (x >= 0 && x <= viewState.canvasCssWidth) {
        timelinePoints.push({ time, x });
      }
    }
    const timelineLabels = timelinePoints.map((point) => {
      const { value, unit } = TimelineWithUnit(
        (viewState.timeRange * 1000) / tsScale.value,
        ((point.time - viewState.minTime) * 1000) / tsScale.value,
      );
      return `${value}${unit}`;
    });
    const uniqueLabels = new Set(timelineLabels);
    const shouldDowngradeUnit = uniqueLabels.size < timelineLabels.length;
    const formatTimelineLabel = (timeInNanoseconds: number): string => {
      if (!shouldDowngradeUnit) {
        const { value, unit } = TimelineWithUnit(
          (viewState.timeRange * 1000) / tsScale.value,
          timeInNanoseconds,
        );
        return `${value}${unit}`;
      }
      const unitPriority = ['min', 's', 'ms', 'μs', 'ns'];
      const currentUnit = timelineLabels[0]?.match(/[a-zA-Zμ]+/)?.[0] || 'ns';
      const currentUnitIndex = unitPriority.indexOf(currentUnit);
      for (let downgradeLevel = 1; downgradeLevel <= 3; downgradeLevel++) {
        const targetUnitIndex = currentUnitIndex + downgradeLevel;
        if (targetUnitIndex >= unitPriority.length) {
          break;
        }
        const targetUnit = unitPriority[targetUnitIndex];
        const divisorMap: Record<string, number> = { s: 1000000000, ms: 1000000, μs: 1000, ns: 1 };
        const divisor = divisorMap[targetUnit] || 1;
        const convertedValue = timeInNanoseconds / divisor;
        const intervalInTargetUnit = gridInterval / divisor;
        let decimals = 1;
        if (intervalInTargetUnit < 10) decimals = 2;
        if (intervalInTargetUnit < 1) decimals = 3;
        const label = `${convertedValue.toFixed(decimals)}${targetUnit}`;
        const testLabels = timelinePoints.map((point) => {
          const testTime = ((point.time - viewState.minTime) * 1000) / tsScale.value;
          return `${(testTime / divisor).toFixed(decimals)}${targetUnit}`;
        });
        if (new Set(testLabels).size === testLabels.length) {
          return label;
        }
      }
      const { value, unit } = TimelineWithUnit(
        (viewState.timeRange * 1000) / tsScale.value,
        timeInNanoseconds,
      );
      return `${value}${unit}`;
    };

    for (const point of timelinePoints) {
      ctx.beginPath();
      ctx.moveTo(point.x, 0);
      ctx.lineTo(point.x, canvas.height);
      ctx.stroke();
      const label = formatTimelineLabel(((point.time - viewState.minTime) * 1000) / tsScale.value);
      ctx.fillStyle = host.isDarkTheme.value ? 'rgba(230, 230, 230)' : 'rgba(25, 25, 25)';
      ctx.font = '12px Arial';
      ctx.fillText(label, point.x + 2, 15);
      if (!singleTimeline) {
        ctx.fillText(xToTimeValue(point.time), point.x + 2, 35);
      }
    }
    if (isMeasureDragging.value) {
      const measureStartTimeX = measureDragStartX.value - layout.processLabelWidth;
      const measureEndTimeX = measureDragEndX.value - layout.processLabelWidth;
      drawMeasureTimeRange(ctx, measureStartTimeX, measureEndTimeX);
    }
  };

  const renderTwoTimeline = (): void => {
    renderFixedTimeline();
    renderTimeline();
  };

  /* ---------------- hit testing ---------------- */
  const isPositionInEventBounds = ({ x, y, renderInfo, duration }: any): boolean => {
    if (!renderInfo) {
      return false;
    }
    const { x: eventX, y: eventY, width: eventWidth, height: eventHeight } = renderInfo;
    if (y < eventY || y > eventY + eventHeight) {
      return false;
    }
    if (duration === 0) {
      const halfArrowWidth = (ARROW_WIDTH / 2) / viewState.scale;
      const centerX = eventX + (eventWidth / 2);
      return !(x < centerX - halfArrowWidth || x > centerX + halfArrowWidth);
    }
    return !(x < eventX || x > eventX + eventWidth);
  };

  const isPositionOnSameLineAsEvent = ({ y, renderInfo }: any): boolean => {
    if (!renderInfo) {
      return false;
    }
    return y >= renderInfo.y && y <= renderInfo.y + renderInfo.height;
  };

  const collectNormalEvents = (thread: any): any[] => {
    return thread.eventIds
      .map((id: string) => manager.getEventById(id))
      .filter((e: any) => e && !manager.isMixParentEvent(e));
  };

  const collectParentEvents = (thread: any): any[] => {
    return thread.eventIds
      .map((id: string) => manager.getEventById(id))
      .filter((e: any) => e && manager.isMixParentEvent(e));
  };

  const checkEventCollision = ({ event, x, y, allEventsOnLane }: any): any => {
    if (!isPositionOnSameLineAsEvent({ y, renderInfo: event.renderInfo })) {
      return null;
    }
    const duration = event.duration ?? (event.endTime - event.startTime);
    if (isPositionInEventBounds({ x, y, renderInfo: event.renderInfo, duration })) {
      return { event };
    }
    const { x: eventX, width: eventWidth, y: eventY, height: eventHeight } = event.renderInfo;
    allEventsOnLane.push({ event, eventX, eventWidth, eventY, eventHeight });
    return null;
  };

  const checkSubEventsCollision = ({ parentEvent, x, y, allEventsOnLane }: any): any => {
    for (const subEvent of manager.getSubEvents(parentEvent.id)) {
      const result = checkEventCollision({ event: subEvent, x, y, allEventsOnLane });
      if (result) {
        return result;
      }
    }
    return null;
  };

  const checkWaitTasksCollision = ({ parentEvent, x, y }: any): any => {
    for (const waitTask of manager.getWaitTasks(parentEvent.id)) {
      const duration = waitTask.duration ?? (waitTask.endTime - waitTask.startTime);
      if (isPositionInEventBounds({ x, y, renderInfo: waitTask.renderInfo, duration })) {
        return { event: waitTask };
      }
    }
    return null;
  };

  const findGapBetweenEvents = ({ allEventsOnLane, x }: any): any => {
    if (allEventsOnLane.length < 2) {
      return null;
    }
    allEventsOnLane.sort((a: any, b: any) => a.eventX - b.eventX);
    for (let i = 0; i < allEventsOnLane.length - 1; i++) {
      const { event, eventX, eventWidth } = allEventsOnLane[i];
      const { event: nextEvent, eventX: nextEventX } = allEventsOnLane[i + 1];
      if (x >= eventX + eventWidth && x <= nextEventX) {
        return {
          event: null,
          altClickData: { preData: event, lastData: nextEvent, nodeSpacingX: nextEventX - (eventX + eventWidth) },
        };
      }
    }
    return null;
  };

  const findEventsInThread = ({ thread, lane, x, y }: any): any => {
    const allEventsOnLane: any[] = [];
    for (const event of collectNormalEvents(thread)) {
      const result = checkEventCollision({ event, x, y, allEventsOnLane });
      if (result) {
        return result;
      }
    }
    if (lane.wrapIds.length === 0) {
      return findGapBetweenEvents({ allEventsOnLane, x });
    }
    for (const parentEvent of collectParentEvents(thread)) {
      const subEventResult = checkSubEventsCollision({ parentEvent, x, y, allEventsOnLane });
      if (subEventResult) {
        return subEventResult;
      }
      const waitTaskResult = checkWaitTasksCollision({ parentEvent, x, y });
      if (waitTaskResult) {
        return waitTaskResult;
      }
    }
    return findGapBetweenEvents({ allEventsOnLane, x });
  };

  const findLaneAtPosition = ({ y, swimLaneOrder }: any): any => {
    for (const lane of swimLaneOrder) {
      if (lane.type !== 'thread') {
        continue;
      }
      if (y >= lane.y && y <= lane.y + lane.height) {
        return lane;
      }
    }
    return null;
  };

  const findSubEventAtPosition = (x: number, y: number): any => {
    const swimLaneOrder = manager.getSwimLaneOrder();
    const lane = findLaneAtPosition({ y, swimLaneOrder });
    if (!lane) {
      return null;
    }
    return findEventsInThread({ thread: lane.thread, lane, x, y });
  };

  const findMipmapGap = (rowDatas: any[], x: number): any => {
    rowDatas.sort((a, b) => a.rectX - b.rectX);
    for (let i = 0; i < rowDatas.length - 1; i++) {
      const { rectX: prevX, eventWidth: prevW, drawData: prevDD } = rowDatas[i];
      const { rectX: nextX, drawData: nextDD } = rowDatas[i + 1];
      if (x >= prevX + prevW && x <= nextX) {
        const preEvent = prevDD._mipmapEventId ? manager.getEventById(prevDD._mipmapEventId) : null;
        const lastEvent = nextDD._mipmapEventId ? manager.getEventById(nextDD._mipmapEventId) : null;
        return { preData: preEvent, lastData: lastEvent, nodeSpacingX: nextX - (prevX + prevW) };
      }
    }
    return null;
  };

  const searchEventsInThread = (thread: any, x: number, y: number): any => {
    if (thread._sliceMipmap && thread._visibleDrawDatas && !thread._proMipmapVisual) {
      const halfArrowWidth = (ARROW_WIDTH / 2) / viewState.scale;
      const rowDatas: any[] = [];
      for (const drawData of thread._visibleDrawDatas) {
        if (!drawData || !drawData.show) {
          continue;
        }
        const { rectX, rectY, eventWidth, height, duration } = drawData;
        if (y < rectY || y > rectY + height) {
          continue;
        }
        if (duration === 0) {
          const centerX = rectX + (eventWidth / 2);
          if (x >= centerX - halfArrowWidth && x <= centerX + halfArrowWidth && drawData._mipmapEventId) {
            const event = manager.getEventById(drawData._mipmapEventId);
            return { foundEvent: event, fallback: null };
          }
        } else {
          const hitWidth = Math.max(eventWidth, viewState.minWidth);
          if (x >= rectX && x <= rectX + hitWidth && drawData._mipmapEventId) {
            const event = manager.getEventById(drawData._mipmapEventId);
            return { foundEvent: event, fallback: null };
          }
        }
        rowDatas.push({ rectX, eventWidth, drawData });
      }
      const gap = findMipmapGap(rowDatas, x);
      if (gap) {
        return { foundEvent: null, fallback: gap };
      }
      return { foundEvent: null, fallback: null };
    }

    let fallbackAltClickData: any = null;
    const eventsOnCurrentLine: any[] = [];
    for (const eventId of thread.eventIds) {
      const event = manager.getEventById(eventId);
      if (!event.renderInfo || !event.drawData) {
        continue;
      }
      const { x: eventX, y: eventY, height: eventHeight } = event.renderInfo;
      const { eventWidth } = event.drawData;
      const duration = event.duration ?? (event.endTime - event.startTime);
      if (y >= eventY && y <= eventY + eventHeight) {
        if (duration === 0) {
          const halfArrowWidth = (ARROW_WIDTH / 2) / viewState.scale;
          const centerX = eventX + (eventWidth / 2);
          if (x >= centerX - halfArrowWidth && x <= centerX + halfArrowWidth) {
            return { foundEvent: event, fallback: null };
          }
        } else if (x >= eventX && x <= eventX + eventWidth) {
          return { foundEvent: event, fallback: null };
        }
        const { pixelScale } = viewState;
        const isNarrow = eventWidth * pixelScale <= NARROW_WIDTH_THRESHOLD;
        if (isNarrow && event.renderEndTime >= timelineState.startTime && event.renderStartTime <= timelineState.endTime) {
          const snapThresholdInTime = SNAP_THRESHOLD / pixelScale;
          if (x >= eventX - snapThresholdInTime && x <= eventX + eventWidth) {
            return { foundEvent: event, fallback: null };
          }
        }
        eventsOnCurrentLine.push({ event, eventX, eventWidth });
      }
    }
    if (eventsOnCurrentLine.length < 2) {
      return { foundEvent: null, fallback: null };
    }
    for (let i = 0; i < eventsOnCurrentLine.length - 1; i++) {
      const { event, eventX, eventWidth } = eventsOnCurrentLine[i];
      const { event: nextEvent, eventX: nextEventX } = eventsOnCurrentLine[i + 1];
      if (x >= eventX + eventWidth && x <= nextEventX) {
        fallbackAltClickData = { preData: event, lastData: nextEvent, nodeSpacingX: nextEventX - (eventX + eventWidth) };
        break;
      }
    }
    return { foundEvent: null, fallback: fallbackAltClickData };
  };

  const findEventAtPosition = (x: number, y: number, processKey: string, isfindMixSubEvents = true): any => {
    const processObj: any = {
      event: null,
      altClickData: { preData: null, lastData: null, nodeSpacingX: 0 },
    };
    const process = manager.getProcess(processKey);
    if (!process) {
      return null;
    }
    if (isMixMode.value && manager.hasMixConfig() && isfindMixSubEvents) {
      const result = findSubEventAtPosition(x, y);
      if (result) {
        processObj.event = result.event;
        if (result.altClickData) {
          processObj.altClickData = result.altClickData;
        }
        return processObj;
      }
    }
    let fallbackAltClickData: any = null;
    for (const thread of Array.from(process.threads.values())) {
      const tempId = thread.eventIds[0];
      if (!tempId) {
        continue;
      }
      const temp = manager.getEventById(tempId);
      const label = `${processKey}@${thread.tid}`;
      const lineCount = lane2line.get(label) || 1;
      if (temp.renderInfo) {
        const minY = temp.renderInfo.y;
        const maxY = minY + layout.threadHeight * lineCount;
        if (y < minY || y > maxY) {
          continue;
        }
      }
      const result = searchEventsInThread(thread, x, y);
      if (result.foundEvent) {
        processObj.event = result.foundEvent;
        return processObj;
      }
      if (result.fallback) {
        fallbackAltClickData = result.fallback;
      }
    }
    if (fallbackAltClickData) {
      processObj.altClickData = fallbackAltClickData;
    }
    return processObj;
  };

  /* ---------------- selection and dependencies ---------------- */
  const clearDependencyLines = (processKey: string): void => {
    const globalCanvas = getGlobalConnectionCanvas();
    if (globalCanvas?.value?.clearCanvas) {
      globalCanvas.value.clearCanvas();
    }
    childContextMap.threadEvent?.clearDependencyLines?.(processKey);
  };

  const renderDependencyLines = (processKey?: string): void => {
    const globalCanvas = getGlobalConnectionCanvas();
    if (isThreeColumn() && isLockStatus.value && !isPathLockStatus.value) {
      globalCanvas?.value?.clearCanvas?.();
      return;
    }
    if (!processKey && !selectedEvent.value && !searchedEvent.value) {
      globalCanvas?.value?.clearCanvas?.();
      if (!isPathLockStatus.value) {
        manager.getAllProcesses().forEach((_process: any, key: string) => {
          childContextMap.threadEvent?.clearDependencyLines?.(key);
        });
      }
      return;
    }
    const mode = viewState.depMode;
    let key = processKey || selectedEvent.value?.pid?.toString() || searchedEvent.value?.pid?.toString();
    if (isPathLockStatus.value) {
      key = pathLockedEvent.value?.pid?.toString();
    }
    if (!key) {
      return;
    }
    const process = manager.getProcess(key);
    const globalCanvasComponent = globalCanvas?.value;
    if (!globalCanvasComponent) {
      if (isMaxSchedule.value) {
        childContextMap.threadEvent?.drawMaxScheduleLine?.(host.getStartEventId?.(), host.getEndEventId?.(), process, key);
      } else {
        childContextMap.threadEvent?.drawDependencyLines?.(process, key, mode);
      }
      return;
    }
    if (isMaxSchedule.value) {
      globalCanvasComponent.drawMaxScheduleLine?.(host.getStartEventId?.(), host.getEndEventId?.());
    } else if (isMixMode.value) {
      globalCanvasComponent.drawMacroDependencyLines?.();
    } else {
      globalCanvasComponent.drawGlobalConnectionLines?.();
    }
  };

  const updateEventPosition = (event: any): void => {
    if (!event.renderInfo || !freezeVisibleRange.value) {
      return;
    }
    const range = viewState.maxTime - viewState.minTime;
    const newX = (((event.renderStartTime || event.startTime) - viewState.minTime) / range) * viewState.canvasCssWidth;
    const duration = event.renderDuration || event.duration || (event.endTime - event.startTime);
    const newWidth = (duration / range) * viewState.canvasCssWidth;
    event.renderInfo.x = newX;
    event.renderInfo.width = newWidth;
    if (event.drawData) {
      event.drawData.rectX = newX;
      event.drawData.eventWidth = newWidth;
      event.drawData.width = newWidth;
    }
  };

  const drawDependencyHighlight = (): void => {
    drawDependencyHighlightEvent(dependencyHighlightEvent.value, processExpanded, getGlobalConnectionCanvas()?.value, {
      updateEventPosition,
      highlightEvent: (...args: any[]) => childContextMap.threadEvent?.highlightEvent?.(...args),
    });
  };

  const handleNormalEventClick = (event: any, processKey: string): void => {
    childContextMap.threadEvent?.changeNodeColor?.(processKey, true);
    childContextMap.threadEvent?.clearDependencyLines?.(processKey);
    const token = nextSelectEventToken();
    setTimeout(() => {
      if (!isSelectEventTokenCurrent(token)) {
        return;
      }
      calculateHighlightedPaths(event, highlightedPaths, getUserConfig()?.value?.connectionLevel ?? -1, manager);
      childContextMap.threadEvent?.changeNodeColor?.(processKey, true);
      renderDependencyLines(processKey);
    }, 0);
  };

  const clearSelection = (processKey: string): void => {
    lastSelected.value = null;
    dependencyHighlightEvent.value = null;
    if (isMaxSchedule.value) {
      isMaxSchedule.value = false;
      highlightedPaths.clear();
    }
    childContextMap.threadEvent?.changeNodeColor?.(processKey);
    clearDependencyLines(processKey);
    const pinned = getPinnedThreadsComponent();
    pinned?.value?.changePinnedColor?.(false);
  };

  const updateOtherProcesses = (processKey: string): void => {
    const globalCanvas = getGlobalConnectionCanvas();
    manager.getAllProcesses().forEach((process: any, key: string) => {
      if (!process.isRendered || !shouldRenderProcess(key) || !ctxs[key]) {
        return;
      }
      if (key !== processKey) {
        childContextMap.threadEvent?.changeNodeColor?.(key, Boolean(selectedEvent.value));
        if (!globalCanvas && !isPathLockStatus.value) {
          clearDependencyLines(key);
        }
      }
      const eventCtx = ctxs[key].eventCtx;
      childContextMap.threadEvent?.drawThreadSeparators?.(eventCtx, manager.getProcess(key), key);
    });
  };

  const selectEvent = (
    event: any,
    processKey: string,
    showkernelDetail = true,
    forceExec = false,
    pathLocked = false,
    skipDependency = false,
  ): void => {
    host.updatePanelState?.(event, processKey, showkernelDetail);
    const noChange = (event && event.id === lastSelected.value) || (!event && !lastSelected.value);
    if (!forceExec && noChange) {
      if (isMaxSchedule.value) {
        host.resetMaxScheduleState?.();
      }
      return;
    }
    nextSelectEventToken();
    mixRelatedPaths.clear();
    if (!isPathLockStatus.value) {
      highlightedPaths.clear();
    }
    getGlobalConnectionCanvas()?.value?.clearCanvas?.();
    selectedEvent.value = event;
    canvasclickedEvent.value = event;

    if (skipDependency) {
      if (event) {
        lastSelected.value = event.id;
      } else {
        host.clearResizeFullRenderTimer?.();
      }
      dependencyHighlightEvent.value = null;
      getGlobalConnectionCanvas()?.value?.clearCanvas?.();
      manager.getAllProcesses().forEach((_process: any, key: string) => {
        if (shouldRenderProcess(key)) {
          childContextMap.threadEvent?.clearDependencyLines?.(key);
        }
      });
      return;
    }

    if (event) {
      host.onSelectEventStart?.();
      lastSelected.value = event.id;
      const process = manager.getProcess(processKey);
      const isAicpuEvent = process?.type === 'aicpu' || event.originalThreadName;
      if (isAicpuEvent) {
        if (!isPathLockStatus.value) {
          highlightedPaths.clear();
        }
        host.highlightAicpu?.(process, processKey, false);
      } else if (isMixMode.value && manager.hasMixConfig()) {
        if (event?.parentEventId) {
          host.handleMixSubEventClick?.(event, processKey, pathLocked);
          if (event?.isWait) {
            return;
          }
        } else {
          host.handleMixNormalEventClick?.(event, processKey);
        }
      } else {
        handleNormalEventClick(event, processKey);
      }

      const pinned = getPinnedThreadsComponent();
      pinned?.value?.changePinnedColor?.(true);
      pinned?.value?.highlightPinnedEvent?.(event);
    } else {
      host.clearResizeFullRenderTimer?.();
      clearSelection(processKey);
    }

    updateOtherProcesses(processKey);
    if (isPathLockStatus.value && event) {
      renderDependencyLines();
      childContextMap.threadEvent?.updatePathLockedHighlightOnTransform?.();
    }
  };

  /* ---------------- render / transform ---------------- */
  const resetState = (): void => {
    viewState.scale = 1;
    viewState.pixelScale = 1 * getDevicePixelRatio();
    viewState.offsetX = 0;
    viewState.pixelOffsetX = 0;
    viewState.scaleChange = 1;
    sliderValue.value = 0;
  };

  const renderEvent = (): void => {
    manager.getAllProcesses().forEach((process: any, processKey: string) => {
      childContextMap.threadEvent?.renderProcessEvents?.(process, processKey);
      const ctx = ctxs[processKey]?.eventCtx;
      if (shouldRenderProcess(processKey) && ctx) {
        childContextMap.threadEvent?.renderProcessText?.(process, ctx, processKey);
      }
    });
  };

  const render = (): void => {
    resetState();
    renderTwoTimeline();
    renderEvent();
    if (!(isThreeColumn() && isLockStatus.value)) {
      renderDependencyLines();
    }
    if (detailsPanelExpanded.value) {
      host.onRenderDetails?.();
    }
    getTimelineComponent()?.flagRender?.();
    if (isThreeColumn()) {
      childContextMap.threadEvent?.drawLockedOutline?.();
    }
  };

  const transformCanvasOnly = (): void => {
    renderTwoTimeline();
    Object.values(ctxs).forEach((ctxInfo: any) => {
      if (!ctxInfo) {
        return;
      }
      Object.values(ctxInfo).forEach((ctx: any) => {
        if (ctx && typeof ctx.save === 'function') {
          ctx.save();
          ctx.setTransform(viewState.pixelScale, 0, 0, getDevicePixelRatio(), viewState.pixelOffsetX, 0);
        }
      });
    });
  };

  const transformCore = (needClean = false): void => {
    transformCanvasOnly();
    const isFrozen = freezeVisibleRange.value;
    if (isFrozen) {
      if (frozenStartTime === 0 || frozenEndTime === 0) {
        frozenStartTime = timelineState.startTime;
        frozenEndTime = timelineState.endTime;
      }
      timelineState.startTime = frozenStartTime;
      timelineState.endTime = frozenEndTime;
    } else {
      frozenStartTime = timelineState.startTime;
      frozenEndTime = timelineState.endTime;
    }
    getGlobalMeasureCanvas()?.value?.clearMeasure?.();
    manager.getAllProcesses().forEach((process: any, processKey: string) => {
      if (shouldRenderProcess(processKey)) {
        childContextMap.threadEvent?.transformEvents?.(process, processKey);
        const ctx = ctxs[processKey]?.eventCtx;
        if (ctx) {
          childContextMap.threadEvent?.renderProcessText?.(process, ctx, processKey);
        }
      }
    });
    getPinnedThreadsComponent()?.value?.Pinnedtransform?.();
    void needClean;
  };

  const transform = (needClean = false): void => {
    transformCore(needClean);
    if (needClean) {
      return;
    }
    if (host.transformPostProcessing === 'host') {
      // host 后处理负责延迟重绘依赖线、AICPU 高亮、三栏锁定、选中框与时间轴 flag。
      host.onAfterTransform?.(needClean);
      return;
    }
    // 缩放/平移后全局画布不随事件画布 transform，需按新视野重绘依赖线与高亮。
    if (!(isThreeColumn() && isLockStatus.value && !isPathLockStatus.value)) {
      renderDependencyLines();
      drawDependencyHighlight();
    }
    host.onAfterTransform?.(needClean);
    getTimelineComponent()?.flagRender?.();
  };

  return {
    findEventAtPosition,
    selectEvent,
    renderDependencyLines,
    renderEvent,
    render,
    resetState,
    transform,
    transformCore,
    transformCanvasOnly,
    renderTwoTimeline,
    renderFixedTimeline,
    renderTimeline,
    calculateGridInterval,
    timeToX,
    xToTime,
    xToFixedTime,
    fixedTimeToX,
    durationToWidth,
    xToTimeValue,
    handleNormalEventClick,
    drawFixedTimelineSlider,
    drawMeasureTimeRange,
    updateEventPosition,
    drawDependencyHighlight,
  };
}
