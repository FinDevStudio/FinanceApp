export const day = (d: string | null | undefined, year = true) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year && { year: "numeric" }) }) : "Not announced";

export const indiaTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const money = (n: number, digits = 2) => `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/** The exchanges give an issue's size as a number of shares; other feeds give ₹ crore, always a far smaller number. */
export const issueSize = (value: string | null) => {
  if (!value) return "Not provided";
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return n >= 1e7 ? `${(n / 1e7).toFixed(2)} crore shares` : n >= 1e5 ? `${(n / 1e5).toFixed(2)} lakh shares` : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} crore`;
};
