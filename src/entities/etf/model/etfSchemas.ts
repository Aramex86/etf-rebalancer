import { z } from "zod";

/** Upper bound for a single contribution, to catch typos (e.g. extra zeros). */
export const MAX_CONTRIBUTION = 1_000_000;

const amountMap = z.record(z.string(), z.number().nonnegative());

/** Portfolio as sent by the client (latest snapshot shape). */
export const portfolioInputSchema = z.object({
  totalValue: z.number().nonnegative(),
  positions: amountMap,
  prices: amountMap.optional(),
  shares: amountMap.optional(),
});

/** Body of POST /api/chat. */
export const allocationRequestSchema = z.object({
  contribution: z
    .number({ error: "Сумма взноса должна быть числом" })
    .positive("Сумма взноса должна быть больше нуля")
    .max(MAX_CONTRIBUTION, "Сумма взноса слишком большая"),
  portfolio: portfolioInputSchema.nullish(),
});

export type AllocationRequest = z.infer<typeof allocationRequestSchema>;
