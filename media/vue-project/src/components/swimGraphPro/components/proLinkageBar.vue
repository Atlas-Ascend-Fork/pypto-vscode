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
  <div class="pro-linkage-bar">
    <!-- 指令图收起/展开（联动控制条即指令图标题行） -->
    <button
      class="pro-arrow pro-title-toggle"
      type="button"
      :title="expanded ? $t('proSwimGraph.collapseInstruction') : $t('proSwimGraph.expandInstruction')"
      :aria-expanded="expanded"
      @click="toggle"
    >
      <span class="pro-arrow-glyph">{{ expanded ? '▾' : '▸' }}</span>
      <span class="pro-title">{{ $t('proSwimGraph.instructionName') }}</span>
    </button>
    <!-- TODO(T11)：时间轴联动下拉框。本版本只有 1:1 锁定；独立探索模式（指令图独立滑杆、联动条、
         跨图梯形、"返回选中时段"按钮）本版本不做，下拉框先以禁用态占位 -->
    <select class="pro-sync-select" :value="viewState.syncMode" disabled>
      <option value="1:1">{{ $t('proSwimGraph.syncLocked') }}</option>
      <!-- TODO(T11)：independent 独立探索模式选项（本版本不启用） -->
    </select>
    <!-- TODO(T11)：指令图滑杆（仅独立探索模式显示） -->
  </div>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue';
import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';

const store = inject(proSwimlaneStoreKey);
const expanded = computed(() => store?.viewState.instructionExpanded ?? true);
const viewState = computed(() => store?.viewState ?? { syncMode: '1:1' });

const toggle = () => {
  store?.setInstructionExpanded(!expanded.value);
};
</script>

<style scoped>
.pro-linkage-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px 0 0;
  border-top: 1px solid var(--devui-split-line);
  border-bottom: 1px solid var(--devui-split-line);
  background: var(--devui-base-bg, #fff);
}

.pro-arrow {
  border: none;
  background: transparent;
  color: var(--devui-text);
  cursor: pointer;
  font-size: 12px;
}

.pro-title-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
  height: 32px;
  padding: 0 0 0 12px;
  border-radius: 4px;
  text-align: left;
}

.pro-title-toggle:hover {
  background: var(--devui-input-hover-bg, rgba(255, 255, 255, 0.08));
}

.pro-title {
  font-size: 13px;
  font-weight: 600;
}

.pro-sync-select {
  margin-left: auto;
  height: 24px;
  border: 1px solid var(--devui-split-line);
  border-radius: 4px;
  background: var(--devui-input-bg, transparent);
  color: var(--devui-text);
}
</style>