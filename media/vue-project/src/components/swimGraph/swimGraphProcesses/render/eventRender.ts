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
import { eventTextSize, getFontStyle } from '../../swimGraphUtils';
import { Dependencies, createHatchFill } from './utils';

export const ARROW_WIDTH = 12;

export class EventRender {
  deps: Dependencies;
  private hatchPattern: CanvasPattern | null = null;
  private hatchThemeKey = '';

  constructor(dependencies: Dependencies) {
    this.deps = dependencies;
  }

  private getHatchPattern(ctx: CanvasRenderingContext2D, isDimmed = false): CanvasPattern | null {
    const isDark = this.deps.isDarkTheme?.value ?? true;
    const themeKey = `${isDark ? 'dark' : 'light'}-${isDimmed ? 'dim' : 'normal'}`;
    if (this.hatchPattern && this.hatchThemeKey === themeKey) {
      return this.hatchPattern;
    }
    const hatchColor = (isDimmed ? this.deps.colorCfg?.aicpuHatchNoColor : this.deps.colorCfg?.aicpuHatchColor)
      || (isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.2)');
    this.hatchPattern = createHatchFill(ctx, isDark, hatchColor);
    this.hatchThemeKey = themeKey;
    return this.hatchPattern;
  }

  drawEvent(eventDatas: any, ctx: CanvasRenderingContext2D, isDimmed = false, isPinned = false) {
    const { viewState, colorCfg } = this.deps;
    const devicePixelRatio = window.devicePixelRatio || 1;
    // 当偏移量过大时，Canvas的float32变换矩阵会出现精度丢失，导致图形抖动或消失，此时切换到js手动计算坐标的高精度模式。
    const useHighPrecision = Math.abs(viewState.pixelOffsetX) > 100000;
    ctx.save();
    if (useHighPrecision) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.setTransform(viewState.pixelScale, 0, 0, devicePixelRatio, viewState.pixelOffsetX, 0);
    }
    
    // pro 选中边框独立于 x/y 各向异性变换，始终按固定 CSS 像素线宽绘制，
    // 并放到填充/functionSegments/hatch 之后，避免被事件内部色带遮住。
    const independentStroke = !!this.deps.proSelection?.active;
    const independentStrokes: Array<{ x: number; y: number; w: number; h: number; color: string }> = [];
    let hatchPattern: CanvasPattern | null | undefined;
    const hatchRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    // 连续同色事件复用 fillStyle，矩形直接走 fillRect。
    let lastFillStyle: string | null = null;
    for (const drawData of eventDatas) {
      if (!drawData) {
        continue;
      }
      
      const isZeroDuration = drawData.duration === 0;

      if (isZeroDuration) {
        const arrowColor = isDimmed ? colorCfg.eventRectNoColor : drawData.rectColor;
        const arrowDrawData = { ...drawData, rectColor: arrowColor };
        this.drawArrowUp(arrowDrawData, ctx, useHighPrecision, isPinned);
        continue;
      }

      let width: number;
      if (drawData.eventWidth < viewState.minWidth) {
        width = viewState.minWidth;
      } else {
        width = drawData.eventWidth;
      }

      const fillStyle = isDimmed ? colorCfg.eventRectNoColor : drawData.rectColor;
      if (fillStyle !== lastFillStyle) {
        ctx.fillStyle = fillStyle;
        lastFillStyle = fillStyle;
      }
      if (useHighPrecision) {
        const x = drawData.rectX * viewState.pixelScale + viewState.pixelOffsetX;
        const y = isPinned ? drawData.pinnedEventY * devicePixelRatio : drawData.rectY * devicePixelRatio;
        ctx.fillRect(x, y, width * viewState.pixelScale, drawData.height * devicePixelRatio);
      } else {
        const drawY = isPinned ? drawData.pinnedEventY : drawData.rectY;
        ctx.fillRect(drawData.rectX, drawY, width, drawData.height);
      }
      if (drawData.strokeColor) {
        if (independentStroke) {
          const drawY = isPinned ? drawData.pinnedEventY : drawData.rectY;
          independentStrokes.push({
            x: drawData.rectX * viewState.pixelScale + viewState.pixelOffsetX,
            y: drawY * devicePixelRatio,
            w: width * viewState.pixelScale,
            h: drawData.height * devicePixelRatio,
            color: drawData.strokeColor,
          });
        } else if (width * viewState.scale > 10) {
          ctx.strokeStyle = drawData.strokeColor;
          ctx.beginPath();
          if (useHighPrecision) {
            const x = drawData.rectX * viewState.pixelScale + viewState.pixelOffsetX;
            const y = isPinned ? drawData.pinnedEventY * devicePixelRatio : drawData.rectY * devicePixelRatio;
            ctx.rect(x, y, width * viewState.pixelScale, drawData.height * devicePixelRatio);
          } else {
            const drawY = isPinned ? drawData.pinnedEventY : drawData.rectY;
            ctx.rect(drawData.rectX, drawY, width, drawData.height);
          }
          ctx.stroke();
        }
      }
      const functionSegments = drawData.functionSegments;
      if (Array.isArray(functionSegments) && functionSegments.length > 0) {
        const renderStart = drawData.renderStartTime;
        const renderEnd = drawData.renderEndTime;
        if (Number.isFinite(renderStart) && Number.isFinite(renderEnd) && renderEnd > renderStart) {
          const segmentState = drawData.stripState === 'light' ? 'light' : 'base';
          const stripHeight = Math.max(2, Math.min(4, drawData.height * 0.25));
          for (const segment of functionSegments) {
            const start = Math.max(segment.startTime, renderStart);
            const end = Math.min(segment.endTime, renderEnd);
            if (!(end > start)) {
              continue;
            }
            const segmentX = drawData.rectX + ((start - renderStart) / (renderEnd - renderStart)) * width;
            const segmentWidth = ((end - start) / (renderEnd - renderStart)) * width;
            if (!(segmentWidth > 0)) {
              continue;
            }
            if (isDimmed || drawData.stripState === 'dim') {
              ctx.fillStyle = colorCfg.eventRectNoColor;
            } else {
              const themeColor = this.deps.isDarkTheme?.value ? segment.color?.dark : segment.color?.light;
              ctx.fillStyle = themeColor?.[segmentState] ?? drawData.rectColor;
            }
            if (useHighPrecision) {
              const drawY = isPinned ? drawData.pinnedEventY : drawData.rectY;
              ctx.fillRect(
                segmentX * viewState.pixelScale + viewState.pixelOffsetX,
                (drawY + drawData.height - stripHeight) * devicePixelRatio,
                segmentWidth * viewState.pixelScale,
                stripHeight * devicePixelRatio,
              );
            } else {
              const drawY = isPinned ? drawData.pinnedEventY : drawData.rectY;
              ctx.fillRect(segmentX, drawY + drawData.height - stripHeight, segmentWidth, stripHeight);
            }
          }
        }
        lastFillStyle = null;
      }
      if (drawData.isAicpu) {
        if (hatchPattern === undefined) {
          hatchPattern = this.getHatchPattern(ctx, isDimmed);
        }
        if (hatchPattern) {
          hatchRects.push({
            x: drawData.rectX * viewState.pixelScale + viewState.pixelOffsetX,
            y: (isPinned ? drawData.pinnedEventY : drawData.rectY) * devicePixelRatio,
            w: width * viewState.pixelScale,
            h: drawData.height * devicePixelRatio,
          });
        }
      }
    }
    if (hatchRects.length > 0 && hatchPattern) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = hatchPattern;
      for (const rect of hatchRects) {
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.restore();
    }
    if (independentStrokes.length > 0) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.lineWidth = devicePixelRatio;
      for (const stroke of independentStrokes) {
        ctx.strokeStyle = stroke.color;
        ctx.beginPath();
        ctx.rect(stroke.x, stroke.y, stroke.w, stroke.h);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  drawEventText(drawDatas: any, ctx: CanvasRenderingContext2D, isDimmed = false, isPinned = false) {
    const { colorCfg } = this.deps;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const { show, text, textX, textY, fontColor, pinnedTextY } of drawDatas) {
      if (!show || !text) { continue }
      ctx.fillStyle = isDimmed ? colorCfg.eventFontNoColor : fontColor;
      ctx.font = getFontStyle(eventTextSize);
      ctx.fillText(text, textX, isPinned ? pinnedTextY : textY);
    }

    ctx.restore();
  }

