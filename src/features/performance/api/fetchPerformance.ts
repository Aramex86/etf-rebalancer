// src/features/performance/api/fetchPerformance.ts

import type { PerformanceSummary } from "@/entities/ledger";

export type { PerformanceSummary };

/** Load the contribution breakdown and returns from GET /api/performance. */
export async function fetchPerformance(): Promise<PerformanceSummary> {
  const response = await fetch("/api/performance");
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(data?.error ?? "Не удалось загрузить доходность");
  }
  return data as PerformanceSummary;
}
