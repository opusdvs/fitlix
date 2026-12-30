"use client";

import { useEffect, useTransition } from "react";
import SummaryLoading from "./loading";

export default function SummaryError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (!pending) return;
    // An interrupted navigation can outlive both server request timeouts.
    // Reload only the summary GET, never the completion request.
    const timer = window.setTimeout(() => window.location.reload(), 10_000);
    return () => window.clearTimeout(timer);
  }, [pending]);
  return <SummaryLoading onRetry={pending ? undefined : () => startTransition(retry)} />;
}
