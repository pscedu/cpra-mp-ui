import { Ref, useCallback, useEffect, useRef, useState } from "react";
import {
  LngLatBounds,
  Map as GLMap,
  StyleSpecification,
  Marker,
  LngLatLike,
  LngLat,
  MapMouseEvent,
  PointLike,
  RasterTileSource,
} from "maplibre-gl";
import {
  getSelectionColor,
  isAbortError,
  roundCoordinate,
  sleep,
} from "@/helpers/utils";
import { Coordinate, Geography, Pin } from "@/helpers/types";
import { resolveGeographyIds } from "@/helpers/geography";
import { GeographySelection, isPin } from "@/helpers/selection";
import { Grid } from "@/helpers/structure";
import { cn } from "@/lib/utils";
import { CPRAMapLegendControl } from "@/plugins/map-legend";

import "@/plugins/map-legend.css";
import "@/components/base-map.css";

import BaseChart from "@/components/base-chart";
import BaseMapLabelDialog from "@/components/base-map-label-dialog";
import BaseMapContextMenu, {
  ContextMenuTarget,
} from "@/components/base-map-context-menu";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

// What a style asks the client to join onto its own source: the API's `Map` style names
// it in `metadata` when a vector grid is drawn with `vector_join=client`.
type FeatureValuesSpec = { url: string; source: string; source_layer: string };
type LoadedStyle = {
  style: StyleSpecification;
  featureValues: FeatureValuesSpec | null;
  values: [number, number][];
};

const EMPTY_STYLE: StyleSpecification = { version: 8, sources: {}, layers: [] };

// The hover chart: opened once the pointer has rested on a grid cell this long, so
// sweeping across the map doesn't request a chart for every cell it passes over, and
// closed once it has been off the cells as long, so crossing a gap between two doesn't
// close it. While it is open, `BaseChart` spaces out the requests itself.
const HOVER_DELAY_MS = 300;
const HOVER_CHART_WIDTH = 360;
const HOVER_CHART_HEIGHT = 240;
// Gap between the pointer and the popup.
const HOVER_OFFSET = 16;

// The colors of the React overlays (hover popup, clear button), matching MapLibre's
// controls as `base-map.css` themes them. Fixed rather than taken from the app's
// theme variables, which an embedding page need not define.
const OVERLAY_CLASSES = {
  dark: "bg-neutral-900 text-neutral-100 shadow-[0_0_0_2px_rgba(255,255,255,0.15)]",
  light: "bg-white text-black shadow-[0_0_0_2px_rgba(0,0,0,0.1)]",
};

// The grid cell a hover chart is shown for, and where the popup sits. `key` tells one
// cell from the next: a vector cell's ID, or a raster coordinate, which changes with
// every pixel the pointer moves.
type HoverTarget = {
  geography: Geography;
  key: string;
  label: string;
  left: number;
  top: number;
};

// `grid_cell,value` rows, skipping cells with no value.
const parseFeatureValues = (csv: string): [number, number][] => {
  const [header, ...lines] = csv.split("\n");
  const columns = header.trim().split(",");
  const idIdx = columns.indexOf("grid_cell");
  const valueIdx = columns.indexOf("value");
  const values: [number, number][] = [];
  for (const line of lines) {
    const fields = line.trim().split(",");
    if (fields[valueIdx] === undefined || fields[valueIdx] === "") continue;
    values.push([parseInt(fields[idIdx]), parseFloat(fields[valueIdx])]);
  }
  return values;
};

const fetchOk = async (url: string, signal: AbortSignal) => {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(`Received status ${response.status} while loading ${url}`);
  return response;
};

// Fetch a style and, when it asks for them, the values to join onto it -- both under the
// one `signal`, so a newer selection cancels the pair together.
const loadStyle = async (
  url: string,
  signal: AbortSignal,
): Promise<LoadedStyle> => {
  const style = await (await fetchOk(url, signal)).json();
  const featureValues: FeatureValuesSpec | null =
    style.metadata?.["cpra:feature_values"] ?? null;
  const values = featureValues
    ? parseFeatureValues(
        await (await fetchOk(featureValues.url, signal)).text(),
      )
    : [];
  return { style, featureValues, values };
};

