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
 * pro 三层泳道图的选中联动协调器。
 * 选中集合直接取模型字段（slice.instructionIds / instruction.sliceIds / instruction.functionId /
 * slice.functionIds / function.instructionIds），依赖链则从指令级依赖图展开；不按时间重叠推断。
 */
import { nextTick, watch, type InjectionKey } from 'vue';

import type {
  ProCodeRef,
  ProDependencyAdjacency,
  ProFunctionNode,
  ProInstructionNode,
  ProSliceNode,
  ProSwimlaneModel,
  ProSwimlaneNode,
} from 'ext:/converter/proSwimlaneModel';
import { buildProDependencyAdjacency } from 'ext:/converter/proSwimlaneModel';

import type { ProChartMode } from './pro-chart-adapter';
import type { ProChartController, ProChartRegistry } from './pro-chart-controller';
import type { ProSwimlaneStore } from './pro-swimlane-store';

export interface ProChartHighlightState {
  selectedIds: Set<string>;
  relatedIds: Set<string>;
  dependencyEdges: Array<[string, string]>;
}

export interface ProSelectionComputation {
  node: ProSwimlaneNode;
  layer: 'function' | 'pipeline' | 'instruction';
  nodeId: number;
  sourceMode: ProChartMode;
  sourceTrackName: string;
  ts: number;
  dur: number;
  subcoreIndex: number;
  codeRefs: ProCodeRef[];
  pipeline: ProChartHighlightState;
  instruction: ProChartHighlightState;
  targetInstructionTracks: string[];
  targetPipelineTracks: string[];
}

interface IndexedProNode<T extends ProSwimlaneNode> {
  node: T;
  subcoreIndex: number;
  trackName: string;
  eventId: string;
}

interface ProSelectionIndex {
  functions: Map<number, IndexedProNode<ProFunctionNode>>;
  slices: Map<number, IndexedProNode<ProSliceNode>>;
  instructions: Map<number, IndexedProNode<ProInstructionNode>>;
  adjacency: ProDependencyAdjacency;
}

interface InstructionChain {
  ids: Set<number>;
  edges: Array<[number, number]>;
}

function getProcessKey(mode: ProChartMode, subcoreIndex: number): string {
  return `${mode === 'instruction' ? 'proInstruction' : 'proPipeline'}${subcoreIndex}`;
}

function getNodeId(node: ProSwimlaneNode): number | null {
  if (node.layer === 'function') {
    return node.functionId;
  }
  if (node.layer === 'pipeline') {
    return node.sliceId;
  }
  if (node.layer === 'instruction') {
    return node.instructionId;
  }
  return null;
}

function getNodeEventId(node: ProSwimlaneNode, subcoreIndex: number): string | null {
  const processKey = getProcessKey(node.layer === 'instruction' ? 'instruction' : 'pipeline', subcoreIndex);
  if (node.layer === 'function') {
    return `${processKey}@function:${node.functionId}`;
  }
  if (node.layer === 'pipeline') {
    return `${processKey}@slice:${node.sliceId}`;
  }
  if (node.layer === 'instruction') {
    return `${processKey}@instruction:${node.instructionId}`;
  }
  return null;
}

export function buildProSelectionIndex(model: ProSwimlaneModel): ProSelectionIndex {
  const functions = new Map<number, IndexedProNode<ProFunctionNode>>();
  const slices = new Map<number, IndexedProNode<ProSliceNode>>();
  const instructions = new Map<number, IndexedProNode<ProInstructionNode>>();
  model.subcores.forEach((subcore, subcoreIndex) => {
    subcore.tracks.forEach((track) => {
      track.events.forEach((node) => {
        const eventId = getNodeEventId(node, subcoreIndex);
        if (!eventId) {
          return;
        }
        if (node.layer === 'function') {
          functions.set(node.functionId, { node, subcoreIndex, trackName: track.name, eventId });
        } else if (node.layer === 'pipeline') {
          slices.set(node.sliceId, { node, subcoreIndex, trackName: track.name, eventId });
        } else if (node.layer === 'instruction') {
          instructions.set(node.instructionId, { node, subcoreIndex, trackName: track.name, eventId });
        }
      });
    });
  });
  return {
    functions,
    slices,
    instructions,
    adjacency: buildProDependencyAdjacency(model.dependencies),
  };
}

