"use client";

import { useEffect, useRef, useState } from "react";
import axios from "axios";

import { Axios } from "@/lib/axios";
import { apiRoutes } from "@/lib/constants";
import { mapSearchFromApi, type SearchGroup } from "@/lib/search/types";

// Two characters is the API's own floor, so asking with one would only earn a 400.
export const MIN_SEARCH_LENGTH = 2;
// Long enough that typing a name is one request rather than ten.
const DEBOUNCE_MS = 300;

type State = {
  groups: SearchGroup[];
  // The term the groups in hand actually answer, so the empty state can quote
  // what was searched for and not what is being typed now.
  answered: string;
  isLoading: boolean;
  error: string | null;
};

const IDLE: State = { groups: [], answered: "", isLoading: false, error: null };

// One debounced call to /app/search per pause in typing, with the previous call
// cancelled. Without the cancel a slow answer for "ac" could land after the quick
// one for "acme" and show the wrong results for what is on screen.
export function useGlobalSearch(term: string, enabled: boolean) {
  const [state, setState] = useState<State>(IDLE);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    const trimmed = term.trim();

    if (!enabled || trimmed.length < MIN_SEARCH_LENGTH) {
      inFlight.current?.abort();
      inFlight.current = null;
      setState(IDLE);
      return;
    }

    const timer = setTimeout(() => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setState((previous) => ({ ...previous, isLoading: true, error: null }));

      Axios.get(apiRoutes.globalSearch, { params: { q: trimmed }, signal: controller.signal })
        .then((response) => {
          const answer = mapSearchFromApi(response.data?.data);
          setState({ groups: answer.groups, answered: trimmed, isLoading: false, error: null });
        })
        .catch((error: unknown) => {
          // A cancelled call is the next keystroke doing its job, not a failure.
          if (axios.isCancel(error) || (axios.isAxiosError(error) && error.code === "ERR_CANCELED")) return;
          const message =
            (axios.isAxiosError(error) && (error.response?.data as { message?: string } | undefined)?.message) ||
            "Couldn't search just now. Try again in a moment.";
          setState({ groups: [], answered: trimmed, isLoading: false, error: message });
        });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [term, enabled]);

  // Nothing is left running once the dialog goes.
  useEffect(() => () => inFlight.current?.abort(), []);

  return state;
}
