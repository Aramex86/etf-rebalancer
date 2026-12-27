// src/shared/lib/ibCsv.ts
// Low-level helpers for Interactive Brokers Activity Statement CSV files
// (RU + EN locales). Pure functions, shared by the portfolio and ledger parsers.

/** Row type markers used by IB statements. */
export const HEADER_ROW = "Header";
export const DATA_ROW = "Data";

/**
 * Minimal CSV line parser — handles quoted fields with commas inside.
 */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // Escaped quote ""
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  fields.push(current.trim());
  return fields;
}

/** Split CSV text into parsed rows, skipping empty lines. */
export function parseCsvRows(csvText: string): string[][] {
  return csvText
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map(parseCsvLine);
}

/**
 * Parse IB number formats such as 12 358,32, 12,358.32, and 12358.32.
 */
export function parseLocalizedNumber(
  value: string,
  preferDecimal = false,
): number | null {
  const normalized = value
    .replace(/[\s\u00a0\u202f']/g, "")
    .replace(/[^\d,.-]/g, "");
  if (!normalized || normalized === "-") return null;

  const lastComma = normalized.lastIndexOf(",");
  const lastDot = normalized.lastIndexOf(".");
  const lastSeparator = Math.max(lastComma, lastDot);
  let numeric = normalized;

  if (lastSeparator >= 0) {
    const separator = normalized[lastSeparator];
    const trailingDigits = normalized.length - lastSeparator - 1;
    const groups = normalized.split(separator);
    const isThousandsGrouping =
      !preferDecimal &&
      trailingDigits === 3 &&
      groups[0].replace("-", "").length >= 1 &&
      groups[0].replace("-", "").length <= 3 &&
      groups.slice(1).every((group) => group.length === 3);

    if (!isThousandsGrouping) {
      numeric =
        normalized.slice(0, lastSeparator).replace(/[,.]/g, "") +
        "." +
        normalized.slice(lastSeparator + 1).replace(/[,.]/g, "");
    } else {
      numeric = normalized.replace(/[,.]/g, "");
    }
  }

  const parsed = Number(numeric);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Normalize a column or section name for locale-tolerant matching. */
export function normalizeColumnName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-zа-яё]/g, "");
}

/** Index of the first header matching one of the aliases, or `fallback`. */
export function findColumnIndex(
  headers: string[],
  aliases: readonly string[],
  fallback: number,
): number {
  const normalizedAliases = aliases.map(normalizeColumnName);
  const index = headers.findIndex((header) =>
    normalizedAliases.includes(normalizeColumnName(header)),
  );
  return index === -1 ? fallback : index;
}

/** True when a section name equals one of the localized variants. */
export function isSectionNamed(
  section: string | undefined,
  variants: readonly string[],
): boolean {
  if (!section) return false;
  const normalized = normalizeColumnName(section);
  return variants.some((variant) => normalizeColumnName(variant) === normalized);
}

/**
 * Normalize an IB date ("2025-01-15", "2025-01-15, 10:30:00",
 * "20250115", "2025-01-15;103000") to YYYY-MM-DD. Returns null if unknown.
 */
export function parseIbDate(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();

  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const compact = trimmed.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;

  const dotted = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (dotted) return `${dotted[3]}-${dotted[2]}-${dotted[1]}`;

  return null;
}
