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
  <swim-graph-header />
</template>

<script setup lang="ts">
import { computed, inject, nextTick, provide, ref, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';

import SwimGraphHeader from '../../swimGraph/swimGraphHeader/swimGraphHeader.vue';
import type { ProSwimlaneNode } from 'ext:/converter/proSwimlaneModel';

import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';
import { proChartRegistryKey, type ProChartController } from '../service/pro-chart-controller';
import { calculateProSliderMaxCount } from '../service/pro-zoom-limit';
import type { ProChartMode } from '../service/pro-chart-adapter';

const props = defineProps<{
  controller: ProChartController;
}>();
const emit = defineEmits<{ (event: 'toggle-trace'): void }>();

const { t: $t } = useI18n();
const store = inject(proSwimlaneStoreKey)!;
const registry = inject(proChartRegistryKey)!;
const root = inject<{ isDarkTheme?: Ref<boolean> } | null>('root', null);

const core = props.controller.coreState;
const isDarkTheme = computed(() => root?.isDarkTheme?.value ?? (window as any).isAscDark !== false);
const fileName = computed(() => store.meta.value?.title ?? '');
const sliderMaxCount = computed(() => calculateProSliderMaxCount(core.sliderMax.value / 10));

const isMeasureModel = ref(false);
const isAicpu = ref(false);
const isE2ESwim = ref(false);
const isSwimGraphActive = ref(false);
const hasSplitThreads = ref(false);
const isSwimFullscreen = ref(false);
const isCfgEditing = ref(false);
const isShortcutKeyShow = ref(false);
const mulDetailsExpanded = ref(false);
const performanceVisible = ref(false);
const performanceWidth = ref(0);
const isWideScreen = ref(window.innerWidth >= 1920);
const pinnedthreadsComponent = ref<any>(null);

interface ProSearchResult {
  key: string;
  mode: ProChartMode;
  layer: 'function' | 'pipeline' | 'instruction';
  name: string;
  ts: number;
  node: ProSwimlaneNode;
}

const searchQuery = ref('');
const searchResult = ref<ProSearchResult[]>([]);
const currentResultIndex = ref(0);
const searchResultCount = ref(0);
const isSearchActive = ref(false);
const isCaseSensitive = ref(false);
let currentResults: ProSearchResult[] = [];
let pendingInstructionResult: ProSearchResult | null = null;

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

function collectSearchResults(query: string): ProSearchResult[] {
  const model = store.model.value;
  if (!model || !query) {
    return [];
  }
  const needle = isCaseSensitive.value ? query : query.toLowerCase();
  const layerOrder: Record<ProSearchResult['layer'], number> = { function: 0, pipeline: 1, instruction: 2 };
  const results: ProSearchResult[] = [];
  for (const subcore of model.subcores) {
    for (const track of subcore.tracks) {
      for (const node of track.events) {
        if (node.layer === 'gap') {
          continue;
        }
        const mode: ProChartMode = node.layer === 'instruction' ? 'instruction' : 'pipeline';
        const name = node.name ?? '';
        const candidate = isCaseSensitive.value ? name : name.toLowerCase();
        if (!candidate.includes(needle)) {
          continue;
        }
        const nodeKey = getNodeKey(node);
        if (!nodeKey) {
          continue;
        }
        results.push({
          key: `${mode}:${nodeKey}`,
          mode,
          layer: node.layer,
          name,
          ts: node.ts,
          node,
        });
      }
    }
  }
  results.sort(
    (a, b) =>
      a.ts - b.ts ||
      layerOrder[a.layer] - layerOrder[b.layer] ||
      a.name.localeCompare(b.name),
  );
  return results;
}

function clearSearchHighlights(): void {
  registry.get('pipeline')?.clearSearchHighlight();
  registry.get('instruction')?.clearSearchHighlight();
}

function resolvePendingInstructionFocus(): void {
  if (!pendingInstructionResult || pendingInstructionResult.mode !== 'instruction') {
    return;
  }
  const controller = registry.get('instruction');
  if (!controller) {
    return;
  }
  const result = pendingInstructionResult;
  pendingInstructionResult = null;
  clearSearchHighlights();
  controller.locateNode(result.node);
}

// 搜索覆盖模型三层节点；命中收起的指令图时先展开图，再在 controller 注册后展开目标子核。
// 流水图标题收起时由 pipeline controller 在定位前展开流水图 process 区域。
function focusSearchResult(result: ProSearchResult | undefined): boolean {
  if (!result) {
    return false;
  }
  pendingInstructionResult = null;
  clearSearchHighlights();
  if (result.mode === 'instruction') {
    const wasCollapsed = !store.viewState.instructionExpanded;
    if (wasCollapsed) {
      store.setInstructionExpanded(true);
    }
    const controller = registry.get('instruction');
    if (!controller || wasCollapsed) {
      pendingInstructionResult = result;
      if (controller) {
        nextTick(() => resolvePendingInstructionFocus());
      }
      return false;
    }
    return controller.locateNode(result.node);
  }
  const controller = registry.get('pipeline');
  return controller ? controller.locateNode(result.node) : false;
}

function navigateSearch(direction: 'prev' | 'next'): void {
  if (!currentResults.length) {
    return;
  }
  let index = currentResultIndex.value || 1;
  if (direction === 'prev') {
    index = index > 1 ? index - 1 : currentResults.length;
  } else {
    index = index < currentResults.length ? index + 1 : 1;
  }
  currentResultIndex.value = index;
  focusSearchResult(currentResults[index - 1]);
}

function resetSearch(): void {
  pendingInstructionResult = null;
  searchQuery.value = '';
  currentResults = [];
  searchResult.value = [];
  searchResultCount.value = 0;
  currentResultIndex.value = 0;
  isSearchActive.value = false;
  clearSearchHighlights();
}

function runSearch(query: string, caseSensitive: boolean): void {
  const searchKey = (query ?? '').trim();
  pendingInstructionResult = null;
  isCaseSensitive.value = caseSensitive;
  if (!searchKey) {
    resetSearch();
    return;
  }
  searchQuery.value = searchKey;
  currentResults = collectSearchResults(searchKey);
  searchResult.value = currentResults;
  searchResultCount.value = currentResults.length;
  isSearchActive.value = true;
  if (!currentResults.length) {
    currentResultIndex.value = 0;
    clearSearchHighlights();
    return;
  }
  currentResultIndex.value = 1;
  focusSearchResult(currentResults[0]);
}

const searchAdapter = {
  search: runSearch,
  navigate: navigateSearch,
  reset: resetSearch,
};

watch(registry.instruction, () => {
  resolvePendingInstructionFocus();
});

provide('swimGraphSearch', { searchQuery, searchResult, currentResultIndex, isSearchActive, isCaseSensitive });
provide('swimGraphSearchResultCount', searchResultCount);

const headerState = {
  ...core,
  swimlaneContainer: props.controller.swimlaneContainer,
  timelineContainer: props.controller.timelineContainer,
  timelineComponent: props.controller.timelineComponent,
  sliderMaxCount,
  isMeasureModel,
  isDarkTheme,
  mulDetailsExpanded,
  isThreeColumn: false,
  fileName,
  isAicpu,
  isE2ESwim,
  isSwimGraphActive,
  isSwimFullscreen,
  isPathLockStatus: core.isPathLockStatus,
  layout: core.layout,
  lane2line: core.lane2line,
  performanceVisible,
  performanceWidth,
  isWideScreen,
  pinnedthreadsComponent,
  isMixMode: core.isMixMode,
  hasSplitThreads,
  isCfgEditing,
  isShortcutKeyShow,
};
provide('swimGraphState', headerState);

const noop = () => undefined;
const headerMethods = {
  transform: props.controller.transform,
  exportRender: noop,
  toggleDetailsCores: noop,
  getTimelineCanvas: props.controller.getTimelineCanvas,
  resizeMeasure: noop,
  selectEvent: noop,
  getDisplayName: props.controller.getDisplayName,
  onToggleSwimFullscreenFunction: noop,
  resetMaxScheduleState: noop,
  toggleProcess: props.controller.toggleProcess,
};
provide('swimGraphMethods', headerMethods);
provide('swimGraphPmuTotal', { pmuTotal: ref({}) });
provide('swimGraphPinnedState', { pinnedThreadsList: ref([]) });

provide('swimGraphHeaderHost', {
  search: searchAdapter,
  simpleSearch: true,
  searchCategories: [],
  disableUnsupportedActions: true,
  unsupportedActionTip: $t('proSwimGraph.unsupportedAction'),
  openTrace: () => emit('toggle-trace'),
});
</script>
