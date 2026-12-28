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
  <div class="pro-swim-global" tabindex="0" @keydown.esc="onEscape">
    <Loading v-if="store.loading.value" :loadingText="$t(store.loadingText.value)" :warningText="''" />
    <div v-else-if="store.error.value" class="pro-error">{{ errorText }}</div>
    <template v-else-if="store.model.value">
      <!-- 布局：顶部头部/工具栏 → 流水图（含时间轴） → 联动控制条 → 指令图（含时间轴） → 右侧性能面板 -->
      <div class="pro-swim-body">
        <div class="pro-swim-graphs">
          <pro-pipeline-graph @toggle-trace="traceVisible = !traceVisible" />
          <pro-linkage-bar />
          <template v-if="store.viewState.instructionExpanded">
            <pro-instruction-graph />
          </template>
          <pro-time-band />
        </div>
        <pro-performance-panel v-if="traceVisible" @close="traceVisible = false" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, provide, ref, watch } from 'vue';
import { useViewServer } from '@/core/use-view-server';
import { useI18n } from 'vue-i18n';
import Loading from '@/components/comGraph/loading.vue';
import type { IProViewServer } from 'ext:/view/servers/view-server-interface';

import ProPipelineGraph from './components/proPipelineGraph.vue';
import ProInstructionGraph from './components/proInstructionGraph.vue';
import ProLinkageBar from './components/proLinkageBar.vue';
import ProPerformancePanel from './components/proPerformancePanel.vue';
import ProTimeBand from './components/proTimeBand.vue';
import { proSwimlaneStoreKey, proTraceServerKey, useProSwimlaneStore } from './service/pro-swimlane-store';
import { createProSelectionCoordinator, proSelectionCoordinatorKey } from './service/pro-selection';
import {
  createProChartRegistry,
  createProTimelineCoordinator,
  proChartRegistryKey,
  proTimelineCoordinatorKey,
} from './service/pro-chart-controller';

const { t: $t } = useI18n();
const { server } = useViewServer<IProViewServer>();

const store = useProSwimlaneStore();
provide(proSwimlaneStoreKey, store);
provide(proTraceServerKey, server);

const chartRegistry = createProChartRegistry();
const timelineCoordinator = createProTimelineCoordinator(store, chartRegistry);
const selectionCoordinator = createProSelectionCoordinator(store, chartRegistry);
provide(proChartRegistryKey, chartRegistry);
provide(proTimelineCoordinatorKey, timelineCoordinator);
provide(proSelectionCoordinatorKey, selectionCoordinator);
const traceVisible = ref(false);

// 加载失败用 i18n key 表示；后端推送的原始错误消息（文件缺失等）原样显示
const errorText = computed(() => {
  const value = store.error.value;
  return value.startsWith('proSwimGraph.') ? $t(value) : value;
});

// 后端 ref：文件缺失 / 数据错误 / 解析进度（T07 大文件进度提示）
watch(server.noSwimFile, (value: any) => {
  if (value?.errMsg) {
    store.error.value = value.errMsg;
  }
});
watch(server.dataError, (value: any) => {
  if (value?.msg) {
    store.error.value = value.msg;
  }
});

const onEscape = () => {
  selectionCoordinator.clearSelection();
};

onMounted(async () => {
  await server.getInitialData();
  await store.loadModel(server);
});
</script>

<style scoped>
.pro-swim-global {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: var(--devui-base-bg, #fff);
  color: var(--devui-text, #000);
}

.pro-error {
  padding: 16px;
  color: var(--devui-danger, #f66f6a);
}

.pro-swim-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.pro-swim-graphs {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  /* TODO(T12)：两图高度拖拽调整（流水图展开约 54% / 指令图约 46%），本版本不做 */
}
</style>