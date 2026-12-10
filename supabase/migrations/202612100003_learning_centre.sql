create table if not exists public.learn_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.learn_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text not null default '',
  category_id uuid not null references public.learn_categories(id),
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','review','published','archived')),
  content_markdown text not null default '',
  seo_title text,
  meta_description text,
  featured_image text,
  related_articles text[] not null default '{}',
  related_scheme_codes bigint[] not null default '{}',
  related_symbols text[] not null default '{}',
  source_references jsonb not null default '[]'::jsonb check (jsonb_typeof(source_references) = 'array'),
  author_id uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  last_reviewed_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists learn_articles_published_idx on public.learn_articles(category_id, published_at desc) where status = 'published';
create index if not exists learn_articles_tags_idx on public.learn_articles using gin(tags);
create index if not exists learn_articles_related_schemes_idx on public.learn_articles using gin(related_scheme_codes);

alter table public.learn_categories enable row level security;
alter table public.learn_articles enable row level security;
drop policy if exists "Learning categories are public" on public.learn_categories;
create policy "Learning categories are public" on public.learn_categories for select using (true);
drop policy if exists "Published learning articles are public" on public.learn_articles;
create policy "Published learning articles are public" on public.learn_articles for select using (status = 'published');

insert into public.learn_categories (slug, name, description, sort_order) values
  ('beginner-investing','Beginner Investing','Start with the language and building blocks of investing.',1),
  ('mutual-funds','Mutual Funds','Understand how mutual fund schemes are structured and evaluated.',2),
  ('etfs','ETFs','Learn how exchange-traded funds work and what to check.',3),
  ('stock-market','Stock Market','Build a foundation for reading companies and markets.',4),
  ('ipos','IPOs','Understand public issues, applications and listing risks.',5)
on conflict (slug) do nothing;

