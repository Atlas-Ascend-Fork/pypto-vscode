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
import { ref } from 'vue';
import { describe, expect, it } from 'vitest';

import { COLOR_CFG } from '../../swimGraph/swimGraphUtils';
import { EventRender } from '../../swimGraph/swimGraphProcesses/render/eventRender';
import { getEventColor } from '../../swimGraph/swimGraphProcesses/render/utils';

const eventColor = { dark: { base: '#111111', light: '#222222' }, light: { base: '#333333', light: '#444444' }};

function createEvent(id: string): any {
  return { id, color: eventColor };
}

function createDeps(overrides: Record<string, any> = {}): any {
  return {
    colorCfg: COLOR_CFG.dark,
    isDarkTheme: ref(true),
    isLockStatus: ref(false),
    spaceInThreeCol: 0,
    selectedEvent: ref(null),
    highlightedPaths: new Set<string>(),
    mixRelatedPaths: new Set<string>(),
    devicePixelRatio: 1,
    layout: {},
    isKeyPressed: ref(false),
    searchedEvent: ref(null),
    userConfig: ref({ value: { kernelColorRending: 'subGraph' }}),
    colorRending: ref(''),
    tsScale: ref(1),
    isMsProf: ref(false),
    manager: {
      getProcess: () => ({ type: 'kernel' }),
      updateEvent: () => undefined,
    },
    proSelection: {
      active: true,
      selectedIds: new Set<string>(),
      relatedIds: new Set<string>(),
    },
    ...overrides,
  };
}

describe('pro selection border', () => {
  it('draws the stroke only for the clicked primary node', () => {
    const primary = createEvent('proPipeline0@slice:1');
    const related = createEvent('proPipeline0@slice:2');
    const otherView = createEvent('proInstruction0@instruction:1');
    const deps = createDeps({
      selectedEvent: ref(primary),
      proSelection: {
        active: true,
        selectedIds: new Set([primary.id, related.id, otherView.id]),
        relatedIds: new Set<string>(),
      },
    });

    expect(getEventColor(primary, deps, 'proPipeline0').strokeColor).toBe(COLOR_CFG.dark.eventHighLightStroke);
    expect(getEventColor(related, deps, 'proPipeline0').strokeColor).toBe('');
    expect(getEventColor(otherView, deps, 'proInstruction0').strokeColor).toBe('');
  });

  it('keeps the fill highlight without a stroke on a selected node in the target view', () => {
    const primary = createEvent('proPipeline0@slice:1');
    const otherView = createEvent('proInstruction0@instruction:1');
    const related = createEvent('proInstruction0@instruction:2');
    const targetDeps = createDeps({
      selectedEvent: ref(null),
      proSelection: {
        active: true,
        selectedIds: new Set([primary.id, otherView.id]),
        relatedIds: new Set([related.id]),
      },
    });

    const selectedColors = getEventColor(otherView, targetDeps, 'proInstruction0');
    expect(selectedColors.fillColor).toBe(eventColor.dark.light);
    expect(selectedColors.strokeColor).toBe('');

    const relatedColors = getEventColor(related, targetDeps, 'proInstruction0');
    expect(relatedColors.fillColor).toBe(eventColor.dark.base);
    expect(relatedColors.strokeColor).toBe('');
  });

  it('does not let highlight calls stroke non-primary selection nodes in pro mode', () => {
    const primary = createEvent('proPipeline0@slice:1');
    const related = createEvent('proPipeline0@slice:2');
    const deps = createDeps({
      selectedEvent: ref(primary),
      proSelection: {
        active: true,
        selectedIds: new Set([primary.id, related.id]),
        relatedIds: new Set<string>(),
      },
    });

    expect(getEventColor(related, deps, 'proPipeline0', true, true).strokeColor).toBe('');
    expect(getEventColor(primary, deps, 'proPipeline0', true, true).strokeColor).toBe(COLOR_CFG.dark.eventHighLightStroke);
    expect(getEventColor(primary, deps, 'proPipeline0', false, false).strokeColor).toBe('');
  });

  it('keeps the existing single-graph highlight stroke behavior', () => {
    const primary = createEvent('normal@slice:1');
    const deps = createDeps({
      selectedEvent: ref(primary),
      proSelection: { active: false, selectedIds: new Set<string>(), relatedIds: new Set<string>() },
    });

    expect(getEventColor(primary, deps, 'normal', true, true).strokeColor).toBe(COLOR_CFG.dark.eventHighLightStroke);
  });
});