  drawFlagLine(ctx: CanvasRenderingContext2D, color: string, drawX: number, lineTo: number) {
    const devicePixelRatioVlaue = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1 * devicePixelRatioVlaue;
    ctx.beginPath();
    ctx.moveTo(drawX, 0);
    ctx.lineTo(drawX, lineTo);
    ctx.stroke();
    ctx.restore();
  }

  drawArrowUp(drawData: any, ctx: CanvasRenderingContext2D, useHighPrecision: boolean, isPinned: boolean) {
    const { viewState } = this.deps;
    const devicePixelRatio = window.devicePixelRatio || 1;

    ctx.save();
    ctx.fillStyle = drawData.rectColor;
    ctx.beginPath();

    if (useHighPrecision) {
      const scale = viewState.pixelScale;
      const offsetX = viewState.pixelOffsetX;
      const baseY = isPinned ? drawData.pinnedEventY : drawData.rectY;
      const tipY = baseY * devicePixelRatio;
      const bottomY = (baseY + drawData.height) * devicePixelRatio;
      const centerX = ((drawData.rectX + (drawData.eventWidth / 2)) * scale) + offsetX;
      const halfWidth = (ARROW_WIDTH / 2) * devicePixelRatio;
      const shoulderY = bottomY - ((drawData.height / 3) * devicePixelRatio);

      ctx.moveTo(centerX, tipY);
      ctx.lineTo(centerX - halfWidth, bottomY);
      ctx.lineTo(centerX, shoulderY);
      ctx.lineTo(centerX + halfWidth, bottomY);
      ctx.lineTo(centerX, tipY);
    } else {
      const baseY = isPinned ? drawData.pinnedEventY : drawData.rectY;
      const tipY = baseY;
      const bottomY = baseY + drawData.height;
      const centerX = drawData.rectX + (drawData.eventWidth / 2);
      const halfWidth = (ARROW_WIDTH / 2) / viewState.scale;
      const shoulderY = bottomY - (drawData.height / 3);

      ctx.moveTo(centerX, tipY);
      ctx.lineTo(centerX - halfWidth, bottomY);
      ctx.lineTo(centerX, shoulderY);
      ctx.lineTo(centerX + halfWidth, bottomY);
      ctx.lineTo(centerX, tipY);
    }

    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}