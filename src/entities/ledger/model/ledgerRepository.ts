// src/entities/ledger/model/ledgerRepository.ts — server-only (pg).

import { pool, query } from "@/shared/lib/db";
import type {
  CashFlow,
  CashFlowType,
  LedgerParseResult,
  LedgerSaveResult,
  Trade,
} from "./ledgerTypes";

/**
 * Save parsed cash flows and trades. Rows whose source key already exists
 * are skipped, so uploading the same or an overlapping statement is safe.
 */
export async function saveLedger(
  ledger: Pick<LedgerParseResult, "cashFlows" | "trades">,
): Promise<LedgerSaveResult> {
  let cashFlowsAdded = 0;
  let tradesAdded = 0;

  // One client for the whole transaction (query() takes a new one per call).
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const flow of ledger.cashFlows) {
      const result = await client.query(
        `INSERT INTO cash_flows
           (flow_date, flow_type, amount, currency, symbol, description, source_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (source_key) DO NOTHING`,
        [
          flow.date,
          flow.type,
          flow.amount,
          flow.currency,
          flow.symbol,
          flow.description,
          flow.sourceKey,
        ],
      );
      cashFlowsAdded += result.rowCount ?? 0;
    }

    for (const trade of ledger.trades) {
      const result = await client.query(
        `INSERT INTO trades
           (trade_date, symbol, quantity, price, proceeds, commission, currency, source_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (source_key) DO NOTHING`,
        [
          trade.date,
          trade.symbol,
          trade.quantity,
          trade.price,
          trade.proceeds,
          trade.commission,
          trade.currency,
          trade.sourceKey,
        ],
      );
      tradesAdded += result.rowCount ?? 0;
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return { cashFlowsAdded, tradesAdded };
}

/** pg returns DATE as a JS Date at local midnight; format it back to YYYY-MM-DD. */
function toIsoDate(value: unknown): string {
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

export async function getCashFlows(): Promise<CashFlow[]> {
  const result = await query(
    `SELECT flow_date, flow_type, amount, currency, symbol, description, source_key
     FROM cash_flows ORDER BY flow_date, id`,
  );
  return result.rows.map((row) => ({
    date: toIsoDate(row.flow_date),
    type: row.flow_type as CashFlowType,
    amount: Number(row.amount),
    currency: row.currency,
    symbol: row.symbol,
    description: row.description ?? "",
    sourceKey: row.source_key,
  }));
}

export async function getTrades(): Promise<Trade[]> {
  const result = await query(
    `SELECT trade_date, symbol, quantity, price, proceeds, commission, currency, source_key
     FROM trades ORDER BY trade_date, id`,
  );
  return result.rows.map((row) => ({
    date: toIsoDate(row.trade_date),
    symbol: row.symbol,
    quantity: Number(row.quantity),
    price: Number(row.price),
    proceeds: Number(row.proceeds),
    commission: Number(row.commission),
    currency: row.currency,
    sourceKey: row.source_key,
  }));
}
