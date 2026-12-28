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
  <div class="title">
    <div class="title_up">
      <img class="title_pic" :src="titleIcon" alt="title-picture" />
      <div class="title_up_r">
        <div class="workflow-container">
          <d-tooltip :content="title">
            <div class="simple-file-name">{{ title }}</div>
          </d-tooltip>
        </div>
      </div>
    </div>
    <div class="title_up"></div>
    <div class="title_down">
      <d-tooltip :content="$t('tips1')">
        <img class="title_icon1" :src="iconPath1" alt="iconPath1-picture" />
      </d-tooltip>
      <div class="dashed-line"></div>
      <d-tooltip :content="$t('proSwimGraph.unsupportedAction')">
        <img
          class="title_icon2 title_icon-disabled"
          :src="iconPath2"
          alt="iconPath2-picture"
          aria-disabled="true"
        />
      </d-tooltip>
      <div class="dashed-line"></div>
      <div class="title_down3">
        <img class="title_icon3" :src="iconPath3" alt="iconPath3-picture" />
        <div class="title_name">{{ $t('swimGraph') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { proSwimlaneStoreKey } from '../service/pro-swimlane-store';

const { t: $t } = useI18n();
const store = inject(proSwimlaneStoreKey);
const root = inject<{ isDarkTheme?: Ref<boolean> } | null>('root', null);

const staticPath = (window as any).staticPath;
const title = computed(() => store?.meta.value?.title ?? '');
const titleIcon = `${staticPath}/static-assets/title_40px.svg`;
const iconPath1 = `${staticPath}/static-assets/icon_title_1.svg`;
const iconPath2 = `${staticPath}/static-assets/icon_title_2.svg`;
const iconPath3 = computed(() => {
  const dark = root?.isDarkTheme?.value ?? (window as any).isAscDark !== false;
  return dark
    ? `${staticPath}/static-assets/icon_title_3.svg`
    : `${staticPath}/static-assets/icon_title_3_light.svg`;
});
</script>

<style scoped>
.title {
  height: 121px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  flex: 0 0 auto;
  border-right: 1px solid var(--devui-swim-split-line);
  border-bottom: 1px solid var(--devui-swim-split-line);
}

.title_up {
  display: flex;
  gap: 8px;
}

.title_pic {
  height: 40px;
  width: 40px;
  margin-top: 17px;
  margin-left: 16px;
}

.workflow-container {
  display: flex;
  margin-top: 27px;
  gap: 4px;
}

.title_down {
  display: flex;
  margin-left: 16px;
  margin-top: -20px;
}

.title_down3 {
  display: flex;
  flex-direction: row;
  align-items: center;
  width: auto;
  height: 24px;
  box-sizing: border-box;
  border: 1px solid var(--devui-swim-text-title);
  border-radius: 36px;
  gap: 4px;
  overflow: hidden;
}

.title_icon3 {
  margin-left: 8px;
}

.title_icon1,
.title_icon2 {
  cursor: pointer;
}

.title_icon-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.dashed-line {
  width: 12px;
  border-top: 1px dashed rgba(153, 153, 153, 1);
  align-self: center;
  margin: 0 2px;
}

.title_name {
  display: inline-block;
  white-space: nowrap;
  padding-right: 9px;
  height: 18px;
  color: var(--devui-swim-text-title);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  letter-spacing: 0px;
  text-align: left;
}

.simple-file-name {
  height: 22px;
  font-size: 14px;
  font-weight: 600;
  color: var(--devui-tooltip-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
  display: inline-block;
  word-break: keep-all;
  overflow-wrap: normal;
  hyphens: none;
}
</style>