function resolveClickedNode(
  index: ProSelectionIndex,
  sourceMode: ProChartMode,
  event: any,
): IndexedProNode<ProSwimlaneNode> | null {
  const marker = String(event?.id ?? '').split('@')[1] ?? '';
  if (!marker || marker.startsWith('gap:')) {
    return null;
  }
  let entry: IndexedProNode<ProSwimlaneNode> | undefined;
  if (marker.startsWith('function:')) {
    const id = Number(marker.slice('function:'.length));
    entry = index.functions.get(id) as IndexedProNode<ProSwimlaneNode> | undefined;
  } else if (marker.startsWith('slice:')) {
    const id = Number(marker.slice('slice:'.length));
    entry = index.slices.get(id) as IndexedProNode<ProSwimlaneNode> | undefined;
  } else if (marker.startsWith('instruction:')) {
    const id = Number(marker.slice('instruction:'.length));
    entry = index.instructions.get(id) as IndexedProNode<ProSwimlaneNode> | undefined;
  }
  if (!entry) {
    return null;
  }
  if (sourceMode === 'instruction' && entry.node.layer !== 'instruction') {
    return null;
  }
  if (sourceMode === 'pipeline' && entry.node.layer === 'instruction') {
    return null;
  }
  return entry;
}

function expandInstructionChain(
  adjacency: ProDependencyAdjacency,
  startIds: number[],
  maxLevel = -1,
): InstructionChain {
  const ids = new Set<number>(startIds);
  const depthById = new Map<number, number>();
  const queue: Array<{ id: number; depth: number }> = [];
  startIds.forEach((id) => {
    depthById.set(id, 0);
    queue.push({ id, depth: 0 });
  });
  const edgeKeys = new Set<string>();
  let cursor = 0;
  while (cursor < queue.length) {
    const { id, depth } = queue[cursor++];
    if (maxLevel >= 0 && depth >= maxLevel) {
      continue;
    }
    const predecessors = adjacency.predecessors.get(id) ?? [];
    for (const predecessor of predecessors) {
      edgeKeys.add(`${predecessor}>${id}`);
      const knownDepth = depthById.get(predecessor);
      if (knownDepth === undefined || knownDepth > depth + 1) {
        ids.add(predecessor);
        depthById.set(predecessor, depth + 1);
        queue.push({ id: predecessor, depth: depth + 1 });
      }
    }
    const successors = adjacency.successors.get(id) ?? [];
    for (const successor of successors) {
      edgeKeys.add(`${id}>${successor}`);
      const knownDepth = depthById.get(successor);
      if (knownDepth === undefined || knownDepth > depth + 1) {
        ids.add(successor);
        depthById.set(successor, depth + 1);
        queue.push({ id: successor, depth: depth + 1 });
      }
    }
  }
  const edges = Array.from(edgeKeys).map((key) => {
    const [from, to] = key.split('>').map(Number);
    return [from, to] as [number, number];
  });
  return { ids, edges };
}

function mapInstructionEdgesToInstructionEvents(
  index: ProSelectionIndex,
  edges: Array<[number, number]>,
): Array<[string, string]> {
  const result = new Map<string, [string, string]>();
  for (const [fromId, toId] of edges) {
    const from = index.instructions.get(fromId);
    const to = index.instructions.get(toId);
    if (!from || !to || from.subcoreIndex !== to.subcoreIndex) {
      continue;
    }
    const key = `${from.eventId}>${to.eventId}`;
    result.set(key, [from.eventId, to.eventId]);
  }
  return Array.from(result.values());
}

function mapInstructionEdgesToPipelineEvents(
  index: ProSelectionIndex,
  edges: Array<[number, number]>,
  subcoreIndex: number,
): Array<[string, string]> {
  const result = new Map<string, [string, string]>();
  for (const [fromId, toId] of edges) {
    const from = index.instructions.get(fromId);
    const to = index.instructions.get(toId);
    if (!from || !to) {
      continue;
    }
    for (const fromSliceId of from.node.sliceIds) {
      for (const toSliceId of to.node.sliceIds) {
        if (fromSliceId === toSliceId) {
          continue;
        }
        const fromSlice = index.slices.get(fromSliceId);
        const toSlice = index.slices.get(toSliceId);
        if (!fromSlice || !toSlice) {
          continue;
        }
        if (fromSlice.subcoreIndex !== subcoreIndex || toSlice.subcoreIndex !== subcoreIndex) {
          continue;
        }
        const key = `${fromSlice.eventId}>${toSlice.eventId}`;
        result.set(key, [fromSlice.eventId, toSlice.eventId]);
      }
    }
  }
  return Array.from(result.values());
}

