export type Analysis = {
  // "single" and "compare" are local selection-mode view state; any other
  // value is the name of a registered analysis (e.g. "diff",
  // "concatenate") from the `/v1/analyses.json` catalog.
  operation: string;
  dimension: string | null;
  // Only meaningful for the "diff" analysis.
  order?: "asc" | "desc" | null;
};

export type DatasetRequest = {
  variable: string;
  grid: string;
  time_unit: string;
};

export type Coordinate = [number, number];

// A vector grid cell ID. Only ever produced by decoding a URL hash saved before
// selections became coordinate-based; selections made in the UI are always
// coordinates.
export type LegacyCellId = number;

// A selected coordinate and the short label a user may have given it. The label
// lives on the pin, not at its position in the selection, so it stays with the
// pin however the selection is reordered — unlike the pin's color, which is its
// position.
export type Pin = { coordinate: Coordinate; label?: string };

export type Geography = Pin | LegacyCellId;

export type Tag = {
  name: string;
};

export type Option<T> = {
  label: string;
  value: T;
};
