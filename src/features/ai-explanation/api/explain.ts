import { ParsedPortfolio } from "@/entities/portfolio";

export interface ExplainRequest {
  amount: number;
  portfolio?: ParsedPortfolio | null;
}

export async function fetchExplanation({
  amount,
  portfolio,
}: ExplainRequest): Promise<string> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contribution: amount,
      portfolio,
    }),
  });

  const data = (await response.json().catch(() => null)) as {
    explanation?: string | null;
    explanationError?: string;
    error?: string;
  } | null;

  if (!response.ok) {
    throw new Error(data?.error ?? "Не удалось получить объяснение");
  }

  if (!data?.explanation) {
    throw new Error(data?.explanationError ?? "AI-объяснение недоступно");
  }

  return data.explanation;
}
