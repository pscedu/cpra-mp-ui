import { CircleHelp } from "lucide-react";
import { helpUrl } from "@/helpers/config";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function NavHelp() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild tooltip="Help">
          <a href={helpUrl} target="_blank" rel="noopener noreferrer">
            <CircleHelp />
            <span>Help</span>
          </a>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
