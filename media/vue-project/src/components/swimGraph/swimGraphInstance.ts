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
import { inject, type InjectionKey } from 'vue';

import { swimDataManager } from './swimData';
import type SwimDataManager from './swimData';
import { threadCache as singletonThreadCache } from './swimGraphUtils';
import { keyboardState as singletonKeyboardState } from './state/swimGraphKeyboardState';

export type SwimThreadCache = Map<string, { height: number; startY: number }>;

export const swimDataManagerKey: InjectionKey<SwimDataManager> = Symbol('swimDataManager');
export const swimThreadCacheKey: InjectionKey<SwimThreadCache> = Symbol('swimThreadCache');
export const swimKeyboardStateKey: InjectionKey<typeof singletonKeyboardState> = Symbol('swimKeyboardState');

/** 多图实例通过 provide 注入自己的数据管理器；未提供注入时使用模块单例。 */
export function useSwimDataManager(): SwimDataManager {
  return inject(swimDataManagerKey, null) ?? swimDataManager;
}

/** 行高/起始 Y 缓存按图隔离；未提供注入时使用模块级缓存。 */
export function useSwimThreadCache(): SwimThreadCache {
  return inject(swimThreadCacheKey, null) ?? singletonThreadCache;
}

/** 键盘缩放/平移状态按图隔离；未提供注入时使用模块级状态。 */
export function useSwimKeyboardState(): typeof singletonKeyboardState {
  return inject(swimKeyboardStateKey, null) ?? singletonKeyboardState;
}
