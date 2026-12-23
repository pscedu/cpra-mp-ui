import { ReactNode } from "react";
import { portalBaseUrl } from "@/helpers/config";
import { openPortalLink } from "@/helpers/hash";

export default function CommentLink({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) {
  const isPortalLink = href.startsWith(portalBaseUrl);
  return (
    <a
      className="font-bold hover:underline"
      href={href}
      {...(!isPortalLink && { target: "_blank", rel: "noopener noreferrer" })}
      onClick={(e) => {
        if (isPortalLink) {
          e.preventDefault();
          openPortalLink(href);
        }
      }}
    >
      {children}
    </a>
  );
}
