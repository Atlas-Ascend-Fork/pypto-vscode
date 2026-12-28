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
import { accuFilePathData } from '../../core/sqliteCache';
import { ViewServer } from '../../core/view/view-server';
import type { ProCodeKind } from '../../converter/proSwimlaneModel';
import type { ProSwimDataPackage } from '../../converter/proSwimlaneProtocol';
// 扩展进程里 ReadableStream 同时有 DOM/Node 两套类型，这里显式用 stream/web 与 swim-graph-pro-server 的 toWeb 对齐
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
export type IComApis =
  | 'askLayout'
  | 'renderLayout'
  | 'getJsonGraphData'
  | 'openSearchMode'
  | 'getHealthyReport'
  | 'getAccurancyReport'
  | 'searchAccurancySumList'
  | 'getAccurancyDetail'
  | 'getInitialData'
  | 'getSubgraph'
  | 'jumpToCodeLine'
  | 'openDiffViewer'
  | 'setFinalResult'
  | 'searchAllFunc'
  | 'innerGetSubgraph'
  | 'selectFile'
  | 'returnFuncTree'
  | 'getSprottyGraphWithLevel'
  | 'getMetadata'
  | 'getMemTraceFile'
  | 'getTimelineEvents'
  | 'getInitialMemoryData'
  | 'accuFilePathGet'
  | 'getCmpDiffListData'
  | 'getCmpErrorListData'
  | 'getTaskCmpErrorListData'
  | 'getPrecisionExceptList';
export type IComRefs = {
  CalleeMap: unknown;
  CalleeOpAttrMap: unknown;
  ComData: unknown;
  DiffComData: unknown;
  ErrorMessage: unknown;
  FuncTree: unknown;
  GlobalSearchResult: unknown;
  HealthyReport: unknown;
  AccurancyReport: unknown,
  AccurancyList: unknown,
  AccurancyDetail: unknown,
  AccuFilePath: unknown,
  CmpDiffList: unknown,
  cmpErrorList: unknown;
  taskCmpErrorList: unknown;
  precisionExceptList: unknown;
  InitComGraph: unknown;
  InitDiffComGraph: unknown;
  IDELang: unknown;
  JsonGraphData: unknown;
  LayoutResult: unknown;
  PathNodesSet: unknown;
  ReadJsonWarning: unknown;
  PathOriginMode: unknown;
  nodeErrorList: unknown;
  InitComFlag: unknown;
  SameDiffFile: unknown;
  AfterDiffData: unknown;
  JsonContent: unknown;
  Metadata: unknown;
  Timeline: unknown;
  InitMemoryTraceFlag: unknown;
  MemTraceFileFlag: unknown;
};

export interface IComViewServer extends ViewServer<IComApis, IComRefs> {
  // getInitialData :()=> Promise<void> ;
  askLayout: (message: { data: any }) => Promise<void>;
  renderLayout?: (data: any, infoStr: string) => void;
  getJsonGraphData: (message: { data: any, diffType?: 'before' | 'after' }) => Promise<void>;
  openSearchMode?: (message: { data: any }) => Promise<void>;
  setFinalResult: (message: { }) => Promise<void>;
  openDiffViewer: () => Promise<void>;
  getSubgraph: (message: { paramObj: any, query?: any }) => Promise<void>;
  searchAllFunc: (message: { data: any }) => Promise<void>;
  jumpToCodeLine: (message: { data: any }) => Promise<void>;
  getHealthyReport: () => Promise<void>;
  getAccurancyReport: () => Promise<void>;
  searchAccurancySumList: (message: { data: any }) => Promise<void>;
  getAccurancyDetail: (message: { data: any }) => Promise<void>;
  innerGetSubgraph: (message: { paramObj: any }) => Promise<void>;
  returnFuncTree: () => Promise<void>;
  selectFile: (beforeFilePath: string) => Promise<void>;
  getSprottyGraphWithLevel: (message: { data: any }) => Promise<void>;
  getMetadata: () => Promise<void>;
  getMemTraceFile: () => Promise<void>;
  getTimelineEvents: () => Promise<void>;
  getInitialMemoryData: () => Promise<void>;
  accuFilePathGet?: () => Promise<accuFilePathData | undefined>;
  getCmpDiffListData?: (data: {
    cmpCsvPath: string;
    pageSize?: number;
    startOffset?: number;
    res?: string;
    keyword?: string;
  }) => Promise<void>;
  getCmpErrorListData?: (data: {
    cmpCsvPath: string;
    comgraphPath?: string;
    pageSize?: number;
    startOffset?: number;
    keyword?: string;
    readFlag?: boolean;
    rootFuncHash?: string;
    loopInfo?: string;
  }) => Promise<void>;
  getTaskCmpErrorListData?: (data: {
    cmpCsvPath: string;
    comgraphPath: string;
    pageSize?: number;
    startOffset?: number;
    keyword?: string;
    readFlag?: boolean;
    filterWord?: { rawMagic?: string; opMagic?: string; tensorAddr?: string; symbol?: string; funchash?: string };
    rootFuncHash?: string;
    loopInfo?: string;
    pathFunchash?: string;
    leafFunchash?: string;
  }) => Promise<void>;
  getPrecisionExceptList?: (data: {
    filePath: string;
    fileName: string;
  }) => Promise<void>;
}

