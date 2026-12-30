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
import { describe, it, expect, afterEach, vi } from 'vitest';
import { env } from 'vscode';

const { mockExec } = vi.hoisted(() => ({ mockExec: vi.fn() }));
vi.mock('child_process', () => ({ exec: (...args: unknown[]) => mockExec(...args) }));

import { getIDELang, getRemoteToolLanguageArg, supportsRemoteToolLanguage } from '../../src/lang';

const HELP_WITH_LANGUAGE = 'exec选项:\n  -C, --command <CMD>  在远端NPU上执行的命令\n  --language <LANG>  输出语言\n';
const HELP_WITHOUT_LANGUAGE = 'exec选项:\n  -C, --command <CMD>  在远端NPU上执行的命令\n';

function mockRemoteToolHelp(help: string, error: Error | null = null) {
  mockExec.mockImplementation((_cmd: unknown, _opts: unknown, cb: (error: Error | null, stdout: string, stderr: string) => void) => {
    cb(error, help, '');
  });
}

describe('lang', () => {
  afterEach(() => {
    (env as any).language = 'en';
  });

  it('maps en to en', () => {
    (env as any).language = 'en';
    expect(getIDELang()).toBe('en');
  });

  it('maps zh-cn to zh', () => {
    (env as any).language = 'zh-cn';
    expect(getIDELang()).toBe('zh');
  });

  it('falls back to zh for unknown languages', () => {
    (env as any).language = 'fr';
    expect(getIDELang()).toBe('zh');
  });

  describe('supportsRemoteToolLanguage', () => {
    it('probes the exec help and reports support when --language is listed', async () => {
      mockRemoteToolHelp(HELP_WITH_LANGUAGE);

      await expect(supportsRemoteToolLanguage()).resolves.toBe(true);
      expect(mockExec).toHaveBeenCalledWith('remote_tool.sh exec -h', expect.objectContaining({ timeout: 5000 }), expect.any(Function));
    });

    it('reports no support when the exec help does not list --language', async () => {
      mockRemoteToolHelp(HELP_WITHOUT_LANGUAGE);

      await expect(supportsRemoteToolLanguage()).resolves.toBe(false);
    });

    it('reports no support when the probe fails', async () => {
      mockRemoteToolHelp('', new Error('not found'));

      await expect(supportsRemoteToolLanguage()).resolves.toBe(false);
    });
  });

  describe('getRemoteToolLanguageArg', () => {
    it('builds --language arg from the IDE language (en) when the script supports it', async () => {
      (env as any).language = 'en';
      mockRemoteToolHelp(HELP_WITH_LANGUAGE);

      await expect(getRemoteToolLanguageArg()).resolves.toBe("--language 'en'");
    });

    it('builds --language arg from the IDE language (zh-cn) when the script supports it', async () => {
      (env as any).language = 'zh-cn';
      mockRemoteToolHelp(HELP_WITH_LANGUAGE);

      await expect(getRemoteToolLanguageArg()).resolves.toBe("--language 'zh'");
    });

    it('falls back to zh --language arg for unknown languages when the script supports it', async () => {
      (env as any).language = 'fr';
      mockRemoteToolHelp(HELP_WITH_LANGUAGE);

      await expect(getRemoteToolLanguageArg()).resolves.toBe("--language 'zh'");
    });

    it('returns an empty arg when the script does not list --language', async () => {
      mockRemoteToolHelp(HELP_WITHOUT_LANGUAGE);

      await expect(getRemoteToolLanguageArg()).resolves.toBe('');
    });

    it('returns an empty arg when the probe fails', async () => {
      mockRemoteToolHelp(HELP_WITH_LANGUAGE, new Error('timed out'));

      await expect(getRemoteToolLanguageArg()).resolves.toBe('');
    });
  });
});
