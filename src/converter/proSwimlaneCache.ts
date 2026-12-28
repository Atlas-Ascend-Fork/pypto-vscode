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
 * pypto-pro 分片包缓存。
 *
 * 缓存文件只保存 splitProSwimlaneModel 产出的协议包，不保存源 trace 文件，也不使用旧泳道图的
 * swim_graph_parsed_info。文件首行是缓存元数据，后续每行一个协议包，整体为 NDJSON：
 * - 写入先落到同目录临时文件，再原子 rename；
 * - 读取时先校验元数据（绝对路径、mtime、文件大小、缓存结构版本、模型协议版本），不匹配即 miss；
 * - 命中后跳过 trace 解析、模型构建和分片；
 * - 缓存损坏或写入失败只影响缓存本身，调用方仍可走首次打开路径。
 */

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { promises as fs } from 'node:fs';
import { once } from 'node:events';
import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

import type { ProSwimDataPackage } from './proSwimlaneProtocol';

/** 缓存格式/分片结构版本；修改协议包结构、模型字段或缓存格式时递增。 */
export const PRO_SWIMLANE_CACHE_VERSION = 1;
/** 缓存所对应的 pypto-pro 模型协议版本。 */
export const PRO_SWIMLANE_CACHE_CONTRACT_VERSION = 1;
export const PRO_SWIMLANE_CACHE_DIRECTORY_NAME = 'pro-swimlane-cache';
export const PRO_SWIMLANE_CACHE_FILE_EXTENSION = '.packages.ndjson';

/** 默认缓存有效期（14 天）。源文件 mtime/大小变化会立即失效，时间过期用于清理长期不用的数据。 */
export const PRO_SWIMLANE_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** 默认缓存总大小上限（1.5 GiB），超过后按文件 mtime 从旧到新清理。 */
export const PRO_SWIMLANE_CACHE_MAX_TOTAL_BYTES = 1.5 * 1024 * 1024 * 1024;
const PRO_SWIMLANE_CACHE_TEMP_MAX_AGE_MS = 60 * 60 * 1000;

export interface ProSwimlaneSourceFingerprint {
  /** 数据文件绝对路径。 */
  path: string;
  mtimeMs: number;
  size: number;
}

export interface ProSwimlaneCacheMetadata {
  cacheVersion: number;
  contractVersion: number;
  format: 'pypto-pro-package-cache';
  sourcePath: string;
  sourceMtimeMs: number;
  sourceSize: number;
  packageCount: number;
  createdAt: number;
}

export interface ProSwimlaneCachePruneOptions {
  maxAgeMs?: number;
  maxTotalBytes?: number;
  now?: number;
}

export function createProSwimlaneCacheMetadata(
  sourcePath: string,
  fingerprint: Pick<ProSwimlaneSourceFingerprint, 'mtimeMs' | 'size'>,
  packageCount: number,
): ProSwimlaneCacheMetadata {
  return {
    cacheVersion: PRO_SWIMLANE_CACHE_VERSION,
    contractVersion: PRO_SWIMLANE_CACHE_CONTRACT_VERSION,
    format: 'pypto-pro-package-cache',
    sourcePath: resolve(sourcePath),
    sourceMtimeMs: fingerprint.mtimeMs,
    sourceSize: fingerprint.size,
    packageCount,
    createdAt: Date.now(),
  };
}

export function isValidProSwimlaneCacheMetadata(
  value: unknown,
  sourcePath: string,
  fingerprint: Pick<ProSwimlaneSourceFingerprint, 'mtimeMs' | 'size'>,
): value is ProSwimlaneCacheMetadata {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const metadata = value as Partial<ProSwimlaneCacheMetadata>;
  return metadata.format === 'pypto-pro-package-cache'
    && metadata.cacheVersion === PRO_SWIMLANE_CACHE_VERSION
    && metadata.contractVersion === PRO_SWIMLANE_CACHE_CONTRACT_VERSION
    && metadata.sourcePath === resolve(sourcePath)
    && metadata.sourceMtimeMs === fingerprint.mtimeMs
    && metadata.sourceSize === fingerprint.size
    && typeof metadata.packageCount === 'number'
    && Number.isInteger(metadata.packageCount)
    && metadata.packageCount > 0;
}

/** 缓存路径只用源文件绝对路径的哈希命名；mtime/大小/版本放在元数据中校验，源文件变化时覆盖旧项。 */
export function getProSwimlaneCacheFilePath(cacheDir: string, sourcePath: string): string {
  const hash = createHash('sha1').update(resolve(sourcePath)).digest('hex');
  return join(cacheDir, `${hash}${PRO_SWIMLANE_CACHE_FILE_EXTENSION}`);
}

function isDonePackage(pkg: ProSwimDataPackage): boolean {
  return pkg.type === 'done';
}

function isInitPackage(pkg: ProSwimDataPackage): boolean {
  return pkg.type === 'init';
}

/**
 * 读取缓存包流。缓存不存在、元数据不匹配、文件损坏或包不完整时返回 undefined（视为 miss），
 * 不向调用方抛出缓存错误。
 */
