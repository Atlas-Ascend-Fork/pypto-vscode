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
  <div class="process-section" :class="{ 'pro-function-lanes': isProFunctionLanes && hasFunctionThreads, 'pro-pipeline-chart': isProFunctionLanes }">
    <!-- 进程头部 -->
    <span :data-processKey="processKey" :data-process="processKey"></span>
    <swim-graph-process-header 
      v-if="labelRender"
      :process-key="processKey" 
      :process="process"
    />

    <!-- 线程和事件区域 -->
    <div
      class="threads-container"
      v-if="hasThreads"
      v-show="showThreads"
      :style="threadsStyle"
    >
      <!-- 线程标签区域 -->
      <swim-graph-thread-labels 
        v-if="labelRender"
        :process-key="processKey" 
        :process="process"
      />

      <!-- 线程事件区域 -->
      <swim-graph-thread-events 
        :process-key="processKey" 
        :process="process"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, inject, provide, ref, reactive, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import SwimGraphProcessHeader from './swimGraphProcessHeader.vue';
import SwimGraphThreadLabels from './swimGraphThreadLabels.vue';
import SwimGraphThreadEvents from './swimGraphThreadEvents.vue';
import { getThreadHeight as getThreadHeightBase } from '../swimGraphUtils';
import { useSwimThreadCache } from '../swimGraphInstance';

const props = defineProps({
  process: {
    type: Object,
    required: true
  },
  processKey: {
    type: String,
    required: true
  },
  labelRender: {
    type: Boolean,
    default: true
  }
});

const { t: $t } = useI18n();

const {
  processExpanded,
  isDeviceView,
  layout,
  lane2line,
  proFunctionLanesAlwaysVisible,
} = inject('swimGraphState');
const threadCache = useSwimThreadCache();
const getThreadHeight = (...args) => getThreadHeightBase(...args, threadCache);

const isExpanded = computed(() => {
  return processExpanded.get(props.processKey);
});

const isProFunctionLanes = computed(() => !!proFunctionLanesAlwaysVisible?.value);

const hasThreads = computed(() => {
  return props.process && props.process.threads && props.process.threads.size > 0;
});

const hasFunctionThreads = computed(() => {
  if (!props.process?.threads) {
    return false;
  }
  for (const thread of props.process.threads.values()) {
    if (thread.kind === 'function') {
      return true;
    }
  }
  return false;
});

const showThreads = computed(() => {
  if (!hasThreads.value) {
    return false;
  }
  if (proFunctionLanesAlwaysVisible?.value) {
    return isExpanded.value || hasFunctionThreads.value;
  }
  return isExpanded.value;
});

const functionLaneHeight = computed(() => {
  if (!proFunctionLanesAlwaysVisible?.value || !props.process?.threads) {
    return 0;
  }
  let height = 0;
  for (const thread of props.process.threads.values()) {
    if (thread.kind === 'function') {
      height += getThreadHeight(props.processKey, thread.tid, lane2line, layout, thread.isCounter);
    }
  }
  return height;
});

const threadsStyle = computed(() => {
  if (!proFunctionLanesAlwaysVisible?.value) {
    return {};
  }
  return {
    '--pro-function-lane-height': `${functionLaneHeight.value}px`,
  };
});

const cycleDisplay = ref('none');
const selectedOption = ref(isDeviceView.value ? 'execUtilization' : 'clockCycle');
const selectOptions = computed(() => {
  if (isDeviceView.value) {
    return [
      { name: $t('execUtilization'), value: 'execUtilization', disabled: false },
    ];
  }
  return[
    { name: $t('clockCycle'), value: 'clockCycle', disabled: false },
    { name: $t('cacheHit'), value: 'cacheHit', disabled: false },
    { name: $t('task'), value: 'task', disabled: false },
    { name: $t('utilization'), value: 'utilization', disabled: false },
  ];
});
const options = reactive(selectOptions.value);

onMounted(() => {
  if (isDeviceView.value) {
    selectedOption.value = 'execUtilization';
  }
});

provide('swimCycleDisplay', { 
  cycleDisplay, 
  selectedOption, 
  options 
});

</script>

<style scoped>
@import url("../css/swimGraph/Processes/processes.css");

.pro-function-lanes :deep(.process-header-label),
.pro-function-lanes :deep(.process-header-line) {
  border-bottom-color: transparent;
}

.pro-pipeline-chart :deep(.thread-events) {
  flex: 1;
  min-width: 0;
  contain: paint;
  background-color: var(--devui-global-bg);
}

.pro-pipeline-chart :deep(.thread-events)::before,
.pro-pipeline-chart :deep(.thread-events)::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  z-index: -1;
  pointer-events: none;
}

.pro-pipeline-chart :deep(.thread-events)::before {
  top: 0;
  height: var(--pro-function-lane-height, 0px);
  background-color: var(--devui-input-hover-bg);
}

.pro-pipeline-chart :deep(.thread-events)::after {
  top: var(--pro-function-lane-height, 0px);
  bottom: 0;
  background-color: var(--devui-swim-global-bg);
}

.pro-pipeline-chart :deep(.wrap-container-canvas),
.pro-pipeline-chart :deep(.mix-dependency-canvas),
.pro-pipeline-chart :deep(.mix-hover-events-canvas),
.pro-pipeline-chart :deep(.hover-wrap-container-canvas),
.pro-pipeline-chart :deep(.three-column-events-canvas),
.pro-pipeline-chart :deep(.background-events-canvas),
.pro-pipeline-chart :deep(.ui-events-canvas),
.pro-pipeline-chart :deep(.dependency-events-canvas),
.pro-pipeline-chart :deep(.hover-events-canvas),
.pro-pipeline-chart :deep(.line-events-canvas),
.pro-pipeline-chart :deep(.selection-events-canvas) {
  display: none;
}

.pro-pipeline-chart :deep(.pro-hover-thread-row) {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 0;
  pointer-events: none;
  background-color: var(--devui-input-hover-bg);
}

.pro-function-lanes :deep(.background-events-canvas) {
  background-color: var(--devui-global-bg);
  background-image: linear-gradient(
    to bottom,
    var(--devui-input-hover-bg) 0,
    var(--devui-input-hover-bg) var(--pro-function-lane-height, 0px),
    var(--devui-swim-global-bg) var(--pro-function-lane-height, 0px),
    var(--devui-swim-global-bg) 100%
  );
}
</style>
