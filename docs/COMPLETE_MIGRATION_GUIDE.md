# Complete Migration Guide

## Overview

This guide covers the complete migration from the current Supabase project to a new one, including:
- Database schema setup
- Data export/import
- Storage file migration
- Edge function deployment
- Embedding regeneration

## Target Supabase Project

```
Project ID: nefddanlgohuyrkanbnv
URL: https://nefddanlgohuyrkanbnv.supabase.co
Anon Key: sb_publishable_SARt6GF02Zb2kZ54Hbps7A_xlHMKN
Service Role Key: sb_secret_C222UkIOoYT-jnLz0m6x4A_BbMSbXSy
```

## Migration Steps

### Step 1: Run Schema Migrations

Run these SQL scripts in order in your new Supabase SQL Editor:

1. `docs/MIGRATION_SQL_SCRIPTS.md` - Contains all 7 migration scripts for:
   - Extensions (vector, pg_trgm)
   - Enums (app_role)
   - Tables (folders, chats, messages, documents, etc.)
   - Functions (handle_new_user, semantic_search, etc.)
   - Triggers
   - Storage buckets
   - Indexes

### Step 2: Import Data

Run `docs/DATA_EXPORT.sql` to import all existing data.

**Important**: The data is imported with OLD user_ids. The `remap-user-on-login` edge function will automatically migrate data to new user_ids when users log in.

### Step 3: Configure User Email Mapping

Run `docs/USER_EMAIL_MAPPING.sql` to set up the automatic migration triggers.

### Step 4: Configure Secrets

In your new Supabase project, go to **Settings > Edge Functions > Secrets** and add:

| Secret Name | Value |
|-------------|-------|
| `WORKER_SECRET` | `onlychatz-worker-7f9c2e41c8a54b7fb3a9e0d2a6f1c8b7` |
| `OPENROUTER_API_KEY` | Your OpenRouter API key |
| `OPENAI_API_KEY` | Your OpenAI API key |
| `SUPABASE_URL` | `https://nefddanlgohuyrkanbnv.supabase.co` |
| `SUPABASE_ANON_KEY` | `sb_publishable_SARt6GF02Zb2kZ54Hbps7A_xlHMKN` |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_C222UkIOoYT-jnLz0m6x4A_BbMSbXSy` |

### Step 5: Deploy Edge Functions

Using Supabase CLI:

```bash
# Install CLI if needed
npm install -g supabase

# Login and link
supabase login
supabase link --project-ref nefddanlgohuyrkanbnv

# Deploy all functions
supabase functions deploy chat
supabase functions deploy process-document
supabase functions deploy process-chat-document
supabase functions deploy promote-chat-document
supabase functions deploy generate-embeddings
supabase functions deploy generate-query-embedding
supabase functions deploy extract-memory
supabase functions deploy backfill-embeddings
supabase functions deploy remap-user-on-login
```

### Step 6: Upload Storage Files

Refer to `docs/STORAGE_FILES_LIST.md` for the complete list of files to migrate.

1. Download files from current project's Storage
2. Upload to new project with **exact same paths**

### Step 7: Update Frontend Configuration

The `.env` file is automatically managed by Lovable Cloud. To point to a different Supabase project:

1. Go to Lovable Settings > Connectors
2. Disconnect current Cloud/Supabase
3. Connect to new Supabase project

Or manually update `.env` with:
```
VITE_SUPABASE_PROJECT_ID="nefddanlgohuyrkanbnv"
VITE_SUPABASE_URL="https://nefddanlgohuyrkanbnv.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_SARt6GF02Zb2kZ54Hbps7A_xlHMKN"
```

### Step 8: Test Migration

1. Log in with a mapped email address
2. The `remap-user-on-login` function triggers automatically
3. Data migrates from old user_id to new user_id
4. Page reloads and shows migrated data

### Step 9: Regenerate Embeddings

After migration, regenerate embeddings for semantic search:

**Option A: Via UI**
1. Go to Settings > Data
2. Click "Generate Missing Embeddings"
3. Repeat until all chunks have embeddings

**Option B: Via API**
```bash
TOKEN="your-auth-token"

# Regenerate document_chunks
curl -X POST \
  'https://nefddanlgohuyrkanbnv.supabase.co/functions/v1/backfill-embeddings' \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"table": "document_chunks", "limit": 100}'

# Regenerate chat_document_chunks
curl -X POST \
  'https://nefddanlgohuyrkanbnv.supabase.co/functions/v1/backfill-embeddings' \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"table": "chat_document_chunks", "limit": 100}'
```

## Data Statistics

| Table | Records | Notes |
|-------|---------|-------|
| folders | 9 | Folder metadata |
| chats | 14 | Chat sessions |
| messages | 79 | Full message content |
| documents | 9 | Document metadata |
| document_chunks | 197 | Text chunks (embeddings regenerated) |
| chat_documents | 6 | Chat document metadata |
| chat_document_chunks | 48 | Text chunks (embeddings regenerated) |
| folder_memory | 58 | Memory entries (embeddings regenerated) |
| user_usage | 5 | Usage records |

## User Email Mapping

| Email | Old User ID |
|-------|-------------|
| srinivasraghavan1703@gmail.com | 0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6 |
| rishabh.g@getaro.co | 19fc5b98-c8e0-423d-a035-0d09ad6c1f32 |
| srinivas@getaro.co | 4fc123f2-eecc-4949-9c89-070807c1722a |
| raghavan.sr@northeastern.edu | 57f967a1-25d6-4a6d-a74a-c4e6b816bd02 |
| keerthisrinivas1798@gmail.com | 7c98648d-d4be-423e-94dd-6801af01896c |
| raghavan.sr@gmail.com | afad5475-2ea6-4f62-9cc2-caf98a451cdd |
| contactsrinivas23@gmail.com | c9f97451-8ca8-43d4-b1ef-e6eed9a34c65 |

## Troubleshooting

### Migration Not Triggering
- Check that the user's email exists in `user_email_mapping` table
- Ensure `migrated_at` is NULL for that record
- Check edge function logs for errors

### Embeddings Not Generating
- Verify `OPENAI_API_KEY` is set in Edge Function secrets
- Check that chunks have content but NULL embeddings
- Monitor backfill-embeddings function logs

### Storage Files Not Found
- Ensure files were uploaded with exact same paths
- Check RLS policies on storage buckets
- Verify service role key has access
