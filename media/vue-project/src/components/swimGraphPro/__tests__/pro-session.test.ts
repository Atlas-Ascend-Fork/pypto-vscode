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
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import {
  createSwimGraphCoreState,
  createSwimGraphSession,
  type SwimGraphSessionHost,
} from '../../swimGraph/swimGraphSession';

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  return canvas;
}

function createTimeline() {
  const fixedtimelineCanvas = createCanvas(500, 20);
  const timelineCanvas = createCanvas(500, 40);
  return {
    fixedtimelineCanvas,
    fixedtimelineCtx: fixedtimelineCanvas.getContext('2d'),
    timelineCanvas,
    timelineCtx: timelineCanvas.getContext('2d'),
    flagRender: vi.fn(),
  };
}

function createEvent(id: string, x: number, width: number, dependencies?: { predecessors: string[]; successors: string[] }) {
  return {
    id,
    name: id,
    pid: 'p0',
    tid: 't0',
    threadName: 'thread-0',
    startTime: x,
    endTime: x + width,
    duration: width,
    renderStartTime: x,
    renderEndTime: x + width,
    renderDuration: width,
    dependencies: dependencies ?? { predecessors: [], successors: []},
    args: {},
    renderInfo: { x, y: 5, width, height: 16, processKey: 'p0', pinnedEventY: 5 },
    drawData: { show: true, width, eventWidth: width, rectX: x, rectY: 5, height: 16 },
  };
}

function createFixture() {
  const events = [
    createEvent('e0', 0, 20),
    createEvent('e1', 40, 30, { predecessors: ['e0'], successors: ['e2']}),
    createEvent('e2', 100, 40),
  ];
  const eventMap = new Map(events.map((event) => [event.id, event]));
  const thread = { tid: 't0', threadName: 'thread-0', eventIds: events.map((event) => event.id), isCounter: false };
  const process = { pid: 'p0', processName: 'core-0', type: 'kernel', threads: new Map([['t0', thread]]), isRendered: true };
  const processes = new Map([['p0', process]]);
  const manager = {
    getAllProcesses: () => processes,
    getProcess: (key: string) => processes.get(key),
    getEventById: (id: string) => eventMap.get(id),
    isMixParentEvent: () => false,
    hasMixConfig: () => false,
    getSubEvents: () => [],
    getWaitTasks: () => [],
    getSwimLaneOrder: () => [],
  };
  return { events, eventMap, manager, processes };
}

function createSessionFixture(hostOverrides: Partial<SwimGraphSessionHost> = {}) {
  const fixture = createFixture();
  const state = createSwimGraphCoreState({ marginRight: 0, isMixMode: false });
  state.viewState.canvasCssWidth = 500;
  state.viewState.minTime = 0;
  state.viewState.maxTime = 100;
  state.viewState.timeRange = 100;
  state.processExpanded.set('p0', true);
  state.lane2line.set('p0@t0', 1);

  const timeline = createTimeline();
  const timelineRef = ref(timeline);
  const globalCanvas = {
    clearCanvas: vi.fn(),
    drawGlobalConnectionLines: vi.fn(),
    drawMacroDependencyLines: vi.fn(),
    drawMaxScheduleLine: vi.fn(),
    getEventCoordinates: vi.fn(() => ({ x: 20, y: 20 })),
    highlightEventNode: vi.fn(),
  };
  const globalCanvasRef = ref(globalCanvas);
  const threadEvent = {
    changeNodeColor: vi.fn(),
    clearDependencyLines: vi.fn(),
    drawThreadSeparators: vi.fn(),
    renderProcessEvents: vi.fn(),
    renderProcessText: vi.fn(),
    transformEvents: vi.fn(),
    highlightEvent: vi.fn(),
  };
  const updatePanelState = vi.fn();
  const host = {
    manager: fixture.manager as any,
    isDarkTheme: ref(true),
    childContextMap: { threadEvent },
    getTimelineComponent: () => timelineRef,
    getGlobalConnectionCanvas: () => globalCanvasRef,
    isThreeColumn: () => false,
    getUserConfig: () => ({ value: { connectionLevel: -1 }}),
    updatePanelState,
    ...hostOverrides,
  } as unknown as SwimGraphSessionHost;

  const session = createSwimGraphSession(state, host);
  return { ...fixture, state, timeline, globalCanvas, threadEvent, updatePanelState, session };
}

