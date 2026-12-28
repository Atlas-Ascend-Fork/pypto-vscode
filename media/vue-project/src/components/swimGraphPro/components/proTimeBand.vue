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
  <div ref="layerRef" class="pro-time-band-layer">
    <div
      v-if="band"
      class="pro-time-band"
      aria-hidden="true"
      :class="{
        'is-left-clipped': band.leftClipped,
        'is-right-clipped': band.rightClipped,
      }"
      :style="{
        left: `${band.left}px`,
        top: `${band.top}px`,
        width: `${band.width}px`,
        height: `${band.height}px`,
      }"
    />
    <button
      v-for="button in returnButtons"
      :key="button.mode"
      class="pro-selection-return"
      :class="`is-${button.direction}`"
      :style="button.style"
      :data-return-mode="button.mode"
      :data-return-direction="button.direction"
      type="button"
      :title="button.tooltip"
      :aria-label="`${button.label} ${button.tooltip}`"
      @click.stop="returnToSelection(button.mode)"
    >
      {{ button.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';
import { proChartRegistryKey } from '../service/pro-chart-controller';
import type { ProChartMode } from '../service/pro-chart-adapter';

interface TimeBandGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  leftClipped: boolean;
  rightClipped: boolean;
}

interface ReturnButtonState {
  mode: ProChartMode;
  direction: 'left' | 'right';
  label: string;
  tooltip: string;
  style: Record<string, string>;
}

const { t: $t } = useI18n();
const store = inject(proSwimlaneStoreKey)!;
const registry = inject(proChartRegistryKey)!;
const layerRef = ref<HTMLElement | null>(null);
const band = ref<TimeBandGeometry | null>(null);
const returnButtons = ref<ReturnButtonState[]>([]);

let resizeObserver: ResizeObserver | null = null;
let observedElements: Element[] = [];
let measureRaf = 0;

const viewSignature = computed(() => {
  const selection = store.selection.value;
  const controllers = [registry.pipeline.value, registry.instruction.value];
  const chartViews = controllers.map((controller) => {
    if (!controller) {
      return '';
    }
    const viewState = controller.viewState;
    return [
      viewState.minTime,
      viewState.maxTime,
      viewState.timeRange,
      viewState.scale,
      viewState.offsetX,
      viewState.canvasCssWidth,
    ].join(',');
  }).join('|');
  return [
    selection?.ts ?? '',
    selection?.dur ?? '',
    store.viewState.instructionExpanded,
    store.viewState.pipelineExpanded,
    chartViews,
  ].join('|');
});

function getFirstProcessHeaderTop(host: HTMLElement): number | null {
  const container = host.querySelector('.pro-chart-process-container') as HTMLElement | null;
  if (!container) {
    return null;
  }
  const containerRect = container.getBoundingClientRect();
  if (containerRect.height <= 0) {
    return null;
  }
  const firstSection = container.querySelector('.process-section') as HTMLElement | null;
  const firstHeader = firstSection ?? container.querySelector('.process-header') as HTMLElement | null;
  if (!firstHeader) {
    return containerRect.top;
  }
  return Math.max(containerRect.top, firstHeader.getBoundingClientRect().top);
}

function getReturnButtonTop(host: HTMLElement, linkageBar: HTMLElement | null, instructionHost: HTMLElement | null): number {
  const firstProcessTop = getFirstProcessHeaderTop(host);
  if (firstProcessTop !== null) {
    return firstProcessTop + 6;
  }
  const linkageRect = linkageBar?.getBoundingClientRect();
  if (linkageRect && linkageRect.height > 0) {
    return linkageRect.top + 6;
  }
  const instructionRect = instructionHost?.getBoundingClientRect();
  if (instructionRect && instructionRect.height > 0) {
    return instructionRect.top + 6;
  }
  return host.getBoundingClientRect().bottom - 32;
}

function measureReturnButtons(
  layerRect: DOMRect,
  parent: HTMLElement,
  selection: { ts: number; dur: number },
  linkageBar: HTMLElement | null,
  instructionHost: HTMLElement | null,
): void {
  const buttons: ReturnButtonState[] = [];
  const appendButton = (mode: ProChartMode): void => {
    const controller = registry.get(mode);
    const host = parent.querySelector(`.pro-chart-host-${mode}`) as HTMLElement | null;
    if (!controller || !host) {
      return;
    }
    const viewState = controller.viewState;
    const canvasWidth = viewState.canvasCssWidth;
    const timeRange = viewState.timeRange;
    if (!canvasWidth || !timeRange || viewState.scale <= 0) {
      return;
    }
    const visibleStart = viewState.minTime - (viewState.offsetX / (canvasWidth * viewState.scale)) * timeRange;
    const visibleEnd = visibleStart + timeRange / viewState.scale;
    const selectionStart = selection.ts;
    const selectionEnd = selection.ts + selection.dur;
    let direction: 'left' | 'right' | null = null;
    if (selectionEnd < visibleStart) {
      direction = 'left';
    } else if (selectionStart > visibleEnd) {
      direction = 'right';
    }
    if (!direction) {
      return;
    }
    const hostRect = host.getBoundingClientRect();
    const labelWidth = controller.coreState.layout.processLabelWidth;
    const top = getReturnButtonTop(host, linkageBar, instructionHost) - layerRect.top;
    const style: Record<string, string> = { top: `${top}px` };
    if (direction === 'left') {
      style.left = `${hostRect.left - layerRect.left + labelWidth + 12}px`;
    } else {
      style.right = `${layerRect.right - hostRect.right + 12}px`;
    }
    buttons.push({
      mode,
      direction,
      label: $t(direction === 'left' ? 'proSwimGraph.returnToSelectionLeft' : 'proSwimGraph.returnToSelectionRight'),
      tooltip: $t(direction === 'left' ? 'proSwimGraph.returnToSelectionLeftTip' : 'proSwimGraph.returnToSelectionRightTip'),
      style,
    });
  };
  appendButton('pipeline');
  appendButton('instruction');
  returnButtons.value = buttons;
}

function returnToSelection(mode: ProChartMode): void {
  const controller = registry.get(mode);
  const selection = store.selection.value;
  if (!controller || !selection) {
    return;
  }
  controller.ensureTimeRangeVisible(selection.ts, selection.ts + selection.dur);
}

function measure(): void {
  const layer = layerRef.value;
  const parent = layer?.parentElement ?? null;
  const selection = store.selection.value;
  const pipeline = registry.pipeline.value;
  if (!layer || !parent || !selection) {
    band.value = null;
    returnButtons.value = [];
    return;
  }
  const layerRect = layer.getBoundingClientRect();
  const pipelineHost = parent.querySelector('.pro-chart-host-pipeline') as HTMLElement | null;
  const instructionHost = parent.querySelector('.pro-chart-host-instruction') as HTMLElement | null;
  const linkageBar = parent.querySelector('.pro-linkage-bar') as HTMLElement | null;
  measureReturnButtons(layerRect, parent, selection, linkageBar, instructionHost);
  if (!pipeline || !pipelineHost) {
    band.value = null;
    return;
  }
  const pipelineRect = pipelineHost.getBoundingClientRect();
  const bottomHost = instructionHost ?? linkageBar ?? pipelineHost;
  const bottomRect = bottomHost.getBoundingClientRect();
  const bandStartTop = getFirstProcessHeaderTop(pipelineHost)
    ?? linkageBar?.getBoundingClientRect().top
    ?? instructionHost?.getBoundingClientRect().top
    ?? pipelineRect.bottom;
  const top = bandStartTop - layerRect.top;
  const height = bottomRect.bottom - layerRect.top - top;
  if (height <= 0) {
    band.value = null;
    return;
  }

  const viewState = pipeline.viewState;
  const labelWidth = pipeline.coreState.layout.processLabelWidth;
  const canvasWidth = viewState.canvasCssWidth;
  const timeRange = viewState.timeRange;
  if (!canvasWidth || !timeRange || viewState.scale <= 0) {
    band.value = null;
    return;
  }
  const selectionStart = selection.ts;
  const selectionEnd = selection.ts + selection.dur;
  const visibleStart = viewState.minTime - (viewState.offsetX / (canvasWidth * viewState.scale)) * timeRange;
  const visibleEnd = visibleStart + timeRange / viewState.scale;
  if (selectionEnd < visibleStart || selectionStart > visibleEnd) {
    band.value = null;
    return;
  }
  const timeToLocalX = (time: number): number => (
    labelWidth
    + ((time - viewState.minTime) / timeRange) * canvasWidth * viewState.scale
    + viewState.offsetX
  );
  const visibleLeftX = labelWidth;
  const visibleRightX = labelWidth + canvasWidth;
  const rawLeft = timeToLocalX(selectionStart);
  const rawRight = timeToLocalX(selectionEnd);
  const leftLocal = Math.max(visibleLeftX, Math.min(visibleRightX, rawLeft));
  const rightLocal = Math.max(visibleLeftX, Math.min(visibleRightX, rawRight));
  if (rightLocal <= leftLocal) {
    band.value = null;
    return;
  }
  const left = pipelineRect.left - layerRect.left + leftLocal;
  band.value = {
    left,
    top,
    width: rightLocal - leftLocal,
    height,
    leftClipped: selectionStart < visibleStart,
    rightClipped: selectionEnd > visibleEnd,
  };
}

function scheduleMeasure(): void {
  if (measureRaf) {
    return;
  }
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0;
    measure();
  });
}

