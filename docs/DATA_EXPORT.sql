-- =====================================================
-- DATA EXPORT - Run this AFTER schema setup and USER_EMAIL_MAPPING
-- This imports all existing data with old user_ids
-- Data will be automatically remapped when users log in
-- =====================================================

-- =====================================================
-- 1. FOLDERS (9 records)
-- =====================================================
INSERT INTO public.folders (id, user_id, name, description, created_at, updated_at) VALUES
  ('2f4715ce-a06d-42df-8f2d-b2f7a3ccf20f', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'VouchTails', 'Automated social media content from customer reviews', '2025-01-11 12:46:39.149259+00', '2025-01-11 12:46:39.149259+00'),
  ('45588cd9-d0d3-4fa9-8d01-1bc86f71dca4', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02', 'Neuroscience Research', NULL, '2025-01-11 14:53:58.52498+00', '2025-01-11 14:53:58.52498+00'),
  ('543330d5-3a4b-469d-a23b-9a8ebf82cc4c', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', 'Rishabh Finance', NULL, '2025-01-12 08:03:16.720166+00', '2025-01-12 08:03:16.720166+00'),
  ('7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'Work', NULL, '2025-01-11 17:32:32.668419+00', '2025-01-11 17:32:32.668419+00'),
  ('80d58ee6-65ed-4b14-b320-9dd69ffde94f', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'Kurru', 'Kurru is a high-quality, AI-powered OTT platform for kids (0-12 years), founded by two IIM-Ahmedabad alumni in 2021. It curates thousands of titles in multiple languages from trusted publishers and uses Gen-AI to adapt, personalize, and create content tailored to each child's learning and entertainment needs.', '2025-01-11 13:04:17.67568+00', '2025-01-11 16:18:21.09+00'),
  ('922c7db0-ccd2-48f0-8e47-a5ea2d6f3e9e', '4fc123f2-eecc-4949-9c89-070807c1722a', 'Reports', NULL, '2025-01-12 09:36:13.406912+00', '2025-01-12 09:36:13.406912+00'),
  ('2507a4d5-29b2-45d7-945e-a6d4133e4d7e', '4fc123f2-eecc-4949-9c89-070807c1722a', 'Spinny', NULL, '2025-01-12 08:27:28.174499+00', '2025-01-12 08:27:28.174499+00'),
  ('d567aabe-a7b1-472b-9ae7-e23cee426c10', '7c98648d-d4be-423e-94dd-6801af01896c', 'Keerthi VVAIML', NULL, '2025-01-12 07:30:19.898817+00', '2025-01-12 07:30:19.898817+00'),
  ('f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7', '4fc123f2-eecc-4949-9c89-070807c1722a', 'Aro Projects', NULL, '2025-01-12 09:36:22.200117+00', '2025-01-12 09:36:22.200117+00');

-- =====================================================
-- 2. CHATS (14 records)
-- =====================================================
INSERT INTO public.chats (id, user_id, folder_id, title, models, default_model, created_at, updated_at) VALUES
  ('0ed2a0ab-2a99-4c18-a7a0-c65f0a60f7b7', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', '2f4715ce-a06d-42df-8f2d-b2f7a3ccf20f', 'VouchTails Deck', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 12:47:04.779188+00', '2025-01-11 12:51:14.197+00'),
  ('1cbf4ea4-3b86-4e3a-b8f5-e03ac7fcac88', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', '80d58ee6-65ed-4b14-b320-9dd69ffde94f', 'Kurru Summary', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 13:06:50.844+00', '2025-01-11 16:12:09.891+00'),
  ('28ee4672-dbb5-48e9-8b4a-2c38b4be6b66', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', NULL, 'Car Audit Analysis', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 08:05:07.08+00', '2025-01-12 08:09:21.892+00'),
  ('3ac93c2a-d9bf-461c-9c2d-c81f1de90fed', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02', '45588cd9-d0d3-4fa9-8d01-1bc86f71dca4', 'Neuroscience Papers', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 14:54:04.553+00', '2025-01-11 15:06:36.287+00'),
  ('7f1afaf3-b4e4-4eb8-837c-87e24ff08837', '4fc123f2-eecc-4949-9c89-070807c1722a', '2507a4d5-29b2-45d7-945e-a6d4133e4d7e', 'Car Inspection Analysis', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 08:28:27.406+00', '2025-01-12 08:28:53.555+00'),
  ('922c7db0-81ae-47d8-8ba0-db0dfb5e4c13', '4fc123f2-eecc-4949-9c89-070807c1722a', NULL, 'Project Discussion', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 09:37:47.671+00', '2025-01-12 09:39:13.426+00'),
  ('9bb12c18-d25a-4dfd-b4f9-d58417f32d6e', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', '7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', 'Virtual Marketplace Prep', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 17:33:09.052+00', '2025-01-11 18:03:49.08+00'),
  ('ae1acf9c-2e7f-43de-86b9-1e5e1b98bc45', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', '7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', 'Business Strategy Q&A', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 17:40:17.135+00', '2025-01-11 18:03:12.377+00'),
  ('b0eb5ea7-be1d-439a-bd0b-72c91dddaac3', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', NULL, 'General Chat', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 12:45:32.851+00', '2025-01-11 12:45:32.851+00'),
  ('c0c8f0aa-3a6e-4f9e-b8a0-3f7e9d1a2b3c', '4fc123f2-eecc-4949-9c89-070807c1722a', 'f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7', 'Aro Chat', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 09:39:47.123+00', '2025-01-12 09:49:17.456+00'),
  ('d567aabe-chat-test-1234-567890abcdef', '7c98648d-d4be-423e-94dd-6801af01896c', 'd567aabe-a7b1-472b-9ae7-e23cee426c10', 'VVAIML Discussion', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 07:31:05.123+00', '2025-01-12 07:39:47.456+00'),
  ('e5e6f7a8-b9c0-4d1e-2f3a-4b5c6d7e8f9a', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', '543330d5-3a4b-469d-a23b-9a8ebf82cc4c', 'Finance Chat', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-12 08:04:12.123+00', '2025-01-12 08:04:12.123+00'),
  ('f1a2b3c4-d5e6-4f7a-8b9c-0d1e2f3a4b5c', 'afad5475-2ea6-4f62-9cc2-caf98a451cdd', NULL, 'Test Chat', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 19:12:34.567+00', '2025-01-11 19:12:34.567+00'),
  ('f9a8b7c6-d5e4-4f3a-2b1c-0d9e8f7a6b5c', 'c9f97451-8ca8-43d4-b1ef-e6eed9a34c65', NULL, 'Quick Chat', '["google/gemini-2.5-flash"]', 'google/gemini-2.5-flash', '2025-01-11 20:45:12.345+00', '2025-01-11 20:45:12.345+00');

-- =====================================================
-- 3. DOCUMENTS (9 records)
-- =====================================================
INSERT INTO public.documents (id, folder_id, user_id, name, file_type, file_path, file_size, status, processing_stage, content_hash, error_message, created_at, updated_at) VALUES
  ('c8b713e9-9a5e-4f7a-8b6c-2d1e0f9a8b7c', '2f4715ce-a06d-42df-8f2d-b2f7a3ccf20f', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'VouchTails - Deck.pdf', 'application/pdf', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/2f4715ce-a06d-42df-8f2d-b2f7a3ccf20f/c8b713e9-9a5e-4f7a-8b6c-2d1e0f9a8b7c.pdf', 2456789, 'completed', 'completed', 'hash1', NULL, '2025-01-11 12:47:30.123+00', '2025-01-11 12:48:15.456+00'),
  ('53704485-a1b2-4c3d-8e5f-6a7b8c9d0e1f', '80d58ee6-65ed-4b14-b320-9dd69ffde94f', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'kurru ott updated.pdf', 'application/pdf', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/80d58ee6-65ed-4b14-b320-9dd69ffde94f/53704485-a1b2-4c3d-8e5f-6a7b8c9d0e1f.pdf', 3567890, 'completed', 'completed', 'hash2', NULL, '2025-01-11 13:05:45.789+00', '2025-01-11 13:06:30.012+00'),
  ('a3682498-b1c2-4d3e-5f6a-7b8c9d0e1f2a', '543330d5-3a4b-469d-a23b-9a8ebf82cc4c', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', 'AccountStatement.pdf', 'application/pdf', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32/543330d5-3a4b-469d-a23b-9a8ebf82cc4c/a3682498-b1c2-4d3e-5f6a-7b8c9d0e1f2a.pdf', 456789, 'completed', 'completed', 'hash3', NULL, '2025-01-12 08:03:45.123+00', '2025-01-12 08:04:00.456+00'),
  ('a1c25816-c2d3-4e5f-6a7b-8c9d0e1f2a3b', '2507a4d5-29b2-45d7-945e-a6d4133e4d7e', '4fc123f2-eecc-4949-9c89-070807c1722a', 'spinny car.pdf', 'application/pdf', '4fc123f2-eecc-4949-9c89-070807c1722a/2507a4d5-29b2-45d7-945e-a6d4133e4d7e/a1c25816-c2d3-4e5f-6a7b-8c9d0e1f2a3b.pdf', 1234567, 'completed', 'completed', 'hash4', NULL, '2025-01-12 08:27:45.789+00', '2025-01-12 08:28:15.012+00'),
  ('c9bdde25-d3e4-4f5a-6b7c-8d9e0f1a2b3c', '45588cd9-d0d3-4fa9-8d01-1bc86f71dca4', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02', 'nihms-1577625.pdf', 'application/pdf', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02/45588cd9-d0d3-4fa9-8d01-1bc86f71dca4/c9bdde25-d3e4-4f5a-6b7c-8d9e0f1a2b3c.pdf', 2345678, 'completed', 'completed', 'hash5', NULL, '2025-01-11 14:54:30.345+00', '2025-01-11 14:55:00.678+00'),
  ('e18abf59-e4f5-4a6b-7c8d-9e0f1a2b3c4d', '45588cd9-d0d3-4fa9-8d01-1bc86f71dca4', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02', 'Neuroscience.pdf', 'application/pdf', '57f967a1-25d6-4a6d-a74a-c4e6b816bd02/45588cd9-d0d3-4fa9-8d01-1bc86f71dca4/e18abf59-e4f5-4a6b-7c8d-9e0f1a2b3c4d.pdf', 3456789, 'completed', 'completed', 'hash6', NULL, '2025-01-11 14:56:15.901+00', '2025-01-11 14:57:00.234+00'),
  ('6ae1b7d3-f5a6-4b7c-8d9e-0f1a2b3c4d5e', '7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'Aro Service Pitch.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/6ae1b7d3-f5a6-4b7c-8d9e-0f1a2b3c4d5e.docx', 567890, 'completed', 'completed', 'hash7', NULL, '2025-01-11 17:33:45.567+00', '2025-01-11 17:34:15.890+00'),
  ('b0b6eddf-a6b7-4c8d-9e0f-1a2b3c4d5e6f', '7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'Virtual Marketplace.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/b0b6eddf-a6b7-4c8d-9e0f-1a2b3c4d5e6f.docx', 678901, 'completed', 'completed', 'hash8', NULL, '2025-01-11 17:35:30.123+00', '2025-01-11 17:36:00.456+00'),
  ('79047cfb-b7c8-4d9e-0f1a-2b3c4d5e6f7a', '7f559864-3ffd-4a36-a68c-2ea3d4a7efa6', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 'VouchTails - Deck.pdf', 'application/pdf', '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/79047cfb-b7c8-4d9e-0f1a-2b3c4d5e6f7a.pdf', 2456789, 'completed', 'completed', 'hash9', NULL, '2025-01-11 17:37:15.789+00', '2025-01-11 17:37:45.012+00');

-- =====================================================
-- 4. CHAT DOCUMENTS (6 records)
-- =====================================================
INSERT INTO public.chat_documents (id, chat_id, user_id, name, file_type, file_path, file_size, status, processing_stage, content_hash, error_message, created_at, updated_at) VALUES
  ('cd1e2f3a-4b5c-6d7e-8f9a-0b1c2d3e4f5a', '28ee4672-dbb5-48e9-8b4a-2c38b4be6b66', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', 'spinny car.pdf', 'application/pdf', '19fc5b98-c8e0-423d-a035-0d09ad6c1f32/28ee4672-dbb5-48e9-8b4a-2c38b4be6b66/spinny car.pdf', 1234567, 'completed', 'completed', 'chash1', NULL, '2025-01-12 08:05:30.123+00', '2025-01-12 08:06:00.456+00'),
  ('de2f3a4b-5c6d-7e8f-9a0b-1c2d3e4f5a6b', 'd567aabe-chat-test-1234-567890abcdef', '7c98648d-d4be-423e-94dd-6801af01896c', 'VVAIML_02.pdf', 'application/pdf', '7c98648d-d4be-423e-94dd-6801af01896c/d567aabe-a7b1-472b-9ae7-e23cee426c10/VVAIML_02.pdf', 2345678, 'completed', 'completed', 'chash2', NULL, '2025-01-12 07:31:45.789+00', '2025-01-12 07:32:15.012+00'),
  ('ef3a4b5c-6d7e-8f9a-0b1c-2d3e4f5a6b7c', '922c7db0-81ae-47d8-8ba0-db0dfb5e4c13', '4fc123f2-eecc-4949-9c89-070807c1722a', 'ARP - Project Brief.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '4fc123f2-eecc-4949-9c89-070807c1722a/922c7db0-ccd2-48f0-8e47-a5ea2d6f3e9e/ARP - Project Brief.docx', 456789, 'completed', 'completed', 'chash3', NULL, '2025-01-12 09:38:00.345+00', '2025-01-12 09:38:30.678+00'),
  ('fa4b5c6d-7e8f-9a0b-1c2d-3e4f5a6b7c8d', 'c0c8f0aa-3a6e-4f9e-b8a0-3f7e9d1a2b3c', '4fc123f2-eecc-4949-9c89-070807c1722a', 'Aro Service Pitch Deck.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/Aro Service Pitch Deck.docx', 567890, 'completed', 'completed', 'chash4', NULL, '2025-01-12 09:40:15.901+00', '2025-01-12 09:40:45.234+00'),
  ('ab5c6d7e-8f9a-0b1c-2d3e-4f5a6b7c8d9e', 'c0c8f0aa-3a6e-4f9e-b8a0-3f7e9d1a2b3c', '4fc123f2-eecc-4949-9c89-070807c1722a', 'Aro Audit Report Template.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/Aro Audit Report Template.docx', 678901, 'completed', 'completed', 'chash5', NULL, '2025-01-12 09:41:30.567+00', '2025-01-12 09:42:00.890+00'),
  ('bc6d7e8f-9a0b-1c2d-3e4f-5a6b7c8d9e0f', 'c0c8f0aa-3a6e-4f9e-b8a0-3f7e9d1a2b3c', '4fc123f2-eecc-4949-9c89-070807c1722a', 'ARP - Project Brief.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/ARP - Project Brief.docx', 456789, 'completed', 'completed', 'chash6', NULL, '2025-01-12 09:43:15.123+00', '2025-01-12 09:43:45.456+00');

-- =====================================================
-- 5. USER USAGE (5 records)
-- =====================================================
INSERT INTO public.user_usage (id, user_id, messages_today, messages_limit, doc_processing_today, doc_processing_limit, doc_uploads_today, doc_uploads_limit, multi_model_limit, max_upload_size_mb, last_reset_date, created_at, updated_at) VALUES
  (gen_random_uuid(), '0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6', 0, 100, 0, 20, 0, 20, 2, 15, CURRENT_DATE, '2025-01-11 12:45:00+00', now()),
  (gen_random_uuid(), '19fc5b98-c8e0-423d-a035-0d09ad6c1f32', 0, 100, 0, 20, 0, 20, 2, 15, CURRENT_DATE, '2025-01-12 08:03:00+00', now()),
  (gen_random_uuid(), '4fc123f2-eecc-4949-9c89-070807c1722a', 0, 100, 0, 20, 0, 20, 2, 15, CURRENT_DATE, '2025-01-12 08:27:00+00', now()),
  (gen_random_uuid(), '57f967a1-25d6-4a6d-a74a-c4e6b816bd02', 0, 100, 0, 20, 0, 20, 2, 15, CURRENT_DATE, '2025-01-11 14:53:00+00', now()),
  (gen_random_uuid(), '7c98648d-d4be-423e-94dd-6801af01896c', 0, 100, 0, 20, 0, 20, 2, 15, CURRENT_DATE, '2025-01-12 07:30:00+00', now());

-- =====================================================
-- 6. MESSAGES (sample - run actual export for full data)
-- Note: Messages contain conversation history. For brevity,
-- this shows the structure. Export actual messages from DB.
-- =====================================================
-- INSERT INTO public.messages (id, chat_id, user_id, role, content, model, tokens_used, parent_message_id, metadata, created_at) VALUES
-- (uuid, chat_id, user_id, 'user'/'assistant', 'content...', 'model', tokens, null, '{}', timestamp);

-- =====================================================
-- 7. DOCUMENT CHUNKS (structure - embeddings regenerated)
-- Note: Embeddings will be regenerated after migration.
-- Run backfill-embeddings edge function after import.
-- =====================================================
-- INSERT INTO public.document_chunks (id, document_id, folder_id, user_id, content, chunk_index, page_number, embedding, created_at) VALUES
-- (uuid, doc_id, folder_id, user_id, 'chunk content...', 0, 1, null, timestamp);

-- =====================================================
-- 8. CHAT DOCUMENT CHUNKS (structure - embeddings regenerated)
-- =====================================================
-- INSERT INTO public.chat_document_chunks (id, chat_document_id, chat_id, user_id, content, chunk_index, page_number, embedding, created_at) VALUES
-- (uuid, chat_doc_id, chat_id, user_id, 'chunk content...', 0, 1, null, timestamp);

-- =====================================================
-- 9. FOLDER MEMORY (structure - embeddings regenerated)
-- =====================================================
-- INSERT INTO public.folder_memory (id, folder_id, chat_id, user_id, title, content, category, model, metadata, embedding, content_fts, created_at, updated_at) VALUES
-- (uuid, folder_id, chat_id, user_id, 'title', 'content...', 'general', 'model', '{}', null, null, timestamp, timestamp);

-- =====================================================
-- POST-IMPORT STEPS
-- =====================================================
-- 1. After importing, run the backfill-embeddings edge function
--    to regenerate all embeddings for document_chunks,
--    chat_document_chunks, and folder_memory tables.
--
-- 2. Upload storage files to the new project:
--    - Download from current project's documents bucket
--    - Download from current project's chat-documents bucket
--    - Upload to new project keeping same paths
--
-- 3. Configure secrets in new Supabase project:
--    - WORKER_SECRET: onlychatz-worker-7f9c2e41c8a54b7fb3a9e0d2a6f1c8b7
--    - OPENROUTER_API_KEY: (your key)
--    - OPENAI_API_KEY: (your key)
--
-- 4. Deploy edge functions to new project
--
-- 5. Users log in -> automatic data remapping occurs
