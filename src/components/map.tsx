import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  catalogQueriesAtom,
  derivedAnalysisAtom,
  hoverAtom,
  hoverDimensionAtom,
  mapPositionAtom,
  mapTilesLoadingAtom,
  modeAtom,
  selectedGeographiesAtom,
  mapOptionsAtom,
  maxSelectedGeographiesAtom,
  projectModelGroupsAtom,
} from "@/helpers/state";

import "maplibre-gl/dist/maplibre-gl.css";

import BaseMap from "@/components/base-map";
import { useTheme } from "@/components/theme-provider";
import { Geography } from "@/helpers/types";

// Map using MapLibre GL.
export default function Map({
  className = "",
  styleParams = [],
}: {
  className?: string;
  styleParams?: [string, any][];
}) {
  const maxSelectedGeographies = useAtomValue(maxSelectedGeographiesAtom);
  const analysis = useAtomValue(modeAtom);
  const derivedAnalysis = useAtomValue(derivedAnalysisAtom);
  const mapCatalogQuery = useAtomValue(catalogQueriesAtom).getMapCatalogQuery();
  const [selectedGeographies, setSelectedGeographies] = useAtom(
    selectedGeographiesAtom,
  );
  const [mapPosition, setMapPosition] = useAtom(mapPositionAtom);
  const setMapLoading = useSetAtom(mapTilesLoadingAtom);
  const mapOptions = useAtomValue(mapOptionsAtom);
  const projectModelGroups = useAtomValue(projectModelGroupsAtom);
  const { theme } = useTheme();

  // Projects follow the data's model group unless the reader picked others, in
  // which case "current" has to be spelled out alongside them.
  const projectParams: [string, number][] =
    projectModelGroups.length === 1 && projectModelGroups[0] === "current"
      ? []
      : projectModelGroups
          .flatMap((group) =>
            group === "current"
              ? mapCatalogQuery.getMapModelGroupIds({
                  analysis,
                  derivedAnalysis,
                })
              : [group],
          )
          .map((id) => ["projects_model_group_id", id]);

  const styleUrl = mapCatalogQuery.getMapStyleUrl({
    analysis,
    derivedAnalysis,
    mapOptions,
    // Vector grid values are joined onto static grid tiles in the browser (`BaseMap`'s
    // `loadStyle`) rather than into each tile on the server, so a selection change
    // refetches one table of values instead of every tile.
    extraParams: [["vector_join", "client"], ...projectParams, ...styleParams],
  });
  const gridLabel = mapCatalogQuery.dataset.grid.label.toLowerCase();

  // The hover chart is one of the charts the panel could show for this selection that
  // reads at the popup's size, drawn for the one grid cell under the pointer. One that
  // isn't offered (a stale permalink, or a variable it can't draw) is not shown rather
  // than requested.
  const hover = useAtomValue(hoverAtom);
  const hoverDimension = useAtomValue(hoverDimensionAtom);
  const hoverChartOffered = mapCatalogQuery.structure
    .offeredHoverVisualizations(
      derivedAnalysis,
      mapCatalogQuery.dataset.variable.name,
    )
    .some((visualization) => visualization.name === hover);
  const getHoverChartUrl = hoverChartOffered
    ? (geography: Geography) =>
        mapCatalogQuery.getVisualizationUrl({
          analysis,
          derivedAnalysis,
          selectedGeographies: [geography],
          visualizationType: hover,
          xDimension: hoverDimension,
        })
    : null;
  const [z, y, x] = mapPosition;

  return (
    <BaseMap
      center={[x, y]}
      className={className}
      grid={mapCatalogQuery.dataset.grid}
      getHoverChartUrl={getHoverChartUrl}
      gridLabel={gridLabel}
      maxSelectedGeographies={maxSelectedGeographies}
      selectedGeographies={selectedGeographies}
      setMapLoading={setMapLoading}
      setMapPosition={setMapPosition}
      setSelectedGeographies={setSelectedGeographies}
      styleUrl={styleUrl}
      theme={theme}
      zoom={z}
    />
  );
}
