"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

// Acts on a URL parameter once and then drops it. The global search dialog uses
// it twice: `?search=<term>` fills a list's search box, and `?contact=<id>` opens
// one record's sheet. Both are page state the dialog cannot reach from the top
// bar, so it links with a parameter instead — and the parameter is removed after
// it has been acted on, so a refresh or the Back button shows the plain page
// rather than re-applying something the member may have cleared.
export function useUrlParamOnce(param: string, handle: (value: string) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The page hands in a fresh function each render, so the effect re-runs often;
  // this is what keeps it to one call per arrival of the parameter.
  const handled = useRef(false);

  const value = searchParams.get(param);

  useEffect(() => {
    if (!value) {
      handled.current = false;
      return;
    }
    if (handled.current) return;
    handled.current = true;

    handle(value);

    const next = new URLSearchParams(searchParams.toString());
    next.delete(param);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [value, param, pathname, router, searchParams, handle]);
}
