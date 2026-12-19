"use client";

import { ErrorState } from "../../shared/ui";

export function SessionError({ onRetry }: { onRetry?: () => void }) {
  return (
    <main>
      <ErrorState
        title="Не удалось проверить вход"
        onRetry={onRetry ?? (() => window.location.reload())}
      />
    </main>
  );
}
