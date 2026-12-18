import type {
  ISeriesPrimitive,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  Time,
  SeriesType,
} from 'lightweight-charts';
import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type { SupportResistanceZone } from './supportResistance';

interface RenderedZoneRect {
  type: 'resistance' | 'support';
  rank: 1 | 2;
  x1: number;
  yTop: number;
  yBottom: number;
  label: string;
}

function formatZonePrice(val: number): string {
  if (val >= 1000) {
    return Math.round(val).toLocaleString();
  }
  return val.toFixed(2).replace(/\.00$/, '');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

class SRZonesPaneRenderer implements IPrimitivePaneRenderer {
  private _rects: RenderedZoneRect[];
  private _isDarkMode: boolean;

  constructor(rects: RenderedZoneRect[], isDarkMode: boolean) {
    this._rects = rects;
    this._isDarkMode = isDarkMode;
  }

  draw(target: CanvasRenderingTarget2D): void {
    if (this._rects.length === 0) return;

    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const { width, height } = scope.mediaSize;

      ctx.save();

      for (const rect of this._rects) {
        const yTop = Math.min(rect.yTop, rect.yBottom);
        const yBottom = Math.max(rect.yTop, rect.yBottom);
        if (yBottom < 0 || yTop > height) continue;

        const drawTop = Math.max(0, yTop);
        const drawBottom = Math.min(height, yBottom);
        const bandHeight = Math.max(2, drawBottom - drawTop);
        const x1 = Math.max(0, Math.min(width, rect.x1));
        const bandWidth = width - x1;
        if (bandWidth <= 2) continue;

        const isResistance = rect.type === 'resistance';
        const isPrimary = rect.rank === 1;

        let fillColor: string;
        let borderColor: string;
        let textColor: string;
        let pillBg: string;

        if (isResistance) {
          if (this._isDarkMode) {
            fillColor = isPrimary ? 'rgba(239, 68, 68, 0.16)' : 'rgba(239, 68, 68, 0.10)';
            borderColor = isPrimary ? 'rgba(248, 113, 113, 0.55)' : 'rgba(248, 113, 113, 0.35)';
            textColor = isPrimary ? '#fca5a5' : '#f87171';
            pillBg = isPrimary ? 'rgba(69, 10, 10, 0.80)' : 'rgba(69, 10, 10, 0.65)';
          } else {
            fillColor = isPrimary ? 'rgba(239, 68, 68, 0.13)' : 'rgba(239, 68, 68, 0.08)';
            borderColor = isPrimary ? 'rgba(239, 68, 68, 0.48)' : 'rgba(239, 68, 68, 0.30)';
            textColor = isPrimary ? '#b91c1c' : '#dc2626';
            pillBg = isPrimary ? 'rgba(254, 242, 242, 0.90)' : 'rgba(254, 242, 242, 0.78)';
          }
        } else {
          if (this._isDarkMode) {
            fillColor = isPrimary ? 'rgba(16, 185, 129, 0.16)' : 'rgba(16, 185, 129, 0.10)';
            borderColor = isPrimary ? 'rgba(52, 211, 153, 0.55)' : 'rgba(52, 211, 153, 0.35)';
            textColor = isPrimary ? '#6ee7b7' : '#34d399';
            pillBg = isPrimary ? 'rgba(6, 78, 59, 0.80)' : 'rgba(6, 78, 59, 0.65)';
          } else {
            fillColor = isPrimary ? 'rgba(16, 185, 129, 0.13)' : 'rgba(16, 185, 129, 0.08)';
            borderColor = isPrimary ? 'rgba(16, 185, 129, 0.48)' : 'rgba(16, 185, 129, 0.30)';
            textColor = isPrimary ? '#047857' : '#059669';
            pillBg = isPrimary ? 'rgba(236, 253, 245, 0.90)' : 'rgba(236, 253, 245, 0.78)';
          }
        }

        // 1. 半透明色塊
        ctx.fillStyle = fillColor;
        ctx.fillRect(x1, drawTop, bandWidth, bandHeight);

        // 2. 上下細虛線邊界
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        if (yTop >= 0 && yTop <= height) {
          ctx.beginPath();
          ctx.moveTo(x1, Math.round(yTop) + 0.5);
          ctx.lineTo(width, Math.round(yTop) + 0.5);
          ctx.stroke();
        }
        if (yBottom >= 0 && yBottom <= height) {
          ctx.beginPath();
          ctx.moveTo(x1, Math.round(yBottom) + 0.5);
          ctx.lineTo(width, Math.round(yBottom) + 0.5);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // 3. 右側簡短價位標籤
        if (bandWidth >= 90) {
          ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
          const textMetrics = ctx.measureText(rect.label);
          const padX = 5;
          const pillW = textMetrics.width + padX * 2;
          const pillH = 16;
          const pillX = Math.max(x1 + 4, width - pillW - 6);
          const centerY = (drawTop + drawBottom) / 2;
          const pillY = Math.max(2, Math.min(height - pillH - 2, centerY - pillH / 2));

          ctx.fillStyle = pillBg;
          drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 4);
          ctx.fill();

          ctx.strokeStyle = borderColor;
          ctx.lineWidth = 0.75;
          ctx.stroke();

          ctx.fillStyle = textColor;
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.fillText(rect.label, pillX + padX, pillY + pillH / 2 + 0.5);
        }
      }

      ctx.restore();
    });
  }
}

