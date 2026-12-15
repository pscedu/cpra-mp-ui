import { Coordinate, Geography, Pin } from "./types";

// Selections made in the UI are always pins; cell IDs only appear when decoding a
// URL hash saved before selections became coordinate-based.
export const isPin = (geography: Geography): geography is Pin =>
  typeof geography === "object";

// What a pin label may be: short enough to fit on the pin, and free of anything
// the URL hash or the `grid_cell_label` parameter would have to escape.
export const PIN_LABEL_PATTERN = /^[A-Za-z0-9]{1,3}$/;

// Format a geography for display.
export const formatGeography = (geography: Geography) => {
  if (!isPin(geography)) return `${geography}`;
  const coordinate = `(${geography.coordinate.join(", ")})`;
  return geography.label ? `${geography.label} ${coordinate}` : coordinate;
};

export class GeographySelection {
  geographies: Geography[];

  constructor(geographies: Geography[] = []) {
    this.geographies = geographies;
  }

  get length() {
    return this.geographies.length;
  }

  // Add a geography to the selection. Legacy cell IDs are discarded, since they
  // can be encoded neither alongside coordinates in the URL hash nor alongside
  // them in the grid_cell query parameter.
  add(geography: Geography) {
    return new GeographySelection([
      ...this.geographies.filter(isPin),
      geography,
    ]);
  }

  // The selection as it will exist once the user edits it, with legacy cell IDs
  // discarded. Editing affordances work from this rather than from the raw
  // selection so that the positions they offer match the result.
  editable() {
    return this.geographies.every(isPin)
      ? this
      : new GeographySelection(this.geographies.filter(isPin));
  }

  // Remove the selected geography at a particular index.
  remove(i: number) {
    const result = [...this.geographies];
    result.splice(i, 1);
    return new GeographySelection(result);
  }

  // Move the pin at a particular index, keeping its label.
  move(i: number, coordinate: Coordinate) {
    return this.update(i, { coordinate });
  }

  // Label the pin at a particular index, or unlabel it with an empty label.
  label(i: number, label: string) {
    return this.update(i, { label: label || undefined });
  }

  private update(i: number, change: Partial<Pin>) {
    const pin = this.geographies[i];
    if (!isPin(pin)) return this;
    const result = [...this.geographies];
    result[i] = { ...pin, ...change };
    return new GeographySelection(result);
  }

  // Rotate selected geographies by an offset.
  rotate(offset: number) {
    const result =
      offset == 0
        ? this.geographies
        : [
            ...this.geographies.slice(offset),
            ...this.geographies.slice(0, offset),
          ];
    return new GeographySelection(result);
  }
}
