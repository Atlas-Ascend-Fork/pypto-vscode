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
import { constants as bufferConstants } from 'node:buffer';
import { createReadStream, readFileSync } from 'node:fs';
import { open, stat as statFile } from 'node:fs/promises';

import { loadStreamJsonToolkit } from '../utils/stream-json-loader';
import { ProSwimlaneBuilder, type ProSwimlaneModel } from './proSwimlaneModel';

/** 格式识别读取头部/尾部的窗口大小；格式化后的 JSON 中首个 pypto.* 事件可能落在头部窗口之后。 */
export const PRO_SWIMLANE_HEAD_BYTES = 64 * 1024;
export const PRO_SWIMLANE_TAIL_BYTES = 64 * 1024;

/** 整文件 JSON.parse 快速路径的安全大小上限。超过该值或接近 V8 字符串上限时继续走流式解析。 */
export const PRO_SWIMLANE_FAST_JSON_MAX_BYTES = 500 * 1024 * 1024;
const PRO_SWIMLANE_FAST_JSON_HARD_LIMIT_BYTES = Math.min(PRO_SWIMLANE_FAST_JSON_MAX_BYTES, bufferConstants.MAX_STRING_LENGTH - 1);

/** 根据文件字节数判断是否适合走整文件 JSON.parse 快速路径。 */
export function canUseFastJsonProSwimlaneParse(fileSize: number): boolean {
  return Number.isFinite(fileSize) && fileSize >= 0 && fileSize <= PRO_SWIMLANE_FAST_JSON_HARD_LIMIT_BYTES;
}

export async function readFileHeadText(filePath: string, maxBytes: number = PRO_SWIMLANE_HEAD_BYTES): Promise<string> {
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(maxBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}

export async function readFileTailText(filePath: string, maxBytes: number = PRO_SWIMLANE_TAIL_BYTES): Promise<string> {
  const handle = await open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(maxBytes, size);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, size - length);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}

/**
 * 判断文件头是否包含 pro 泳道图标识。
 * 头部可见的 pypto.* 事件或版本标记可直接识别；格式化后的 JSON 可能把首个 pypto.* 事件推到
 * 头部窗口之后，此时由 isProSwimlaneFile 继续检查尾部版本标记。
 */
export function isProSwimlaneHeadText(head: string): boolean {
  if (!/"traceEvents"\s*:\s*\[/.test(head)) {
    return false;
  }
  return /"cat"\s*:\s*"pypto\./.test(head) || /"pypto_instruction_map_version"\s*:/.test(head);
}

export async function isProSwimlaneFile(filePath: string): Promise<boolean> {
  try {
    const head = await readFileHeadText(filePath);
    if (isProSwimlaneHeadText(head)) {
      return true;
    }
    if (!/"traceEvents"\s*:\s*\[/.test(head)) {
      return false;
    }
    return /"pypto_instruction_map_version"\s*:/.test(await readFileTailText(filePath));
  } catch {
    return false;
  }
}

/**
 * 流式读取 traceEvents 数组并逐条回调。只解析 traceEvents，不把整个 JSON / traceEvents 数组读入内存。
 * @returns 回调过的事件条数
 */
export async function streamProSwimlaneEvents(
  filePath: string,
  onEvent: (event: any, count: number) => void
): Promise<number> {
  const { parser, pick, streamArray, chain } = await loadStreamJsonToolkit();
  let count = 0;
  await new Promise<void>((resolve, reject) => {
    const pipeline = chain([
      createReadStream(filePath),
      parser.asStream(),
      pick.asStream({ filter: 'traceEvents' }),
      streamArray.asStream(),
    ]);
    pipeline.on('data', (data: any) => {
      const event = data?.value;
      if (event === undefined) {
        return;
      }
      count++;
      onEvent(event, count);
    });
    pipeline.on('error', (error: any) => {
      reject(error);
    });
    pipeline.on('end', () => {
      resolve();
    });
  });
  return count;
}

export type ProSwimlaneParseMode = 'json' | 'stream';

export interface LoadProSwimlaneOptions {
  /** 每读到一个 traceEvents 事件回调一次（可用于进度/调试）。 */
  onEvent?: (event: any, count: number) => void;
  /** 解析路径回调；用于诊断/性能观测，不改变返回模型。 */
  onParseMode?: (mode: ProSwimlaneParseMode) => void;
}

function isReadFallbackError(error: unknown): boolean {
  if (error instanceof RangeError) {
    return true;
  }
  const code = (error as { code?: string } | undefined)?.code;
  return code === 'ERR_STRING_TOO_LONG' || code === 'ERR_FS_FILE_TOO_LARGE';
}

/**
 * 整文件读取 + JSON.parse 快速路径。返回 undefined 表示该文件不适合或无法走快速路径，
 * 调用方继续使用流式路径。文件读取错误与模型构建错误保持原有错误语义。
 */
async function tryLoadProSwimlaneModelFromJson(filePath: string, options: LoadProSwimlaneOptions): Promise<ProSwimlaneModel | undefined> {
  const fileStat = await statFile(filePath);
  if (!canUseFastJsonProSwimlaneParse(fileStat.size)) {
    return undefined;
  }

  let source: string;
  try {
    source = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (isReadFallbackError(error)) {
      return undefined;
    }
    throw error;
  }

  let traceEvents: any[];
  try {
    const parsed = JSON.parse(source);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.traceEvents)) {
      return undefined;
    }
    traceEvents = parsed.traceEvents;
  } catch {
    return undefined;
  } finally {
    // 原始字符串不再需要，尽早释放；traceEvents 仍引用 parsed，构建结束后再释放。
    source = '';
  }

  try {
    const builder = new ProSwimlaneBuilder();
    let count = 0;
    for (let index = 0; index < traceEvents.length; index++) {
      const event = traceEvents[index];
      // 原始事件处理完立即释放，避免整文件 parsed 数据与模型同时常驻。
      traceEvents[index] = undefined;
      builder.addEvent(event);
      count++;
      options.onEvent?.(event, count);
    }
    return builder.build();
  } finally {
    traceEvents = [];
  }
}

/** 读取 pro 泳道图并构建三层模型；小文件走 JSON.parse，大文件走流式解析。 */
export async function loadProSwimlaneModel(filePath: string, options: LoadProSwimlaneOptions = {}): Promise<ProSwimlaneModel> {
  const fastModel = await tryLoadProSwimlaneModelFromJson(filePath, options);
  if (fastModel) {
    options.onParseMode?.('json');
    return fastModel;
  }

  options.onParseMode?.('stream');
  const builder = new ProSwimlaneBuilder();
  await streamProSwimlaneEvents(filePath, (event, count) => {
    builder.addEvent(event);
    options.onEvent?.(event, count);
  });
  return builder.build();
}