interface RecordedCall {
  name: string;
  transform?: number[];
  lineWidth?: number;
  args?: number[];
}

function createRecordingContext(): { ctx: any; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  let transform: number[] = [1, 0, 0, 1, 0, 0];
  const ctx: any = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save: () => calls.push({ name: 'save' }),
    restore: () => calls.push({ name: 'restore' }),
    setTransform: (...args: number[]) => {
      transform = args;
      calls.push({ name: 'setTransform', transform: args });
    },
    fillRect: (...args: number[]) => calls.push({ name: 'fillRect', args }),
    beginPath: () => calls.push({ name: 'beginPath' }),
    rect: (...args: number[]) => calls.push({ name: 'rect', args }),
    stroke: () => calls.push({ name: 'stroke', transform: [...transform], lineWidth: ctx.lineWidth }),
  };
  return { ctx, calls };
}

function renderPrimaryStroke(scale: number, pixelOffsetX = 0): { calls: RecordedCall[]; ctx: any } {
  const drawData = {
    rectX: 10,
    rectY: 20,
    eventWidth: 2,
    height: 8,
    rectColor: '#123456',
    strokeColor: '#ffffff',
    duration: 1,
    show: true,
  };
  const viewState = {
    pixelScale: scale,
    pixelOffsetX,
    scale,
    minWidth: 1 / scale,
  };
  const renderer = new EventRender({
    viewState,
    colorCfg: COLOR_CFG.dark,
    isDarkTheme: ref(true),
    proSelection: { active: true, selectedIds: new Set([drawData.strokeColor]), relatedIds: new Set<string>() },
  } as any);
  const { ctx, calls } = createRecordingContext();
  renderer.drawEvent([drawData], ctx);
  return { calls, ctx };
}

describe('pro selection border rendering', () => {
  it('draws the primary border with a fixed CSS pixel width at any scale', () => {
    for (const scale of [1, 3.814697265625, 7.450580596923828]) {
      const { calls } = renderPrimaryStroke(scale);
      const stroke = calls.find((call) => call.name === 'stroke');
      expect(stroke).toBeTruthy();
      expect(stroke?.transform).toEqual([1, 0, 0, 1, 0, 0]);
      expect(stroke?.lineWidth).toBe(1);
      const rect = calls.filter((call) => call.name === 'rect').at(-1);
      expect(rect?.args?.[2]).toBe(2 * scale);
      expect(rect?.args?.[3]).toBe(8);
    }
  });

  it('scales the fixed border line width by devicePixelRatio', () => {
    const original = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
    try {
      const { calls } = renderPrimaryStroke(3.814697265625);
      const stroke = calls.find((call) => call.name === 'stroke');
      expect(stroke?.transform).toEqual([1, 0, 0, 1, 0, 0]);
      expect(stroke?.lineWidth).toBe(2);
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: original, configurable: true });
    }
  });


  it('draws the primary border after function segments', () => {
    const drawData = {
      rectX: 10,
      rectY: 20,
      eventWidth: 10,
      height: 8,
      rectColor: '#123456',
      strokeColor: '#ffffff',
      duration: 1,
      show: true,
      stripState: 'base',
      renderStartTime: 0,
      renderEndTime: 1,
      functionSegments: [{ startTime: 0, endTime: 1, color: { dark: { base: '#222222', light: '#333333' }}}],
    };
    const viewState = { pixelScale: 1, pixelOffsetX: 0, scale: 1, minWidth: 1 };
    const renderer = new EventRender({
      viewState,
      colorCfg: COLOR_CFG.dark,
      isDarkTheme: ref(true),
      proSelection: { active: true, selectedIds: new Set(), relatedIds: new Set() },
    } as any);
    const { ctx, calls } = createRecordingContext();
    renderer.drawEvent([drawData], ctx);
    const lastFillIndex = calls.map((call) => call.name).lastIndexOf('fillRect');
    const strokeIndex = calls.map((call) => call.name).lastIndexOf('stroke');
    expect(strokeIndex).toBeGreaterThan(lastFillIndex);
  });

  it('draws the primary border with the same fixed width in high-precision mode', () => {
    const { calls } = renderPrimaryStroke(7.450580596923828, 100001);
    const stroke = calls.find((call) => call.name === 'stroke');
    expect(stroke?.transform).toEqual([1, 0, 0, 1, 0, 0]);
    expect(stroke?.lineWidth).toBe(1);
  });
});