export type IThreeApis =
  | 'getPyCode'
  | 'switchPyFile'
  | 'checkFileExistence'
  | 'getCceCode'
  | 'pickCceFile'
  | 'confirmPendingCceSwitch'
  | 'cancelPendingCceSwitch'
  | 'applyResetDecision'
  | 'applySingleSide'
  | 'getInitialData'
  | 'askLayout'
  | 'renderLayout'
  | 'getJsonGraphData'
  | 'openSearchMode'
  | 'getHealthyReport'
  | 'getSubgraph'
  | 'jumpToCodeLine'
  | 'openDiffViewer'
  | 'setFinalResult'
  | 'searchAllFunc'
  | 'selectPassPath'
  | 'returnFuncTree'
  | 'replaceFile'
  | 'getInitialComData'
  | 'getInitialSwimData'
  | 'selectFile'
  | 'selectRunData'
  | 'singleSelectFile'
  | 'fetchVscodeState'
  | 'getPyOpmagicMap'
  | 'resolveFromCce'
  | 'resolveFromPyLine'
  | 'resolveOpsFromPyLine'
  | 'resolveOpsFromLeaf'
  | 'resolveSwimOps'
  | 'getCceLabels'
  | 'getCceFileBySubgraph'
  | 'resolveActiveLock'
  | 'stepOp'
  | 'getOpsByPyInfo'
  | 'getPyLocationByOps'
  | 'getPyFileList';
export type IThreeRefs = {
  InitFlag: unknown;
  SetThreeColumnMode: unknown;
  ColumnMode: unknown;
  FuncHashFileList: unknown;
  CompleteData: unknown;
  PyCode: unknown;
  PyOpmagicMap: unknown;
  GraphSelection: unknown;
  FourcolLoaded: unknown;
  FourcolLoadError: unknown;
  FileExistenceResult: unknown;
  CceCode: unknown;
  CceFileList: unknown;
  ResetPrompt: unknown;
  CalleeMap: unknown;
  CalleeOpAttrMap: unknown;
  ComData: unknown;
  DiffComData: unknown;
  ErrorMessage: unknown;
  FuncTree: unknown;
  GlobalSearchResult: unknown;
  HealthyReport: unknown;
  InitComGraph: unknown;
  InitDiffComGraph: unknown;
  IDELang: unknown;
  JsonGraphData: unknown;
  LayoutResult: unknown;
  PathNodesSet: unknown;
  ReadJsonWarning: unknown;
  PathOriginMode: unknown;
  nodeErrorList: unknown;
  performanceWarn: unknown;
  JsonContent: unknown;
  GetPassPath: unknown;
  returnInitPath: unknown;
  returnReplace: unknown;
  returnSwimPath: unknown,
  returnComPath: unknown,
  returnSearchPath: unknown;
  SetVscodeState: unknown;
  SwimReload: unknown;
};

