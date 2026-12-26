"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { fetchSession, serverClockOffset } from "./fetch-session";
import { SessionError } from "./session-error";

const loginChannel = "fitlix.login";

export function notifyLogin() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(loginChannel);
  channel.postMessage("login");
  channel.close();
}

async function currentSession() {
  const session = await fetchSession();
  if (!session || session === "unavailable") return session;
  const bytes = new TextEncoder().encode(session.csrfToken);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
  return { key, serverTime: session.serverTime };
}

type SessionActions = {
  clockOffset: number;
  sessionKey: string;
  sessionSignal: AbortSignal;
  reload: () => void;
  endSession: () => void;
  checkSession: () => void;
};
const SessionContext = createContext<SessionActions | null>(null);

export function useServerClockOffset() {
  return useContext(SessionContext)?.clockOffset ?? 0;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("Missing session provider");
  return session;
}

type Props = { sessionKey: string; children: ReactNode };

// Next.js can reuse an earlier layout while fetching a page with a different cookie.
export function SessionPage({ sessionKey, children }: Props) {
  const { sessionKey: layoutKey, reload } = useSession();
  const matches = sessionKey === layoutKey;
  useLayoutEffect(() => {
    if (!matches) reload();
  }, [matches, reload]);
  return matches ? children : null;
}

export function SessionSync({ sessionKey, serverTime, children }: Props & { serverTime?: number }) {
  const [clockOffset, setClockOffset] = useState(() => serverClockOffset(serverTime, Date.now()));
  const [session] = useState(() => new AbortController());
  const logout = useRef<BroadcastChannel | null>(null);
  const diary = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  const [unavailable, setUnavailable] = useState(false);

  // Hide synchronously, including before a browser history snapshot. Keep the
  // form mounted during revalidation so returning to the same session is safe.
  const hide = useCallback(() => {
    revision.current++;
    if (diary.current) diary.current.hidden = true;
  }, []);

  const reload = useCallback(() => {
    hide();
    session.abort();
    window.location.reload();
  }, [hide, session]);

  const showLogin = useCallback(() => {
    hide();
    session.abort();
    window.location.replace("/login");
  }, [hide, session]);

  const checkSession = useCallback(async () => {
    hide();
    const check = revision.current;
    const current = await currentSession().catch(() => "unavailable" as const);
    if (!diary.current || check !== revision.current) return;
    if (!current) return showLogin();
    if (current === "unavailable") {
      // A modal dialog would prevent interaction with the retry button.
      diary.current
        .querySelectorAll<HTMLDialogElement>("dialog[open]")
        .forEach((dialog) => dialog.close());
      setUnavailable(true);
      return;
    }
    if (current.key !== sessionKey) return reload();
    if (current.serverTime !== undefined)
      setClockOffset(serverClockOffset(current.serverTime, Date.now()));
    setUnavailable(false);
    diary.current.hidden = false;
  }, [hide, reload, sessionKey, showLogin]);

  useEffect(() => {
    let login: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== "undefined") {
      login = new BroadcastChannel(loginChannel);
      login.onmessage = (event) => {
        if (event.data === "login") reload();
      };
      logout.current = new BroadcastChannel("fitlix.session." + sessionKey);
      logout.current.onmessage = (event) => {
        if (event.data === "logout") showLogin();
      };
    } else {
      // Switching between two visible windows need not change document.hidden.
      window.addEventListener("focus", checkSession);
    }

    function onVisibilityChange() {
      if (document.hidden) hide();
      else void checkSession();
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) void checkSession();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("popstate", checkSession);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("popstate", checkSession);
      window.removeEventListener("focus", checkSession);
      login?.close();
      logout.current?.close();
      logout.current = null;
    };
  }, [checkSession, hide, reload, sessionKey, showLogin]);

  function endSession() {
    logout.current?.postMessage("logout");
    showLogin();
  }

  return (
    <SessionContext
      value={{
        clockOffset,
        sessionKey,
        sessionSignal: session.signal,
        reload,
        endSession,
        checkSession,
      }}
    >
      {unavailable && <SessionError onRetry={checkSession} />}
      <div ref={diary}>{children}</div>
    </SessionContext>
  );
}
