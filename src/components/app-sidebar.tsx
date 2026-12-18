import * as React from "react";
import { Suspense } from "react";
import { useAtomValue } from "jotai";
import { activityAtom, issueAtom, narrativeAtom } from "@/helpers/state";

import { NavHelp } from "@/components/nav-help";
import { NavUser } from "@/components/nav-user";
import { ActivitySwitcher } from "@/components/activity-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

import DataSidebar from "@/components/data-sidebar";
import IssueDetail from "./issue-detail";
import IssueForm from "./issue-form";
import Issues from "./issues";
import NarrativeDetail from "./narrative-detail";
import Narratives, { NarrativesError } from "./narratives";
import { ErrorBoundary } from "react-error-boundary";
import VisualizationSidebar from "./visualization-sidebar";
import { LoaderCircle } from "lucide-react";
import DownloadSidebar from "./download-sidebar";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const activity = useAtomValue(activityAtom);
  const issue = useAtomValue(issueAtom);
  const narrative = useAtomValue(narrativeAtom);
  const { open } = useSidebar();

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <ActivitySwitcher />
      </SidebarHeader>
      <SidebarContent>
        {open && (
          <>
            {activity === "data" && (
              <>
                <DataSidebar />
                <VisualizationSidebar />
              </>
            )}
            {activity === "narratives" && (
              <ErrorBoundary
                FallbackComponent={NarrativesError}
                resetKeys={[narrative]}
              >
                <Suspense
                  fallback={<LoaderCircle className="animate-spin m-2" />}
                >
                  {narrative ? (
                    <NarrativeDetail key={narrative} id={narrative} />
                  ) : (
                    <Narratives />
                  )}
                </Suspense>
              </ErrorBoundary>
            )}
            {activity === "issues" && (
              <Suspense
                fallback={<LoaderCircle className="animate-spin m-2" />}
              >
                {issue ? (
                  issue === "new" ? (
                    <IssueForm />
                  ) : (
                    <IssueDetail />
                  )
                ) : (
                  <Issues />
                )}
              </Suspense>
            )}
          </>
        )}
      </SidebarContent>
      <SidebarFooter>
        {activity === "data" && <DownloadSidebar />}
        <NavHelp />
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
