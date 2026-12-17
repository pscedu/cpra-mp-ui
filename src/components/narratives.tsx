import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { FallbackProps } from "react-error-boundary";
import {
  narrativesAtom,
  narrativeFilterTagsAtom,
  TagOption,
  tagOptionsAtom,
} from "@/helpers/state";

import Narrative from "@/components/narrative";
import RSelect from "@/components/ui/rselect";
import { Button } from "@/components/ui/button";

export default function Narratives() {
  const narratives = useAtomValue(narrativesAtom);
  const tagOptions = useAtomValue(tagOptionsAtom);
  const [filterTags, setFilterTags] = useAtom(narrativeFilterTagsAtom);

  // A narrative must have every selected tag.
  const shown = narratives.filter((narrative) =>
    filterTags.every(({ value }) => narrative.tags.includes(value)),
  );

  // Offer only tags the shown narratives have, so no choice empties the list.
  // A tag the portal has no label for yet still gets an option.
  const labels = new Map(tagOptions.map(({ value, label }) => [value, label]));
  const selected = new Set(filterTags.map(({ value }) => value));
  const options: TagOption[] = [...new Set(shown.flatMap((n) => n.tags))]
    .filter((tag) => !selected.has(tag))
    .map((tag) => ({ value: tag, label: labels.get(tag) || tag }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <>
      <div className="mx-4 mb-2 mt-1">
        <RSelect
          inputId="narrative-tags"
          options={options}
          isMulti={true}
          isClearable={true}
          className="w-full"
          placeholder="Filter by tag..."
          value={filterTags}
          onChange={(selected) => setFilterTags(selected as TagOption[])}
        />
      </div>
      {shown.length > 0 ? (
        <div className="rounded-lg border bg-card text-card-foreground shadow-sm mx-4">
          <ul className="divide-y">
            {shown.map((narrative) => (
              <Narrative key={narrative.id} narrative={narrative} />
            ))}
          </ul>
        </div>
      ) : (
        <p className="mx-4 italic">No narratives yet.</p>
      )}
    </>
  );
}

// Fallback for a failed index.json fetch, in the list or the detail view.
export function NarrativesError({ resetErrorBoundary }: FallbackProps) {
  const refreshNarratives = useSetAtom(narrativesAtom);
  return (
    <div className="mx-4 mt-1">
      <p className="mb-2">The narratives couldn't be loaded.</p>
      <Button
        variant="outline"
        className="cursor-pointer"
        onClick={() => {
          refreshNarratives();
          resetErrorBoundary();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
