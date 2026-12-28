#!/usr/bin/env node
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
 * Browser verification for the swimGraphComplete view.
 *
 * Usage:
 *   node test/e2e/scripts/swim-graph-verify.cjs --case kernel
 *   node test/e2e/scripts/swim-graph-verify.cjs --case all --out test/evidence/swim-graph-regression
 *
 * Options:
 *   --case <kernel|aicpu|mix|msprof|threeColumn|all>  default: all
 *   --data-root <PTO-TestData dir>                    default: ../PTO-TestData next to repo
 *   --out <evidence dir>                              default: test/evidence/swim-graph-regression
 *   --port <vite port>                                default: 41740 (env SWIM_GRAPH_PORT)
 *
 * The script reuses a running Vite dev server when the port is reachable; otherwise it
 * starts media/vue-project's Vite dev server and closes it before exiting.
 *
 * It parses raw merged_swimlane/msProf files with the extension's compiled parser
 * (dist/process.js, so run `npm run compile` first) and mocks the extension message bridge.
 */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { spawn } = require('node:child_process');

const repoRoot = path.resolve(__dirname, '../../..');
const { chromium } = require(path.join(repoRoot, 'node_modules/playwright'));

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const caseFilter = arg('--case', process.env.SWIM_GRAPH_CASE || 'all');
const dataRoot = arg('--data-root', process.env.PTO_TEST_DATA_ROOT || path.resolve(repoRoot, '..', 'PTO-TestData'));
const outDir = arg('--out', process.env.SWIM_GRAPH_OUT || path.join(repoRoot, 'test', 'evidence', 'swim-graph-regression'));
const port = arg('--port', process.env.SWIM_GRAPH_PORT || '41740');
const baseUrl = `http://127.0.0.1:${port}/`;
const webviewDir = path.join(repoRoot, 'media', 'vue-project');

const baseConfig = {
  kernelColorRending: 'subGraph',
  kernelTextRending: ['taskName'],
  hashOrderRending: '',
  connectionLevel: -1,
  showIsMixMode: false,
};
const CASES = {
  kernel: {
    raw: 'threeColumn/ffn_dense/merged_swimlane.json',
    dyn: 'threeColumn/ffn_dense/dyn_topo.txt',
    config: { ...baseConfig, showPerformancePanel: true },
    performance: true,
    features: true,
  },
  aicpu: {
    raw: 'aicpu/1.7M/merged_swimlane.json',
    dyn: 'aicpu/1.7M/dyn_topo.txt',
    config: { ...baseConfig, showPerformancePanel: false },
    performance: false,
    features: false,
    preferAicpu: true,
  },
  mix: {
    raw: 'mix/case/merged_swimlane_0.json',
    dyn: 'mix/case/dyn_topo.txt',
    config: { ...baseConfig, showPerformancePanel: false, showIsMixMode: true },
    performance: false,
    features: false,
    preferMixSubEvent: true,
  },
  mixNormal: {
    raw: 'mix/case/merged_swimlane_0.json',
    dyn: 'mix/case/dyn_topo.txt',
    config: { ...baseConfig, showPerformancePanel: false, showIsMixMode: true },
    performance: false,
    features: false,
    preferMixNormal: true,
  },
  msprof: {
    raw: 'pmu_in_core/case0/msprof_20261012145306.json',
    dyn: 'pmu_in_core/case0/dyn_topo.txt',
    isMsProf: true,
    config: { ...baseConfig, showPerformancePanel: true },
    performance: true,
    features: true,
  },
  threeColumn: {
    raw: 'threeColumn/ffn_dense/merged_swimlane.json',
    dyn: 'threeColumn/ffn_dense/dyn_topo.txt',
    config: { ...baseConfig, showPerformancePanel: false },
    performance: false,
    features: false,
    threeColumn: true,
  },
};

