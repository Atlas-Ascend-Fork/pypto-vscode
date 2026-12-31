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
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const mockExec = vi.fn();
vi.mock('child_process', () => ({ exec: (...args: any[]) => mockExec(...args) }));

import * as vscode from 'vscode';
import { execWithRemoteToolLog, getRemoteToolOutputChannel, disposeRemoteToolOutput } from '../../../src/common/remote-tool-output';

/** 模拟 remote_tool.sh：返回带 stdout/stderr 流的子进程，异步输出内容后以指定退出码结束 */
function fakeExecWithStreams(exitCode: number) {
  mockExec.mockImplementation((_cmd: string, _opts: unknown, cb: (err: unknown, out: string, stderr: string) => void) => {
    const child = { stdout: new EventEmitter(), stderr: new EventEmitter() } as any;
    setTimeout(() => {
      child.stdout.emit('data', 'syncing ');
      child.stdout.emit('data', 'done\n');
      child.stderr.emit('data', 'warn: slow\n');
      const err = exitCode === 0 ? null : Object.assign(new Error('failed'), { code: exitCode });
      cb(err, 'syncing done\n', 'warn: slow\n');
    }, 0);
    return child;
  });
}

describe('remote-tool-output', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    disposeRemoteToolOutput();
  });

  it('writes the command, streams stdout/stderr into the channel and records the exit code', async () => {
    fakeExecWithStreams(0);

    const result = await execWithRemoteToolLog('remote_tool.sh exec --pull-dir x');

    const channel = getRemoteToolOutputChannel();
    expect(channel.appendLine).toHaveBeenCalledWith(expect.stringContaining('remote_tool.sh exec --pull-dir x'));
    expect(channel.append).toHaveBeenCalledWith('syncing ');
    expect(channel.append).toHaveBeenCalledWith('warn: slow\n');
    expect(channel.appendLine).toHaveBeenLastCalledWith(expect.stringMatching(/exit code 0, \d+\.\ds$/));
    expect(channel.show).toHaveBeenCalledWith(true);
    expect(result).toEqual({ success: true, stdout: 'syncing done', stderr: 'warn: slow', exitCode: 0 });
  });

  it('reports a failing exit code', async () => {
    fakeExecWithStreams(2);

    const result = await execWithRemoteToolLog('remote_tool.sh exec');

    expect(result).toMatchObject({ success: false, exitCode: 2 });
    expect(getRemoteToolOutputChannel().appendLine).toHaveBeenLastCalledWith(expect.stringContaining('exit code 2'));
  });

  it('tolerates exec not returning a child process', async () => {
    mockExec.mockImplementation((_cmd: string, _opts: unknown, cb: (err: unknown, out: string, stderr: string) => void) => {
      cb(null, '', '');
    });

    const result = await execWithRemoteToolLog('remote_tool.sh exec');

    expect(result).toEqual({ success: true, stdout: '', stderr: '', exitCode: 0 });
  });

  it('reuses one channel until disposed', () => {
    const first = getRemoteToolOutputChannel();
    expect(getRemoteToolOutputChannel()).toBe(first);

    disposeRemoteToolOutput();

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(getRemoteToolOutputChannel()).not.toBe(first);
  });
});
