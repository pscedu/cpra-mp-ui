import { useAtomValue } from "jotai";
import { catalogQueriesAtom, structureAtom } from "@/helpers/state";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import VisualizationSelect from "./visualization-select";
import HoverSelect from "./hover-select";
import MapSelect from "./map-select";

export default function VisualizationSidebar() {
  const structure = useAtomValue(structureAtom);
  const mapCatalogQuery = useAtomValue(catalogQueriesAtom).getMapCatalogQuery();

  if (!structure || !mapCatalogQuery) return;

  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Select visualization</SidebarGroupLabel>
        <SidebarMenu>
          <SidebarMenuItem className="px-1">
            <MapSelect />
          </SidebarMenuItem>
          <SidebarMenuItem className="px-1">
            <VisualizationSelect />
          </SidebarMenuItem>
          <SidebarMenuItem className="px-1">
            <HoverSelect />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}
