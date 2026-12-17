import { useAtomValue, useSetAtom } from "jotai";
import {
  Narrative as NarrativeData,
  narrativeAtom,
  narrativeFilterTagsAtom,
  tagOptionsAtom,
} from "@/helpers/state";

import TagToken from "./tag-token";
import { formatNarrativeByline } from "@/helpers/utils";

export default function Narrative({ narrative }: { narrative: NarrativeData }) {
  const setNarrative = useSetAtom(narrativeAtom);
  const filterTags = useAtomValue(narrativeFilterTagsAtom);
  const setFilterTags = useSetAtom(narrativeFilterTagsAtom);
  const tagOptions = useAtomValue(tagOptionsAtom);

  const selectTag = (tag: string) => {
    if (filterTags.some(({ value }) => value === tag)) return;
    const option = tagOptions.find(({ value }) => value === tag) || {
      value: tag,
      label: tag,
    };
    setFilterTags([...filterTags, option]);
  };

  return (
    <li className="p-4">
      <div>
        <h2 className="inline font-bold mb-2 mr-2">
          <a
            className="hover:underline"
            href={`#activity=narratives&narrative=${encodeURIComponent(narrative.id)}`}
            onClick={(e) => {
              e.preventDefault();
              setNarrative(narrative.id);
            }}
          >
            {narrative.title}
          </a>
        </h2>
        {narrative.tags.map((tag) => (
          <TagToken key={tag} name={tag} onClick={() => selectTag(tag)} />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {formatNarrativeByline(narrative)}
      </p>
    </li>
  );
}
