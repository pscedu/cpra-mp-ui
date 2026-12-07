import { useAtomValue } from "jotai";
import {
  catalogQueriesAtom,
  derivedAnalysisAtom,
  modeAtom,
  structureAtom,
} from "@/helpers/state";

import SidebarSelect from "@/components/sidebar-select";
import { MoveHorizontal } from "lucide-react";

// The x axis of a dimension-axis chart (`dimension-line`), shown only when
// `visualizationType` is one. An unset or no longer chartable `value` shows the
// dimension `CatalogQuery.getVisualizationUrl` falls back to, so the control always
// names the axis the chart is actually drawn with.
export default function ChartDimensionSelect({
  id,
  label,
  onChange,
  value,
  visualizationType,
}: {
  id: string;
  label: string;
  onChange: (value: string) => void;
  value: string | null;
  visualizationType: string;
}) {
  const structure = useAtomValue(structureAtom);
  const mapCatalogQuery = useAtomValue(catalogQueriesAtom).getMapCatalogQuery();
  const analysis = useAtomValue(modeAtom);
  const derivedAnalysis = useAtomValue(derivedAnalysisAtom);

  const visualization = structure?.visualizationsMap[visualizationType];
  if (!visualization?.dimension_axis || !mapCatalogQuery) return null;

  const options = mapCatalogQuery
    .getChartableDimensions({ analysis, derivedAnalysis })
    .map((dimension) => ({ label: dimension.label, value: dimension.name }));
  if (!options.length) return null;

  return (
    <SidebarSelect
      id={id}
      label={label}
      options={options}
      value={
        options.find((option) => option.value === value)?.value ??
        options[0].value
      }
      onChange={onChange}
      icon={MoveHorizontal}
      valuePrefix="X Axis"
    />
  );
}
