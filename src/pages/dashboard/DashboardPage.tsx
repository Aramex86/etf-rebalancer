"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { AIExplanationFeature } from "@/features/ai-explanation";
import {
  applyPortfolioPrices,
  CalculateAllocationFeature,
  calculateAllocation,
  getCashValue,
  getInvestedValue,
} from "@/features/calculate-allocation";
import { fetchPortfolioRules } from "@/features/portfolio-rules";
import { PerformanceFeature } from "@/features/performance";
import {
  fetchPortfolioSnapshot,
  ParsedPortfolio,
} from "@/features/portfolio-upload";
import { ButtonAtom } from "@/shared/atoms/ButtonAtom";
import { PortfolioPositionMolecule } from "@/shared/molecules/PortfolioPositionMolecule";
import { UserMenuMolecule } from "@/shared/molecules/UserMenuMolecule";
import { CardAtom } from "@/shared/atoms/CardAtom";
import { colors, spacing, typography } from "@/shared/ui/tokens";

function PortfolioPositionsContent({
  loading,
  portfolio,
  targetAllocations,
  rulePrices,
  depositAmount,
}: {
  loading: boolean;
  portfolio: ParsedPortfolio | null;
  targetAllocations: Record<string, number>;
  rulePrices: Record<string, number>;
  depositAmount: number;
}) {
  const pricedPortfolio = portfolio
    ? applyPortfolioPrices(portfolio, rulePrices)
    : null;
  const investedValue = pricedPortfolio ? getInvestedValue(pricedPortfolio) : 0;

  // Compute projected weights after deposit allocation
  const projectedWeights = useMemo(() => {
    if (!pricedPortfolio || depositAmount <= 0) return null;

    const recommendations = calculateAllocation(
      pricedPortfolio,
      depositAmount,
      pricedPortfolio.prices ?? {},
      targetAllocations,
    );

    // Weights are measured against ETF holdings only (cash excluded).
    const totalAfter = getInvestedValue(pricedPortfolio) + depositAmount;
    const weights: Record<string, number> = {};

    // Non-rebalanced ETFs: value stays the same, but weight drops
    // because the total portfolio grows by depositAmount
    for (const [symbol, value] of Object.entries(pricedPortfolio.positions)) {
      weights[symbol] = totalAfter > 0 ? value / totalAfter : 0;
    }

    // Apply recommendations: ETFs receiving new money get updated weights
    for (const rec of recommendations) {
      const currentValue = pricedPortfolio.positions[rec.symbol] || 0;
      weights[rec.symbol] = (currentValue + rec.amount) / totalAfter;
    }

    return weights;
  }, [pricedPortfolio, depositAmount, targetAllocations]);

  if (loading) {
    return <p style={{ color: colors.neutral[500] }}>⏳ Загрузка...</p>;
  }

  if (!portfolio) {
    return (
      <p style={{ color: colors.neutral[500] }}>
        Загрузите скриншот портфеля для отображения данных
      </p>
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: spacing[3],
      }}
    >
      {Object.entries(pricedPortfolio!.positions).map(([symbol, value]) => {
        const currentWeight = investedValue > 0 ? value / investedValue : 0;
        const target = targetAllocations[symbol] || 0;
        const price = pricedPortfolio!.prices?.[symbol];
        const shares = pricedPortfolio!.shares?.[symbol];
        const newWeight = projectedWeights?.[symbol];
        return (
          <PortfolioPositionMolecule
            key={symbol}
            symbol={symbol}
            value={value}
            weight={currentWeight * 100}
            targetWeight={target * 100}
            newWeight={newWeight !== undefined ? newWeight * 100 : undefined}
            price={price}
            shares={shares}
          />
        );
      })}
    </div>
  );
}

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  const [amount, setAmount] = useState(0);
  const [calculationTrigger, setCalculationTrigger] = useState(0);
  const [portfolio, setPortfolio] = useState<ParsedPortfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [targetAllocations, setTargetAllocations] = useState<
    Record<string, number>
  >({});
  const [rulePrices, setRulePrices] = useState<Record<string, number>>({});
  const [loadingTargets, setLoadingTargets] = useState(true);

  // Загружаем последний снапшот из БД при монтировании
  useEffect(() => {
    fetchPortfolioSnapshot()
      .then((snapshot) => {
        if (snapshot) {
          setPortfolio(snapshot);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Загружаем целевые доли
  useEffect(() => {
    fetchPortfolioRules()
      .then((rules) => {
        const allocations: Record<string, number> = {};
        const prices: Record<string, number> = {};
        for (const rule of rules) {
          allocations[rule.symbol] = rule.targetWeight;
          if (rule.price !== null && rule.price > 0) {
            prices[rule.symbol] = rule.price;
          }
        }
        setTargetAllocations(allocations);
        setRulePrices(prices);
      })
      .catch(() => setTargetAllocations({}))
      .finally(() => setLoadingTargets(false));
  }, []);

  const handleCalculate = useCallback(() => {
    setCalculationTrigger((prev) => prev + 1);
  }, []);

  return (
    <div style={{ minHeight: "100vh" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          padding: `${spacing[2]} ${spacing[4]}`,
          borderBottom: `1px solid ${colors.neutral[200]}`,
          backgroundColor: colors.neutral[0],
        }}
      >
        <UserMenuMolecule />
      </header>
      <main
        style={{
          minHeight: "calc(100vh - 60px)",
          backgroundColor: colors.neutral[50],
          padding: `${spacing[6]} ${spacing[4]}`,
        }}
      >
        <div
          style={{
            width: "100%",
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "1fr",
            gap: spacing[4],
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
            }}
          >
            <Link href="/rules">
              <ButtonAtom variant="secondary" size="sm">
                ⚙️ Правила портфеля
              </ButtonAtom>
            </Link>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: spacing[4],
              alignItems: "start",
            }}
          >
            <div
              style={{
                flex: "1 1 300px",
                minWidth: "280px",
                display: "grid",
                gap: spacing[4],
              }}
            >
              <CalculateAllocationFeature
                amount={amount}
                onAmountChange={setAmount}
                onCalculate={handleCalculate}
                portfolio={
                  portfolio
                    ? applyPortfolioPrices(portfolio, rulePrices)
                    : undefined
                }
              />
            </div>
            <div style={{ flex: "1 1 300px", minWidth: "280px" }}>
              <AIExplanationFeature
                amount={amount}
                trigger={calculationTrigger}
                portfolio={portfolio}
              />
            </div>
          </div>

          {/* 📊 Текущий портфель из БД — на всю ширину */}
          <CardAtom>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: spacing[4],
                flexWrap: "wrap",
                gap: spacing[2],
              }}
            >
              <h2
                style={{
                  fontSize: typography.fontSize.xl,
                  fontWeight: typography.fontWeight.semibold,
                  color: colors.neutral[900],
                  fontFamily: typography.fontFamily.sans.join(", "),
                }}
              >
                📊 Текущий портфель
              </h2>
              <span
                style={{
                  fontSize: typography.fontSize.sm,
                  fontWeight: typography.fontWeight.medium,
                  color: colors.neutral[500],
                  fontFamily: typography.fontFamily.sans.join(", "),
                }}
              >
                ${portfolio?.totalValue?.toLocaleString() || "0"}
                {portfolio && getCashValue(portfolio) > 0
                  ? ` · наличные $${getCashValue(portfolio).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                  : ""}
              </span>
            </div>

            <PortfolioPositionsContent
              loading={loading || loadingTargets}
              portfolio={portfolio}
              targetAllocations={targetAllocations}
              rulePrices={rulePrices}
              depositAmount={amount}
            />
          </CardAtom>

          <PerformanceFeature refreshKey={portfolio} />
        </div>
      </main>
    </div>
  );
}
