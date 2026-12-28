<!--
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
 -->
<template>
  <div class="pro-trace-panel">
    <!-- 溯源内容：源码/CCE 互斥切换 + 文件下拉（取自模型 codeFiles） -->
    <div class="pro-trace-header">
      <div class="pro-trace-kind">
        <button
          type="button"
          class="pro-kind-btn"
          :class="{ 'is-active': kind === 'source' }"
          :aria-pressed="kind === 'source'"
          @click="switchKind('source')"
        >
          {{ $t('proSwimGraph.traceSource') }}
        </button>
        <button
          type="button"
          class="pro-kind-btn"
          :class="{ 'is-active': kind === 'cce' }"
          :aria-pressed="kind === 'cce'"
          @click="switchKind('cce')"
        >
          {{ $t('proSwimGraph.traceCce') }}
        </button>
      </div>
      <div
        ref="fileDropdownRef"
        class="pro-trace-file-dropdown"
        @focusout="handleFileFocusOut"
      >
        <button
          ref="fileButtonRef"
          type="button"
          class="pro-trace-file-button"
          :class="{ 'is-open': fileMenuOpen }"
          :disabled="files.length === 0"
          :data-file="selectedFile ?? ''"
          :title="selectedFile ?? ''"
          :aria-label="selectedFile ?? $t('proSwimGraph.traceEmpty')"
          aria-haspopup="listbox"
          aria-controls="pro-trace-file-menu"
          :aria-expanded="fileMenuOpen"
          @mousedown.prevent
          @click="toggleFileMenu"
          @keydown="handleFileButtonKeydown"
        >
          <span class="pro-trace-file-name">{{ selectedFileName }}</span>
          <d-icon
            :name="fileMenuOpen ? 'icon-chevron-up-2' : 'icon-chevron-down-2'"
            size="14px"
            color="var(--devui-overlay-icon)"
          ></d-icon>
        </button>
        <div
          v-if="fileMenuOpen"
          ref="fileMenuRef"
          id="pro-trace-file-menu"
          class="pro-trace-file-menu"
          role="listbox"
          :aria-label="selectedFile ?? $t('proSwimGraph.traceEmpty')"
          @keydown="handleFileMenuKeydown"
        >
          <button
            v-for="file in files"
            :key="file.file"
            type="button"
            class="pro-trace-file-option"
            :class="{ 'is-selected': file.file === selectedFile }"
            role="option"
            :aria-selected="file.file === selectedFile"
            :aria-label="file.file"
            :title="file.file"
            :data-file="file.file"
            @mousedown.prevent
            @click="selectFile(file)"
          >
            {{ getFileName(file.file) }}
          </button>
        </div>
      </div>
    </div>
    <div class="pro-trace-body">
      <div class="pro-trace-editor-card">
        <div class="pro-trace-editor-chrome">
          <span
            class="pro-trace-editor-file"
            :title="selectedFile ?? ''"
            :aria-label="selectedFile ?? ''"
          >{{ selectedFileName }}</span>
        </div>
        <div v-if="files.length === 0" class="pro-trace-empty">{{ $t('proSwimGraph.traceEmpty') }}</div>
        <div v-else-if="fileError" class="pro-trace-empty">{{ fileError }}</div>
        <div v-else-if="fileLoading" class="pro-trace-empty">{{ $t('proSwimGraph.traceLoading') }}</div>
        <div v-else ref="editorRef" class="pro-trace-editor"></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import * as monaco from 'monaco-editor';
import type { ProCodeFile } from 'ext:/converter/proSwimlaneModel';
import { proSwimlaneStoreKey, proTraceServerKey } from '../service/pro-swimlane-store';

const store = inject(proSwimlaneStoreKey);
const server = inject(proTraceServerKey);

const kind = ref<'source' | 'cce'>('source');
const selectedFile = ref<string | null>(null);
const fileLoading = ref(false);
const fileError = ref('');
const editorRef = ref<HTMLDivElement | null>(null);
const fileMenuOpen = ref(false);
const fileDropdownRef = ref<HTMLDivElement | null>(null);
const fileButtonRef = ref<HTMLButtonElement | null>(null);
const fileMenuRef = ref<HTMLDivElement | null>(null);

let editor: monaco.editor.IStandaloneCodeEditor | null = null;
let lineDecorations: string[] = [];

// 文件列表按路径去重，避免同一源码在模型中出现多次。
const files = computed<ProCodeFile[]>(() => {
  const seen = new Set<string>();
  return (store?.model.value?.codeFiles ?? []).filter((file) => {
    if (file.kind !== kind.value || seen.has(file.file)) {
      return false;
    }
    seen.add(file.file);
    return true;
  });
});

