"use client";

import { useEffect, useState } from "react";
import { CardAtom } from "@/shared/atoms/CardAtom";
import { colors, spacing, typography } from "@/shared/ui/tokens";
import { useIsMobile } from "@/shared/lib/useMediaQuery";
import {
  fetchPerformance,
  type PerformanceSummary,
} from "../api/fetchPerformance";

function formatMoney(value: number | null, currency: string): string {
  if (value === null) return "—";
  return `${value < 0 ? "−" : ""}${currency === "USD" ? "$" : ""}${Math.abs(
    value,
  ).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}${currency === "USD" ? "" : ` ${currency}`}`;
}

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value >= 0 ? "+" : "−"}${Math.abs(value * 100).toFixed(2)}%`;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("ru-RU");
}

interface MetricProps {
  label: string;
  value: string;
  hint?: string;
  tone?: "positive" | "negative" | "neutral";
}

function Metric({ label, value, hint, tone = "neutral" }: MetricProps) {
  const color =
    tone === "positive"
      ? colors.success[700]
      : tone === "negative"
        ? colors.danger[700]
        : colors.neutral[900];
  return (
    <div>
      <div
        style={{
          fontSize: typography.fontSize.sm,
          color: colors.neutral[500],
          fontFamily: typography.fontFamily.sans.join(", "),
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: typography.fontSize.lg,
          fontWeight: typography.fontWeight.semibold,
          color,
          fontFamily: typography.fontFamily.sans.join(", "),
        }}
      >
        {value}
      </div>
      {hint && (
        <div
          style={{
            fontSize: typography.fontSize.xs,
            color: colors.neutral[500],
            fontFamily: typography.fontFamily.sans.join(", "),
          }}
        >
          {hint}
        </div>
      )}
    </div>
  );
}

function tone(value: number | null): MetricProps["tone"] {
  if (value === null || Math.abs(value) < 1e-9) return "neutral";
  return value > 0 ? "positive" : "negative";
}

/**
 * "Мои вклады" card: how much was put in, what the account is worth,
 * what the market added, and money-weighted / time-weighted returns.
 */
export function PerformanceFeature({ refreshKey }: { refreshKey?: unknown }) {
  const isMobile = useIsMobile();
  const [summary, setSummary] = useState<PerformanceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPerformance()
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const textStyle = {
    color: colors.neutral[500],
    fontFamily: typography.fontFamily.sans.join(", "),
    fontSize: typography.fontSize.sm,
  } as const;

  return (
    <CardAtom>
      <h2
        style={{
          fontSize: typography.fontSize.xl,
          fontWeight: typography.fontWeight.semibold,
          color: colors.neutral[900],
          marginBottom: spacing[4],
          fontFamily: typography.fontFamily.sans.join(", "),
        }}
      >
        💰 Мои вклады
      </h2>

      {loading && <p style={textStyle}>⏳ Загрузка...</p>}
      {!loading && error && (
        <p style={{ ...textStyle, color: colors.danger[700] }}>⚠️ {error}</p>
      )}
      {!loading && !error && summary && !summary.available && (
        <p style={textStyle}>{summary.message}</p>
      )}

      {!loading && !error && summary?.available && (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)",
              gap: spacing[4],
            }}
          >
            <Metric
              label="Внесено"
              value={formatMoney(summary.netInvested, summary.baseCurrency)}
              hint={
                summary.withdrawals > 0
                  ? `взносы ${formatMoney(summary.deposits, summary.baseCurrency)}, выводы ${formatMoney(summary.withdrawals, summary.baseCurrency)}`
                  : undefined
              }
            />
            <Metric
              label="Стоит сейчас"
              value={formatMoney(summary.currentValue, summary.baseCurrency)}
              hint={`на ${formatDate(summary.valueDate)}`}
            />
            <Metric
              label="Дал рынок"
              value={formatMoney(summary.marketGain, summary.baseCurrency)}
              tone={tone(summary.marketGain)}
            />
            <Metric
              label="Дивиденды после налога"
              value={formatMoney(summary.dividendsNet, summary.baseCurrency)}
              tone={tone(summary.dividendsNet)}
            />
            <Metric
              label="Комиссии и сборы"
              value={formatMoney(summary.costs, summary.baseCurrency)}
              tone={tone(summary.costs)}
            />
            <Metric
              label="Итого заработано"
              value={formatMoney(summary.totalGain, summary.baseCurrency)}
              tone={tone(summary.totalGain)}
            />
            <Metric
              label="Доходность ваших денег (XIRR)"
              value={formatPercent(summary.xirr)}
              hint="в год, с учётом дат взносов"
              tone={tone(summary.xirr)}
            />
            <Metric
              label="Доходность стратегии (TWR)"
              value={formatPercent(summary.twrCumulative)}
              hint={
                summary.twrNote ??
                (summary.twrAnnualized !== null
                  ? `${formatPercent(summary.twrAnnualized)} в год`
                  : "за весь период журнала")
              }
              tone={tone(summary.twrCumulative)}
            />
          </div>

          <p style={{ ...textStyle, marginTop: spacing[4] }}>
            Журнал: {formatDate(summary.journalStart)} —{" "}
            {formatDate(summary.journalEnd)}
          </p>
          {summary.warnings.map((warning, i) => (
            <p
              key={i}
              style={{ ...textStyle, color: colors.warning[700] }}
            >
              ⚠️ {warning}
            </p>
          ))}
        </>
      )}
    </CardAtom>
  );
}
