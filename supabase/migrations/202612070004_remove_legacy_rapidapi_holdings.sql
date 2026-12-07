-- The prior current snapshot was populated by the retired RapidAPI connector.
-- Remove only rows whose provenance identifies RapidAPI so overlap cannot
-- present that legacy provider data as an AMFI disclosure.
delete from public.current_fund_holdings
where lower(source_url) like '%rapidapi.com%';
