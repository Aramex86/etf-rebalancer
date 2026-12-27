// src/entities/ledger/model/ledgerTypes.ts

/** Kinds of money movements recorded from an IB statement. */
export type CashFlowType =
  | "deposit"
  | "withdrawal"
  | "dividend"
  | "withholding_tax"
  | "fee"
  | "interest";

/** One money movement. `amount` is signed as in the statement. */
export interface CashFlow {
  date: string; // YYYY-MM-DD
  type: CashFlowType;
  amount: number;
  currency: string;
  symbol: string | null;
  description: string;
  /** Stable key used to skip duplicates when a statement is uploaded again. */
  sourceKey: string;
}

/** One executed trade. Quantity > 0 is a buy, < 0 a sell. */
export interface Trade {
  date: string; // YYYY-MM-DD
  symbol: string;
  quantity: number;
  price: number;
  /** Signed cash effect without commission (negative for buys). */
  proceeds: number;
  /** Signed commission (usually negative). */
  commission: number;
  currency: string;
  sourceKey: string;
}

export interface LedgerParseWarning {
  section: string;
  message: string;
}

export interface LedgerParseResult {
  cashFlows: CashFlow[];
  trades: Trade[];
  warnings: LedgerParseWarning[];
}

/** Result of saving a parsed ledger (rows already present are skipped). */
export interface LedgerSaveResult {
  cashFlowsAdded: number;
  tradesAdded: number;
}

/** Response of GET /api/performance. */
export interface PerformanceSummary {
  /** False when there is nothing to compute yet (see `message`). */
  available: boolean;
  message: string | null;
  baseCurrency: string;
  /** First and last dates covered by the journal. */
  journalStart: string | null;
  journalEnd: string | null;
  /** Date and value of the snapshot the returns are measured to. */
  valueDate: string | null;
  currentValue: number | null;
  netInvested: number;
  deposits: number;
  withdrawals: number;
  dividendsNet: number;
  costs: number;
  interest: number;
  totalGain: number;
  marketGain: number;
  /** Annualized money-weighted return, or null if it cannot be computed. */
  xirr: number | null;
  /** Time-weighted return over the journal period, or null (see `twrNote`). */
  twrCumulative: number | null;
  twrAnnualized: number | null;
  twrNote: string | null;
  /** Problems the user should know about (incomplete journal, other currencies). */
  warnings: string[];
}
