// src/app/api/performance/route.ts
// GET — contribution breakdown, XIRR and TWR from the money journal.

import { NextResponse } from "next/server";
import { runMigrations } from "@/shared/lib/migrations";
import { getLatestPortfolioSnapshot } from "@/entities/portfolio";
import {
  buildBreakdown,
  findShareMismatches,
  getCashFlows,
  getTrades,
  reconstructState,
  timeWeightedReturn,
  xirr,
  xirrFlows,
} from "@/entities/ledger";
import type {
  CashFlow,
  PerformanceSummary,
  PriceSeries,
  Trade,
} from "@/entities/ledger";
import {
  fetchPriceHistory,
  getWatchlistBySymbol,
  WATCHLIST_SEED,
} from "@/entities/market-data";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Account base currency. Flows in other currencies are not converted yet. */
const BASE_CURRENCY = "USD";
/** Yahoo history used for TWR valuations covers this many days back. */
const PRICE_HISTORY_DAYS = 3 * 365;

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function emptySummary(message: string): PerformanceSummary {
  return {
    available: false,
    message,
    baseCurrency: BASE_CURRENCY,
    journalStart: null,
    journalEnd: null,
    valueDate: null,
    currentValue: null,
    netInvested: 0,
    deposits: 0,
    withdrawals: 0,
    dividendsNet: 0,
    costs: 0,
    interest: 0,
    totalGain: 0,
    marketGain: 0,
    xirr: null,
    twrCumulative: null,
    twrAnnualized: null,
    twrNote: null,
    warnings: [],
  };
}

async function yahooSymbolFor(symbol: string): Promise<string | null> {
  const item = await getWatchlistBySymbol(symbol).catch(() => null);
  if (item) return item.yahooSymbol;
  return WATCHLIST_SEED.find((s) => s.symbol === symbol)?.yahooSymbol ?? null;
}

/** Load daily closes for every traded symbol; null if any is unavailable. */
async function loadPrices(
  trades: Trade[],
): Promise<Record<string, PriceSeries> | null> {
  const symbols = [...new Set(trades.map((t) => t.symbol))];
  const prices: Record<string, PriceSeries> = {};

  for (const symbol of symbols) {
    const yahooSymbol = await yahooSymbolFor(symbol);
    if (!yahooSymbol) return null;
    const history = await fetchPriceHistory(yahooSymbol, "3y", "1d");
    if (history.length === 0) return null;
    prices[symbol] = history;
  }
  return prices;
}

export async function GET() {
  try {
    await runMigrations();

    const [allFlows, allTrades, snapshot] = await Promise.all([
      getCashFlows(),
      getTrades(),
      getLatestPortfolioSnapshot(),
    ]);

    if (allFlows.length === 0) {
      return NextResponse.json(
        emptySummary(
          "Загрузите выписку IB в CSV на странице правил, чтобы увидеть ваши вклады",
        ),
      );
    }
    if (!snapshot) {
      return NextResponse.json(
        emptySummary("Нет снимка портфеля для текущей стоимости"),
      );
    }

    const valueDate = toIsoDate(snapshot.createdAt);
    const currentValue = snapshot.totalValue;
    const flows: CashFlow[] = allFlows.filter((f) => f.date <= valueDate);
    const trades: Trade[] = allTrades.filter((t) => t.date <= valueDate);
    const warnings: string[] = [];

    const foreign = [
      ...new Set(
        [...flows, ...trades]
          .map((row) => row.currency)
          .filter((currency) => currency !== BASE_CURRENCY),
      ),
    ];
    if (foreign.length > 0) {
      warnings.push(
        `Операции в ${foreign.join(", ")} пока не учитываются: нет пересчёта в ${BASE_CURRENCY}`,
      );
    }

    const state = reconstructState(flows, trades, valueDate, BASE_CURRENCY);
    const mismatches = findShareMismatches(state.shares, snapshot.shares);
    const journalComplete = mismatches.length === 0;
    if (!journalComplete) {
      warnings.push(
        `Журнал неполный: количество акций ${mismatches.join(", ")} не сходится со снимком. ` +
          "Загрузите выписки за всю историю счёта",
      );
    }

    const breakdown = buildBreakdown(flows, trades, currentValue, BASE_CURRENCY);
    const rate = xirr(
      xirrFlows(flows, currentValue, valueDate, BASE_CURRENCY),
    );

    let twrCumulative: number | null = null;
    let twrAnnualized: number | null = null;
    let twrNote: string | null = null;
    const journalStart = flows[0]?.date ?? null;
    const oldestPriceDate = toIsoDate(
      new Date(Date.now() - PRICE_HISTORY_DAYS * 86_400_000),
    );

    if (!journalComplete) {
      twrNote = "TWR не считается, пока журнал неполный";
    } else if (journalStart && journalStart < oldestPriceDate) {
      twrNote = "TWR пока считается только за последние 3 года истории";
    } else {
      try {
        const prices = await loadPrices(trades);
        const twr = prices
          ? timeWeightedReturn(
              flows,
              trades,
              prices,
              currentValue,
              valueDate,
              BASE_CURRENCY,
            )
          : null;
        if (twr) {
          twrCumulative = twr.cumulative;
          twrAnnualized = twr.annualized;
        } else {
          twrNote = "Не хватает цен для расчёта TWR";
        }
      } catch (error) {
        console.error("[performance] Price history failed:", error);
        twrNote = "Цены Yahoo сейчас недоступны, TWR не посчитан";
      }
    }

    const summary: PerformanceSummary = {
      available: true,
      message: null,
      baseCurrency: BASE_CURRENCY,
      journalStart,
      journalEnd: flows.at(-1)?.date ?? null,
      valueDate,
      currentValue,
      ...breakdown,
      xirr: rate,
      twrCumulative,
      twrAnnualized,
      twrNote,
      warnings,
    };
    return NextResponse.json(summary);
  } catch (error) {
    console.error("[performance] Error:", error);
    return NextResponse.json(
      { error: "Не удалось посчитать доходность" },
      { status: 500 },
    );
  }
}
