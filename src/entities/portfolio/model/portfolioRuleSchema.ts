import { z } from "zod";

/** Body of POST /api/portfolio-rules. */
export const portfolioRuleInputSchema = z.object({
  symbol: z
    .string()
    .trim()
    .regex(/^[A-Z0-9.]{1,12}$/, "Некорректный тикер"),
  name: z.string().trim().min(1, "Название обязательно").max(200),
  targetWeight: z
    .number({ error: "Целевая доля должна быть числом" })
    .min(0, "Целевая доля не может быть меньше 0%")
    .max(1, "Целевая доля не может быть больше 100%"),
  price: z
    .number()
    .positive("Цена должна быть больше нуля")
    .nullish()
    .transform((value) => value ?? null),
});

export type PortfolioRuleInput = z.infer<typeof portfolioRuleInputSchema>;
