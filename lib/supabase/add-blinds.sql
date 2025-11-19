-- Add small_blind and big_blind columns to games table
ALTER TABLE public.games 
ADD COLUMN IF NOT EXISTS small_blind DECIMAL(10, 2) CHECK (small_blind > 0),
ADD COLUMN IF NOT EXISTS big_blind DECIMAL(10, 2) CHECK (big_blind > 0);

-- Add constraint to ensure big_blind is greater than or equal to small_blind
ALTER TABLE public.games
DROP CONSTRAINT IF EXISTS check_blinds;
ALTER TABLE public.games
ADD CONSTRAINT check_blinds CHECK (big_blind >= small_blind);