export interface IThreeViewServer extends ViewServer<IThreeApis, IThreeRefs> {
  // getInitialData :()=> Promise<void> ;
  askLayout: (message: { data: any }) => Promise<void>;
  renderLayout?: (data: any, infoStr: string) => void;
  getJsonGraphData: (message: { data: any }) => Promise<void>;
  openSearchMode?: (message: { data: any }) => Promise<void>;
  setFinalResult: (message: { data: any }) => Promise<void>;
  openDiffViewer: () => Promise<void>;
  getSubgraph: (message: { paramObj: any }) => Promise<void>;
  searchAllFunc: (message: { data: any }) => Promise<void>;
  jumpToCodeLine: (message: { data: any }) => Promise<void>;
  getHealthyReport: () => Promise<void>;
  returnFuncTree: () => Promise<void>;
  fetchVscodeState: (message: {}) => Promise<void>;
}

export type ISwimApis =
  | 'getInitialData'
  | 'getOtherData'
  | 'getPerformanceInfo'
  | 'getSwimData'
  | 'getData'
  | 'bindComGraphJson'
  | 'unbindComGraph'
  | 'jumpToComGraph'
  | 'openBoundComGraph'
  | 'jumpRawMagic'
  | 'showMessage'
  | 'saveRendingMode'
  | 'changeUserCfgConnection'
  | 'changeUserCfgPerformance'
  | 'changeUserCfgIsMixMode'
  | 'getShortCutKeyCfg'
  | 'getCompressedData';
export type ISwimRefs = {
  returnSwim: unknown;
  noSwimFile: unknown;
  returnSwimData: unknown;
  bindResult: unknown;
  unbindResult: unknown;
  dataError: unknown;
  performanceWarn: unknown;
  locateNodeResult: unknown;
};
export interface ISwimViewServer extends ViewServer<ISwimApis, ISwimRefs> {
  getInitialData: () => Promise<void>;
  getData: (message: { swimDataPath: any }) => Promise<any>;
  getSwimData: (message: { swimDataPath: any }) => Promise<any>;
  getCompressedData: (message: { swimDataPath: any }) => Promise<any>;
  getOtherData: () => Promise<any>;
  getPerformanceInfo: () => Promise<any>;
  bindComGraphJson: () => Promise<void>;
  unbindComGraph: () => Promise<void>;
  jumpToComGraph: (message: { paramObj: any }) => Promise<void>;
  openBoundComGraph: () => Promise<void>;
  jumpRawMagic: (message: { paramObj: any }) => Promise<void>;
  showMessage: (message: { paramObj: any }) => Promise<void>;
  saveRendingMode: (message: { paramObj: any }) => Promise<void>;
  changeUserCfgConnection: (message: { paramObj: any }) => Promise<void>;
  changeUserCfgPerformance: (message: { paramObj: any }) => Promise<void>;
  changeUserCfgIsMixMode: (message: { paramObj: any }) => Promise<void>;
  getShortCutKeyCfg: () => Promise<any>;
}

export type ICommonApis = 'getInitialData'
  | 'setSaveDir'
  | 'checkSys'
  | 'saveFile'
  | 'checkFilePath';
export type ICommonRefs = {
  SaveDirPath: unknown;
  CheckSysResult: unknown;
  SaveFileResult: unknown;
  CheckFilePathResult: unknown;
};
export interface ICommonViewServer extends ViewServer<ICommonApis, ICommonRefs> {
  getInitialData: () => Promise<void>;
  setSaveDir: () => Promise<void>;
  checkSys: () => Promise<void>;
  saveFile: (message: { dataUrl: any, fileName?: any, filePath?: any, }) => Promise<void>;
  checkFilePath: (message: { filePath: any, }) => Promise<void>;
}

export type IControlFlowApis =
  | 'getAccurancyResult'
  | 'getPathPassResult'
  | 'getInitialData'
  | 'fetchVscodeState'
  | 'setCurAccuFilePathApi'
  | 'executeRemoteCommand';
export type IControlFlowRefs = {
  parseFlag: unknown;
  SetParsingMode: unknown;
  accurancyResult: unknown;
  pathPassResult: unknown;
};

export interface IControlFlowViewServer extends ViewServer<IControlFlowApis, IControlFlowRefs> {
  getAccurancyResult: (data: {controwFlowFilePath: string}) => Promise<void>;
  getPathPassResult: (data: {controwFlowFilePath: string}) => Promise<void>;
  setCurAccuFilePathApi: (data: {
    filePath: string;
    fileType: string;
  }) => Promise<void>;
  executeRemoteCommand: () => Promise<{ success: boolean; stdout: string; stderr: string; exitCode: number }>;
}

