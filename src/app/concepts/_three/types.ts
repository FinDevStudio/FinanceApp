export type StageFund = { code: string; name: string; y1: number; y5: number; dates: string[]; values: number[] };

export type StageData = {
  funds: StageFund[];
  gold: { price24: number; price22: number; at: string } | null;
  ipos: { name: string; note: string }[];
  fundCount: number | null;
};

export const signed = (percent: number, digits = 1) => `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(digits)}%`;
