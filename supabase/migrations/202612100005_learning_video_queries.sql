-- Give every starter article a relevant video search phrase.
-- Admins can change these phrases from the Learning Centre editor.
update public.learn_articles
set video_search_query = 'SEBI Investor mutual fund basics India'
where slug = 'what-is-a-mutual-fund' and video_search_query is null;

update public.learn_articles
set video_search_query = 'SEBI Investor ETF basics India'
where slug = 'what-is-an-etf' and video_search_query is null;

update public.learn_articles
set video_search_query = 'SEBI Investor IPO book building India'
where slug = 'how-ipo-book-building-works' and video_search_query is null;

update public.learn_articles
set video_search_query = 'SEBI mutual fund direct plan regular plan India'
where slug = 'direct-vs-regular-mutual-fund-plans' and video_search_query is null;

update public.learn_articles
set video_search_query = 'mutual fund portfolio overlap explained India'
where slug = 'understanding-mutual-fund-overlap' and video_search_query is null;
