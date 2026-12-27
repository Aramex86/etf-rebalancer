// src/entities/ledger/model/parseLedger.ts
// Extract cash flows and trades from an IB Activity Statement CSV.

import {
  DATA_ROW,
  HEADER_ROW,
  findColumnIndex,
  isSectionNamed,
  parseCsvRows,
  parseIbDate,
  parseLocalizedNumber,
} from "@/shared/lib/ibCsv";
import type {
  CashFlow,
  CashFlowType,
  LedgerParseResult,
  LedgerParseWarning,
  Trade,
} from "./ledgerTypes";

/**
 * Localized section names. English names follow the IB statement format;
 * Russian names are best guesses until checked against a real RU statement.
 */
const CASH_SECTIONS: ReadonlyArray<{
  names: readonly string[];
  type: CashFlowType | "deposit_or_withdrawal";
}> = [
  {
    names: [
      "Deposits & Withdrawals",
      "Deposits and Withdrawals",
      "Депозиты и снятия",
      "Депозиты и изъятия",
      "Пополнения и снятия",
      "Ввод и вывод средств",
    ],
    type: "deposit_or_withdrawal",
  },
  { names: ["Dividends", "Дивиденды"], type: "dividend" },
  {
    names: [
      "Withholding Tax",
      "Удерживаемый налог",
      "Удержанный налог",
      "Налог у источника",
    ],
    type: "withholding_tax",
  },
  { names: ["Fees", "Комиссии", "Сборы"], type: "fee" },
  { names: ["Interest", "Проценты"], type: "interest" },
];

const TRADES_SECTION = ["Trades", "Сделки"] as const;

const COLUMNS = {
  currency: ["Currency", "Валюта"],
  date: ["Settle Date", "Date", "Дата расчета", "Дата расчёта", "Дата"],
  description: ["Description", "Описание"],
  amount: ["Amount", "Сумма"],
  discriminator: ["DataDiscriminator"],
  assetCategory: ["Asset Category", "Класс активов", "Категория активов"],
  symbol: ["Symbol", "Символ"],
  dateTime: ["Date/Time", "Дата/Время"],
  quantity: ["Quantity", "Количество"],
  price: ["T. Price", "Цена транзакции", "Цена сделки"],
  proceeds: ["Proceeds", "Выручка"],
  commission: ["Comm/Fee", "Комиссия/плата", "Комиссия"],
} as const;

/** Rows whose currency cell starts with one of these are section totals. */
const TOTAL_PREFIXES = ["total", "всего", "итого"];
const STOCK_CATEGORIES = ["", "stocks", "акции"];

