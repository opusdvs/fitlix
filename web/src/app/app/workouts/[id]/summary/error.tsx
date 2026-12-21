"use client";

import { useTransition } from "react";
import SummaryLoading from "./loading";

export default function SummaryError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();
  return <SummaryLoading onRetry={pending ? undefined : () => startTransition(retry)} />;
}
