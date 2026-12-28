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
  <div class="pro-pipeline-title-bar">
    <button
      class="pro-pipeline-toggle"
      type="button"
      :title="expanded ? $t('proSwimGraph.collapsePipeline') : $t('proSwimGraph.expandPipeline')"
      :aria-expanded="expanded"
      @click="toggle"
    >
      <span class="pro-pipeline-arrow">{{ expanded ? '▾' : '▸' }}</span>
      <span class="pro-pipeline-title">{{ $t('proSwimGraph.pipelineName') }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue';
import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';

const store = inject(proSwimlaneStoreKey);
const expanded = computed(() => store?.viewState.pipelineExpanded ?? true);

const toggle = () => {
  store?.setPipelineExpanded(!expanded.value);
};
</script>

<style scoped>
.pro-pipeline-title-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0;
  border-top: 1px solid var(--devui-split-line);
  border-bottom: 1px solid var(--devui-split-line);
  flex: 0 0 auto;
  background: var(--devui-base-bg, #fff);
}

.pro-pipeline-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--devui-text);
  cursor: pointer;
  font-size: 12px;
  text-align: left;
}

.pro-pipeline-toggle:hover {
  background: var(--devui-input-hover-bg, rgba(255, 255, 255, 0.08));
}

.pro-pipeline-title {
  font-size: 13px;
  font-weight: 600;
}
</style>