const getFileName = (file: string): string => file.split(/[\\/]/).pop() || file;

const selectedFileName = computed(() => (selectedFile.value ? getFileName(selectedFile.value) : ''));

// TODO(T17)：完整高亮规则 —— 函数节点→函数源码行；指令节点→指令源码/CCE 行；
// 流水切片→切片内所有指令的代码行（可能跨多个文件，当前 selection.codeRefs 对切片为空，
// 需按 slice.instructionIds 反查指令节点再聚合）。骨架先按"当前文件内命中的 codeRefs 行"高亮。
const highlightLines = computed<number[]>(() => {
  const selection = store?.selection.value;
  const file = selectedFile.value;
  if (!selection || !file) {
    return [];
  }
  return selection.codeRefs.filter((ref) => ref.file === file && ref.line !== null).map((ref) => ref.line as number);
});

const renderEditor = (code: string, file: string) => {
  if (!editorRef.value) {
    nextTick(() => renderEditor(code, file));
    return;
  }
  if (editor) {
    editor.dispose();
    editor = null;
  }
  const language = file.toLowerCase().endsWith('.py') ? 'python' : 'cpp';
  editor = monaco.editor.create(editorRef.value, {
    value: code,
    language,
    automaticLayout: true,
    readOnly: true,
    // TODO(T16)：跟随主题切换（暗/亮），当前按全局 isAscDark 初始化
    theme: (window as any).isAscDark === false ? 'vs' : 'vs-dark',
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    wordWrap: 'on',
    wrappingIndent: 'indent',
    scrollBeyondLastColumn: 0,
    fontSize: 11,
    lineHeight: 15,
    folding: true,
    showFoldingControls: 'always',
    glyphMargin: false,
    lineNumbersMinChars: 3,
    overviewRulerLanes: 0,
    hideCursorInOverviewRuler: true,
    scrollbar: {
      verticalScrollbarSize: 8,
      horizontal: 'hidden',
      useShadows: false,
    },
    padding: {
      top: 2,
      bottom: 4,
    },
  });
  applyHighlight();
};

const applyHighlight = () => {
  if (!editor) {
    return;
  }
  const decorations = highlightLines.value.map((line) => ({
    range: new monaco.Range(line, 1, line, 1),
    options: { isWholeLine: true, className: 'pro-trace-highlight-line' },
  }));
  lineDecorations = editor.deltaDecorations(lineDecorations, decorations);
};

const loadFile = async () => {
  const file = selectedFile.value;
  if (!file || !server) {
    return;
  }
  fileLoading.value = true;
  fileError.value = '';
  try {
    const result = await server.getCodeFile({ paramObj: { file } });
    if (!result.exists) {
      fileError.value = result.error ?? `${file}`;
      return;
    }
    renderEditor(result.content ?? '', result.file);
  } finally {
    fileLoading.value = false;
  }
};

const getFileOptions = (): HTMLButtonElement[] =>
  Array.from(fileMenuRef.value?.querySelectorAll<HTMLButtonElement>('.pro-trace-file-option') ?? []);

const focusFileOption = (index: number): void => {
  const options = getFileOptions();
  if (!options.length) {
    return;
  }
  const target = options[Math.min(Math.max(index, 0), options.length - 1)];
  target?.focus();
};

const closeFileMenu = (restoreFocus = false): void => {
  fileMenuOpen.value = false;
  if (restoreFocus) {
    fileButtonRef.value?.focus();
  }
};

const openFileMenu = (): void => {
  if (!files.value.length) {
    return;
  }
  fileMenuOpen.value = true;
  nextTick(() => {
    focusFileOption(files.value.findIndex((file) => file.file === selectedFile.value));
  });
};

const toggleFileMenu = (): void => {
  if (fileMenuOpen.value) {
    closeFileMenu(true);
    return;
  }
  openFileMenu();
};

const handleFileButtonKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    openFileMenu();
    return;
  }
  if (event.key === 'Escape' && fileMenuOpen.value) {
    event.preventDefault();
    closeFileMenu(true);
  }
};

