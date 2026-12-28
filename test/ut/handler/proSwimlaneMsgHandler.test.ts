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
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ProSwimlaneMsgHandler } from '../../../src/handler/proSwimlaneMsgHandler';

function makeEvents(): any[] {
  return [
    { ph: 'M', pid: 'core0.veccore0', name: 'process_name', args: { name: 'core0.veccore0' } },
    { ph: 'M', pid: 'core0.veccore0', name: 'process_sort_index', args: { sort_index: 1 } },
    { ph: 'M', pid: 'core0.veccore0', tid: 'fn:foo', name: 'thread_name', args: { name: 'foo' } },
    {
      ph: 'X', cat: 'pypto.function', pid: 'core0.veccore0', tid: 'fn:foo', name: 'i=0', ts: 10, dur: 5,
      args: { function_id: 7, dsl_function: 'foo', instruction_ids: [100], source: '/data/x/test_foo.py:12' },
    },
    {
      ph: 'X', cat: 'pypto.instruction', pid: 'core0.veccore0', tid: 'MTE2.instr', name: 'i=0 · MOVE · foo', ts: 11, dur: 1,
      args: { instruction_id: 100, slice_ids: [3], code: '/data/x/test_foo.py:21' },
    },
  ];
}

function createServer(swimDataPath: string) {
  return { swimDataPath, title: 'pro', setRef: vi.fn() };
}

describe('ProSwimlaneMsgHandler', () => {
  it('getInitialData pushes swimPath metadata via returnSwimPro ref', async () => {
    const server = createServer('/data/pro.json');
    await ProSwimlaneMsgHandler.getInitialData(server);
    expect(server.setRef).toHaveBeenCalledWith('returnSwimPro', expect.objectContaining({
      data: expect.objectContaining({ swimPath: '/data/pro.json', title: 'pro', isProSwim: true }),
    }));
  });

  it('getOtherData returns metadata for readable file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-handler-'));
    try {
      const file = join(dir, 'pipeline.instructions.perfetto.json');
      await writeFile(file, JSON.stringify({ traceEvents: makeEvents() }), 'utf8');
      const result = await ProSwimlaneMsgHandler.getOtherData(createServer(file));
      expect(result).toMatchObject({ swimPath: file, title: 'pipeline.instructions.perfetto' });
      expect(result!.fileSize).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('getOtherData reports missing file via noSwimFile ref', async () => {
    const server = createServer('/missing/pro.json');
    const result = await ProSwimlaneMsgHandler.getOtherData(server);
    expect(result).toBeUndefined();
    expect(server.setRef).toHaveBeenCalledWith('noSwimFile', expect.anything());
  });

  it('getProSwimData streams protocol packages from a small pro file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-handler-'));
    try {
      const file = join(dir, 'pipeline.instructions.perfetto.json');
      await writeFile(file, JSON.stringify({ traceEvents: makeEvents() }), 'utf8');
      const server = createServer(file);
      const packages = await ProSwimlaneMsgHandler.getProSwimData(server);
      expect(packages![0].type).toBe('init');
      expect(packages![packages!.length - 1].type).toBe('done');
      expect(packages!.some((pkg) => pkg.type === 'events')).toBe(true);
      expect(server.setRef).toHaveBeenCalledWith('proParseProgress', expect.objectContaining({ phase: 'parsed' }));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('getProSwimData reports missing file via noSwimFile ref', async () => {
    const server = createServer('/missing/pro.json');
    const packages = await ProSwimlaneMsgHandler.getProSwimData(server);
    expect(packages).toBeUndefined();
    expect(server.setRef).toHaveBeenCalledWith('noSwimFile', expect.anything());
  });

  it('getCodeFile reads source/cce files and reports missing files/directories', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-codefile-'));
    try {
      const pyFile = join(dir, 'test_softmax.py');
      await writeFile(pyFile, 'def softmax(x):\n    return x\n', 'utf8');
      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, { file: pyFile })).toMatchObject({
        file: pyFile, kind: 'source', exists: true, content: 'def softmax(x):\n    return x\n',
      });

      const cppFile = join(dir, 'kernel.cpp');
      await writeFile(cppFile, 'int main() { return 0; }\n', 'utf8');
      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, { file: cppFile })).toMatchObject({
        file: cppFile, kind: 'cce', exists: true,
      });

      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, { file: join(dir, 'missing.py') })).toMatchObject({
        exists: false,
      });
      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, { file: dir })).toMatchObject({
        exists: false, error: 'not a regular file',
      });
      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, undefined)).toMatchObject({ exists: false });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('getCodeFile marks oversized files as truncated (sparse file)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pypto-pro-codefile-'));
    try {
      const bigFile = join(dir, 'huge.cpp');
      // 稀疏文件：逻辑大小超过读取上限，实际不占磁盘
      const handle = await open(bigFile, 'w');
      await handle.truncate(65 * 1024 * 1024);
      await handle.close();
      expect(await ProSwimlaneMsgHandler.getCodeFile({} as any, { file: bigFile })).toMatchObject({
        file: bigFile, kind: 'cce', exists: true, truncated: true,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});