// 内存追踪视图服务接口
export type IMemoryTraceApis =
  | 'getMetadata'
  | 'getTimeline'
  | 'getTimelineEvents'
  | 'getEventDetail'
  | 'getBufferState'
  | 'getBufferStateAt'
  | 'searchOps'
  | 'getInitialData'
  | 'getClockList'
  | 'getEventsAtClock';

export type IMemoryTraceRefs = {
  Metadata: unknown;
  Timeline: unknown;
  BufferState: unknown;
  ErrorMessage: unknown;
  InitMemoryTraceFlag: unknown;
  ClockList: unknown;
  EventsAtClock: unknown;
};

export interface IMemoryTraceViewServer extends ViewServer<IMemoryTraceApis, IMemoryTraceRefs> {
  getMetadata: () => Promise<any>;
  getTimeline: (message: { start?: number; limit?: number }) => Promise<any[]>;
  getTimelineEvents: () => Promise<any[]>;
  getEventDetail: (message: { clock: number }) => Promise<any>;
  getBufferState: (message: { clock: number }) => Promise<any[]>;
  getBufferStateAt: (message: { clock: number }) => Promise<any[]>;
  searchOps: (message: { opMagic: number }) => Promise<any>;
  getInitialData: () => Promise<void>;
  getClockList: () => Promise<any[]>;
  getEventsAtClock: (message: { clock: number }) => Promise<any[]>;
}

export type IGmMemoryVisualApis = 'getGmMemoryVisualData' | 'reportGmMemoryVisualReady';
export type IGmMemoryVisualRefs = {
  GmMemoryVisualData: unknown;
};

export interface IGmMemoryVisualServer extends ViewServer<IGmMemoryVisualApis, IGmMemoryVisualRefs> {
  getGmMemoryVisualData: () => Promise<any>;
  reportGmMemoryVisualReady: (message: {
    tensorCount: number;
    regionCount: number;
    hasChart: boolean;
    performance?: { fingerprint: Record<string, unknown>; marks: Record<string, number>; stages: Record<string, number> };
  }) => Promise<void>;
}
export type IOpCheckApis =
  | 'getCmpDiffListData'
  | 'getPrecisionExceptList'
  | 'setCurAccuFilePathApi'
  | 'openCmpDiffComGraphApi'
  | 'getCmpErrorListData'
  | 'getTaskCmpDiffListData'
  | 'getTaskCmpErrorListData';

export type IOpCheckRefs = {
  cmpDiffList: unknown;
  precisionExceptList: unknown;
  cmpErrorList: unknown;
  taskCmpDiffList: unknown;
  taskCmpErrorList: unknown;
};

export interface IOpCheckViewServer extends ViewServer<IOpCheckApis, IOpCheckRefs> {
  getCmpDiffListData: (data: {
    cmpCsvPath: string;
    pageSize?: number;
    startOffset?: number;
    res?: string;
    keyword?: string;
  }) => Promise<void>;
  getPrecisionExceptList: (data: {
    filePath: string;
    fileName: string;
  }) => Promise<void>;
  setCurAccuFilePathApi: (data: {
    filePath: string;
    fileType: string;
  }) => Promise<void>;
  openCmpDiffComGraphApi: (data: {
    filePath: string;
    funcHash: string;
    rootFuncHash?: string;
    passName: string;
    funcMagicName: string;
  }) => Promise<void>;
  getCmpErrorListData: (data: {
    cmpCsvPath: string;
    pageSize?: number;
    startOffset?: number;
    res?: string;
    keyword?: string;
    loopInfo?: string;
  }) => Promise<void>;
  getTaskCmpDiffListData: (data: {
    cmpCsvPath: string;
    pageSize?: number;
    startOffset?: number;
    res?: string;
    keyword?: string;
    filterWord?: { rawMagic?: string; opMagic?: string; tensorAddr?: string; symbol?: string; funchash?: string };
  }) => Promise<void>;
  getTaskCmpErrorListData: (data: {
    cmpCsvPath: string;
    comgraphPath: string;
    pageSize?: number;
    startOffset?: number;
    keyword?: string;
    readFlag?: boolean;
    filterWord?: { rawMagic?: string; opMagic?: string; tensorAddr?: string; symbol?: string; funchash?: string };
    loopInfo?: string;
    pathFunchash?: string;
  }) => Promise<void>;
}

