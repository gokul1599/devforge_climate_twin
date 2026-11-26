import { RegionId, RegionSpec } from "../types/climate";

// Shared grid constants matching backend/config.py and monsoon_r1.contract
export const NLAT = 32;
export const NLON = 36;
export const LAT_MIN = 6.5;
export const LAT_MAX = 37.5;
export const LON_MIN = 65.5;
export const LON_MAX = 100.5;

export const LAT_GRID: number[] = Array.from({ length: NLAT }, (_, i) => LAT_MIN + i);
export const LON_GRID: number[] = Array.from({ length: NLON }, (_, j) => LON_MIN + j);

export const DEFAULT_REGIONS: RegionSpec[] = [
  {
    id: "all_india",
    name: "All-India Domain",
    lat_min: LAT_MIN,
    lat_max: LAT_MAX,
    lon_min: LON_MIN,
    lon_max: LON_MAX,
    land_only: true,
    description: "Indian subcontinent land cells inside the 32x36 domain (land-sea mask applied).",
  },
  {
    id: "core_monsoon_zone",
    name: "Core Monsoon Zone",
    lat_min: 18.0,
    lat_max: 28.0,
    lon_min: 73.0,
    lon_max: 88.0,
    land_only: true,
    description: "Central Indian monsoon trough belt (18-28N, 73-88E, land-sea mask applied).",
  },
  {
    id: "bay_of_bengal",
    name: "Bay of Bengal",
    lat_min: 8.0,
    lat_max: 20.0,
    lon_min: 82.0,
    lon_max: 94.0,
    land_only: false,
    description: "Warm Bay of Bengal oceanic source box matching the official perturbation domain.",
  },
  {
    id: "arabian_sea",
    name: "Arabian Sea",
    lat_min: 8.0,
    lat_max: 20.0,
    lon_min: 65.0,
    lon_max: 75.0,
    land_only: false,
    description: "Arabian Sea low-level jet inflow box matching the official wind-stall domain.",
  },
];

export function findRegion(regions: RegionSpec[], id: RegionId): RegionSpec {
  return regions.find((r) => r.id === id) ?? DEFAULT_REGIONS.find((r) => r.id === id) ?? DEFAULT_REGIONS[0];
}

export function isCellInRegion(
  lat: number,
  lon: number,
  region: RegionSpec,
  landMaskVal?: number
): boolean {
  const insideBox =
    lat >= region.lat_min && lat <= region.lat_max && lon >= region.lon_min && lon <= region.lon_max;
  if (!insideBox) return false;
  if (region.land_only && typeof landMaskVal === "number") {
    return landMaskVal >= 0.5;
  }
  return true;
}
