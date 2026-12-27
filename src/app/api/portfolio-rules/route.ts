import { NextResponse } from "next/server";
import {
  getPortfolioRules,
  portfolioRuleInputSchema,
  savePortfolioRule,
} from "@/entities/portfolio";
import { runMigrations } from "@/shared/lib/migrations";

export async function GET() {
  try {
    await runMigrations();
    const rules = await getPortfolioRules();
    return NextResponse.json({ rules });
  } catch (error) {
    console.error("Failed to fetch portfolio rules:", error);
    return NextResponse.json(
      { error: "Failed to fetch portfolio rules" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Некорректный JSON в запросе" },
      { status: 400 },
    );
  }

  const parsed = portfolioRuleInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Некорректное правило" },
      { status: 400 },
    );
  }

  try {
    await runMigrations();
    await savePortfolioRule(parsed.data);
    const rules = await getPortfolioRules();

    return NextResponse.json({ rules });
  } catch (error) {
    console.error("Failed to save portfolio rule:", error);
    return NextResponse.json(
      { error: "Failed to save portfolio rule" },
      { status: 500 },
    );
  }
}