// Union of the swimGraph view and three-column view server surface used by the mocked webview.
const REFS = [
  'returnSwim', 'noSwimFile', 'performanceWarn', 'returnSwimData', 'bindResult', 'unbindResult', 'dataError',
  'SaveFileResult', 'CheckSysResult', 'SaveDirPath', 'CheckFilePathResult', 'locateNodeResult', 'returnInitPath',
  'returnReplace', 'returnSearchPath', 'returnSwimPath', 'returnComPath', 'SwimReload', 'SetVscodeState',
  'ErrorMessage', 'ComData', 'DiffComData', 'InitComGraph', 'InitDiffComGraph', 'CalleeMap', 'CalleeOpAttrMap',
  'PathNodesSet', 'SetThreeColumnMode', 'JsonContent', 'InitFlag', 'ResetPrompt', 'JsonGraphData', 'FuncTree',
  'GlobalSearchResult', 'HealthyReport', 'nodeErrorList', 'GetPassPath', 'ReadJsonWarning', 'PathOriginMode',
  'IDELang', 'LayoutResult', 'PyCode', 'ColumnMode', 'CceCode', 'CceFileList', 'FileExistenceResult',
  'PyOpmagicMap', 'CompleteData', 'GraphSelection', 'FuncHashFileList', 'AccurancyReport',
];
const APIS = [
  'getInitialData', 'getOtherData', 'getData', 'getSwimData', 'getCompressedData', 'getPerformanceInfo',
  'getShortCutKeyCfg', 'showMessage', 'jumpToComGraph', 'bindComGraphJson', 'unbindComGraph', 'openBoundComGraph',
  'jumpRawMagic', 'saveRendingMode', 'changeUserCfgConnection', 'changeUserCfgPerformance', 'changeUserCfgIsMixMode',
  'checkSys', 'saveFile', 'checkFilePath', 'setSaveDir', 'closeWebview', 'fetchVscodeState', 'getInitialSwimData',
  'getInitialComData', 'getPyCode', 'switchPyFile', 'checkFileExistence', 'pickCceFile', 'selectFile',
  'singleSelectFile', 'getCceCode', 'getCceFileBySubgraph', 'getCceLabels',
];

function installVscodeMock() {
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'vscode') {
      class Disposable {
        constructor(dispose) { this.dispose = dispose; }
      }
      class EventEmitter {
        constructor() { this.listeners = []; }
        event = (listener) => { this.listeners.push(listener); return { dispose() {} }; };
        fire(value) { for (const listener of this.listeners) listener(value); }
        dispose() {}
      }
      return {
        Disposable,
        EventEmitter,
        Uri: {
          file: (fsPath) => ({ fsPath }),
          joinPath: (...parts) => ({ fsPath: parts.map((part) => part?.fsPath ?? part).join('/') }),
        },
        window: { createOutputChannel: () => ({ appendLine() {}, show() {} }) },
        workspace: { fs: { readFile: async () => new Uint8Array(), writeFile: async () => {}, stat: async () => ({}) } },
        commands: { registerCommand: () => new Disposable(), executeCommand: async () => {} },
        ConfigurationTarget: { Global: 1, Workspace: 2 },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
}

function readJson(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content.charCodeAt(0) === 0xfeff ? content.slice(1) : content);
}

function parseDynTopo(filePath) {
  const task2topo = {};
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split('\n');
    const headerMap = new Map(lines[0].split(',').map((name, index) => [name.trim(), index]));
    for (const line of lines.slice(1)) {
      const columns = line.split(',');
      if (columns.length < 10) continue;
      const seqNo = columns[headerMap.get('seqNo')];
      const taskId = columns[headerMap.get('taskId')];
      const leafIndex = columns[headerMap.get('leafIndex')];
      const successors = columns.slice(headerMap.get('successors'))
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => `${seqNo}-${item}`);
      task2topo[`${seqNo}-${taskId}`] = { leafIndex, successors };
    }
  } catch (error) {
    // Dependency topo is optional; a missing or malformed file falls back to connection events.
  }
  return task2topo;
}