function refreshObservers(): void {
  const parent = layerRef.value?.parentElement ?? null;
  if (!parent || typeof ResizeObserver === 'undefined') {
    return;
  }
  if (!resizeObserver) {
    resizeObserver = new ResizeObserver(scheduleMeasure);
  }
  observedElements.forEach((element) => resizeObserver?.unobserve(element));
  observedElements = [
    layerRef.value,
    parent.querySelector('.pro-chart-host-pipeline'),
    parent.querySelector('.pro-chart-host-instruction'),
    parent.querySelector('.pro-linkage-bar'),
  ].filter((element): element is Element => !!element);
  observedElements.forEach((element) => resizeObserver?.observe(element));
}

function handleLayerScroll(): void {
  scheduleMeasure();
}

onMounted(() => {
  refreshObservers();
  window.addEventListener('resize', scheduleMeasure);
  layerRef.value?.addEventListener('scroll', handleLayerScroll, { capture: true, passive: true });
  nextTick(scheduleMeasure);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleMeasure);
  layerRef.value?.removeEventListener('scroll', handleLayerScroll, { capture: true });
  resizeObserver?.disconnect();
  resizeObserver = null;
  observedElements = [];
  if (measureRaf) {
    cancelAnimationFrame(measureRaf);
    measureRaf = 0;
  }
});

