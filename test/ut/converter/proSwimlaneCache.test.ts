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
import { describe, it, expect, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { ProSwimlaneMsgHandler } from '../../../src/handler/proSwimlaneMsgHandler';
import { hismartliteEx } from '../../../src/hismarliteEx';
import {
  PRO_SWIMLANE_CACHE_CONTRACT_VERSION,
  PRO_SWIMLANE_CACHE_DIRECTORY_NAME,
  PRO_SWIMLANE_CACHE_VERSION,
  getProSwimlaneCacheFilePath,
  readProSwimlanePackageCache,
  pruneProSwimlanePackageCaches,
  writeProSwimlanePackageCache,
} from '../../../src/converter/proSwimlaneCache';

function makeEvents(): any[] {
  return [
    { ph: 'M', pid: 'core0.veccore0', name: 'process_name', args: { name: 'core0.veccore0' } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_name', args: { name: 'foo' } },
    {
      ph: 'X', cat: 'pypto.function', pid: 'core0.veccore0', tid: 'fn:foo', name: 'f', ts: 1, dur: 10,
      args: { function_id: 7, dsl_function: 'foo', instruction_ids: [100, 101], source: '/x/test_foo.py:12' },
    },
    {
      ph: 'X', cat: 'pypto.busy', pid: 'core0.veccore0', tid: 'MTE2', name: 'b', ts: 1, dur: 10,
      args: { slice_id: 3, instructions: [{ id: 100 }, { id: 101 }] },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i', ts: 2, dur: 1,
      args: { instruction_id: 100, slice_ids: [3], dsl_function: 'foo', code: '/x/test_foo.py:10' },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'j', ts: 3, dur: 1,
      args: { instruction_id: 101, slice_ids: [3], dsl_function: 'foo', code: '/x/test_foo.py:11' },
    },
    {
      ph: 's', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 2, name: 'dep',
      args: { kind: 'buffer_order', source_instruction_id: 100, destination_instruction_id: 101 },
    },
    {
      ph: 'f', cat: 'pypto.dependency', id: 5, pid: 'core0.veccore0', tid: 'MTE2.instr', ts: 3, name: 'dep',
      args: { kind: 'buffer_order', source_instruction_id: 100, destination_instruction_id: 101 },
    },
  ];
}

function createServer(file: string) {
  return { swimDataPath: file, title: 'pro', setRef: vi.fn() };
}

async function createProFile(dir: string): Promise<string> {
  const file = join(dir, 'pipeline.instructions.perfetto.json');
  await writeFile(file, JSON.stringify({ traceEvents: makeEvents() }), 'utf8');
  return file;
}

describe('ProSwimlane package cache', () => {
  it('writes and reads the same packages with metadata key fields', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const file = await createProFile(dir);
      const cacheDir = join(dir, 'cache');
      const fileStat = await stat(file);
      const server = createServer(file);
      const packages = await ProSwimlaneMsgHandler.getProSwimData(server, { cacheDir });
      expect(packages).toBeDefined();

      const cachePath = getProSwimlaneCacheFilePath(cacheDir, file);
      expect(existsSync(cachePath)).toBe(true);
      const metadata = JSON.parse((await readFile(cachePath, 'utf8')).split('\n', 1)[0]);
      expect(metadata).toMatchObject({
        cacheVersion: PRO_SWIMLANE_CACHE_VERSION,
        contractVersion: PRO_SWIMLANE_CACHE_CONTRACT_VERSION,
        format: 'pypto-pro-package-cache',
        sourcePath: resolve(file),
        sourceMtimeMs: fileStat.mtimeMs,
        sourceSize: fileStat.size,
      });
      expect(metadata.packageCount).toBe(packages!.length);
      expect(await readProSwimlanePackageCache(cacheDir, file, fileStat)).toEqual(packages);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('serves a second open from the cache and invalidates on source mtime/size changes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const file = await createProFile(dir);
      const cacheDir = join(dir, 'cache');
      const firstServer = createServer(file);
      const firstPackages = await ProSwimlaneMsgHandler.getProSwimData(firstServer, { cacheDir });
      expect(firstServer.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: false, parseMode: 'json' }));

      const secondServer = createServer(file);
      const secondPackages = await ProSwimlaneMsgHandler.getProSwimData(secondServer, { cacheDir });
      expect(secondServer.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: true }));
      expect(secondPackages).toEqual(firstPackages);

      const oldStat = await stat(file);
      await utimes(file, new Date(oldStat.atimeMs + 5000), new Date(oldStat.mtimeMs + 5000));
      const thirdServer = createServer(file);
      await ProSwimlaneMsgHandler.getProSwimData(thirdServer, { cacheDir });
      expect(thirdServer.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: false }));

      const beforeSize = (await stat(file)).size;
      await writeFile(file, `${JSON.stringify({ traceEvents: makeEvents() })}\n`, 'utf8');
      const fourthServer = createServer(file);
      await ProSwimlaneMsgHandler.getProSwimData(fourthServer, { cacheDir });
      expect((await stat(file)).size).not.toBe(beforeSize);
      expect(fourthServer.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: false }));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('treats corrupt or incomplete cache files as a miss and overwrites them', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const file = await createProFile(dir);
      const cacheDir = join(dir, 'cache');
      const firstServer = createServer(file);
      await ProSwimlaneMsgHandler.getProSwimData(firstServer, { cacheDir });
      const cachePath = getProSwimlaneCacheFilePath(cacheDir, file);
      await writeFile(cachePath, '{"broken": true}\nnot-json\n', 'utf8');

      const secondServer = createServer(file);
      const packages = await ProSwimlaneMsgHandler.getProSwimData(secondServer, { cacheDir });
      expect(packages).toBeDefined();
      expect(secondServer.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: false }));
      expect(await readProSwimlanePackageCache(cacheDir, file, await stat(file))).toEqual(packages);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('invalidates the cache when the cache/protocol version changes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const file = await createProFile(dir);
      const cacheDir = join(dir, 'cache');
      await ProSwimlaneMsgHandler.getProSwimData(createServer(file), { cacheDir });
      const cachePath = getProSwimlaneCacheFilePath(cacheDir, file);
      const lines = (await readFile(cachePath, 'utf8')).split('\n');
      const header = JSON.parse(lines[0]);
      header.cacheVersion += 1;
      lines[0] = JSON.stringify(header);
      await writeFile(cachePath, lines.join('\n'), 'utf8');

      expect(await readProSwimlanePackageCache(cacheDir, file, await stat(file))).toBeUndefined();
      const server = createServer(file);
      await ProSwimlaneMsgHandler.getProSwimData(server, { cacheDir });
      expect(server.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed', cacheHit: false }));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps the first open working when the cache cannot be written', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const file = await createProFile(dir);
      const notDirectory = join(dir, 'cache-is-a-file');
      await writeFile(notDirectory, 'x', 'utf8');
      const server = createServer(file);
      const packages = await ProSwimlaneMsgHandler.getProSwimData(server, { cacheDir: notDirectory });
      expect(packages?.[0].type).toBe('init');
      expect(packages?.[packages.length - 1].type).toBe('done');
    } finally {
      warning.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('uses the extension global storage pro cache directory by default', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    const previousContext = hismartliteEx.context;
    try {
      const file = await createProFile(dir);
      const globalStorage = join(dir, 'global-storage');
      await mkdir(globalStorage);
      hismartliteEx.context = { globalStorageUri: { fsPath: globalStorage } } as any;
      const server = createServer(file);
      const packages = await ProSwimlaneMsgHandler.getProSwimData(server);
      expect(packages?.[0].type).toBe('init');
      const cachePath = getProSwimlaneCacheFilePath(join(globalStorage, PRO_SWIMLANE_CACHE_DIRECTORY_NAME), file);
      expect(existsSync(cachePath)).toBe(true);
    } finally {
      hismartliteEx.context = previousContext;
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('prunes expired caches and enforces a total size cap by oldest mtime', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const cacheDir = join(dir, 'cache');
      await mkdir(cacheDir);
      const cacheFiles = ['a', 'b', 'c'].map((name) => join(cacheDir, `${name}.packages.ndjson`));
      await Promise.all([
        writeFile(cacheFiles[0], 'x'.repeat(10), 'utf8'),
        writeFile(cacheFiles[1], 'x'.repeat(10), 'utf8'),
        writeFile(cacheFiles[2], 'x'.repeat(10), 'utf8'),
      ]);
      const base = Math.floor(Date.now() / 1000) * 1000;
      await utimes(cacheFiles[0], new Date(base - 30_000), new Date(base - 30_000));
      await utimes(cacheFiles[1], new Date(base - 20_000), new Date(base - 20_000));
      await utimes(cacheFiles[2], new Date(base - 10_000), new Date(base - 10_000));

      await pruneProSwimlanePackageCaches(cacheDir, { maxTotalBytes: 15, now: base });
      expect(existsSync(cacheFiles[0])).toBe(false);
      expect(existsSync(cacheFiles[1])).toBe(false);
      expect(existsSync(cacheFiles[2])).toBe(true);

      await pruneProSwimlanePackageCaches(cacheDir, { maxAgeMs: 9_000, now: base });
      expect(existsSync(cacheFiles[1])).toBe(false);
      expect(existsSync(cacheFiles[2])).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects package streams without init/done when writing directly', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-cache-'));
    try {
      const file = await createProFile(dir);
      await expect(writeProSwimlanePackageCache(join(dir, 'cache'), file, await stat(file), [])).rejects.toThrow('invalid pro swimlane package stream');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