function postProcessSwimData(swimData) {
  swimData.lane2line = Object.fromEntries(swimData.lane2line);
  swimData.processes = Object.fromEntries(swimData.processes);
  swimData.processExpanded = Object.fromEntries(swimData.processExpanded);
  swimData.pmuValid = false;
  for (const processKey of Object.keys(swimData.processes)) {
    swimData.processes[processKey].threads = Object.fromEntries(swimData.processes[processKey].threads);
  }
  swimData.counterEvents = [];
  swimData.pmu_total = {};
  return swimData;
}

async function parseCaseData(caseDef, cache) {
  const rawPath = path.join(dataRoot, caseDef.raw);
  if (cache.has(rawPath)) return cache.get(rawPath);
  const parsedFile = readJson(rawPath);
  const traceEvents = Array.isArray(parsedFile) ? parsedFile : parsedFile.traceEvents;
  if (!Array.isArray(traceEvents)) throw new Error(`No traceEvents array in ${rawPath}`);
  const task2topo = caseDef.dyn ? parseDynTopo(path.join(dataRoot, caseDef.dyn)) : {};
  const parser = require(path.join(repoRoot, 'dist', 'process.js'));
  const originalLog = console.log;
  console.log = () => {};
  let swimData;
  try {
    swimData = await parser.parseSwimLaneInfo({ traceEvents }, {}, task2topo, {});
  } finally {
    console.log = originalLog;
  }
  if (!swimData || swimData.errMsg) throw new Error(`Parser returned no data for ${rawPath}: ${swimData?.errMsg ?? ''}`);
  postProcessSwimData(swimData);
  cache.set(rawPath, swimData);
  return swimData;
}

