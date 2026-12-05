import type { WorldBounds } from '../../shared/index.js';

export interface ViewportGeometry {
  readonly svgWidth: number;
  readonly svgHeight: number;
  readonly padLeft: number;
  readonly padRight: number;
  readonly padTop: number;
  readonly padBottom: number;
  readonly plotWidth: number;
  readonly plotHeight: number;
  /** Isotropic scale (px / m) preserving true geometric angles and vector orthogonality. */
  readonly pxPerMeter: number;
  readonly viewMinX: number;
  readonly viewMaxX: number;
  readonly viewMinY: number;
  readonly viewMaxY: number;
  readonly groundScreenV: number;
  readonly xTicks: readonly number[];
  readonly yTicks: readonly number[];
  readonly scaleBarMeters: number;
  readonly scaleBarPx: number;
  readonly worldToScreen: (xM: number, yM: number) => { readonly u: number; readonly v: number };
  readonly screenToWorld: (u: number, v: number) => { readonly x: number; readonly y: number };
}

/** Computes a crisp 1-2-5 * 10^n tick step for metric rulers and scale bars. */
export function computeNiceMetricStep(spanMeters: number, targetTickCount = 7): number {
  const safeSpan = Number.isFinite(spanMeters) && spanMeters > 0 ? spanMeters : 10;
  const rough = safeSpan / Math.max(2, targetTickCount);
  const power = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / power;
  if (normalized <= 1.2) return 1 * power;
  if (normalized <= 2.5) return 2 * power;
  if (normalized <= 6) return 5 * power;
  return 10 * power;
}

function generateTicks(minVal: number, maxVal: number, step: number): readonly number[] {
  if (!Number.isFinite(step) || step <= 0) return [0];
  const start = Math.ceil(minVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= maxVal + step * 1e-6 && ticks.length < 32; v += step) {
    const rounded = Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(10));
    ticks.push(rounded);
  }
  return ticks;
}

/**
 * Maps right-handed 2D Cartesian world coordinates (+x right, +y up) into screen SVG coordinates
 * (+u right, +v down, so +y world points UP on screen) with isotropic scaling.
 */
export function createWorldViewport(
  bounds: WorldBounds,
  svgWidth = 920,
  svgHeight = 480,
): ViewportGeometry {
  const padLeft = 58;
  const padRight = 28;
  const padTop = 28;
  const padBottom = 46;
  const plotWidth = Math.max(120, svgWidth - padLeft - padRight);
  const plotHeight = Math.max(120, svgHeight - padTop - padBottom);

  const groundY = Number.isFinite(bounds.groundHeightM) ? bounds.groundHeightM : 0;
  const rawMinX = Number.isFinite(bounds.minX) ? bounds.minX : -5;
  const rawMaxX = Number.isFinite(bounds.maxX) ? bounds.maxX : 45;
  const rawMinY = Number.isFinite(bounds.minY) ? Math.min(bounds.minY, groundY) : groundY;
  const rawMaxY = Number.isFinite(bounds.maxY) ? Math.max(bounds.maxY, groundY + 5) : groundY + 25;

  const spanX = Math.max(4, rawMaxX - rawMinX);
  // Add small subterranean margin below groundHeightM so ground plane & impact markers sit cleanly above ruler
  const belowGroundMargin = Math.max(0.8, (rawMaxY - rawMinY) * 0.08);
  const effectiveMinY = Math.min(rawMinY, groundY - belowGroundMargin);
  const effectiveMaxY = rawMaxY + Math.max(1, (rawMaxY - rawMinY) * 0.1);
  const spanY = Math.max(4, effectiveMaxY - effectiveMinY);

  const pxPerMeter = Math.min(plotWidth / spanX, plotHeight / spanY);

  const visibleSpanX = plotWidth / pxPerMeter;
  const visibleSpanY = plotHeight / pxPerMeter;

  const centerX = (rawMinX + rawMaxX) / 2;
  const viewMinX = centerX - visibleSpanX / 2;
  const viewMaxX = centerX + visibleSpanX / 2;

  // Anchor vertical bottom near effectiveMinY so ground stays consistently framed near bottom of stage
  const viewMinY = effectiveMinY;
  const viewMaxY = viewMinY + visibleSpanY;

  const worldToScreen = (xM: number, yM: number) => ({
    u: padLeft + (xM - viewMinX) * pxPerMeter,
    v: padTop + plotHeight - (yM - viewMinY) * pxPerMeter,
  });

  const screenToWorld = (u: number, v: number) => ({
    x: viewMinX + (u - padLeft) / pxPerMeter,
    y: viewMinY + (padTop + plotHeight - v) / pxPerMeter,
  });

  const stepX = computeNiceMetricStep(visibleSpanX, 8);
  const stepY = computeNiceMetricStep(visibleSpanY, 6);
  const xTicks = generateTicks(viewMinX, viewMaxX, stepX);
  const yTicks = generateTicks(Math.min(viewMinY, groundY), viewMaxY, stepY);

  const scaleBarMeters = computeNiceMetricStep(visibleSpanX * 0.22, 1);
  const scaleBarPx = scaleBarMeters * pxPerMeter;
  const groundScreenV = worldToScreen(0, groundY).v;

  return {
    svgWidth,
    svgHeight,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotWidth,
    plotHeight,
    pxPerMeter,
    viewMinX,
    viewMaxX,
    viewMinY,
    viewMaxY,
    groundScreenV,
    xTicks,
    yTicks,
    scaleBarMeters,
    scaleBarPx,
    worldToScreen,
    screenToWorld,
  };
}
