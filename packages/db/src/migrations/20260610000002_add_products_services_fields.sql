-- Extend product_type enum with 'fee'
ALTER TYPE product_type ADD VALUE IF NOT EXISTS 'fee';

-- Extend product_status enum with draft and for_review workflow states
ALTER TYPE product_status ADD VALUE IF NOT EXISTS 'draft';
ALTER TYPE product_status ADD VALUE IF NOT EXISTS 'for_review';

-- Add discountable flag and notes to products_services
ALTER TABLE products_services
  ADD COLUMN IF NOT EXISTS discountable boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notes text;
