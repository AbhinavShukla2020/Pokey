-- ============================================
-- FIX TRIGGER FOR UNCONFIRMED USERS
-- ============================================
-- This updates the trigger to work even when users aren't confirmed yet
-- ============================================

-- Drop and recreate the function to handle unconfirmed users better
DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert user profile, using metadata if available
  INSERT INTO public.users (id, email, name, university)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NULLIF(NEW.raw_user_meta_data->>'name', ''),
      'User'
    ),
    COALESCE(
      NULLIF(NEW.raw_user_meta_data->>'university', ''),
      ''
    )
  )
  ON CONFLICT (id) DO UPDATE
  SET 
    email = EXCLUDED.email,
    name = COALESCE(
      NULLIF(EXCLUDED.name, ''),
      NULLIF(EXCLUDED.name, 'User'),
      users.name
    ),
    university = COALESCE(
      NULLIF(EXCLUDED.university, ''),
      users.university
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Recreate the trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Also create a trigger for when users confirm their email
-- This ensures the profile is created even if the first trigger didn't work
CREATE OR REPLACE FUNCTION public.handle_user_confirmed()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update if user is now confirmed and profile doesn't exist
  IF NEW.email_confirmed_at IS NOT NULL AND OLD.email_confirmed_at IS NULL THEN
    INSERT INTO public.users (id, email, name, university)
    VALUES (
      NEW.id,
      NEW.email,
      COALESCE(
        NULLIF(NEW.raw_user_meta_data->>'name', ''),
        'User'
      ),
      COALESCE(
        NULLIF(NEW.raw_user_meta_data->>'university', ''),
        ''
      )
    )
    ON CONFLICT (id) DO UPDATE
    SET 
      email = EXCLUDED.email,
      name = COALESCE(
        NULLIF(EXCLUDED.name, ''),
        NULLIF(EXCLUDED.name, 'User'),
        users.name
      ),
      university = COALESCE(
        NULLIF(EXCLUDED.university, ''),
        users.university
      );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_confirmed
  AFTER UPDATE ON auth.users
  FOR EACH ROW
  WHEN (NEW.email_confirmed_at IS NOT NULL AND OLD.email_confirmed_at IS NULL)
  EXECUTE FUNCTION public.handle_user_confirmed();