export async function readProSwimlanePackageCache(
  cacheDir: string,
  sourcePath: string,
  fingerprint: Pick<ProSwimlaneSourceFingerprint, 'mtimeMs' | 'size'>,
): Promise<ProSwimDataPackage[] | undefined> {
  const cachePath = getProSwimlaneCacheFilePath(cacheDir, sourcePath);
  const input = createReadStream(cachePath, { encoding: 'utf8' });
  const lineReader = createInterface({ input, crlfDelay: Infinity });
  try {
    let metadata: ProSwimlaneCacheMetadata | undefined;
    const packages: ProSwimDataPackage[] = [];
    for await (const rawLine of lineReader) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }
      let parsed: any;
      try {
        parsed = JSON.parse(line);
      } catch {
        return undefined;
      }
      if (!metadata) {
        if (!isValidProSwimlaneCacheMetadata(parsed, sourcePath, fingerprint)) {
          return undefined;
        }
        metadata = parsed;
        continue;
      }
      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
        return undefined;
      }
      packages.push(parsed as ProSwimDataPackage);
    }
    if (!metadata || packages.length !== metadata.packageCount) {
      return undefined;
    }
    if (!isInitPackage(packages[0]) || !isDonePackage(packages[packages.length - 1])) {
      return undefined;
    }
    return packages;
  } catch {
    return undefined;
  } finally {
    lineReader.close();
    input.destroy();
  }
}

async function writeLine(stream: ReturnType<typeof createWriteStream>, line: string): Promise<void> {
  if (!stream.write(line)) {
    await once(stream, 'drain');
  }
}

/**
 * 原子写入包缓存：临时文件写完并关闭后 rename 到目标路径。失败会清理临时文件并抛出，
 * 由调用方决定是否忽略缓存错误。
 */
export async function writeProSwimlanePackageCache(
  cacheDir: string,
  sourcePath: string,
  fingerprint: Pick<ProSwimlaneSourceFingerprint, 'mtimeMs' | 'size'>,
  packages: readonly ProSwimDataPackage[],
): Promise<void> {
  if (packages.length === 0 || !isInitPackage(packages[0]) || !isDonePackage(packages[packages.length - 1])) {
    throw new Error('invalid pro swimlane package stream');
  }
  await fs.mkdir(cacheDir, { recursive: true });
  const cachePath = getProSwimlaneCacheFilePath(cacheDir, sourcePath);
  const tempPath = join(cacheDir, `.${basename(cachePath)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`);
  const stream = createWriteStream(tempPath, { encoding: 'utf8' });
  let opened = false;
  let streamError: Error | undefined;
  stream.on('error', (error) => { streamError = error; });
  try {
    await new Promise<void>((resolveOpen, rejectOpen) => {
      stream.once('open', () => { opened = true; resolveOpen(); });
      stream.once('error', rejectOpen);
    });
    const metadata = createProSwimlaneCacheMetadata(sourcePath, fingerprint, packages.length);
    if (streamError) {
      throw streamError;
    }
    await writeLine(stream, `${JSON.stringify(metadata)}\n`);
    for (const pkg of packages) {
      if (streamError) {
        throw streamError;
      }
      await writeLine(stream, `${JSON.stringify(pkg)}\n`);
    }
    await new Promise<void>((resolveEnd, rejectEnd) => {
      if (streamError) {
        rejectEnd(streamError);
        return;
      }
      stream.once('finish', () => resolveEnd());
      stream.once('error', rejectEnd);
      stream.end();
    });
    await fs.rename(tempPath, cachePath);
  } catch (error) {
    if (opened) {
      stream.destroy();
    }
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** 清理过期缓存、遗留临时文件和超出总量上限的旧缓存；清理失败不影响调用方。 */
export async function pruneProSwimlanePackageCaches(
  cacheDir: string,
  options: ProSwimlaneCachePruneOptions = {},
): Promise<void> {
  const maxAgeMs = options.maxAgeMs ?? PRO_SWIMLANE_CACHE_MAX_AGE_MS;
  const maxTotalBytes = options.maxTotalBytes ?? PRO_SWIMLANE_CACHE_MAX_TOTAL_BYTES;
  const now = options.now ?? Date.now();
  let entries: Array<{ name: string; isFile(): boolean }>;
  try {
    entries = await fs.readdir(cacheDir, { withFileTypes: true });
  } catch {
    return;
  }
  const retained: Array<{ path: string; size: number; mtimeMs: number }> = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const fullPath = join(cacheDir, entry.name);
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(fullPath);
    } catch {
      continue;
    }
    const isTemp = entry.name.endsWith('.tmp');
    const isCache = entry.name.endsWith(PRO_SWIMLANE_CACHE_FILE_EXTENSION);
    if (!isTemp && !isCache) {
      continue;
    }
    const maxAllowedAge = isTemp ? PRO_SWIMLANE_CACHE_TEMP_MAX_AGE_MS : maxAgeMs;
    if (now - stat.mtimeMs > maxAllowedAge) {
      await fs.rm(fullPath, { force: true }).catch(() => undefined);
      continue;
    }
    if (isCache) {
      retained.push({ path: fullPath, size: stat.size, mtimeMs: stat.mtimeMs });
    }
  }
  let totalBytes = retained.reduce((sum, item) => sum + item.size, 0);
  if (totalBytes <= maxTotalBytes) {
    return;
  }
  retained.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const item of retained) {
    if (totalBytes <= maxTotalBytes) {
      break;
    }
    await fs.rm(item.path, { force: true }).catch(() => undefined);
    totalBytes -= item.size;
  }
}
