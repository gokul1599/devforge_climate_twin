import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChannelId, ChannelSpec, RegionSpec } from "../types/climate";
import { getVariableScale, scaleGradientCss, valueToColor } from "../utils/colormaps";
import { formatDeltaValue, formatDisplayValue, toDisplayValue } from "../utils/formatters";
import { LAT_GRID, LON_GRID, NLAT, NLON } from "../utils/regions";

interface HoverInfo {
  latIdx: number;
  lonIdx: number;
  lat: number;
  lon: number;
  rawValue: number;
  isLand: boolean | null;
}

interface ForecastCanvasProps {
  title: string;
  subtitle?: string;
  rawSlice: number[][] | null; // [32][36] in raw backend units
  channel: ChannelSpec;
  landMask: number[][] | null;
  highlightRegion?: RegionSpec | null;
  isDiff?: boolean;
  compact?: boolean;
  emptyMessage?: string;
}

const PAD_LEFT = 42;
const PAD_RIGHT = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 30;

export const ForecastCanvas: React.FC<ForecastCanvasProps> = ({
  title,
  subtitle,
  rawSlice,
  channel,
  landMask,
  highlightRegion = null,
  isDiff = false,
  compact = false,
  emptyMessage = "Run a simulation to inspect the 32×36 gridded forecast field.",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);

  const width = compact ? 380 : 560;
  const height = compact ? 320 : 440;
  const plotW = width - PAD_LEFT - PAD_RIGHT;
  const plotH = height - PAD_TOP - PAD_BOTTOM;

  const displayValues = useMemo(() => {
    if (!rawSlice) return null;
    return rawSlice.map((row) =>
      row.map((v) => {
        if (!Number.isFinite(v)) return NaN;
        if (isDiff) {
          return channel.id === "msl" ? v / 100.0 : v;
        }
        return toDisplayValue(channel.id, v);
      })
    );
  }, [channel.id, isDiff, rawSlice]);

  const scale = useMemo(() => {
    if (!displayValues) return null;
    return getVariableScale(channel.id, displayValues, isDiff);
  }, [channel.id, displayValues, isDiff]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#081224";
    ctx.fillRect(0, 0, width, height);

    if (!displayValues || !scale) {
      ctx.fillStyle = "#64748b";
      ctx.font = "13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No forecast tensor loaded", width / 2, height / 2);
      return;
    }

    const cellW = plotW / NLON;
    const cellH = plotH / NLAT;

    // 1. Render cells north-up: latIdx = 31 (37.5N) at top, latIdx = 0 (6.5N) at bottom
    for (let screenRow = 0; screenRow < NLAT; screenRow++) {
      const latIdx = NLAT - 1 - screenRow;
      for (let lonIdx = 0; lonIdx < NLON; lonIdx++) {
        const val = displayValues[latIdx][lonIdx];
        const x = PAD_LEFT + lonIdx * cellW;
        const y = PAD_TOP + screenRow * cellH;
        if (!Number.isFinite(val)) {
          ctx.fillStyle = "#475569";
          ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
        } else {
          ctx.fillStyle = valueToColor(val, scale);
          ctx.fillRect(x, y, Math.ceil(cellW), Math.ceil(cellH));
        }
      }
    }

    // 2. Subtle gridlines every 5 deg
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    for (let latIdx = 0; latIdx < NLAT; latIdx++) {
      if (Math.abs((LAT_GRID[latIdx] - 10) % 5) < 0.6) {
        const screenRow = NLAT - 1 - latIdx;
        const y = Math.round(PAD_TOP + (screenRow + 0.5) * cellH) + 0.5;
        ctx.beginPath();
        ctx.moveTo(PAD_LEFT, y);
        ctx.lineTo(PAD_LEFT + plotW, y);
        ctx.stroke();
      }
    }
    for (let lonIdx = 0; lonIdx < NLON; lonIdx++) {
      if (Math.abs((LON_GRID[lonIdx] - 70) % 5) < 0.6) {
        const x = Math.round(PAD_LEFT + (lonIdx + 0.5) * cellW) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, PAD_TOP);
        ctx.lineTo(x, PAD_TOP + plotH);
        ctx.stroke();
      }
    }

    // 3. Offline coastline edges computed directly from static_fields.npz land_mask
    if (landMask && landMask.length === NLAT) {
      ctx.strokeStyle = "rgba(226, 232, 240, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let screenRow = 0; screenRow < NLAT; screenRow++) {
        const latIdx = NLAT - 1 - screenRow;
        for (let lonIdx = 0; lonIdx < NLON; lonIdx++) {
          const isLand = (landMask[latIdx]?.[lonIdx] ?? 0) >= 0.5;
          const x = PAD_LEFT + lonIdx * cellW;
          const y = PAD_TOP + screenRow * cellH;
          if (lonIdx + 1 < NLON) {
            const rightLand = (landMask[latIdx]?.[lonIdx + 1] ?? 0) >= 0.5;
            if (isLand !== rightLand) {
              ctx.moveTo(x + cellW, y);
              ctx.lineTo(x + cellW, y + cellH);
            }
          }
          if (latIdx - 1 >= 0) {
            const southLand = (landMask[latIdx - 1]?.[lonIdx] ?? 0) >= 0.5;
            if (isLand !== southLand) {
              ctx.moveTo(x, y + cellH);
              ctx.lineTo(x + cellW, y + cellH);
            }
          }
        }
      }
      ctx.stroke();
    }

    // 4. Region boundary box overlay (aligned to cell borders)
    if (highlightRegion) {
      const colStart = LON_GRID.findIndex((lo) => lo >= highlightRegion.lon_min);
      let colEnd = -1;
      for (let j = NLON - 1; j >= 0; j--) {
        if (LON_GRID[j] <= highlightRegion.lon_max) {
          colEnd = j;
          break;
        }
      }
      const rowSouth = LAT_GRID.findIndex((la) => la >= highlightRegion.lat_min);
      let rowNorth = -1;
      for (let i = NLAT - 1; i >= 0; i--) {
        if (LAT_GRID[i] <= highlightRegion.lat_max) {
          rowNorth = i;
          break;
        }
      }
      if (colStart >= 0 && colEnd >= colStart && rowSouth >= 0 && rowNorth >= rowSouth) {
        const topScreen = NLAT - 1 - rowNorth;
        const botScreen = NLAT - 1 - rowSouth;
        const rx = PAD_LEFT + colStart * cellW;
        const ry = PAD_TOP + topScreen * cellH;
        const rw = (colEnd - colStart + 1) * cellW;
        const rh = (botScreen - topScreen + 1) * cellH;

        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
        ctx.restore();
      }
    }

    // 5. Hovered cell highlight
    if (hover) {
      const sr = NLAT - 1 - hover.latIdx;
      const hx = PAD_LEFT + hover.lonIdx * cellW;
      const hy = PAD_TOP + sr * cellH;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(hx, hy, cellW, cellH);
    }

    // 6. Plot frame and axes ticks
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD_LEFT, PAD_TOP, plotW, plotH);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const latTick of [10, 15, 20, 25, 30, 35]) {
      const idx = LAT_GRID.findIndex((v) => Math.abs(v - latTick) < 0.6);
      if (idx >= 0) {
        const sr = NLAT - 1 - idx;
        const y = PAD_TOP + (sr + 0.5) * cellH;
        ctx.fillText(`${latTick}°N`, PAD_LEFT - 5, y);
      }
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const lonTick of [70, 75, 80, 85, 90, 95, 100]) {
      const idx = LON_GRID.findIndex((v) => Math.abs(v - lonTick) < 0.6);
      if (idx >= 0) {
        const x = PAD_LEFT + (idx + 0.5) * cellW;
        ctx.fillText(`${lonTick}°E`, x, PAD_TOP + plotH + 6);
      }
    }
  }, [displayValues, height, highlightRegion, hover, landMask, plotH, plotW, scale, width]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !rawSlice) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    if (cx < PAD_LEFT || cx > PAD_LEFT + plotW || cy < PAD_TOP || cy > PAD_TOP + plotH) {
      setHover(null);
      return;
    }

    const lonIdx = Math.min(NLON - 1, Math.max(0, Math.floor(((cx - PAD_LEFT) / plotW) * NLON)));
    const screenRow = Math.min(NLAT - 1, Math.max(0, Math.floor(((cy - PAD_TOP) / plotH) * NLAT)));
    const latIdx = NLAT - 1 - screenRow;
    const rawValue = rawSlice[latIdx]?.[lonIdx] ?? NaN;
    const isLand = landMask ? (landMask[latIdx]?.[lonIdx] ?? 0) >= 0.5 : null;

    setHover({
      latIdx,
      lonIdx,
      lat: LAT_GRID[latIdx],
      lon: LON_GRID[lonIdx],
      rawValue,
      isLand,
    });
  };

  return (
    <div className="map-card">
      <div className="map-card-header">
        <div>
          <h3 className="card-title">{title}</h3>
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
        <span className="pill-unit">{channel.display_unit}</span>
      </div>

      {!rawSlice ? (
        <div className="map-empty">{emptyMessage}</div>
      ) : (
        <>
          <div className="canvas-wrap">
            <canvas
              ref={canvasRef}
              width={width}
              height={height}
              className="forecast-canvas"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHover(null)}
              aria-label={`${title} 32 by 36 gridded heatmap`}
            />
          </div>

          {scale && (
            <div className="colorbar-wrap">
              <div className="colorbar-bar" style={{ background: scaleGradientCss(scale.stops) }} />
              <div className="colorbar-labels">
                <span>
                  {scale.min.toFixed(channel.id === "msl" && !isDiff ? 0 : 1)} {channel.display_unit}
                </span>
                <span>{((scale.min + scale.max) / 2).toFixed(1)}</span>
                <span>
                  {scale.max.toFixed(channel.id === "msl" && !isDiff ? 0 : 1)} {channel.display_unit}
                </span>
              </div>
            </div>
          )}

          <div className="hover-readout" data-testid="canvas-hover-readout">
            {hover ? (
              <span>
                <strong>
                  {hover.lat.toFixed(1)}°N, {hover.lon.toFixed(1)}°E
                </strong>{" "}
                ({hover.isLand === null ? "grid" : hover.isLand ? "Land" : "Ocean"}):{" "}
                <strong>
                  {isDiff
                    ? formatDeltaValue(channel.id as ChannelId, hover.rawValue)
                    : formatDisplayValue(channel.id as ChannelId, hover.rawValue, true)}
                </strong>
              </span>
            ) : (
              <span className="muted">
                Hover over grid cell to inspect {channel.name} ({LAT_GRID[0]}–{LAT_GRID[NLAT - 1]}°N,{" "}
                {LON_GRID[0]}–{LON_GRID[NLON - 1]}°E)
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
