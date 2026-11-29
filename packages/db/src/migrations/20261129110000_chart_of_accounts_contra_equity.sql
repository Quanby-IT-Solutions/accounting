-- Add a distinct equity-offset class without rewriting existing accounts,
-- balances, postings or normal-balance selections.
ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'contra_equity';
