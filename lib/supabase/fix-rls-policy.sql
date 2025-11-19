-- Fix RLS policy to allow users to create their own profile during signup
-- Run this in your Supabase SQL Editor

-- Drop existing policy if it exists (in case you need to recreate it)
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.users;

-- Create the policy to allow users to insert their own profile
CREATE POLICY "Users can insert their own profile"
  ON public.users FOR INSERT
  WITH CHECK (auth.uid() = id);

