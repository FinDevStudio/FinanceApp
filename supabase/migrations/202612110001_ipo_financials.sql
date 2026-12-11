-- Company results an admin copies from the prospectus: [{"year":"FY26","revenue":120.5,"profit":14.2}], in ₹ crore.
alter table public.ipos add column if not exists financials jsonb;