// Map using MapLibre GL.
export default function BaseMap({
  center = [-91.5, 29.75],
  className = "",
  grid,
  gridLabel = "area",
  maxSelectedGeographies = 10,
  selectedGeographies = [],
  setMapLoading = () => {},
  setMapPosition = () => {},
  setSelectedGeographies = () => {},
  styleUrl,
  getHoverChartUrl = null,
  theme = "light",
  zoom = 8,
}: {
  center?: LngLatLike;
  className?: string;
  // The grid the style draws. Selected cells are outlined only when it is given,
  // since it is what says which grid a selection coordinate is to be resolved on.
  grid?: Grid;
  gridLabel?: string;
  maxSelectedGeographies?: number;
  selectedGeographies?: Geography[];
  setMapLoading?: (loading: boolean) => void;
  setMapPosition?: (position: [number, number, number]) => void;
  setSelectedGeographies?: (geographies: Geography[]) => void;
  styleUrl: string;
  // The spec URL of the chart to show in a popup while hovering over a grid cell, or
  // null for no hover chart. A function returning null skips that cell.
  getHoverChartUrl?: ((geography: Geography) => string | null) | null;
  // The colors of what floats over the map -- the legend, attribution, hover popup
  // and clear button -- and of the hover chart. The basemap itself is unaffected.
  // Given rather than read from a `.dark` ancestor, which not every embedding has.
  theme?: "dark" | "light";
  zoom?: number;
}) {
  const container = useRef(null);
  const map = useRef<GLMap | null>(null);
  // The style request in flight, if any, and the `style.load` listener waiting to apply
  // the last style handed to the map. Both belong to exactly one selection, and are
  // dropped the moment a newer one starts.
  const styleRequest = useRef<AbortController | null>(null);
  const pendingApply = useRef<(() => void) | null>(null);
  // The ids the last applied values set feature state on, so the next apply can null out
  // the ones it has no value for.
  const featureStateIds = useRef<Set<number>>(new Set());
  const markers: Ref<Marker[]> = useRef([]);
  const contextMenuTriggerRef = useRef<HTMLDivElement>(null);

  const [contextMenuTarget, setContextMenuTarget] =
    useState<ContextMenuTarget | null>(null);
  // The pin whose label is being edited, if any.
  const [labelTarget, setLabelTarget] = useState<Pin | null>(null);

  const [hoverTarget, setHoverTarget] = useState<HoverTarget | null>(null);
  // Read by the map's own event handlers, registered once, like `gridRef` below.
  const hoverTargetRef = useRef(hoverTarget);
  useEffect(() => {
    hoverTargetRef.current = hoverTarget;
  }, [hoverTarget]);
  const hoverTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverKey = useRef<string | null>(null);
  // The popup keeps the last cell's chart on show while the next one loads, so it is
  // headed by the label of the cell its chart is for rather than the one under the
  // pointer: `hoverLabels` maps each chart URL requested to its cell's label.
  const [shownHoverLabel, setShownHoverLabel] = useState<string | null>(null);
  const hoverLabels = useRef(new Map<string, string>());
  const showHoverLabel = useCallback(
    (url: unknown) =>
      setShownHoverLabel(hoverLabels.current.get(url as string) ?? null),
    [],
  );
  // Read by the map's own event handlers, registered once, like `gridRef` below.
  const hoverChartRef = useRef(getHoverChartUrl);
  useEffect(() => {
    hoverChartRef.current = getHoverChartUrl;
    if (!getHoverChartUrl) clearHover();
  }, [getHoverChartUrl]);

  const selection = new GeographySelection(selectedGeographies);
  const setSelection = (newSelection: GeographySelection) =>
    setSelectedGeographies(newSelection.geographies);

  const selectionRef = useRef(selection);
  // Read by the map's own event handlers, which are registered once and would
  // otherwise keep looking a selection up on whichever grid was current when the
  // map was created.
  const gridRef = useRef(grid);

  useEffect(() => {
    selectionRef.current = new GeographySelection(selectedGeographies);
  }, [selectedGeographies]);

  useEffect(() => {
    gridRef.current = grid;
  }, [grid]);

  const selectionColorOptions = {
    count: maxSelectedGeographies || 10,
  };

  // Find the vector grid cell rendered at a point on the screen, if any. Only
  // meaningful on vector grids, which are the only ones with these layers, and
  // only for testing where an interaction landed — a pointer is always over
  // tiles that have been drawn, which a selected geography need not be.
  //
  // Cells can overlap (CLARA's do), and the topmost may have no value while one
  // beneath it is the colour actually showing. `preferValue` picks the first
  // with a value instead, which is the cell a hover chart should describe.
  const getCellId = (point: PointLike, preferValue = false) => {
    // Cells are looked up while the style is in flux, so only the layers the
    // style currently has are queried.
    const layers = ["fill", "line", "selected", "label"]
      .map((suffix) => `data-layer-${suffix}`)
      .filter((id) => map.current?.getLayer(id));
    if (!layers.length) return;
    const features =
      map.current?.queryRenderedFeatures(point, { layers }) || [];
    const feature =
      (preferValue &&
        features.find(
          (f) => f.state?.value !== undefined && f.state.value !== null,
        )) ||
      features[0];
    return feature ? (feature.id as number) : undefined;
  };

  // Get the coordinate for a map event, if it lands somewhere selectable. Both
  // grid types are selected by coordinate; the grid type only determines how a
  // click is tested against the data.
  const getCoordinate = (e: MapMouseEvent): Coordinate | undefined => {
    const source = map.current?.getSource("data");
    if (!source) return;
    const { lngLat } = e;
    if (source.type === "raster") {
      const bounds = new LngLatBounds((source as RasterTileSource).bounds);
      if (bounds.isEmpty() || !bounds.contains(lngLat)) return;
    } else if (getCellId(e.point) === undefined) return;
    return roundCoordinate([lngLat.lng, lngLat.lat]);
  };

  const openContextMenu = (
    target: ContextMenuTarget,
    e: MouseEvent | MapMouseEvent,
  ) => {
    setContextMenuTarget(target);
    const event = "originalEvent" in e ? e.originalEvent : e;
    contextMenuTriggerRef.current?.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        clientX: event.clientX,
        clientY: event.clientY,
      }),
    );
  };

  const clearHover = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    hoverTimeout.current = null;
    hoverKey.current = null;
    hoverLabels.current.clear();
    setHoverTarget(null);
    setShownHoverLabel(null);
  };

  // Show the hover chart for the grid cell under the pointer. A vector cell is asked
  // for by ID rather than by coordinate, which spares the API resolving the point and
  // leaves the chart alone while the pointer moves within one cell.
  const updateHover = (e: MapMouseEvent) => {
    if (!hoverChartRef.current) return;
    const coordinate = getCoordinate(e);
    const cellId =
      coordinate && map.current?.getSource("data")?.type !== "raster"
        ? getCellId(e.point, true)
        : undefined;
    const geography: Geography | undefined =
      cellId ?? (coordinate && { coordinate });
    const key = (cellId ?? coordinate)?.toString() ?? null;
    if (key === hoverKey.current) return;

    hoverKey.current = key;
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    hoverTimeout.current = null;
    if (geography === undefined || key === null) {
      hoverTimeout.current = setTimeout(clearHover, HOVER_DELAY_MS);
      return;
    }

    const container = map.current?.getContainer();
    const width = Math.min(
      HOVER_CHART_WIDTH,
      (container?.clientWidth ?? HOVER_CHART_WIDTH) - 2 * HOVER_OFFSET,
    );
    const { x, y } = e.point;
    // Beside the pointer, flipped to its other side where it would run off the map.
    const left =
      x + HOVER_OFFSET + width > (container?.clientWidth ?? Infinity)
        ? Math.max(x - HOVER_OFFSET - width, 0)
        : x + HOVER_OFFSET;
    const popupHeight = HOVER_CHART_HEIGHT + 24;
    const top =
      y + HOVER_OFFSET + popupHeight > (container?.clientHeight ?? Infinity)
        ? Math.max(y - HOVER_OFFSET - popupHeight, 0)
        : y + HOVER_OFFSET;
    const label =
      cellId !== undefined
        ? `${gridRef.current?.label ?? "Grid cell"} ${cellId}`
        : `(${(coordinate as number[]).join(", ")})`;

    const target = { geography, key, label, left, top };
    // An open popup follows the pointer to the new cell at once.
    if (hoverTargetRef.current) setHoverTarget(target);
    else
      hoverTimeout.current = setTimeout(() => {
        hoverTimeout.current = null;
        setHoverTarget(target);
      }, HOVER_DELAY_MS);
  };

  const initMap = () => {
    if (!container.current) return;
    // The style is fetched by the `styleUrl` effect, alongside the values it joins.
    const glMap = new GLMap({
      container: container.current,
      center,
      style: EMPTY_STYLE,
      zoom,
    });
    glMap.addControl(new CPRAMapLegendControl());

    glMap.on("click", (e) => {
      const coordinate = getCoordinate(e);
      if (coordinate) setSelection(selectionRef.current.add({ coordinate }));
    });
    glMap.on("contextmenu", (e) => {
      const coordinate = getCoordinate(e);
      if (coordinate) openContextMenu({ pin: { coordinate }, index: -1 }, e);
    });
    glMap.on("mousemove", (e) => {
      glMap.getCanvas().style.cursor = getCoordinate(e) ? "pointer" : "";
      updateHover(e);
    });
    // The popup is placed against the map as it was drawn, so it goes as soon as
    // the map moves, and with the pointer when it leaves.
    glMap.on("mouseout", clearHover);
    glMap.on("movestart", clearHover);
    glMap.on("data", () => setMapLoading(true));
    // A style still being fetched is still loading, even while the map has nothing
    // left to draw from the one before it.
    glMap.on("idle", () => {
      if (!styleRequest.current) setMapLoading(false);
    });
    glMap.on("moveend", () => {
      const { lng, lat } = glMap.getCenter();
      const zoom = glMap.getZoom();
      setMapPosition([zoom, lat, lng]);
    });
    glMap.on("styledata", () => {
      updateMarkers();
      updateSelectionColors();
    });
    // Publishing again once a style is in place, since loading one resets the
    // global state the selection colors live in. A style that differs from the
    // one before it only in the colors baked into that state — which is every
    // style a vector grid draws, whose tiles don't change with the data — is
    // applied without any `styledata` of its own to publish on.
    glMap.on("style.load", () => updateSelectionColors());
    glMap.dragRotate.disable();
    map.current = glMap;
  };

  const updateMarkers = () => {
    const sel = selectionRef.current;
    markers.current?.forEach((marker) => marker.remove());
    // Legacy cell IDs have no coordinate to place a pin at, so they are skipped
    // while keeping the colors tied to each geography's place in the selection.
    markers.current = sel.geographies.flatMap((geo, i) => {
      if (!isPin(geo)) return [];
      const marker = new Marker({
        color: getSelectionColor(i, selectionColorOptions),
        draggable: true,
      })
        .setLngLat(geo.coordinate)
        .addTo(map.current as GLMap);
      if (geo.label) {
        const label = document.createElement("span");
        label.className = "cpra-pin-label";
        label.textContent = geo.label;
        marker.getElement().append(label);
      }
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        setSelection(sel.move(i, roundCoordinate([lng, lat])));
      });
      marker.getElement().addEventListener("click", (e) => {
        e.stopPropagation();
        setSelection(sel.remove(i));
      });
      // A marker starts dragging on any button, and the right button's release
      // lands on the context menu instead of the map, leaving the pin following
      // the pointer. Only the primary button reaches the map from a pin.
      marker.getElement().addEventListener("mousedown", (e) => {
        if (e.button !== 0) e.stopPropagation();
      });
      marker
        .getElement()
        .addEventListener("contextmenu", (e) =>
          openContextMenu({ pin: geo, index: i }, e),
        );
      return [marker];
    });
  };

  // Publish the color of each selected grid cell for the map style to draw its
  // outline with. Vector grids are selected by coordinate just like raster
  // grids, so the cell under each pin has to be looked up; where several pins
  // share a cell, the first of them gives the cell its color.
  //
  // The lookup is the API's, not the rendered tiles': a selection restored with
  // the map, or one made somewhere the map has since been panned away from, has
  // no drawn feature to ask, and the cells it names would otherwise go
  // unmarked.
  const updateSelectionColors = async () => {
    const glMap = map.current;
    const selectionGrid = gridRef.current;
    if (!glMap || !selectionGrid?.isVector()) return;
    const { geographies } = selectionRef.current;
    const cellIds = await resolveGeographyIds(selectionGrid, geographies);
    // The selection can be edited, or the map torn down, while its cells are
    // being looked up; either way the colors this call would publish are no
    // longer the ones to draw.
    if (
      map.current !== glMap ||
      selectionRef.current.geographies !== geographies
    )
      return;
    const selectionColors: Record<number, string> = {};
    cellIds.forEach((cellId, i) => {
      if (cellId === undefined || cellId in selectionColors) return;
      selectionColors[cellId] = getSelectionColor(i, selectionColorOptions);
    });
    // Compared against the colors the map is holding rather than against the
    // ones last published to it, so that publishing again is skipped only while
    // they are still there to draw with. Loading a style resets the global state
    // to what its own spec declares, which is no colors at all, and a record of
    // what was published would go on reporting the colors that reset dropped.
    if (
      JSON.stringify(glMap.getGlobalState().selectionColors) ===
      JSON.stringify(selectionColors)
    )
      return;
    glMap.setGlobalStateProperty("selectionColors", selectionColors);
  };

  // Hand a fetched style to the map along with its feature values, so that the frame
  // that first draws the new style is the one that first draws its values.
  //
  // A style that changes anything is applied by a synchronous diff when it can be, and
  // the diff fires `style.load` before returning; one it can't diff is rebuilt from
  // scratch and fires `style.load` once loaded. Either way the values are set inside
  // that event, onto the source the new style defines -- never onto the old one, and
  // never before the source exists. A diff with nothing to change (two styles that
  // differ only in their `metadata`, i.e. the values URL) fires nothing and leaves the
  // map's style object as it was, which is how that case is told apart.
  //
  // The values are cleared and set in one pass, and feature state is only drawn at the
  // next render, so a variable change on the same grid -- which keeps the source and
  // its loaded tiles -- recolors every cell at once rather than cell by cell.
  const applyStyle = (
    glMap: GLMap,
    { style, featureValues, values }: LoadedStyle,
  ) => {
    let applied = false;
    const apply = () => {
      if (applied) return;
      applied = true;
      pendingApply.current = null;
      if (!featureValues || !glMap.getSource(featureValues.source)) return;
      const target = {
        source: featureValues.source,
        sourceLayer: featureValues.source_layer,
      };
      // Overwrite rather than `removeFeatureState` + set: MapLibre (5.24) coalesces a
      // queued removal after the sets, and keeps a property's removal queued whenever its
      // new value is falsy -- so every cell whose new value is 0 would lose it. A stale
      // id is set to null instead, which the fill draws as no data.
      const ids = new Set<number>();
      for (const [id, value] of values) {
        ids.add(id);
        glMap.setFeatureState({ ...target, id }, { value });
      }
      for (const id of featureStateIds.current)
        if (!ids.has(id))
          glMap.setFeatureState({ ...target, id }, { value: null });
      featureStateIds.current = ids;
    };
    pendingApply.current = apply;
    glMap.once("style.load", apply);
    const prevStyle = glMap.style;
    glMap.setStyle(style);
    if (!applied && glMap.style === prevStyle) {
      glMap.off("style.load", apply);
      apply();
    }
  };

  const ensureStyleLoaded = async () => {
    while (!map.current || !map.current.isStyleLoaded()) await sleep(100);
  };

  // Initialize the map.
  useEffect(() => {
    if (container.current && !map.current) initMap();
    return () => {
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, []);

  // Update the map position.
  useEffect(() => {
    if (map.current && zoom.toFixed(2) != map.current.getZoom().toFixed(2))
      map.current.setZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    if (map.current) {
      const { lat, lng } = map.current.getCenter();
      const coords = LngLat.convert(center);
      if (
        coords.lat.toFixed(2) != lat.toFixed(2) ||
        coords.lng.toFixed(2) != lng.toFixed(2)
      )
        map.current.setCenter(center);
    }
  }, [center]);

  // Update the map style. Not deferred until the current style has loaded: that waits on
  // every tile of the outgoing selection, which is exactly what a newer one supersedes.
  useEffect(() => {
    const glMap = map.current;
    if (!glMap) return;
    // Supersede whatever the previous selection still has in flight.
    if (pendingApply.current) glMap.off("style.load", pendingApply.current);
    pendingApply.current = null;
    const controller = new AbortController();
    styleRequest.current = controller;
    setMapLoading(true);
    (async () => {
      try {
        const loaded = await loadStyle(styleUrl, controller.signal);
        if (controller.signal.aborted || map.current !== glMap) return;
        styleRequest.current = null;
        applyStyle(glMap, loaded);
        glMap.triggerRepaint();
      } catch (error) {
        if (isAbortError(error)) return;
        console.error(error);
        if (styleRequest.current === controller) {
          styleRequest.current = null;
          setMapLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
      if (styleRequest.current === controller) styleRequest.current = null;
    };
    // `setMapLoading` defaults to a new function every render; rerunning on it would
    // cancel the request this effect just started.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  // Update the map feature state when new data are loaded or the selection changes.
  useEffect(() => {
    (async () => {
      await ensureStyleLoaded();
      updateMarkers();
      updateSelectionColors();
    })();
  }, [grid, selectedGeographies, maxSelectedGeographies]);

  // Clean up the map before the component unloads.
  useEffect(() => {
    return () => {
      if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
      if (map.current) map.current.remove();
    };
  }, []);

  const hoverChartUrl =
    hoverTarget && getHoverChartUrl
      ? getHoverChartUrl(hoverTarget.geography)
      : null;
  if (hoverTarget && hoverChartUrl)
    hoverLabels.current.set(hoverChartUrl, hoverTarget.label);

  // Add listeners for selection key combinations.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey) {
        const selectionCount = selectionRef.current.length;
        let offset = 0;
        if (selectionCount) {
          if (e.key === "ArrowLeft") offset = -1;
          else if (e.key === "ArrowRight") offset = 1;
        }
        if (selectionCount > maxSelectedGeographies) {
          if (e.key === "ArrowUp") offset = -1 * maxSelectedGeographies;
          else if (e.key === "ArrowDown") offset = maxSelectedGeographies;
        }
        if (offset !== 0) setSelection(selectionRef.current.rotate(offset));
      } else if (e.key === "Escape") {
        setSelection(new GeographySelection([]));
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [maxSelectedGeographies]);

  return (
    // The dark theme's class goes on the context menu's wrapper rather than on the
    // map's container: React rewrites a `className` it renders, which would drop
    // the `maplibregl-map` class MapLibre adds to the container (and the styles it
    // carries) whenever the theme changed.
    <BaseMapContextMenu
      className={cn(className, theme === "dark" && "cpra-map-dark")}
      gridLabel={gridLabel}
      maxSelectedGeographies={maxSelectedGeographies}
      onEditLabel={setLabelTarget}
      selection={selection}
      setSelection={setSelection}
      setTarget={setContextMenuTarget}
      target={contextMenuTarget}
      triggerRef={contextMenuTriggerRef}
    >
      <div className={className} ref={container} />
      {labelTarget && (
        <BaseMapLabelDialog
          onClose={() => setLabelTarget(null)}
          onSave={(label) => {
            // Found by identity rather than by the index the menu was opened at,
            // so that a selection edited meanwhile labels the right pin or none.
            const sel = selectionRef.current;
            const i = sel.geographies.indexOf(labelTarget);
            if (i >= 0) setSelection(sel.label(i, label));
            setLabelTarget(null);
          }}
          pin={labelTarget}
        />
      )}
      {hoverTarget && hoverChartUrl && (
        // Doesn't take the pointer, which would otherwise leave the map for the
        // popup and close it. Styled like the legend, as the button below is. The
        // cell label heads it in place of the chart's own title, which is dropped.
        <div
          className={cn(
            "pointer-events-none absolute z-20 rounded-md p-1",
            OVERLAY_CLASSES[theme],
          )}
          style={{
            left: hoverTarget.left,
            top: hoverTarget.top,
            width: Math.min(
              HOVER_CHART_WIDTH,
              (map.current?.getContainer().clientWidth ?? HOVER_CHART_WIDTH) -
                2 * HOVER_OFFSET,
            ),
          }}
        >
          <div className="px-1 text-center text-xs font-bold">
            {shownHoverLabel ?? hoverTarget.label}
          </div>
          <div style={{ height: HOVER_CHART_HEIGHT }}>
            <BaseChart
              hideTitle
              onShow={showHoverLabel}
              padding={4}
              spec={hoverChartUrl}
              // Up level with the label, which is as tall as the spinner, and inset as it is.
              spinnerClassName="-top-4 left-1 size-4"
              theme={theme}
            />
          </div>
        </div>
      )}
      {/* Floats over the map rather than living in its context menu alone, since
          clicks only ever add to a selection and nothing else on screen says how
          to undo them. Styled like MapLibre's own controls (the legend). */}
      {selection.length > 0 && (
        <Button
          className={cn(
            "absolute top-2.5 right-2.5 z-10",
            OVERLAY_CLASSES[theme],
            theme === "dark" ? "hover:bg-neutral-800" : "hover:bg-neutral-100",
          )}
          onClick={() => setSelection(new GeographySelection())}
          size="sm"
        >
          <X /> Clear {selection.length}{" "}
          {selection.length === 1 ? "selection" : "selections"}
          <kbd
            className={cn(
              "rounded border px-1 font-sans text-[10px] leading-4",
              theme === "dark"
                ? "border-neutral-600 bg-neutral-800 text-neutral-400"
                : "border-neutral-300 bg-neutral-100 text-neutral-500",
            )}
          >
            Esc
          </kbd>
        </Button>
      )}
    </BaseMapContextMenu>
  );
}
