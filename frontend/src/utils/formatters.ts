import { ChannelId, ChannelSpec } from "../types/climate";

export const DEFAULT_CHANNELS: ChannelSpec[] = [
  {
    index: 0,
    id: "t2m",
    name: "2m Temperature",
    unit: "K",
    display_unit: "°C",
    conversion: "kelvin_to_celsius",
    description: "Near-surface 2-metre air temperature (Celsius display; Kelvin backend).",
  },
  {
    index: 1,
    id: "tp",
    name: "Daily Precipitation",
    unit: "mm/day",
    display_unit: "mm/day",
    conversion: "identity",
    description: "24-hour accumulated daily total precipitation.",
  },
  {
    index: 2,
    id: "u10",
    name: "10m Zonal Wind (U)",
    unit: "m/s",
    display_unit: "m/s",
    conversion: "identity",
    description: "Eastward 10-metre surface wind component.",
  },
  {
    index: 3,
    id: "v10",
    name: "10m Meridional Wind (V)",
    unit: "m/s",
    display_unit: "m/s",
    conversion: "identity",
    description: "Northward 10-metre surface wind component.",
  },
  {
    index: 4,
    id: "msl",
    name: "Mean Sea-Level Pressure",
    unit: "Pa",
    display_unit: "hPa",
    conversion: "pa_to_hpa",
    description: "Mean sea-level pressure (hPa = Pa / 100).",
  },
  {
    index: 5,
    id: "tcwv",
    name: "Total Column Water Vapour",
    unit: "kg/m²",
    display_unit: "kg/m²",
    conversion: "identity",
    description: "Vertically integrated precipitable water.",
  },
];

export function toDisplayValue(channelId: ChannelId, rawValue: number): number {
  if (!Number.isFinite(rawValue)) return NaN;
  if (channelId === "t2m") return rawValue - 273.15;
  if (channelId === "msl") return rawValue / 100.0;
  return rawValue;
}

export function formatDisplayValue(channelId: ChannelId, rawValue: number, includeRaw = false): string {
  if (!Number.isFinite(rawValue)) return "Invalid";
  const converted = toDisplayValue(channelId, rawValue);
  if (channelId === "t2m") {
    return includeRaw ? `${converted.toFixed(1)} °C (${rawValue.toFixed(1)} K)` : `${converted.toFixed(1)} °C`;
  }
  if (channelId === "msl") {
    return includeRaw ? `${converted.toFixed(1)} hPa (${rawValue.toFixed(0)} Pa)` : `${converted.toFixed(1)} hPa`;
  }
  if (channelId === "tp") return `${converted.toFixed(1)} mm/day`;
  if (channelId === "tcwv") return `${converted.toFixed(1)} kg/m²`;
  return `${converted.toFixed(2)} m/s`;
}

export function formatDeltaValue(channelId: ChannelId, rawDelta: number): string {
  if (!Number.isFinite(rawDelta)) return "Invalid";
  const val = channelId === "msl" ? rawDelta / 100.0 : rawDelta; // Kelvin delta == Celsius delta
  const sign = val > 0 ? "+" : "";
  if (channelId === "t2m") return `${sign}${val.toFixed(2)} °C`;
  if (channelId === "msl") return `${sign}${val.toFixed(2)} hPa`;
  if (channelId === "tp") return `${sign}${val.toFixed(2)} mm/day`;
  if (channelId === "tcwv") return `${sign}${val.toFixed(2)} kg/m²`;
  return `${sign}${val.toFixed(2)} m/s`;
}