insert into public.learn_articles (slug,title,excerpt,category_id,tags,status,content_markdown,seo_title,meta_description,source_references,last_reviewed_at,published_at)
select seed.slug,seed.title,seed.excerpt,c.id,seed.tags,'published',seed.body,seed.seo_title,seed.meta_description,seed.sources,'2026-12-10',now()
from (values
  ('what-is-a-mutual-fund','What is a mutual fund?','A plain-language guide to pooled investments, units, NAV and the risks to understand.', 'beginner-investing', array['beginner','mutual funds'],
   E'## The basic idea\nA mutual fund pools money from many investors and invests it in a portfolio such as shares, bonds or other securities. The portfolio is held within a scheme, and investors own units in that scheme. A fund manager follows the scheme’s stated objective and rules.\n\n## How an investment becomes units\nWhen you invest, the amount is used to allot units at the applicable net asset value (NAV), subject to the scheme’s terms and the rules for that transaction. NAV is the per-unit value of the scheme’s assets after liabilities are accounted for. It is calculated for each business day for most open-ended schemes. A lower NAV does not by itself mean a scheme is cheaper or better.\n\n## What can change the value\nA scheme’s value changes as the prices and income of its underlying investments change. Equity funds can rise and fall with share prices. Debt funds can be affected by interest rates, credit quality and liquidity. Diversification spreads exposure across holdings, but it does not remove market risk or guarantee a profit.\n\n## Before comparing schemes\nRead the scheme information document and the latest factsheet. Check the investment objective, asset mix, benchmark, costs, risks, portfolio and the dates of the information. Compare like with like: schemes in different categories may take different kinds of risk. Past performance describes earlier results and does not promise future returns.\n\n## Remember\nA mutual fund is an investment product, not a deposit. The right research questions depend on your goals, time horizon and ability to tolerate losses. This article explains concepts and does not recommend a scheme.',
   'What Is a Mutual Fund? A Beginner’s Guide | Fundscope','Learn how mutual funds pool investor money, issue units, calculate NAV and carry investment risk. Includes official SEBI and AMFI references.',
   '[{"title":"SEBI Investor: Understanding Mutual Funds","url":"https://investor.sebi.gov.in/understanding_mf.html"},{"title":"AMFI: Introduction to Mutual Funds","url":"https://www.amfiindia.com/investor/knowledge-center-info?zoneName=IntroductionMutualFunds"},{"title":"AMFI: Net Asset Value","url":"https://www.amfiindia.com/investor/knowledge-center-info?zoneName=NetAssetValueNAV"}]'::jsonb),
  ('what-is-an-etf','What is an ETF?','Learn how exchange-traded funds track an index or asset and trade on an exchange.', 'etfs', array['ETF','beginner'],
   E'## ETF in simple terms\nAn exchange-traded fund (ETF) is a fund whose units trade on a stock exchange. Many ETFs aim to track an index or a basket of assets. Buying one unit gives exposure to a small slice of the ETF’s portfolio; it does not mean you own each underlying security directly.\n\n## How the price works\nAn ETF has a net asset value based on its holdings, and its exchange price changes as buyers and sellers trade. The market price can differ from the underlying value. Liquidity, trading spreads, market hours and the process used by authorised participants can affect how closely the traded price follows the portfolio value.\n\n## What to check\nRead the scheme documents and check the index or asset tracked, expense ratio, tracking error or difference when disclosed, assets under management, trading volume and bid–ask spread. Consider brokerage and demat costs as well as the fund’s own expenses. A low expense ratio alone does not tell you how closely or efficiently the ETF tracks its benchmark.\n\n## Risks\nAn ETF inherits the risks of what it holds. A concentrated sector ETF can move sharply when that sector changes. Commodity and international ETFs have their own price and currency factors. An ETF can also be difficult to trade at a fair price when its market is thin.\n\n## Remember\nPast index or ETF performance is not a promise of future results. Compare the product documents and current data before drawing conclusions. This article is educational, not an investment recommendation.',
   'What Is an ETF? How Exchange-Traded Funds Work | Fundscope','Understand ETF units, exchange prices, tracking, liquidity and costs, with official SEBI investor education references.',
   '[{"title":"SEBI Investor: Understanding Exchange Traded Funds","url":"https://investor.sebi.gov.in/exchange_traded_fund.html"},{"title":"SEBI Investor: How to Invest in Securities","url":"https://investor.sebi.gov.in/securities-howtoinvest.html"}]'::jsonb),
  ('what-is-fund-overlap','What is mutual fund overlap?','Understand when two mutual funds own many of the same shares and what overlap figures do—and do not—show.', 'mutual-funds', array['overlap','portfolio','equity funds'],
   E'## What overlap means\nMutual fund overlap is the amount of common exposure two portfolios have to the same underlying securities. Two schemes can have different names, categories or fund managers and still own many of the same companies. Looking only at scheme names does not reveal this duplication.\n\n## A weight-based example\nSuppose one fund has 6% of its portfolio in a company and another has 4%. A common overlap method counts the smaller shared weight, 4%, for that company. The total pairwise overlap adds this smaller weight across securities both portfolios hold. This is a portfolio comparison method, not a forecast of how the funds will move.\n\n## Why dates and coverage matter\nPortfolio disclosures are snapshots from specific reporting dates. If funds report in different months, the comparison mixes snapshots from different times. Some records may lack a usable security identifier or asset classification. A result should show each fund’s reporting date, data source and coverage. Missing holdings are unavailable information; they must not be treated as evidence of zero overlap.\n\n## Equity overlap is only one view\nA stock-overlap calculation may include equity holdings only. It does not compare debt, cash, derivatives or other assets unless the method explicitly supports them. It also does not account for your actual allocation across funds unless you provide those amounts.\n\n## How to use the result\nUse overlap to ask a research question: are two schemes giving you substantially similar stock exposure? Then review category, objective, benchmark, risk, costs and current documents. Lower overlap is not automatically better diversification, and a score cannot measure investment quality or personal suitability.',
   'Mutual Fund Overlap: Meaning and Limits | Fundscope','Learn how mutual fund overlap is calculated, why disclosure dates matter and why missing holdings must not be treated as zero.',
   '[{"title":"SEBI Investor: Due Diligence","url":"https://investor.sebi.gov.in/due_diligence.html"},{"title":"Fundscope: Portfolio Overlap Methodology","url":"/overlap"}]'::jsonb),
  ('direct-vs-regular-mutual-funds','Direct vs regular mutual fund plans','Understand how direct and regular plans differ in distribution channel and expense ratio.', 'mutual-funds', array['direct plan','regular plan','costs'],
   E'## Same scheme, different route\nA direct plan is purchased without routing the investment through a mutual fund distributor. A regular plan is purchased through a distributor or intermediary. Where both plans belong to the same scheme, they share the scheme’s investment portfolio and investment objective, but have separate NAVs and expense ratios.\n\n## Why costs differ\nRegular-plan expenses include distribution-related costs. Direct plans generally have a lower expense ratio because there is no distributor commission in that plan’s expense structure. Since recurring expenses are reflected in scheme NAV over time, a cost difference can affect the value of an investment over long periods. The actual difference varies by scheme and date.\n\n## Choosing what to research\nCompare the current expense ratios in the latest official factsheet or scheme documents. Also consider whether you need help understanding and selecting schemes. A direct plan does not provide personalised advice by itself, and choosing one does not make an unsuitable scheme suitable. A regular plan may involve intermediary support, but investors should understand the services and costs involved.\n\n## Keep the comparison consistent\nCompare the same scheme and option when assessing direct versus regular plans. Do not compare a direct growth plan with a different regular scheme and attribute every return difference to the plan type. Past returns can also differ due to dates, cash flows and rounding.\n\n## Remember\nExpense ratios and plan details can change. Verify current documents before acting. This explanation is educational and does not recommend either route.',
   'Direct vs Regular Mutual Fund Plans: Key Differences | Fundscope','Compare direct and regular mutual fund plans, distribution costs, NAVs and what to verify in official documents.',
   '[{"title":"AMFI: Direct Plan","url":"https://www.amfiindia.com/investor/knowledge-center-info?zoneName=DirectPlan"},{"title":"SEBI Investor: Understanding Mutual Funds","url":"https://investor.sebi.gov.in/understanding_mf.html"}]'::jsonb),
  ('how-ipo-book-building-works','How IPO book building works','A beginner’s guide to price bands, bidding and the documents investors can review in an IPO.', 'ipos', array['IPO','book building','DRHP','RHP'],
   E'## What book building does\nIn a book-built public issue, investors place bids within a stated price band. The bids help determine demand at different prices and inform the final issue price, subject to the offer terms and applicable rules. A bid is an application process; it does not guarantee an allotment.\n\n## Documents and price band\nThe Draft Red Herring Prospectus (DRHP) is an early disclosure document filed before the offer. The Red Herring Prospectus (RHP) is issued before the offer opens and contains issue information, including details relevant to the final offer. Read the current documents from official sources and check the company’s business, financial information, risks, use of proceeds, promoter details and offer structure.\n\n## Bids and allotment\nApplicants choose a bid price and quantity according to the issue rules and their investor category. Allocation depends on the final terms, valid demand and allotment process. Subscription multiples indicate demand relative to shares offered in a category at a particular observation time; they do not predict listing returns or guarantee allocation.\n\n## What to keep in mind\nAn IPO is an investment in a company whose shares may trade above or below the offer price after listing. High demand does not remove business, valuation or market risk. Grey-market prices are unofficial and are not a reliable substitute for offer documents or exchange information.\n\n## Remember\nCheck the latest prospectus, exchange notices and application terms. This article explains a process and is not a recommendation to apply.',
   'How IPO Book Building Works: Price Bands and Bids | Fundscope','Learn about IPO price bands, bidding, allotment and prospectus documents with SEBI investor education references.',
   '[{"title":"SEBI Investor: Book-Building Process","url":"https://investor.sebi.gov.in/book_building.html"},{"title":"SEBI Investor: Due Diligence","url":"https://investor.sebi.gov.in/due_diligence.html"}]'::jsonb)
) as seed(slug,title,excerpt,category_slug,tags,body,seo_title,meta_description,sources)
join public.learn_categories c on c.slug = seed.category_slug
on conflict (slug) do nothing;
