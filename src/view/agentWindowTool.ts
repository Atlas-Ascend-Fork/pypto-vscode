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
import { t } from 'i18next';

import { getIDETheme } from '../theme';
import { useRequestServer } from '../core/request-server';
import type { ViewQuery } from '../core/view/view-query';
import { getWebviewEntryCode } from '../core/editorView';
import { makeViewServerContext } from '../core/view/view-server-context';
import { SidebarViewServer } from './servers/sidebar-view-server';
import { makeViewServerConfig } from '../core/view/view-server';

const RUN_RESULT_PANEL_TYPE = 'PyPTO-Open-Toolkit-RunResult';
const TOOL_ID = 'agenttools.demoTool';
const OPEN_COMMAND = 'agentWindowExt.openDemoTool';

let currentRunResultPanel: vscode.WebviewPanel | undefined;

/**
 * 以 webview 面板形式打开运行结果侧边栏页面（复用侧边栏的 Vue 应用与视图服务）
 */
function openRunResultPanel(): void {
    if (currentRunResultPanel) {
        currentRunResultPanel.reveal(vscode.ViewColumn.Active);
        return;
    }

    const panel = vscode.window.createWebviewPanel(RUN_RESULT_PANEL_TYPE, t('pypto.agentTool.runResultLabel'), vscode.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
    });
    currentRunResultPanel = panel;

    const viewQuery: ViewQuery = {
        _viewType: 'returnSidBar',
        _path: '',
        _uri: vscode.Uri.parse(''),
        _server: makeViewServerConfig(SidebarViewServer),
        // 面板来源标记： SideBarTreeView 挂载时据此跳过"自动打开快速开始"，避免抢占当前工具页
        _source: 'agentToolPanel',
    };
    panel.webview.html = getWebviewEntryCode(panel.webview, viewQuery);

    const ctx = makeViewServerContext(panel, RUN_RESULT_PANEL_TYPE);
    const server = new SidebarViewServer(ctx);
    server.created();

    useRequestServer().addWebview(panel.webview);

    const themeListener = vscode.window.onDidChangeActiveColorTheme(() =>
        panel.webview.postMessage({ command: 'returnTheme', data: getIDETheme() }),
    );

    panel.onDidDispose(() => {
        themeListener.dispose();
        currentRunResultPanel = undefined;
    });
}

/**
 * 注册 CodeAgent 桌面版 agentWindow 工具按钮，点击后在 webview 面板中打开运行结果页面。
 * agentWindow API 仅在 CodeAgent 桌面版环境存在，普通 VSCode 下静默跳过。
 */
export function registerAgentWindowTool(context: vscode.ExtensionContext): void {
    const agentWindow = (vscode as any).agentWindow;
    if (!agentWindow?.registerTool) {
        console.info('[PyPTO] agentWindow.registerTool API 不存在，跳过工具按钮注册');
        return;
    }

    context.subscriptions.push(
        vscode.commands.registerCommand(OPEN_COMMAND, () => {
            openRunResultPanel();
        }),
        agentWindow.registerTool({
            id: TOOL_ID,
            label: t('pypto.agentTool.runResultLabel'),
            icon: new vscode.ThemeIcon('rocket'),
            webviewViewType: RUN_RESULT_PANEL_TYPE,
            openCommand: OPEN_COMMAND,
            order: 90,
        }),
    );
}