async function isReachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureDevServer() {
  if (await isReachable(baseUrl)) return null;
  const viteBin = path.join(webviewDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [viteBin, '--mode', 'test', '--host', '127.0.0.1', '--port', port, '--strictPort'], {
    cwd: webviewDir,
    stdio: 'ignore',
    env: process.env,
  });
  const started = Date.now();
  while (Date.now() - started < 60000) {
    if (await isReachable(baseUrl)) return child;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  child.kill();
  throw new Error(`Vite dev server did not start at ${baseUrl}`);
}

/* ------------------------------ in-page helpers ------------------------------ */

function readInitialState() {
  const main = document.querySelector('#main-swim');
  const setup = main.__vueParentComponent.setupState;
  const manager = setup.swimDataManager;
  const perfEl = document.querySelector('.pmu-report');
  const perfText = perfEl ? perfEl.innerText : '';
  const inst = main.__vueParentComponent;
  return {
    isThreeColumnProp: inst.props.isThreeColumn,
    hostIsThreeColumn: setup.host?.isThreeColumn?.(),
    threeColumnContent: !!document.querySelector('.three-column-content'),
    processSections: document.querySelectorAll('.process-section').length,
    threadEvents: document.querySelectorAll('.thread-events').length,
    eventCanvases: document.querySelectorAll('canvas.events-canvas').length,
    globalCanvases: document.querySelectorAll('canvas.global-connection-canvas').length,
    measureCanvases: document.querySelectorAll('canvas.global-measure-canvas').length,
    isE2ESwim: setup.isE2ESwim,
    isAicpu: setup.isAicpu,
    isMsProf: setup.isMsProf,
    isPerfSwim: setup.isPerfSwim,
    isMixMode: setup.isMixMode,
    hasMixConfig: manager.hasMixConfig(),
    mixConfigCount: manager.splitMixSubTask().length,
    wrapLabelCount: manager.getSwimLaneOrder().filter((lane) => lane.type === 'wrap-label').length,
    swimLaneCount: manager.getSwimLaneOrder().length,
    performanceVisible: setup.performanceVisible,
    perfReportExists: !!perfEl,
    perfTextPreview: perfText.slice(0, 500),
    perfHasNoData: perfText.includes('暂无数据'),
    perfHasZeroEvent: /0\s*事件/.test(perfText),
    bodyNoDataCount: (document.body.innerText.match(/暂无数据/g) || []).length,
    bodyHasZeroEvent: /0\s*事件/.test(document.body.innerText),
    selectedId: setup.selectedEvent?.id ?? null,
    managerProcessCount: manager.getAllProcesses().size,
    managerEventCount: manager.eventMap.size,
  };
}

function collectCandidates() {
  const main = document.querySelector('#main-swim');
  const setup = main.__vueParentComponent.setupState;
  const manager = setup.swimDataManager;
  const containerRect = main.getBoundingClientRect();
  const list = [];
  for (const [processKey, process] of manager.getAllProcesses().entries()) {
    for (const thread of process.threads.values()) {
      for (const eventId of thread.eventIds) {
        const event = manager.getEventById(eventId);
        const renderInfo = event?.renderInfo;
        const canvas = document.querySelector(`[data-process-key="${processKey}"]`);
        if (!renderInfo || !canvas || !event.drawData?.show) continue;
        const rect = canvas.getBoundingClientRect();
        const x = rect.left + renderInfo.x + renderInfo.width / 2;
        const y = rect.top + renderInfo.y + renderInfo.height / 2;
        if (x <= containerRect.left || x >= containerRect.right || y <= containerRect.top || y >= containerRect.bottom) continue;
        const deps = (event.dependencies?.predecessors?.length || 0) + (event.dependencies?.successors?.length || 0);
        list.push({
          id: event.id,
          pk: processKey,
          procType: process.type,
          name: event.name,
          x,
          y,
          width: renderInfo.width,
          deps,
          parentEventId: event.parentEventId ?? null,
          wrapId: event.args?.wrapId,
          originalThreadName: event.originalThreadName ?? null,
        });
      }
    }
  }
  const subevents = [];
  for (const event of manager.eventMap.values()) {
    if (!event.parentEventId) continue;
    const renderInfo = event.renderInfo;
    const canvas = document.querySelector(`[data-process-key="${event.pid}"]`);
    if (!renderInfo || !canvas || !event.drawData?.show) continue;
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + renderInfo.x + renderInfo.width / 2;
    const y = rect.top + renderInfo.y + renderInfo.height / 2;
    if (x <= containerRect.left || x >= containerRect.right || y <= containerRect.top || y >= containerRect.bottom) continue;
    subevents.push({
      id: event.id,
      pk: String(event.pid),
      procType: 'kernel',
      name: event.name,
      x,
      y,
      width: renderInfo.width,
      deps: 0,
      parentEventId: event.parentEventId,
      wrapId: event.args?.wrapId,
      originalThreadName: null,
    });
  }
  list.sort((a, b) => (Number(b.deps > 0) - Number(a.deps > 0)) || (b.width - a.width));
  return {
    candidates: list.slice(0, 20),
    subevents: subevents.slice(0, 20),
    aicpu: list.filter((event) => event.originalThreadName || event.procType === 'aicpu').slice(0, 20),
  };
}

function readSelectionState() {
  const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
  const selected = setup.selectedEvent;
  const details = document.querySelector('.details-panel.expanded');
  return {
    selectedId: selected?.id ?? null,
    selectedName: selected?.name ?? null,
    selectedParentId: selected?.parentEventId ?? null,
    selectedWrapId: selected?.args?.wrapId ?? null,
    lastSelected: setup.lastSelected,
    isLockStatus: setup.isLockStatus,
    isPathLockStatus: setup.isPathLockStatus,
    isSwimGraphActive: setup.isSwimGraphActive,
    highlightedPaths: setup.highlightedPaths?.size ?? -1,
    mixRelatedPaths: setup.mixRelatedPaths?.size ?? -1,
    globalDependencyLines: setup.globalDependencyLinesInfo?.length ?? -1,
    detailsPanelExpanded: setup.detailsPanelExpanded,
    detailsDomText: details ? details.innerText.slice(0, 300) : '',
    aicpuControlDetailsExpanded: setup.aicpuControlDetailsExpanded,
    aicpuScheduleDetailsExpanded: setup.aicpuScheduleDetailsExpanded,
    aicpuCoreDetailsExpanded: setup.aicpuCoreDetailsExpanded,
    mulDetailsExpanded: setup.mulDetailsExpanded,
    isMaxSchedule: setup.isMaxSchedule,
  };
}

function readSearchState() {
  const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
  return {
    isSearchActive: setup.isSearchActive,
    searchResultLength: Array.isArray(setup.searchResult) ? setup.searchResult.length : -1,
    searchedEventId: setup.searchedEvent?.id ?? null,
    selectedId: setup.selectedEvent?.id ?? null,
    highlightedPaths: setup.highlightedPaths?.size ?? -1,
  };
}

function readMeasureState() {
  const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
  const detail = document.querySelector('.measure-details');
  return {
    isMeasureModel: setup.isMeasureModel,
    measureDetailsExpanded: setup.measureDetailsExpanded,
    mulDetailsExpanded: setup.mulDetailsExpanded,
    isMeasureDragging: setup.isMeasureDragging,
    measureDetailDomExpanded: document.querySelectorAll('.measure-details.expanded').length,
    measureDetailText: detail ? detail.innerText.slice(0, 400) : '',
    maskstart: getComputedStyle(document.documentElement).getPropertyValue('--maskstart'),
    maskend: getComputedStyle(document.documentElement).getPropertyValue('--maskend'),
  };
}

/* ------------------------------ browser run ------------------------------ */

async function canvasStats(locator) {
  return locator.evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { width: canvas.width, height: canvas.height, painted: 0 };
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    let painted = 0;
    const stride = Math.max(1, Math.round(Math.max(width, height) / 500));
    for (let y = 0; y < height; y += stride) {
      for (let x = 0; x < width; x += stride) {
        if (data[(y * width + x) * 4 + 3] > 8) painted++;
      }
    }
    return { width, height, painted };
  });
}