function isTotalCell(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  return TOTAL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/** Ticker from a dividend/tax description like "GLDM(US98...) Cash Dividend". */
function symbolFromDescription(description: string): string | null {
  const match = description.match(/^([A-Z0-9.]{1,12})\s*\(/);
  return match ? match[1] : null;
}

/**
 * Give identical rows distinct keys (`#1`, `#2`, …) in statement order, so
 * two equal deposits on one day stay two rows, while re-uploading the same
 * statement produces the same keys.
 */
function makeKeyer(): (base: string) => string {
  const counts = new Map<string, number>();
  return (base) => {
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    return `${base}#${n}`;
  };
}

/** Collect [headers, dataRows] for every block of a section. */
function sectionBlocks(
  rows: string[][],
  names: readonly string[],
): Array<{ headers: string[]; data: string[][] }> {
  const blocks: Array<{ headers: string[]; data: string[][] }> = [];
  let current: { headers: string[]; data: string[][] } | null = null;

  for (const row of rows) {
    const [section, rowType, ...rest] = row;
    if (!isSectionNamed(section, names)) {
      current = null;
      continue;
    }
    if (rowType === HEADER_ROW) {
      current = { headers: rest, data: [] };
      blocks.push(current);
    } else if (rowType === DATA_ROW && current) {
      current.data.push(rest);
    }
  }
  return blocks;
}

function parseCashSections(
  rows: string[][],
  warnings: LedgerParseWarning[],
): CashFlow[] {
  const flows: CashFlow[] = [];
  const key = makeKeyer();

  for (const section of CASH_SECTIONS) {
    for (const { headers, data } of sectionBlocks(rows, section.names)) {
      const currencyCol = findColumnIndex(headers, COLUMNS.currency, 0);
      const dateCol = findColumnIndex(headers, COLUMNS.date, 1);
      const descriptionCol = findColumnIndex(headers, COLUMNS.description, 2);
      const amountCol = findColumnIndex(headers, COLUMNS.amount, 3);

      for (const cells of data) {
        const currency = (cells[currencyCol] ?? "").trim();
        if (!currency || isTotalCell(currency)) continue;

        const date = parseIbDate(cells[dateCol]);
        const amount = parseLocalizedNumber(cells[amountCol] ?? "", true);
        const description = (cells[descriptionCol] ?? "").trim();

        if (!date || amount === null) {
          warnings.push({
            section: section.names[0],
            message: `Skipped a row with an unreadable date or amount: ${cells.join(", ")}`,
          });
          continue;
        }
        if (amount === 0) continue;

        const type: CashFlowType =
          section.type === "deposit_or_withdrawal"
            ? amount > 0
              ? "deposit"
              : "withdrawal"
            : section.type;

        flows.push({
          date,
          type,
          amount,
          currency,
          symbol: symbolFromDescription(description),
          description,
          sourceKey: key(`cf|${type}|${date}|${currency}|${amount}|${description}`),
        });
      }
    }
  }

  return flows;
}

function parseTrades(
  rows: string[][],
  warnings: LedgerParseWarning[],
): Trade[] {
  const trades: Trade[] = [];
  const key = makeKeyer();

  for (const { headers, data } of sectionBlocks(rows, TRADES_SECTION)) {
    const discriminatorCol = findColumnIndex(headers, COLUMNS.discriminator, 0);
    const assetCol = findColumnIndex(headers, COLUMNS.assetCategory, 1);
    const currencyCol = findColumnIndex(headers, COLUMNS.currency, 2);
    const symbolCol = findColumnIndex(headers, COLUMNS.symbol, 3);
    const dateCol = findColumnIndex(headers, COLUMNS.dateTime, 4);
    const quantityCol = findColumnIndex(headers, COLUMNS.quantity, 5);
    const priceCol = findColumnIndex(headers, COLUMNS.price, 6);
    const proceedsCol = findColumnIndex(headers, COLUMNS.proceeds, 8);
    const commissionCol = findColumnIndex(headers, COLUMNS.commission, 9);

    for (const cells of data) {
      // Only executed orders; skip SubTotal/Total/ClosedLot rows.
      const discriminator = (cells[discriminatorCol] ?? "").trim();
      if (discriminator && !["order", "ордер"].includes(discriminator.toLowerCase())) {
        continue;
      }
      const assetCategory = (cells[assetCol] ?? "").trim().toLowerCase();
      if (!STOCK_CATEGORIES.includes(assetCategory)) continue;

      const symbol = (cells[symbolCol] ?? "").trim();
      const currency = (cells[currencyCol] ?? "").trim();
      const date = parseIbDate(cells[dateCol]);
      const quantity = parseLocalizedNumber(cells[quantityCol] ?? "", true);
      const price = parseLocalizedNumber(cells[priceCol] ?? "", true);
      const proceeds = parseLocalizedNumber(cells[proceedsCol] ?? "", true);
      const commission =
        parseLocalizedNumber(cells[commissionCol] ?? "", true) ?? 0;

      if (!symbol || !currency || isTotalCell(currency)) continue;
      if (!date || quantity === null || price === null || proceeds === null) {
        warnings.push({
          section: TRADES_SECTION[0],
          message: `Skipped an unreadable trade row: ${cells.join(", ")}`,
        });
        continue;
      }

      trades.push({
        date,
        symbol,
        quantity,
        price,
        proceeds,
        commission,
        currency,
        sourceKey: key(`tr|${date}|${symbol}|${quantity}|${price}|${currency}`),
      });
    }
  }

  return trades;
}

/**
 * Parse cash flows (deposits, withdrawals, dividends, withholding tax, fees,
 * interest) and trades from IB Activity Statement CSV text.
 * Sections that are missing simply produce no rows.
 */
export function parseLedger(csvText: string): LedgerParseResult {
  const rows = parseCsvRows(csvText);
  const warnings: LedgerParseWarning[] = [];
  const cashFlows = parseCashSections(rows, warnings);
  const trades = parseTrades(rows, warnings);
  return { cashFlows, trades, warnings };
}
