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
import stream from 'node:stream';

import { viewApi, viewRefs, ViewServer } from '../../core/view/view-server';
import { ViewServerContext } from '../../core/view/view-server-context';
import { ProSwimlaneMsgHandler } from '../../handler/proSwimlaneMsgHandler';
import { IProViewServer, IProApis, IProRefs } from './view-server-interface';

/**
 * pypto-pro 三层泳道图视图服务（route: swimGraphPro，T03）。
 * 沿用 SwimGraphServer 的消息通道模式：@viewApi 方法经流式/普通消息回传数据，
 * @viewRefs 的响应式对象用 setRef 推送给 webview。数据装配逻辑在 ProSwimlaneMsgHandler。
 *
 * 本版本骨架的接口面：
 *   getInitialData 元信息 → getOtherData 元信息 → getProSwimData 分片模型包流 → getCodeFile 溯源读文件
 * TODO(T12)：泳道管理、路径锁定等后续交互的接口在对应任务里扩展现有集合。
 */
@viewRefs(['returnSwimPro', 'noSwimFile', 'dataError', 'performanceWarn', 'proParseProgress'])
export class SwimGraphProServer extends ViewServer<IProApis, IProRefs> implements IProViewServer {
  swimDataPath: string;
  title: string;
  viewType?: string;
  query?: any;

  handler: typeof ProSwimlaneMsgHandler;

  constructor(ctx: ViewServerContext) {
    super(ctx);
    this.title = 'Swim Graph Pro';
    this.viewType = ctx.viewType;
    this.query = typeof ctx.fileUri?.query === 'string' ? this.safeParse(ctx.fileUri?.query) : ctx.fileUri?.query ?? {};
    this.swimDataPath = this.query._path;
    this.handler = ProSwimlaneMsgHandler;
  }

  @viewApi()
  public getInitialData = async () => {
    await this.handler.getInitialData(this);
  };

  @viewApi()
  public getOtherData = async () => {
    return await this.handler.getOtherData(this);
  };

  @viewApi()
  public getProSwimData = async () => {
    const packages = await this.handler.getProSwimData(this);
    return stream.Readable.toWeb(stream.Readable.from(packages ?? []));
  };

  @viewApi()
  public getCodeFile = async (message) => {
    // 与现有服务一致接受两种调用形态：{ paramObj: { file } } 或 { file }
    const paramObj: { file?: string } = message?.paramObj ?? (typeof message?.file === 'string' ? message : {});
    return await this.handler.getCodeFile(this, paramObj);
  };

  private safeParse(str: string): any {
    try {
      return JSON.parse(str);
    } catch {
      return {};
    }
  }
}