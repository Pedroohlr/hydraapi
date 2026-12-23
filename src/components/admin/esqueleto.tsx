import { Card, Skeleton } from "@heroui/react";

/** Skeleton genérico das páginas do admin (usado pelos loading.tsx). */
export function EsqueletoAdmin({
  kpis = 4,
  linhas = 8,
  grafico = false,
}: {
  kpis?: number;
  linhas?: number;
  grafico?: boolean;
}) {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="space-y-2">
        <Skeleton className="h-6 w-48 rounded-lg" />
        <Skeleton className="h-4 w-72 max-w-full rounded-lg" />
      </div>
      {kpis > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: kpis }, (_, i) => (
            <Card key={i} className="p-4 space-y-3">
              <Skeleton className="h-3 w-24 rounded" />
              <Skeleton className="h-7 w-32 rounded" />
              <Skeleton className="h-3 w-20 rounded" />
            </Card>
          ))}
        </div>
      )}
      {grafico && (
        <Card className="p-4">
          <Skeleton className="h-48 w-full rounded-lg" />
        </Card>
      )}
      <Card className="p-4 space-y-3">
        {Array.from({ length: linhas }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full rounded" />
        ))}
      </Card>
    </div>
  );
}
