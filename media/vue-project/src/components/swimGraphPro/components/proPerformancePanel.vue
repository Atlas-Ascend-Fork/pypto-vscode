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
  <div class="pro-performance-panel">
    <div class="pro-performance-header">
      <div class="pro-performance-title">
        <d-icon name="line-chart" size="20px" color="var(--devui-overlay-icon)"></d-icon>
        <span>{{ $t('PerformanceStatus') }}</span>
      </div>
      <button
        type="button"
        class="pro-performance-close"
        :title="$t('proSwimGraph.closePerformance')"
        :aria-label="$t('proSwimGraph.closePerformance')"
        @click="closePanel"
      >
        <d-icon name="close"></d-icon>
      </button>
    </div>
    <d-tabs v-model="activeTab" class="pro-performance-tabs" type="pills">
      <d-tab id="trace" :title="$t('proSwimGraph.traceTab')">
        <pro-trace-panel />
      </d-tab>
    </d-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

import ProTracePanel from './proTracePanel.vue';

const emit = defineEmits<{ (event: 'close'): void }>();

const activeTab = ref('trace');

const closePanel = (): void => {
  emit('close');
};
</script>

<style scoped>
.pro-performance-panel {
  display: flex;
  flex-direction: column;
  flex: 0 0 360px;
  width: 360px;
  min-width: 360px;
  height: 100%;
  min-height: 0;
  padding: 15px 18px 10px;
  box-sizing: border-box;
  border-left: 1px solid var(--devui-split-line);
  background: var(--devui-card-bg);
  overflow: hidden;
}

.pro-performance-header {
  position: relative;
  flex: 0 0 auto;
  min-height: 22px;
}

.pro-performance-title {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 22px;
  padding-right: 24px;
  font-size: 15px;
  line-height: 22px;
  font-weight: 700;
  text-align: left;
}

.pro-performance-title span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pro-performance-close {
  position: absolute;
  top: -2px;
  right: -4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--devui-overlay-icon);
  cursor: pointer;
}

.pro-performance-close:hover {
  color: var(--devui-text);
}

.pro-performance-tabs {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-top: 13px;
}

.pro-performance-tabs :deep(.devui-tabs__nav) {
  flex: 0 0 auto;
}

.pro-performance-tabs :deep(.devui-tabs__nav--pills li a) {
  font-size: 12px;
  line-height: 26px;
  color: var(--devui-aide-text, #71757f);
}

.pro-performance-tabs :deep(.devui-tabs__nav--pills li a:hover) {
  color: var(--devui-text);
}

.pro-performance-tabs :deep(.devui-tabs__nav--pills li.active a) {
  color: var(--devui-text);
  font-weight: 500;
}

.pro-performance-tabs :deep(.devui-tabs__nav--pills li.active:after) {
  height: 3px;
  border-radius: 1px;
  background: var(--devui-text);
}

.pro-performance-tabs :deep(.devui-tab__content) {
  flex: 1;
  min-height: 0;
  display: flex;
  margin: 17px -8px 0;
  padding: 0;
  overflow: hidden;
}

.pro-performance-tabs :deep(.devui-tab__content > [role="tabpanel"]) {
  flex: 1;
  min-width: 0;
  min-height: 0;
  width: 100%;
}
</style>