async function callHeader(page, method, ...args) {
  return page.evaluate(({ method, args }) => {
    const header = document.querySelector('.zoom-controls')?.__vueParentComponent?.setupState;
    if (!header || typeof header[method] !== 'function') return { error: `missing header method: ${method}` };
    header[method](...args);
    return { ok: true };
  }, { method, args });
}

function chooseTarget(caseName, caseDef, candidates) {
  if (caseDef.threeColumn) {
    // Three-column mode needs one click to activate the swim block before a click selects an event.
    return candidates.candidates[0] ?? null;
  }
  if (caseDef.preferAicpu && candidates.aicpu.length) return candidates.aicpu[0];
  if (caseDef.preferMixNormal) {
    return candidates.candidates.find((event) => event.wrapId === undefined || event.wrapId === -1) ?? candidates.candidates[0] ?? null;
  }
  if (caseDef.preferMixSubEvent && candidates.subevents.length) return candidates.subevents[0];
  return candidates.candidates[0] ?? null;
}

async function runCase(browser, caseName, caseDef, swimData, summary) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleMessages = [];
  const failedRequests = [];
  page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));
  page.on('console', (message) => consoleMessages.push({ type: message.type(), text: message.text() }));
  page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), reason: request.failure()?.errorText }));

  const query = {
    _viewType: caseDef.threeColumn ? 'threeColumnGraph' : 'swimGraph',
    _uri: { path: `/mock/${caseDef.raw}`, query: '{}' },
    _server: { apis: APIS, refs: REFS },
  };
  await page.addInitScript(({ swimData, config, isMsProf, title, threeColumn, query }) => {
    let persistedState = threeColumn
      ? { swimDataPath: '/mock/merged_swimlane.json', _viewType: 'threeColumnGraph', _uri: query._uri }
      : {};
    window.__apiCalls = [];
    window.acquireVsCodeApi = () => ({
      postMessage(message) {
        window.__apiCalls.push(message);
        const { channel, data } = message || {};
        if (channel !== 'viewServerApi') return;
        const { api, requestId } = data;
        const respond = (payload) => window.postMessage({ channel, data: { requestId, ...payload } }, '*');
        if (api === 'getOtherData') {
          respond({ response: { configuration: config, comGraphPath: '', swimPath: '/mock/merged_swimlane.json', title, isPerfSwim: false, isMsProf, locateTarget: null } });
        } else if (api === 'getData') {
          setTimeout(() => {
            respond({ streamDone: false, streamResponse: { type: 'first', data: swimData } });
            respond({ streamDone: true, streamResponse: undefined });
          }, 0);
        } else if (api === 'getShortCutKeyCfg') {
          respond({ response: { configration: { ZoomInShortcut: 'W', ZoomOutShortcut: 'S', leftmoveShortcut: 'A', rightmoveShortcut: 'D' } } });
        } else if (api === 'getPerformanceInfo') {
          respond({ response: { startTime: 0, transformStartTime: 0 } });
        } else {
          respond({ response: undefined });
        }
      },
      getState() { return persistedState; },
      setState(nextState) { persistedState = nextState; },
    });
  }, { swimData, config: caseDef.config, isMsProf: !!caseDef.isMsProf, title: caseName, threeColumn: !!caseDef.threeColumn, query });

  await page.route(baseUrl, async (route) => {
    const response = await route.fetch();
    let body = await response.text();
    body = body
      .replace("window.extensionQuery = '{{query}}';", `window.extensionQuery = ${JSON.stringify(query)};`)
      .replace("window.ascTheme = '{{ascTheme}}';", "window.ascTheme = 'dark';")
      .replace("window.ascLang = '{{ascLang}}';", "window.ascLang = 'zh';")
      .replace("window.staticPath = '{{staticPath}}';", `window.staticPath = 'http://127.0.0.1:${port}/src';`);
    await route.fulfill({ response, body });
  });

  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const main = document.querySelector('#main-swim');
    return main && main.querySelectorAll('.events-canvas').length > 0;
  }, null, { timeout: 60000 });
  await page.waitForTimeout(1200);

  const initial = await page.evaluate(readInitialState);
  await page.screenshot({ path: path.join(outDir, `${caseName}-loaded.png`) });

  const candidates = await page.evaluate(collectCandidates);
  const target = chooseTarget(caseName, caseDef, candidates);
  let hover = null;
  if (target) {
    await page.mouse.move(target.x, target.y);
    await page.waitForTimeout(350);
    hover = await page.locator('.tooltip').evaluate((element) => ({ display: element.style.display, text: element.innerText })).catch(() => null);
    await page.mouse.click(target.x, target.y);
    await page.waitForTimeout(caseDef.threeColumn ? 450 : 500);
    if (caseDef.threeColumn) {
      // The ItemBlock capture handler flips currentActiveBlock; the watcher flush completes on the next tick.
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(600);
    }
  }

  let selection = await page.evaluate(readSelectionState);
  let globalStats = await canvasStats(page.locator('canvas.global-connection-canvas').first()).catch(() => null);
  let depStats = await canvasStats(page.locator('canvas.dependency-events-canvas').first()).catch(() => null);
  await page.screenshot({ path: path.join(outDir, `${caseName}-selected.png`) });

  let zoom = null;
  let pan = null;
  const timeline = page.locator('.timeline-canvas').first();
  if (await timeline.count()) {
    const box = await timeline.boundingBox();
    if (box) {
      const before = await page.evaluate(() => {
        const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
        return { scale: setup.viewState.scale, offsetX: setup.viewState.offsetX };
      });
      await page.mouse.move(box.x + box.width * 0.6, box.y + 20);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -200);
      await page.keyboard.up('Control');
      await page.waitForTimeout(450);
      const afterZoom = await page.evaluate(() => {
        const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
        return { scale: setup.viewState.scale, offsetX: setup.viewState.offsetX, depLines: setup.globalDependencyLinesInfo?.length ?? -1 };
      });
      await page.mouse.move(box.x + box.width * 0.6, box.y + 20);
      await page.mouse.wheel(10, 0);
      await page.waitForTimeout(400);
      const afterPan = await page.evaluate(() => {
        const setup = document.querySelector('#main-swim').__vueParentComponent.setupState;
        return { scale: setup.viewState.scale, offsetX: setup.viewState.offsetX, depLines: setup.globalDependencyLinesInfo?.length ?? -1 };
      });
      zoom = { before, after: afterZoom };
      pan = { after: afterPan };
    }
  }

  let search = null;
  if (target) {
    const searchKey = target.name.split('(')[0].slice(0, 12);
    await callHeader(page, 'fuzzSearch', searchKey);
    await page.waitForTimeout(500);
    search = { key: searchKey, ...(await page.evaluate(readSearchState)) };
    await callHeader(page, 'resetsearchState', false);
    await page.waitForTimeout(250);
  }

  let performance = null;
  if (caseDef.performance) {
    performance = await page.evaluate(async () => {
      const element = document.querySelector('.pmu-report');
      const setup = element?.__vueParentComponent?.setupState;
      if (!setup) return { exists: false };
      const wait = () => new Promise((resolve) => setTimeout(resolve, 500));
      const overviewText = element.innerText;
      const previousTab = setup.reportTabId;
      setup.reportTabId = 'tab2';
      await wait();
      const tab2Text = element.innerText;
      setup.reportTabId = previousTab;
      await wait();
      const header = document.querySelector('.zoom-controls')?.__vueParentComponent?.setupState;
      const main = document.querySelector('#main-swim').__vueParentComponent.setupState;
      let toggle = null;
      if (header?.showPerformance) {
        const before = main.performanceVisible;
        header.showPerformance();
        await wait();
        const afterClose = main.performanceVisible;
        header.showPerformance();
        await wait();
        const afterOpen = main.performanceVisible;
        toggle = { before, afterClose, afterOpen };
        if (afterOpen) {
          header.showPerformance();
          await wait();
        }
      }
      return {
        exists: true,
        overviewText,
        tab2Text,
        perfHasNoData: overviewText.includes('暂无数据'),
        perfHasZeroEvent: /0\s*事件/.test(overviewText),
        tab2HasNoData: tab2Text.includes('暂无数据'),
        tab2HasZeroEvent: /0\s*事件/.test(tab2Text),
        toggle,
      };
    });
  }

  let measure = null;
  let exportState = null;
  if (caseDef.features) {
    await callHeader(page, 'measureModel');
    await page.waitForTimeout(400);
    const enabled = await page.evaluate(readMeasureState);
    const maskBox = await page.locator('.measure-mask').first().boundingBox().catch(() => null);
    let drag = null;
    if (maskBox) {
      const x1 = maskBox.x + Math.max(280, maskBox.width * 0.35);
      const x2 = maskBox.x + Math.max(500, maskBox.width * 0.65);
      const y = maskBox.y + maskBox.height * 0.35;
      await page.mouse.move(x1, y);
      await page.mouse.down();
      await page.mouse.move(x2, y, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(900);
      drag = { x1, x2, y, state: await page.evaluate(readMeasureState) };
      await page.screenshot({ path: path.join(outDir, `${caseName}-measure.png`) });
    }
    await callHeader(page, 'measureModel');
    await page.waitForTimeout(300);
    const disabled = await page.evaluate(readMeasureState);
    measure = { enabled, drag, disabled };

    await callHeader(page, 'exportSwimGraph');
    await page.waitForTimeout(1200);
    exportState = await page.evaluate(() => {
      const header = document.querySelector('.zoom-controls')?.__vueParentComponent?.setupState;
      return {
        isExporting: header?.isExporting,
        dataUrlLength: header?.dataUrl ? header.dataUrl.length : 0,
        dataUrlPrefix: header?.dataUrl ? header.dataUrl.slice(0, 30) : '',
      };
    });
  }

  const apiCalls = await page.evaluate(() => window.__apiCalls.map((message) => message?.data?.api).filter(Boolean));
  const filteredConsoleErrors = consoleMessages.filter((message) => message.type === 'error' && !message.text.includes('WebSocket') && !message.text.includes('[vite]'));
  const filteredConsoleWarnings = consoleMessages.filter((message) => message.type === 'warning' && !message.text.includes('WebSocket') && !message.text.includes('[vite]'));
  const report = {
    caseName,
    raw: caseDef.raw,
    initial,
    candidates,
    target,
    hover,
    selection,
    globalStats,
    depStats,
    zoom,
    pan,
    search,
    performance,
    measure,
    exportState,
    apiCalls,
    pageErrors,
    consoleErrors: filteredConsoleErrors,
    consoleWarnings: filteredConsoleWarnings,
    failedRequests,
    screenshots: [`${caseName}-loaded.png`, `${caseName}-selected.png`, ...(measure?.drag ? [`${caseName}-measure.png`] : [])],
  };
  fs.writeFileSync(path.join(outDir, `report-${caseName}.json`), JSON.stringify(report, null, 2));
  summary[caseName] = {
    target: target?.id ?? null,
    selected: selection.selectedId,
    highlightedPaths: selection.highlightedPaths,
    globalDependencyLines: selection.globalDependencyLines,
    depCanvas: depStats,
    isMixMode: initial.isMixMode,
    hasMixConfig: initial.hasMixConfig,
    performanceVisible: initial.performanceVisible,
    perfHasNoData: performance?.perfHasNoData ?? initial.perfHasNoData,
    perfHasZeroEvent: performance?.perfHasZeroEvent ?? initial.perfHasZeroEvent,
    searchResults: search?.searchResultLength ?? null,
    pageErrors: pageErrors.length,
    consoleErrors: filteredConsoleErrors.length,
    consoleWarnings: filteredConsoleWarnings.length,
  };
  await context.close();
}

