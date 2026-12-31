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
import * as vscode from 'vscode';
import { exec } from 'child_process';
import { t } from 'i18next';

export interface RemoteToolExecResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
}

let outputChannel: vscode.OutputChannel | undefined;

/** 文件同步（remote_tool.sh）输出通道，进程内单例 */
export function getRemoteToolOutputChannel(): vscode.OutputChannel {
  if (!outputChannel) {
    outputChannel = vscode.window.createOutputChannel(t('PyPTOToolkit.remoteTool.channel'));
  }
  return outputChannel;
}

export function disposeRemoteToolOutput(): void {
  outputChannel?.dispose();
  outputChannel = undefined;
}

function timestamp(): string {
  return new Date().toLocaleTimeString();
}

/**
 * 执行 remote_tool.sh 命令并把过程写入文件同步输出通道：
 * 执行前记录命令行，执行中将子进程的 stdout / stderr 实时转发到通道，结束后记录退出码与耗时。
 * 超时与缓冲区上限与原 exec 调用保持一致。
 */
export function execWithRemoteToolLog(command: string): Promise<RemoteToolExecResult> {
  const channel = getRemoteToolOutputChannel();
  channel.appendLine(`[${timestamp()}] ${command}`);
  channel.show(true);
  const startedAt = Date.now();
  return new Promise<RemoteToolExecResult>((resolve) => {
    const child = exec(command, { encoding: 'utf8', timeout: 300000, maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
      const rawCode = error ? (error as any).code ?? 1 : 0;
      const exitCode = typeof rawCode === 'number' ? rawCode : 1;
      channel.appendLine(`[${timestamp()}] exit code ${exitCode}, ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
      resolve({
        success: !error,
        stdout: (stdout as string).trim(),
        stderr: (stderr as string).trim(),
        exitCode,
      });
    });
    child?.stdout?.on('data', (chunk: string) => channel.append(chunk));
    child?.stderr?.on('data', (chunk: string) => channel.append(chunk));
  });
}
