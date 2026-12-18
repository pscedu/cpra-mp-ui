import { useAtom, useAtomValue } from "jotai";
import {
  catalogQueriesAtom,
  derivedAnalysisAtom,
  mapOptionsAtom,
  modeAtom,
  PROJECT_MODEL_GROUPS,
  ProjectModelGroup,
  projectModelGroupsAtom,
} from "@/helpers/state";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EllipsisVertical } from "lucide-react";

export default function MapOptionsMenu() {
  const [mapOptions, setMapOptions] = useAtom(mapOptionsAtom);
  const setOption = (key: string, value: boolean) =>
    setMapOptions({ ...mapOptions, [key]: value });

  const [projectModelGroups, setProjectModelGroups] = useAtom(
    projectModelGroupsAtom,
  );
  const analysis = useAtomValue(modeAtom);
  const derivedAnalysis = useAtomValue(derivedAnalysisAtom);
  const currentIds = useAtomValue(catalogQueriesAtom)
    .getMapCatalogQuery()
    .getMapModelGroupIds({ analysis, derivedAnalysis });
  const projectChoices: [ProjectModelGroup, string][] = [
    [
      "current",
      `Current Plan Implementation Scenario${currentIds.length ? ` (${currentIds.join(", ")})` : ""}`,
    ],
    ...PROJECT_MODEL_GROUPS.map(([id, label]): [ProjectModelGroup, string] => [
      id,
      `${label} (${id})`,
    ]),
  ];
  // Unchecking every group is how projects are hidden, so `showProjects` follows
  // the checkboxes. While hidden, the groups reset to the default so the hash
  // stays clean.
  const shownGroups = mapOptions.showProjects ? projectModelGroups : [];
  const toggleProjectModelGroup = (group: ProjectModelGroup, on: boolean) => {
    // Kept in `projectChoices` order so the hash doesn't depend on click order.
    const groups = projectChoices
      .map(([value]) => value)
      .filter((value) => (value === group ? on : shownGroups.includes(value)));
    setProjectModelGroups(groups.length ? groups : ["current"]);
    if (mapOptions.showProjects !== groups.length > 0)
      setOption("showProjects", groups.length > 0);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-max">
        <DropdownMenuLabel>Map Options</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={mapOptions.showGridLabels}
          onCheckedChange={(checked) => setOption("showGridLabels", checked)}
        >
          Show Grid Labels (Zoom Dependent)
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={mapOptions.showGridLines}
          onCheckedChange={(checked) => setOption("showGridLines", checked)}
        >
          Show Grid Lines (Zoom Dependent)
        </DropdownMenuCheckboxItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Show Projects</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {projectChoices.map(([value, label]) => (
              <DropdownMenuCheckboxItem
                key={value}
                checked={shownGroups.includes(value)}
                onCheckedChange={(on) => toggleProjectModelGroup(value, on)}
                onSelect={(event) => event.preventDefault()}
              >
                {label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuCheckboxItem
          checked={mapOptions.showWater}
          onCheckedChange={(checked) => setOption("showWater", checked)}
        >
          Show Water
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
