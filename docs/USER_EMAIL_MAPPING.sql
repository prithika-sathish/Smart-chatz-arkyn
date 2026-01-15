-- =====================================================
-- USER EMAIL MAPPING - Run this FIRST after schema setup
-- This table enables automatic user data migration on login
-- =====================================================

-- Insert user mappings (old_user_id -> email)
-- When users log in with these emails, their data will be automatically migrated
INSERT INTO public.user_email_mapping (old_user_id, email) VALUES
  ('0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'srinivasraghavan1703@gmail.com'),
  ('19fc5b98-c8e0-423d-a035-0d09ad6c1f32', 'rishabh.g@getaro.co'),
  ('4fc123f2-eecc-4949-9c89-070807c1722a', 'srinivas@getaro.co'),
  ('57f967a1-25d6-4a6d-a74a-c4e6b816bd02', 'raghavan.sr@northeastern.edu'),
  ('7c98648d-d4be-423e-94dd-6801af01896c', 'keerthisrinivas1798@gmail.com'),
  ('afad5475-2ea6-4f62-9cc2-caf98a451cdd', 'raghavan.sr@gmail.com'),
  ('c9f97451-8ca8-43d4-b1ef-e6eed9a34c65', 'contactsrinivas23@gmail.com');