class SRZonesPaneView implements IPrimitivePaneView {
  private _source: SRZonesPrimitive;
  private _rects: RenderedZoneRect[] = [];

  constructor(source: SRZonesPrimitive) {
    this._source = source;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'bottom';
  }

  update(): void {
    this._rects = this._source.computeRenderedRects();
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this._rects.length === 0) return null;
    return new SRZonesPaneRenderer(this._rects, this._source.isDarkMode());
  }
}

export class SRZonesPrimitive implements ISeriesPrimitive<Time> {
  private _attached: SeriesAttachedParameter<Time, SeriesType> | null = null;
  private _zones: SupportResistanceZone[] = [];
  private _isDarkMode = false;
  private _paneViews: SRZonesPaneView[];

  constructor() {
    this._paneViews = [new SRZonesPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this._attached = param;
    this.updateAllViews();
  }

  detached(): void {
    this._attached = null;
  }

  setZones(zones: SupportResistanceZone[]): void {
    this._zones = zones;
    this.updateAllViews();
    this._attached?.requestUpdate();
  }

  setDarkMode(isDarkMode: boolean): void {
    if (this._isDarkMode === isDarkMode) return;
    this._isDarkMode = isDarkMode;
    this._attached?.requestUpdate();
  }

  isDarkMode(): boolean {
    return this._isDarkMode;
  }

  updateAllViews(): void {
    for (const view of this._paneViews) {
      view.update();
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViews;
  }

  computeRenderedRects(): RenderedZoneRect[] {
    if (!this._attached || this._zones.length === 0) return [];
    const { chart, series } = this._attached;
    const timeScale = chart.timeScale();

    const visibleRange = timeScale.getVisibleRange();

    const rects: RenderedZoneRect[] = [];
    for (const z of this._zones) {
      // 若使用者往左拖到遠古歷史、區間尚未形成，則不繪製
      if (visibleRange && String(z.startTime) > String(visibleRange.to)) {
        continue;
      }

      const yTop = series.priceToCoordinate(z.top);
      const yBottom = series.priceToCoordinate(z.bottom);
      if (yTop === null || yBottom === null) continue;

      const startCoord = timeScale.timeToCoordinate(z.startTime as Time);
      // 若起始 K 棒已捲出畫面左側（回傳 null 或負值），從畫面最左邊 0 開始畫
      const x1 = startCoord === null ? 0 : Math.max(0, startCoord);

      const prefix = z.type === 'resistance' ? `壓力${z.rank}` : `支撐${z.rank}`;
      const label = `${prefix} ${formatZonePrice(z.bottom)}–${formatZonePrice(z.top)}`;

      rects.push({
        type: z.type,
        rank: z.rank,
        x1,
        yTop,
        yBottom,
        label,
      });
    }
    return rects;
  }
}