describe('swimGraphSession pro integration', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves hit testing and gap fallback against the per-chart manager', () => {
    const { session } = createSessionFixture();

    expect(session.findEventAtPosition(45, 12, 'p0')?.event?.id).toBe('e1');
    expect(session.findEventAtPosition(80, 12, 'p0')?.event).toBeNull();
    const gap = session.findEventAtPosition(80, 12, 'p0')?.altClickData;
    expect(gap?.preData?.id).toBe('e1');
    expect(gap?.lastData?.id).toBe('e2');
    expect(gap?.nodeSpacingX).toBe(30);
  });

  it('selects an event, highlights dependency paths and draws on the global canvas', () => {
    vi.useFakeTimers();
    const { session, state, globalCanvas, threadEvent, updatePanelState } = createSessionFixture();
    const event = session.findEventAtPosition(45, 12, 'p0')?.event;

    session.selectEvent(event, 'p0');
    vi.runAllTimers();

    expect(state.selectedEvent.value?.id).toBe('e1');
    expect(state.lastSelected.value).toBe('e1');
    expect(updatePanelState).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }), 'p0', true);
    expect(threadEvent.changeNodeColor).toHaveBeenCalledWith('p0', true);
    expect(threadEvent.clearDependencyLines).toHaveBeenCalledWith('p0');
    expect(Array.from(state.highlightedPaths).sort()).toEqual(['e0', 'e1', 'e2']);
    expect(globalCanvas.clearCanvas).toHaveBeenCalled();
    expect(globalCanvas.drawGlobalConnectionLines).toHaveBeenCalled();
  });

  it('clears selection and dependency canvas when clicking empty space', () => {
    vi.useFakeTimers();
    const { session, state, globalCanvas, threadEvent } = createSessionFixture();
    const event = session.findEventAtPosition(45, 12, 'p0')?.event;
    session.selectEvent(event, 'p0');
    vi.runAllTimers();

    threadEvent.changeNodeColor.mockClear();
    globalCanvas.clearCanvas.mockClear();
    session.selectEvent(null, 'p0');

    expect(state.selectedEvent.value).toBeNull();
    expect(state.lastSelected.value).toBeNull();
    expect(state.highlightedPaths.size).toBe(0);
    expect(threadEvent.changeNodeColor).toHaveBeenCalledWith('p0');
    expect(globalCanvas.clearCanvas).toHaveBeenCalled();
  });

  it('renders both timelines from a ref-hosted timeline component and sets the visible range', () => {
    const { session, state, timeline } = createSessionFixture();

    session.renderTwoTimeline();

    expect(timeline.flagRender).not.toHaveBeenCalled();
    expect(state.timelineState.startTime).toBe(0);
    expect(state.timelineState.endTime).toBe(100);
    expect(state.timeLineX.value).toBe(500);
    expect(timeline.fixedtimelineCtx?.clearRect).toHaveBeenCalled();
    expect(timeline.timelineCtx?.clearRect).toHaveBeenCalled();
  });

  it('redraws dependency lines after transform and keeps per-chart scene state', () => {
    vi.useFakeTimers();
    const { session, state, globalCanvas, timeline, threadEvent } = createSessionFixture();
    const event = session.findEventAtPosition(45, 12, 'p0')?.event;
    session.selectEvent(event, 'p0');
    vi.runAllTimers();
    globalCanvas.drawGlobalConnectionLines.mockClear();

    state.processExpanded.set('p0', false);
    session.transform();

    expect(threadEvent.transformEvents).not.toHaveBeenCalled();
    expect(globalCanvas.drawGlobalConnectionLines).toHaveBeenCalledTimes(1);
    expect(timeline.flagRender).toHaveBeenCalledTimes(1);

    state.processExpanded.set('p0', true);
    session.transform();
    expect(threadEvent.transformEvents).toHaveBeenCalledWith(expect.objectContaining({ pid: 'p0' }), 'p0');
  });
  it('formats axis time values with thousand-space grouping', () => {
    const { session, state } = createSessionFixture();
    state.tsScale.value = 1;
    state.viewState.minTime = 0;

    expect(session.xToTimeValue(1234567.89)).toBe('1 234 567 890');
    expect(session.xToTimeValue(-1)).toBe('000 000 000');
  });

  it('delegates transform post-processing to the host', () => {
    const onAfterTransform = vi.fn();
    const { session, state, globalCanvas, timeline, threadEvent } = createSessionFixture({
      transformPostProcessing: 'host',
      onAfterTransform,
    });
    state.processExpanded.set('p0', true);

    session.transform();

    expect(threadEvent.transformEvents).toHaveBeenCalledWith(expect.objectContaining({ pid: 'p0' }), 'p0');
    expect(onAfterTransform).toHaveBeenCalledWith(false);
    expect(globalCanvas.drawGlobalConnectionLines).not.toHaveBeenCalled();
    expect(timeline.flagRender).not.toHaveBeenCalled();

    onAfterTransform.mockClear();
    session.transform(true);
    expect(onAfterTransform).not.toHaveBeenCalled();
  });

  it('uses shared selection tokens and drops stale normal-click completions', () => {
    vi.useFakeTimers();
    let token = 0;
    const nextSelectEventToken = vi.fn(() => ++token);
    const isSelectEventTokenCurrent = vi.fn((value: number) => value === token);
    const { session, state, globalCanvas } = createSessionFixture({
      nextSelectEventToken,
      isSelectEventTokenCurrent,
    });
    const first = session.findEventAtPosition(55, 12, 'p0')?.event;
    const second = session.findEventAtPosition(120, 12, 'p0')?.event;

    session.selectEvent(first, 'p0');
    session.selectEvent(second, 'p0');
    vi.runAllTimers();

    expect(nextSelectEventToken).toHaveBeenCalled();
    expect(isSelectEventTokenCurrent).toHaveBeenCalled();
    expect(globalCanvas.drawGlobalConnectionLines).toHaveBeenCalledTimes(1);
    expect(state.selectedEvent.value?.id).toBe('e2');
  });

  it('routes mix selections through the host handlers', () => {
    const handleMixNormalEventClick = vi.fn();
    const handleMixSubEventClick = vi.fn();
    const { session, state, manager } = createSessionFixture({
      handleMixNormalEventClick,
      handleMixSubEventClick,
    });
    state.isMixMode.value = true;
    manager.hasMixConfig = () => true;
    const normal = session.findEventAtPosition(55, 12, 'p0')?.event;

    session.selectEvent(normal, 'p0');
    expect(handleMixNormalEventClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }), 'p0');

    session.selectEvent({ ...normal, id: 'e1_sub', parentEventId: 'e1', args: { wrapId: 1 }}, 'p0');
    expect(handleMixSubEventClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1_sub' }), 'p0', false);
  });
});
