import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 }); }
  const { monthlySip, years, grossReturn, directExpenseRatio, regularExpenseRatio, existingInvestment = 0 } = body as Record<string, number>;
  const validNumber = (v: number) => Number.isFinite(v);
  if (![monthlySip, years, grossReturn, directExpenseRatio, regularExpenseRatio, existingInvestment].every(validNumber) || monthlySip < 0 || monthlySip > 10_000_000 || ![10,15,20,25,30].includes(years) || grossReturn < 0 || grossReturn > 30 || directExpenseRatio < 0 || directExpenseRatio > 10 || regularExpenseRatio < 0 || regularExpenseRatio > 10 || existingInvestment < 0 || existingInvestment > 1_000_000_000) return NextResponse.json({ error: "Inputs are outside supported limits. Duration must be 10, 15, 20, 25, or 30 years." }, { status: 400 });
  const calculate = (expense: number) => {
    let balance = existingInvestment, fees = 0; const monthlyGross = Math.pow(1 + grossReturn / 100, 1 / 12) - 1; const monthlyFee = expense / 100 / 12;
    for (let month = 0; month < years * 12; month++) { balance += monthlySip; balance *= 1 + monthlyGross; const charge = balance * monthlyFee; balance -= charge; fees += charge; }
    return { estimatedWealth: Math.round(balance), estimatedExpensesPaid: Math.round(fees) };
  };
  const direct = calculate(directExpenseRatio), regular = calculate(regularExpenseRatio);
  return NextResponse.json({ direct, regular, costRelatedWealthDifference: Math.max(0, direct.estimatedWealth - regular.estimatedWealth), differencePercentOfRegular: regular.estimatedWealth ? Math.max(0, (direct.estimatedWealth - regular.estimatedWealth) / regular.estimatedWealth * 100) : 0, commissionEstimate: null, methodology: "Monthly contributions are added at month start, compounded at the equivalent monthly gross rate, then the annual expense ratio divided by 12 is charged on the projected balance. Fees and wealth impact are estimates; the expense-ratio difference is not treated as distributor commission." });
}
