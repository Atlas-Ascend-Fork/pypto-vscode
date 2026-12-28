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
import { accessSync, constants } from 'fs';
import fs from 'fs/promises';
import path from 'node:path';

import { classifyCodeFile, loadProSwimlaneModel, splitProSwimlaneModel } from '../converter';
import {
  PRO_SWIMLANE_CACHE_DIRECTORY_NAME,
  pruneProSwimlanePackageCaches,
  readProSwimlanePackageCache,
  writeProSwimlanePackageCache,
} from '../converter/proSwimlaneCache';
import type { ProSwimDataPackage } from '../converter/proSwimlaneProtocol';
import type { ProSwimlaneParseMode } from '../converter/proSwimlaneReader';
import { hismartliteEx } from '../hismarliteEx';
import type { ProCodeFileReadResult } from '../view/servers/view-server-interface';

/**
 * pypto-pro 三层泳道图的消息处理器（T03/T06），与 SwimGraphMsgHandler 相同的静态方法委托模式，
 * 由 SwimGraphProServer 的 @viewApi 方法调用。这边只做数据装配与文件读取，
 * 前端交互逻辑（选中/联动/渲染）全部留在 webview。
 */
export abstract class ProSwimlaneMsgHandler {
  /** getCodeFile 单文件读取上限；超过后标记 truncated，与模型解析快速路径阈值独立。 */
  private static readonly PRO_SMALL_FILE_SIZE_BYTES = 64 * 1024 * 1024;

  private static resolveCacheDir(): string | undefined {
    const storagePath = hismartliteEx.context?.globalStorageUri?.fsPath;
    return storagePath ? path.join(storagePath, PRO_SWIMLANE_CACHE_DIRECTORY_NAME) : undefined;
  }

  /** 解析进度推送节流间隔（ms）。 */
  private static readonly PRO_PARSE_PROGRESS_INTERVAL_MS = 200;

  static async getInitialData(server: any): Promise<void> {
    // TODO(T03/T07)：大文件这里可先按文件大小给出性能提示（沿用 warnPerformance 机制）。
    server.setRef('returnSwimPro', {
      data: {
        swimPath: server.swimDataPath,
        title: server.swimDataPath ? path.parse(server.swimDataPath).name : server.title ?? server.swimDataPath,
        isProSwim: true,
      },
    });
  }

  /**
   * 初始数据（元信息）。模型本体走 getProSwimData 的分片包流。
   * TODO(T12)：泳道可见性配置（hiddenSubcores/hiddenPipes，需求 4.15）后续版本从 sql-store 读取并随本接口下发。
   */
  static async getOtherData(server: any): Promise<{ swimPath: string; title: string; fileSize: number } | undefined> {
    const swimPath = server.swimDataPath;
    try {
      accessSync(swimPath, constants.R_OK);
    } catch (err: any) {
      server.setRef('noSwimFile', { errMsg: err.message });
      return;
    }
    const stat = await fs.stat(swimPath);
    return {
      swimPath,
      title: path.parse(swimPath).name,
      fileSize: stat.size,
    };
  }

  /**
   * pro 模型数据：优先读取独立的包缓存；未命中时解析/构建模型并分片下发。
   * 缓存只保存对象模型的分片包，不使用旧泳道图的 swim_graph_parsed_info。
   */
  static async getProSwimData(
    server: any,
    options: { cacheDir?: string } = {},
  ): Promise<ProSwimDataPackage[] | undefined> {
    const swimPath = server.swimDataPath;
    if (!this.checkFileReadable(swimPath, server)) {
      return;
    }
    const cacheDir = options.cacheDir ?? this.resolveCacheDir();
    const fileStat = await fs.stat(swimPath);
    if (cacheDir) {
      const cachedPackages = await readProSwimlanePackageCache(cacheDir, swimPath, fileStat);
      if (cachedPackages) {
        const initPackage = cachedPackages[0];
        if (initPackage.type === 'init') {
          server.setRef('proParseProgress', {
            phase: 'parsed',
            subcores: initPackage.stats.subcores,
            tracks: initPackage.stats.tracks,
            cacheHit: true,
          });
        }
        return cachedPackages;
      }
    }

    let lastProgressAt = 0;
    let parseMode: ProSwimlaneParseMode | undefined;
    let packages: ProSwimDataPackage[];
    {
      const model = await loadProSwimlaneModel(swimPath, {
        onEvent: (_event, count) => {
          const now = Date.now();
          if (now - lastProgressAt >= this.PRO_PARSE_PROGRESS_INTERVAL_MS) {
            lastProgressAt = now;
            server.setRef('proParseProgress', { phase: 'parsing', loadedEvents: count });
          }
        },
        onParseMode: (mode) => {
          parseMode = mode;
        },
      });
      server.setRef('proParseProgress', {
        phase: 'parsed',
        subcores: model.stats.subcores,
        tracks: model.stats.tracks,
        cacheHit: false,
        parseMode,
      });
      packages = splitProSwimlaneModel(model);
    }
    if (cacheDir) {
      try {
        await writeProSwimlanePackageCache(cacheDir, swimPath, fileStat, packages);
        void pruneProSwimlanePackageCaches(cacheDir).catch(() => undefined);
      } catch (error) {
        console.warn('[pro-swimlane] cache write failed:', error);
      }
    }
    return packages;
  }

  /**
   * 溯源页签读取单个源码/CCE 文件（T05）。
   * 前端文件列表直接取自模型 codeFiles/codeRefs，本接口只读文件内容。
   * TODO(T16/T17)：大文件分片/行区间读取、按选中节点高亮行的偏移计算。
   */
  static async getCodeFile(server: any, paramObj: { file?: string } | undefined): Promise<ProCodeFileReadResult> {
    const file = paramObj?.file;
    if (!file) {
      return { file: '', kind: 'source', exists: false, error: 'missing file param' };
    }
    const kind = classifyCodeFile(file);
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile()) {
        return { file, kind, exists: false, error: 'not a regular file' };
      }
      // TODO(T16)：超大源码文件做分片/行区间读取；当前按上限整体读取。
      if (stat.size > this.PRO_SMALL_FILE_SIZE_BYTES) {
        return { file, kind, exists: true, truncated: true };
      }
      const content = await fs.readFile(file, 'utf8');
      return { file, kind, exists: true, content };
    } catch (err: any) {
      return { file, kind, exists: false, error: err?.message ?? String(err) };
    }
  }

  private static checkFileReadable(swimPath: string, server: any): boolean {
    try {
      accessSync(swimPath, constants.R_OK);
      return true;
    } catch (err: any) {
      server.setRef('noSwimFile', { errMsg: err.message });
      return false;
    }
  }
}