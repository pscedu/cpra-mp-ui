import { useAtom, useAtomValue } from "jotai";
import {
  catalogQueriesAtom,
  derivedAnalysisAtom,
  hoverAtom,
  hoverDimensionAtom,
  structureAtom,
} from "@/helpers/state";

import ChartDimensionSelect from "@/components/chart-dimension-select";
import SidebarSelect from "@/components/sidebar-select";
import { MousePointer2 } from "lucide-react";

// What is shown while hovering over a map grid cell -- any chart the panel could show
// for this selection that reads at the popup's size, or nothing -- and its x axis when
// it has a dimension one.
export default function HoverSelect() {
  const structure = useAtomValue(structureAtom);
  const mapCatalogQuery = useAtomValue(catalogQueriesAtom).getMapCatalogQuery();
  const derivedAnalysis = useAtomValue(derivedAnalysisAtom);
  const [hover, setHover] = useAtom(hoverAtom);
  const [hoverDimension, setHoverDimension] = useAtom(hoverDimensionAtom);

  if (!structure || !mapCatalogQuery) return;

  const options = [
    { label: "None", value: "none" },
    ...structure
      .offeredHoverVisualizations(
        derivedAnalysis,
        mapCatalogQuery.dataset.variable.name,
      )
      .map((viz) => ({ label: viz.label, value: viz.name })),
  ];

  return (
    <>
      <SidebarSelect
        id="hover"
        label="Hover"
        options={options}
        value={
          options.find((option) => option.value === hover) ? hover : "none"
        }
        onChange={setHover}
        icon={MousePointer2}
        valuePrefix="Hover"
      />
      <ChartDimensionSelect
        id="hover-dimension"
        label="Hover X Axis"
        onChange={setHoverDimension}
        value={hoverDimension}
        visualizationType={hover}
      />
    </>
  );
}
