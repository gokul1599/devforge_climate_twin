import { ChannelId } from "../types/climate";

type RGB = [number, number, number];

function lerpColor(a: RGB, b: RGB, t: number): RGB {
  const c = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * c),
    Math.round(a[1] + (b[1] - a[1]) * c),
    Math.round(a[2] + (b[2] - a[2]) * c),
  ];
}

function samplePalette(stops: RGB[], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const [r, g, b] = lerpColor(stops[idx], stops[idx + 1], frac);
  return `rgb(${r}, ${g}, ${b})`;
}

const TEMP_STOPS: RGB[] = [
  [18, 48, 99],
  [37, 116, 169],
  [65, 182, 196],
  [244, 211, 94],
  [238, 123, 48],
  [185, 28, 28],
];

const RAIN_STOPS: RGB[] = [
  [12, 22, 43],
  [20, 56, 98],
  [14, 116, 144],
  [34, 211, 238],
  [250, 204, 21],
  [249, 115, 22],
];

const WIND_STOPS: RGB[] = [
  [37, 99, 235],
  [56, 189, 248],
  [15, 23, 42],
  [245, 158, 11],
  [239, 68, 68],
];

const PRESSURE_STOPS: RGB[] = [
  [30, 58, 138],
  [14, 165, 233],
  [203, 213, 225],
  [249, 115, 22],
  [153, 27, 27],
];

const MOISTURE_STOPS: RGB[] = [
  [15, 23, 42],
  [30, 64, 175],
  [6, 182, 212],
  [52, 211, 153],
  [253, 224, 71],
];

const DIFF_STOPS: RGB[] = [
  [30, 64, 175],
  [56, 189, 248],
  [21, 32, 54],
  [245, 158, 11],
  [220, 38, 38],
];

export interface ScaleDomain {
  min: number;
  max: number;
  stops: RGB[];
}

export function getVariableScale(channelId: ChannelId, values2d: number[][], isDiff = false): ScaleDomain {
  const flat: number[] = [];
  for (const row of values2d) {
    for (const v of row) {
      if (Number.isFinite(v)) flat.push(v);
    }
  }
  const rawMin = flat.length ? Math.min(...flat) : 0;
  const rawMax = flat.length ? Math.max(...flat) : 1;

  if (isDiff) {
    const absMax = Math.max(Math.abs(rawMin), Math.abs(rawMax), channelId === "msl" ? 1e-3 : 1e-4);
    return { min: -absMax, max: absMax, stops: DIFF_STOPS };
  }

  switch (channelId) {
    case "t2m":
      return { min: Math.min(-5, Math.floor(rawMin)), max: Math.max(40, Math.ceil(rawMax)), stops: TEMP_STOPS };
    case "tp":
      return { min: 0, max: Math.max(25, Math.ceil(rawMax / 5) * 5), stops: RAIN_STOPS };
    case "u10":
    case "v10": {
      const m = Math.max(8, Math.ceil(Math.max(Math.abs(rawMin), Math.abs(rawMax))));
      return { min: -m, max: m, stops: WIND_STOPS };
    }
    case "msl":
      return { min: Math.min(996, Math.floor(rawMin)), max: Math.max(1022, Math.ceil(rawMax)), stops: PRESSURE_STOPS };
    case "tcwv":
      return { min: 5, max: Math.max(65, Math.ceil(rawMax / 5) * 5), stops: MOISTURE_STOPS };
  }
}

export function valueToColor(value: number, scale: ScaleDomain): string {
  if (!Number.isFinite(value)) return "rgb(100, 116, 139)";
  const denom = scale.max - scale.min || 1;
  const t = (value - scale.min) / denom;
  return samplePalette(scale.stops, t);
}

export function scaleGradientCss(stops: RGB[]): string {
  const cssStops = stops.map(([r, g, b], idx) => `rgb(${r}, ${g}, ${b}) ${Math.round((idx / (stops.length - 1)) * 100)}%`);
  return `linear-gradient(90deg, ${cssStops.join(", ")})`;
}