export type IWaveformApis = 'loadWaveformData' | 'getSignalChanges';
export type IWaveformRefs = {
  WaveformData: unknown;
  ErrorMessage: unknown;
};

export interface IWaveformServer extends ViewServer<IWaveformApis, IWaveformRefs> {
  loadWaveformData: () => Promise<void>;
  getSignalChanges: (message: { signalIds: string[]; startTime: number; endTime: number }) => Promise<any>;
}

export type ITaskCheckApis =
  | 'getTaskCheckList'
  | 'getTaskDetail'
  | 'getTaskCmpDiffListData'
  | 'getPrecisionExceptList'
  | 'openTaskCmpDiffComGraphApi'
  | 'openSwimGraphApi';

export type ITaskCheckRefs = {
  taskCheckList: unknown;
  taskDetail: unknown;
  taskCmpDiffList: unknown;
  precisionExceptList: unknown;
};

export interface ITaskCheckViewServer extends ViewServer<ITaskCheckApis, ITaskCheckRefs> {
  getTaskCheckList: (data: {
    outputPath: string;
  }) => Promise<void>;
  getTaskDetail: (data: {
    taskId: string;
  }) => Promise<void>;
  getTaskCmpDiffListData: (data: {
    cmpCsvPath: string;
    pageSize?: number;
    startOffset?: number;
    res?: string;
    keyword?: string;
    phaseName?: string;
    funcHash?: string;
    readFlag?: boolean;
  }) => Promise<void>;
  getPrecisionExceptList: (data: {
    filePath: string;
    fileName: string;
  }) => Promise<void>;
  openTaskCmpDiffComGraphApi: (data: {
    filePath: string;
    funcHash: string;
    passName: string;
    loopInfo?: string;
    fileType?: string;
    cmpCsvPath?: string;
    computeGraphDirPath?: string;
    flowVerifyPath?: string;
    rootFuncHash?: string;
    pathFunchash?: string;
  }) => Promise<void>;
  openSwimGraphApi: (data: {
    swimPath: string;
    seqNo: number;
    taskId: number;
  }) => Promise<void>;
}

// pypto-pro 三层泳道图视图服务（T03/T06）。前端通过 useViewServer<IProViewServer> 访问，
// 方法走流式/普通消息通道，refs 由后端 setRef 推送。
export type IProApis =
  | 'getInitialData'
  | 'getProSwimData'
  | 'getOtherData'
  | 'getCodeFile';

export type IProRefs = {
  returnSwimPro: unknown;
  noSwimFile: unknown;
  dataError: unknown;
  performanceWarn: unknown;
  proParseProgress: unknown;
};

/** 源码/CCE 文件读取结果（T05/T16 溯源页签的读文件接口契约）。 */
export interface ProCodeFileReadResult {
  file: string;
  kind: ProCodeKind;
  exists: boolean;
  /** 读取成功时的文件内容；不存在/失败时为空。 */
  content?: string;
  /** 文件超过大小上限，只返回元信息。TODO(T16)：改为分片/行区间读取。 */
  truncated?: boolean;
  error?: string;
}

export interface IProViewServer extends ViewServer<IProApis, IProRefs> {
  /** 初始数据：swimPath / 标题等元信息（经 returnSwimPro ref 推送）。 */
  getInitialData: () => Promise<void>;
  /** pro 模型分片包流（见 converter/proSwimlaneProtocol）。 */
  getProSwimData: () => Promise<NodeWebReadableStream<ProSwimDataPackage>>;
  getOtherData: () => Promise<{ swimPath: string; title: string; fileSize: number } | undefined>;
  /** 溯源页签读取单个源码/CCE 文件（T05；前端下拉列表直接取自模型 codeFiles）。 */
  getCodeFile: (message: { paramObj?: { file: string } } | { file: string }) => Promise<ProCodeFileReadResult>;
}