/* ------------------------------ main ------------------------------ */
(async () => {
  if (!fs.existsSync(path.join(repoRoot, 'dist', 'process.js'))) {
    throw new Error('dist/process.js not found. Run `npm run compile` in the repo root first.');
  }
  fs.mkdirSync(outDir, { recursive: true });
  installVscodeMock();
  const selectedCases = caseFilter === 'all' ? Object.keys(CASES) : caseFilter.split(',').map((item) => item.trim());
  for (const caseName of selectedCases) {
    if (!CASES[caseName]) throw new Error(`Unknown case: ${caseName}`);
  }

  const serverChild = await ensureDevServer();
  const browser = await chromium.launch({ headless: true });
  const summary = {};
  const cache = new Map();
  try {
    for (const caseName of selectedCases) {
      const caseDef = CASES[caseName];
      const swimData = await parseCaseData(caseDef, cache);
      process.stdout.write(`[swim-graph-verify] running ${caseName}...\n`);
      await runCase(browser, caseName, caseDef, swimData, summary);
      process.stdout.write(`[swim-graph-verify] ${caseName}: selected=${summary[caseName].selected}, pageErrors=${summary[caseName].pageErrors}, consoleErrors=${summary[caseName].consoleErrors}\n`);
    }
  } finally {
    await browser.close();
    if (serverChild) serverChild.kill('SIGTERM');
  }
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ dataRoot, cases: summary }, null, 2));
  process.stdout.write(`${JSON.stringify({ dataRoot, outDir, cases: summary }, null, 2)}\n`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
