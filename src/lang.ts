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
import { exec } from 'child_process';
import { env } from 'vscode';
import { quoteShellArg } from './utils/shell';

const LangMap = {
  en: 'en',
  'zh-cn': 'zh',
};

export function getIDELang() {
  return LangMap[env.language] ?? 'zh';
}

/** 探测 remote_tool.sh exec 是否支持 --language 选项；旧版本脚本无此选项，探测失败或帮助中未列出均视为不支持 */
export function supportsRemoteToolLanguage(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    exec('remote_tool.sh exec -h', { encoding: 'utf8', timeout: 5000 }, (error, stdout, stderr) => {
      resolve(!error && `${stdout}${stderr}`.includes('--language'));
    });
  });
}

/** remote_tool.sh 的 --language 参数，使脚本输出跟随当前 IDE 语言；脚本不支持该参数时返回空串 */
export async function getRemoteToolLanguageArg(): Promise<string> {
  if (!(await supportsRemoteToolLanguage())) {
    return '';
  }
  return `--language ${quoteShellArg(getIDELang())}`;
}
