import { Suspense, use } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { ErrorBoundary, FallbackProps } from "react-error-boundary";
import {
  forgetNarrativeBody,
  getNarrativeBody,
  NarrativeFetchError,
  narrativeAtom,
  narrativesAtom,
} from "@/helpers/state";
import { markdownToComment } from "@/helpers/clickup";

import { LoaderCircle, X } from "lucide-react";
import CommentText from "./comment-text";
import TagToken from "./tag-token";
import { Button } from "./ui/button";
import { formatNarrativeByline } from "@/helpers/utils";

export default function NarrativeDetail({ id }: { id: string }) {
  // Start the text fetch before reading the index, which suspends, so a
  // permalink fetches both at once.
  getNarrativeBody(id);
  const narratives = useAtomValue(narrativesAtom);
  const setNarrative = useSetAtom(narrativeAtom);
  const narrative = narratives.find((n) => n.id === id);

  const close = (
    <Button
      className="cursor-pointer"
      variant="ghost"
      title="Close"
      onClick={() => setNarrative(null)}
    >
      <X />
    </Button>
  );

  if (!narrative)
    return (
      <div className="p-4 flex items-start justify-between">
        <NotFound />
        {close}
      </div>
    );

  return (
    <div className="p-4">
      <div className="flex items-start justify-between mb-2">
        <h2 className="font-bold text-2xl/6 me-2 text-left">
          {narrative.title}
        </h2>
        {close}
      </div>
      <div className="mb-2">
        {narrative.tags.map((tag) => (
          <TagToken key={tag} name={tag} />
        ))}
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        {formatNarrativeByline(narrative)}
      </p>
      <ErrorBoundary
        FallbackComponent={BodyError}
        onReset={() => forgetNarrativeBody(id)}
      >
        <Suspense fallback={<LoaderCircle className="animate-spin" />}>
          <NarrativeBody id={id} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

function NarrativeBody({ id }: { id: string }) {
  const body = use(getNarrativeBody(id));
  return <CommentText comment={markdownToComment(body)} />;
}

function NotFound() {
  const setNarrative = useSetAtom(narrativeAtom);
  return (
    <div>
      <p className="mb-2">
        This narrative doesn't exist. It may have been renamed or removed.
      </p>
      <a
        className="font-bold hover:underline"
        href="#activity=narratives"
        onClick={(e) => {
          e.preventDefault();
          setNarrative(null);
        }}
      >
        All narratives
      </a>
    </div>
  );
}

function BodyError({ error, resetErrorBoundary }: FallbackProps) {
  if (error instanceof NarrativeFetchError && error.status === 404)
    return <NotFound />;
  return (
    <div>
      <p className="mb-2">This narrative's text couldn't be loaded.</p>
      <Button
        variant="outline"
        className="cursor-pointer"
        onClick={resetErrorBoundary}
      >
        Try again
      </Button>
    </div>
  );
}