function aggregateSliceCodeRefs(index: ProSelectionIndex, instructionIds: number[], subcoreIndex: number): ProCodeRef[] {
  const refs: ProCodeRef[] = [];
  const seen = new Set<string>();
  instructionIds.forEach((instructionId) => {
    const entry = index.instructions.get(instructionId);
    if (!entry || entry.subcoreIndex !== subcoreIndex) {
      return;
    }
    entry.node.codeRefs.forEach((ref) => {
      const key = `${ref.file}\u0000${ref.line ?? ''}\u0000${ref.kind}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push(ref);
      }
    });
  });
  return refs;
}

function uniqueTrackNames(entries: Array<IndexedProNode<ProSwimlaneNode> | undefined>): string[] {
  const names: string[] = [];
  entries.forEach((entry) => {
    if (entry && !names.includes(entry.trackName)) {
      names.push(entry.trackName);
    }
  });
  return names;
}

function addInstructionEventIds(
  index: ProSelectionIndex,
  instructionIds: number[],
  subcoreIndex: number,
  target: Set<string>,
): void {
  instructionIds.forEach((instructionId) => {
    const entry = index.instructions.get(instructionId);
    if (entry && entry.subcoreIndex === subcoreIndex) {
      target.add(entry.eventId);
    }
  });
}

function addSliceEventIdsForInstructions(
  index: ProSelectionIndex,
  instructionIds: number[],
  subcoreIndex: number,
  target: Set<string>,
): void {
  instructionIds.forEach((instructionId) => {
    const entry = index.instructions.get(instructionId);
    if (!entry || entry.subcoreIndex !== subcoreIndex) {
      return;
    }
    entry.node.sliceIds.forEach((sliceId) => {
      const sliceEntry = index.slices.get(sliceId);
      if (sliceEntry && sliceEntry.subcoreIndex === subcoreIndex) {
        target.add(sliceEntry.eventId);
      }
    });
  });
}

export function computeProSelection(
  index: ProSelectionIndex,
  clicked: IndexedProNode<ProSwimlaneNode>,
  sourceMode: ProChartMode,
): ProSelectionComputation {
  const node = clicked.node;
  const subcoreIndex = clicked.subcoreIndex;
  const pipeline: ProChartHighlightState = { selectedIds: new Set<string>(), relatedIds: new Set<string>(), dependencyEdges: [] };
  const instruction: ProChartHighlightState = { selectedIds: new Set<string>(), relatedIds: new Set<string>(), dependencyEdges: [] };
  let codeRefs: ProCodeRef[] = [];
  let targetInstructionTracks: string[] = [];
  let targetPipelineTracks: string[] = [];

  if (node.layer === 'pipeline') {
    pipeline.selectedIds.add(clicked.eventId);
    node.functionIds.forEach((functionId) => {
      const functionEntry = index.functions.get(functionId);
      if (functionEntry && functionEntry.subcoreIndex === subcoreIndex) {
        pipeline.selectedIds.add(functionEntry.eventId);
      }
    });
    addInstructionEventIds(index, node.instructionIds, subcoreIndex, instruction.selectedIds);

    const selectedInstructions = node.instructionIds
      .map((instructionId) => index.instructions.get(instructionId))
      .filter((entry): entry is IndexedProNode<ProInstructionNode> => !!entry && entry.subcoreIndex === subcoreIndex);
    targetInstructionTracks = uniqueTrackNames(selectedInstructions);

    const chain = expandInstructionChain(index.adjacency, node.instructionIds);
    chain.ids.forEach((instructionId) => {
      const entry = index.instructions.get(instructionId);
      if (!entry || entry.subcoreIndex !== subcoreIndex) {
        return;
      }
      entry.node.sliceIds.forEach((sliceId) => {
        if (sliceId === node.sliceId) {
          return;
        }
        const sliceEntry = index.slices.get(sliceId);
        if (sliceEntry && sliceEntry.subcoreIndex === subcoreIndex) {
          pipeline.relatedIds.add(sliceEntry.eventId);
        }
      });
    });
    pipeline.dependencyEdges = mapInstructionEdgesToPipelineEvents(index, chain.edges, subcoreIndex);
    codeRefs = aggregateSliceCodeRefs(index, node.instructionIds, subcoreIndex);
  } else if (node.layer === 'instruction') {
    instruction.selectedIds.add(clicked.eventId);
    const chain = expandInstructionChain(index.adjacency, [node.instructionId]);
    chain.ids.forEach((instructionId) => {
      const entry = index.instructions.get(instructionId);
      if (entry && entry.subcoreIndex === subcoreIndex && instructionId !== node.instructionId) {
        instruction.relatedIds.add(entry.eventId);
      }
    });
    instruction.dependencyEdges = mapInstructionEdgesToInstructionEvents(index, chain.edges);

    node.sliceIds.forEach((sliceId) => {
      const sliceEntry = index.slices.get(sliceId);
      if (sliceEntry && sliceEntry.subcoreIndex === subcoreIndex) {
        pipeline.selectedIds.add(sliceEntry.eventId);
      }
    });
    if (node.functionId !== undefined) {
      const functionEntry = index.functions.get(node.functionId);
      if (functionEntry && functionEntry.subcoreIndex === subcoreIndex) {
        pipeline.selectedIds.add(functionEntry.eventId);
      }
    }
    targetPipelineTracks = uniqueTrackNames(
      node.sliceIds.map((sliceId) => index.slices.get(sliceId) as IndexedProNode<ProSwimlaneNode> | undefined),
    );
    codeRefs = node.codeRefs;
  } else if (node.layer === 'function') {
    pipeline.selectedIds.add(clicked.eventId);
    addInstructionEventIds(index, node.instructionIds, subcoreIndex, instruction.selectedIds);
    addSliceEventIdsForInstructions(index, node.instructionIds, subcoreIndex, pipeline.selectedIds);
    const instructionEntries = node.instructionIds
      .map((instructionId) => index.instructions.get(instructionId))
      .filter((entry): entry is IndexedProNode<ProInstructionNode> => !!entry && entry.subcoreIndex === subcoreIndex);
    targetInstructionTracks = uniqueTrackNames(instructionEntries);
    codeRefs = node.codeRefs;
  }

  return {
    node,
    layer: node.layer as 'function' | 'pipeline' | 'instruction',
    nodeId: getNodeId(node) ?? 0,
    sourceMode,
    sourceTrackName: clicked.trackName,
    ts: node.ts,
    dur: node.dur,
    subcoreIndex,
    codeRefs,
    pipeline,
    instruction,
    targetInstructionTracks,
    targetPipelineTracks,
  };
}

function setSelectionSet(target: Set<string>, source: Set<string>): void {
  target.clear();
  source.forEach((id) => target.add(id));
}

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export interface ProSelectionCoordinator {
  handleChartSelect: (mode: ProChartMode, event: any, processKey?: string) => void;
  clearSelection: () => void;
}

export const proSelectionCoordinatorKey: InjectionKey<ProSelectionCoordinator> = Symbol('proSelectionCoordinator');

export function createProSelectionCoordinator(
  store: ProSwimlaneStore,
  registry: ProChartRegistry,
): ProSelectionCoordinator {
  let modelForIndex: ProSwimlaneModel | null = null;
  let indexCache: ProSelectionIndex | null = null;
  let activeSelection: ProSelectionComputation | null = null;
  let selectionToken = 0;

  const getIndex = (model: ProSwimlaneModel): ProSelectionIndex => {
    if (indexCache && modelForIndex === model) {
      return indexCache;
    }
    modelForIndex = model;
    indexCache = buildProSelectionIndex(model);
    return indexCache;
  };

  const getControllers = (): ProChartController[] => {
    const controllers: ProChartController[] = [];
    const pipeline = registry.pipeline.value;
    const instruction = registry.instruction.value;
    if (pipeline) {
      controllers.push(pipeline);
    }
    if (instruction) {
      controllers.push(instruction);
    }
    return controllers;
  };

  const applySelectionToController = (
    controller: ProChartController,
    selection: ProSelectionComputation,
  ): void => {
    const chartState = controller.mode === 'pipeline' ? selection.pipeline : selection.instruction;
    const proSelection = controller.coreState.proSelection;
    proSelection.active = true;
    proSelection.channelSubcoreIndex = selection.node.layer === 'function' ? -1 : selection.subcoreIndex;
    setSelectionSet(proSelection.selectedIds, chartState.selectedIds);
    setSelectionSet(proSelection.relatedIds, chartState.relatedIds);
    controller.coreState.proDependencyEdges.value = controller.mode === selection.sourceMode
      ? chartState.dependencyEdges
      : [];

    if (controller.mode === selection.sourceMode) {
      const found = controller.getNodeEvent(selection.node);
      if (found) {
        controller.session.selectEvent(found.event, found.processKey, true, true, false, true);
      }
    } else {
      const currentProcessKey = controller.coreState.selectedEvent.value?.pid
        ?? getProcessKey(controller.mode, selection.subcoreIndex);
      controller.session.selectEvent(null, currentProcessKey, false, true, false, true);
    }
    setSelectionSet(controller.coreState.highlightedPaths, chartState.relatedIds);
    controller.refreshSelectionRendering();
  };

  const applySelectionToControllers = (selection: ProSelectionComputation): void => {
    getControllers().forEach((controller) => applySelectionToController(controller, selection));
  };

  const waitForChart = async (mode: ProChartMode, token: number): Promise<ProChartController | null> => {
    for (let attempt = 0; attempt < 24; attempt++) {
      await nextTick();
      const controller = registry.get(mode);
      if (controller) {
        await waitForNextFrame();
        return token === selectionToken ? controller : null;
      }
      await waitForNextFrame();
    }
    return null;
  };

  const focusSelection = async (selection: ProSelectionComputation, token: number): Promise<void> => {
    if (token !== selectionToken) {
      return;
    }
    const targetMode: ProChartMode = selection.sourceMode === 'pipeline' ? 'instruction' : 'pipeline';
    const targetController = await waitForChart(targetMode, token);
    if (!targetController || token !== selectionToken) {
      return;
    }
    applySelectionToController(targetController, selection);
    const targetProcessKey = getProcessKey(targetMode, selection.subcoreIndex);
    await targetController.setProcessExpanded(targetProcessKey, true);
    if (token !== selectionToken) {
      return;
    }
    const trackNames = targetMode === 'pipeline'
      ? selection.targetPipelineTracks
      : selection.targetInstructionTracks;
    const targetTrackName = trackNames[0];
    if (targetTrackName) {
      targetController.scrollToThreadName(targetProcessKey, targetTrackName);
    }
    targetController.refreshSelectionRendering();

    const sourceController = registry.get(selection.sourceMode);
    if (sourceController) {
      const sourceProcessKey = getProcessKey(selection.sourceMode, selection.subcoreIndex);
      await sourceController.setProcessExpanded(sourceProcessKey, true);
      if (token !== selectionToken) {
        return;
      }
      sourceController.scrollToThreadName(sourceProcessKey, selection.sourceTrackName);
      sourceController.refreshSelectionRendering();
    }

    const focusController = registry.get(selection.sourceMode) ?? registry.get(targetMode);
    focusController?.ensureTimeRangeVisible(selection.ts, selection.ts + selection.dur);
    if (token !== selectionToken) {
      return;
    }
    await nextTick();
    targetController.refreshSelectionRendering();
  };

  const handleChartSelect = (mode: ProChartMode, event: any, _processKey?: string): void => {
    const model = store.model.value;
    if (!model) {
      clearSelection();
      return;
    }
    const index = getIndex(model);
    const clicked = resolveClickedNode(index, mode, event);
    if (!clicked) {
      clearSelection();
      return;
    }
    const selection = computeProSelection(index, clicked, mode);
    const token = ++selectionToken;
    activeSelection = selection;
    store.selectNode(clicked.node, selection.codeRefs);

    const targetMode: ProChartMode = mode === 'pipeline' ? 'instruction' : 'pipeline';
    if (targetMode === 'instruction' && !store.viewState.instructionExpanded) {
      store.setInstructionExpanded(true);
    }
    if (targetMode === 'pipeline' && !store.viewState.pipelineExpanded) {
      store.setPipelineExpanded(true);
    }

    applySelectionToControllers(selection);
    void focusSelection(selection, token);
  };

  const clearSelection = (): void => {
    if (!activeSelection && !store.selection.value) {
      return;
    }
    selectionToken++;
    activeSelection = null;
    getControllers().forEach((controller) => {
      const proSelection = controller.coreState.proSelection;
      proSelection.active = false;
      proSelection.channelSubcoreIndex = -1;
      proSelection.selectedIds.clear();
      proSelection.relatedIds.clear();
      controller.coreState.proDependencyEdges.value = null;
      const currentProcessKey = controller.coreState.selectedEvent.value?.pid
        ?? getProcessKey(controller.mode, 0);
      controller.session.selectEvent(null, currentProcessKey, false, true, false, true);
      controller.coreState.highlightedPaths.clear();
      controller.refreshSelectionRendering();
    });
    store.setSelection(null);
  };

  watch(store.model, (model, previous) => {
    if (previous && previous !== model) {
      clearSelection();
    }
  });

  watch(
    () => [registry.pipeline.value, registry.instruction.value],
    () => {
      if (!activeSelection) {
        return;
      }
      const selection = activeSelection;
      const token = selectionToken;
      applySelectionToControllers(selection);
      void focusSelection(selection, token);
    },
  );

  return { handleChartSelect, clearSelection };
}
