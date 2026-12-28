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

/**
 * pypto-pro 三层泳道图的数据下发协议（T06）。
 *
 * 后端把 ProSwimlaneModel 拆成有序包流，经流式通道分片发给前端：
 *   1. init         行结构（子核/轨道，events 为空）+ codeFiles + stats，前端可先画出行骨架；
 *   2. events       各轨道的节点，按 pid/tid 寻址、按固定条数分片；
 *   3. dependencies 指令依赖边（s/f 配对结果）；
 *   4. done         结束标记。
 * 前端用 ProSwimlaneAssembler 逐包装配成完整的 ProSwimlaneModel。
 *
 * splitProSwimlaneModel 适用于已完全构建的模型；小文件快速路径、大文件流式路径都先得到同一模型，
 * 再由该函数拆包。大文件后续可在流式解析过程中边解析边产出包，协议本身保持不变。
 */

import type { ProDependencyFlow, ProSwimlaneModel, ProSwimlaneNode } from './proSwimlaneModel';

/** 每个 events 包携带的节点数上限（对齐现有泳道图 splitJson 的分片粒度）。 */
export const PRO_EVENT_PACKAGE_SIZE = 2000;

export interface ProSwimInitPackage {
  type: 'init';
  format: 'pypto-pro';
  contractVersion: 1;
  /** 行结构：subcores 的 tracks 只带 tid/name/kind/sortIndex 等行信息，events 恒为空数组。 */
  subcores: ProSwimlaneModel['subcores'];
  codeFiles: ProSwimlaneModel['codeFiles'];
  stats: ProSwimlaneModel['stats'];
}

export interface ProSwimEventsPackage {
  type: 'events';
  pid: string;
  tid: string;
  events: ProSwimlaneNode[];
}

export interface ProSwimDependenciesPackage {
  type: 'dependencies';
  dependencies: ProDependencyFlow[];
}

export interface ProSwimDonePackage {
  type: 'done';
}

export type ProSwimDataPackage =
  | ProSwimInitPackage
  | ProSwimEventsPackage
  | ProSwimDependenciesPackage
  | ProSwimDonePackage;

/**
 * 把完整模型拆成分片包流。快速 JSON 路径、大文件流式路径和包缓存共用该协议。
 */
export function splitProSwimlaneModel(model: ProSwimlaneModel, eventPackageSize: number = PRO_EVENT_PACKAGE_SIZE): ProSwimDataPackage[] {
  const packages: ProSwimDataPackage[] = [
    {
      type: 'init',
      format: model.format,
      contractVersion: model.contractVersion,
      subcores: model.subcores.map((subcore) => ({
        ...subcore,
        tracks: subcore.tracks.map((track) => ({ ...track, events: []})),
      })),
      codeFiles: model.codeFiles,
      stats: model.stats,
    },
  ];
  for (const subcore of model.subcores) {
    for (const track of subcore.tracks) {
      for (let offset = 0; offset < track.events.length; offset += eventPackageSize) {
        packages.push({
          type: 'events',
          pid: subcore.pid,
          tid: track.tid,
          events: track.events.slice(offset, offset + eventPackageSize),
        });
      }
    }
  }
  packages.push({ type: 'dependencies', dependencies: [...model.dependencies]});
  packages.push({ type: 'done' });
  return packages;
}

/** 包流装配器：init 先到则行结构先就绪，events 按 pid/tid 追加进对应轨道。 */
export class ProSwimlaneAssembler {
  private init: ProSwimInitPackage | undefined;
  private eventsByTrack = new Map<string, ProSwimlaneNode[]>();
  private dependencies: ProDependencyFlow[] = [];

  public reset(): void {
    this.init = undefined;
    this.eventsByTrack.clear();
    this.dependencies = [];
  }

  public add(pkg: ProSwimDataPackage): void {
    if (pkg.type === 'init') {
      this.init = pkg;
      return;
    }
    if (pkg.type === 'events') {
      const key = `${pkg.pid}\u0000${pkg.tid}`;
      const events = this.eventsByTrack.get(key);
      if (events) {
        events.push(...pkg.events);
      } else {
        this.eventsByTrack.set(key, [...pkg.events]);
      }
      return;
    }
    if (pkg.type === 'dependencies') {
      this.dependencies = pkg.dependencies;
    }
    // done 包不携带数据，只表示流结束。
  }

  /** init 未到时返回 null；同一条轨道的事件按包到达顺序追加（构建器已按 ts 排序）。 */
  public build(): ProSwimlaneModel | null {
    if (!this.init) {
      return null;
    }
    const subcores = this.init.subcores.map((subcore) => ({
      ...subcore,
      tracks: subcore.tracks.map((track) => ({
        ...track,
        events: this.eventsByTrack.get(`${subcore.pid}\u0000${track.tid}`) ?? [],
      })),
    }));
    return {
      format: this.init.format,
      contractVersion: this.init.contractVersion,
      subcores,
      dependencies: this.dependencies,
      codeFiles: this.init.codeFiles,
      stats: this.init.stats,
    };
  }
}

export function createProSwimlaneAssembler(): ProSwimlaneAssembler {
  return new ProSwimlaneAssembler();
}

export function assembleProSwimlaneModel(packages: Iterable<ProSwimDataPackage>): ProSwimlaneModel | null {
  const assembler = createProSwimlaneAssembler();
  for (const pkg of packages) {
    assembler.add(pkg);
    if (pkg.type === 'done') {
      break;
    }
  }
  return assembler.build();
}