import { useState } from "react";
import type { ReactNode } from "react";
import { useT } from "@eolent/shell";
import type { ChangeState } from "@eolent/shell/data";
import { Alert, AlertDescription, AlertTitle, Link } from "@eolent/ui";

/**
 * Opens the printable page of a confirmed document through a print link: `request` asks the backend for one, `notice` says what happened and offers the link when the browser gave no tab. The call runs
 * through the caller's `change`, so a refusal shows where the caller shows its problems.
 */
export function usePrintLink(
  change: ChangeState,
  request: () => Promise<{ readonly url: string }>,
): { readonly print: () => void; readonly notice: ReactNode } {
  const t = useT();
  const [printed, setPrinted] = useState<string | undefined>(undefined);
  const [blocked, setBlocked] = useState<string | undefined>(undefined);
  const print = (): void => {
    // The tab is opened here, in the click (a browser may refuse a window that is opened after a request), and pointed at the link when it arrives; it gets no reference to this page (`opener` is cleared). The request for the page carries the address of this application as its Referer (checked in a real browser: a tab that is opened empty and pointed at a URL does), which is told to the API that this application talks to anyway; what must not travel is the secret of the link, and the page it opens sends nothing on (no resources, `Referrer-Policy: no-referrer`).
    const tab = window.open("", "_blank");
    if (tab !== null) {
      tab.opener = null;
    }
    void change
      // Asking for a print link is not a change to announce.
      .run(request, { success: null })
      .then((link) => {
        if (link === undefined) {
          tab?.close();
          return;
        }
        setPrinted(link.url);
        if (tab === null) {
          // The browser did not give a tab: the link is shown so that the user can open it.
          setBlocked(link.url);
        } else {
          tab.location.href = link.url;
        }
      });
  };
  const notice =
    printed === undefined ? null : (
      <Alert>
        <AlertTitle>{t("invoicing.print.ready")}</AlertTitle>
        <AlertDescription>{t("invoicing.print.detail")}</AlertDescription>
        {blocked === undefined ? null : (
          <AlertDescription>
            <Link inline href={blocked} target="_blank" rel="noopener noreferrer">
              {t("invoicing.print.open")}
            </Link>
          </AlertDescription>
        )}
      </Alert>
    );
  return { print, notice };
}
