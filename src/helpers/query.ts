import { Analysis, Geography } from "./types";

export type QueryOptions = {
  analysis?: Analysis | null;
  derivedAnalysis?: string | null;
  geographies?: Geography[] | null;
  includeTimeDimension?: boolean | null;
  maxGridCells?: number | null;
  maxValues?: number | null;
};

// The geographies a request with a grid cell limit actually names: the first
// `maxGridCells` of them, or all of them when there is no limit.
export const limitGeographies = (
  geographies: Geography[],
  maxGridCells?: number | null,
) => (maxGridCells ? geographies.slice(0, maxGridCells) : geographies);