watch(
  viewSignature,
  () => {
    nextTick(scheduleMeasure);
  },
  { flush: 'post' },
);

watch(
  () => [registry.pipeline.value, registry.instruction.value],
  () => {
    nextTick(() => {
      refreshObservers();
      scheduleMeasure();
    });
  },
  { flush: 'post' },
);
</script>

<style scoped>
.pro-time-band-layer {
  position: absolute;
  inset: 0;
  z-index: 40;
  pointer-events: none;
  overflow: hidden;
}

.pro-time-band {
  position: absolute;
  box-sizing: border-box;
  background: rgba(49, 122, 247, 0.1);
  background: color-mix(in srgb, var(--devui-brand, #317af7) 10%, transparent);
  border-top: 2px solid var(--devui-brand, #317af7);
  border-left: 2px solid var(--devui-brand, #317af7);
  border-right: 2px solid var(--devui-brand, #317af7);
  pointer-events: none;
}

.pro-time-band.is-left-clipped {
  border-left-style: dashed;
  border-left-width: 3px;
}

.pro-time-band.is-right-clipped {
  border-right-style: dashed;
  border-right-width: 3px;
}

.pro-selection-return {
  position: absolute;
  z-index: 2;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--devui-brand, #317af7);
  border-radius: 4px;
  background: var(--devui-bg, #1e1e1e);
  color: var(--devui-brand, #317af7);
  font-size: 12px;
  line-height: 26px;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  box-sizing: border-box;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}

.pro-selection-return:hover {
  background: var(--devui-input-hover-bg, rgba(255, 255, 255, 0.08));
}
</style>