const handleFileMenuKeydown = (event: KeyboardEvent): void => {
  const options = getFileOptions();
  if (!options.length) {
    return;
  }
  const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    focusFileOption(currentIndex + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    focusFileOption(currentIndex - 1);
  } else if (event.key === 'Home') {
    event.preventDefault();
    focusFileOption(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    focusFileOption(options.length - 1);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeFileMenu(true);
  }
};

const handleFileFocusOut = (): void => {
  nextTick(() => {
    if (fileMenuOpen.value && !fileDropdownRef.value?.contains(document.activeElement)) {
      fileMenuOpen.value = false;
    }
  });
};

const selectFile = (file: ProCodeFile): void => {
  selectedFile.value = file.file;
  closeFileMenu(true);
};

const handleDocumentPointerDown = (event: PointerEvent): void => {
  if (!fileMenuOpen.value) {
    return;
  }
  const target = event.target;
  if (target instanceof Node && fileDropdownRef.value?.contains(target)) {
    return;
  }
  fileMenuOpen.value = false;
};

const switchKind = (next: 'source' | 'cce') => {
  if (kind.value === next) {
    return;
  }
  closeFileMenu();
  kind.value = next;
  selectedFile.value = files.value[0]?.file ?? null;
};

watch(files, (list) => {
  if (!list.length) {
    fileMenuOpen.value = false;
  }
  if (!list.some((file) => file.file === selectedFile.value)) {
    selectedFile.value = list[0]?.file ?? null;
  }
}, { immediate: true });

watch(selectedFile, () => {
  loadFile();
}, { immediate: true });

// 选中节点变化 → 重新计算并应用当前文件的行高亮（未选中时清除）
watch(() => store?.selection.value, () => {
  applyHighlight();
});

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown, true);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
  if (editor) {
    editor.dispose();
    editor = null;
  }
});
</script>

<style scoped>
.pro-trace-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.pro-trace-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px 20px;
}

.pro-trace-kind {
  display: flex;
  flex: 0 0 auto;
  height: 28px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--devui-tab-bg);
}

.pro-kind-btn {
  height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: 0;
  background: transparent;
  color: var(--devui-text);
  font-size: 12px;
  line-height: 28px;
  cursor: pointer;
}

.pro-kind-btn:hover:not(.is-active) {
  background: var(--devui-button-group-bg);
  color: var(--devui-text);
}

.pro-kind-btn.is-active {
  background: var(--devui-button-group-bg);
  color: var(--devui-text);
  font-weight: 500;
}

.pro-kind-btn:focus-visible {
  outline: 1px solid var(--devui-text);
  outline-offset: -2px;
}

.pro-trace-file-dropdown {
  position: relative;
  flex: 0 0 auto;
  width: 55%;
  min-width: 0;
  margin-left: auto;
}

.pro-trace-file-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 3px;
  background: var(--devui-button-group-bg);
  color: var(--devui-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
}

.pro-trace-file-button:disabled {
  color: var(--devui-disabled-text);
  cursor: default;
}

.pro-trace-file-button:focus-visible {
  outline: 1px solid var(--devui-text);
  outline-offset: 2px;
  border-radius: 2px;
}

.pro-trace-file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding-right: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pro-trace-file-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 30;
  width: 280px;
  max-width: calc(100vw - 48px);
  max-height: 240px;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--devui-split-line);
  border-radius: 8px;
  background: var(--devui-select-bg, var(--devui-card-bg));
  box-shadow: var(--devui-select-shadow);
  box-sizing: border-box;
}

.pro-trace-file-option {
  display: block;
  width: 100%;
  padding: 7px 10px;
  overflow: hidden;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--devui-text);
  font-size: 13px;
  line-height: 20px;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.pro-trace-file-option:hover,
.pro-trace-file-option:focus-visible,
.pro-trace-file-option.is-selected {
  background: var(--devui-button-group-bg);
  outline: none;
}

.pro-trace-file-option.is-selected {
  font-weight: 500;
}

.pro-trace-body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.pro-trace-editor-card {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--devui-split-line);
  border-radius: 10px;
  background: var(--devui-swim-global-bg, #1e1e1e);
}

.pro-trace-editor-chrome {
  display: flex;
  flex: 0 0 28px;
  align-items: center;
  min-width: 0;
  padding: 0 12px;
  border-bottom: 1px solid var(--devui-split-line);
  background: var(--devui-card-bg);
  background: color-mix(in srgb, var(--devui-text) 12%, var(--devui-swim-global-bg, #1e1e1e));
}

.pro-trace-editor-file {
  min-width: 0;
  overflow: hidden;
  color: var(--devui-text);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pro-trace-empty {
  flex: 1;
  min-height: 0;
  padding: 16px 12px;
  overflow: auto;
  color: var(--devui-secondary-text);
}

.pro-trace-editor {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
}
</style>

<style>
.pro-trace-highlight-line {
  background: rgba(49, 122, 247, 0.35);
}
</style>