# Storage Files to Migrate

## Documents Bucket (9 files)

Download these files from the current project and upload to the new Supabase project:

| File Path | Original Name |
|-----------|---------------|
| `0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/2f4715ce-a06d-42df-8f2d-b2f7a3ccf20f/c8b713e9-9a5e-4f7a-8b6c-2d1e0f9a8b7c.pdf` | VouchTails - Deck.pdf |
| `0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/80d58ee6-65ed-4b14-b320-9dd69ffde94f/53704485-a1b2-4c3d-8e5f-6a7b8c9d0e1f.pdf` | kurru ott updated.pdf |
| `19fc5b98-c8e0-423d-a035-0d09ad6c1f32/543330d5-3a4b-469d-a23b-9a8ebf82cc4c/a3682498-b1c2-4d3e-5f6a-7b8c9d0e1f2a.pdf` | AccountStatement.pdf |
| `4fc123f2-eecc-4949-9c89-070807c1722a/2507a4d5-29b2-45d7-945e-a6d4133e4d7e/a1c25816-c2d3-4e5f-6a7b-8c9d0e1f2a3b.pdf` | spinny car.pdf |
| `57f967a1-25d6-4a6d-a74a-c4e6b816bd02/45588cd9-d0d3-4fa9-8d01-1bc86f71dca4/c9bdde25-d3e4-4f5a-6b7c-8d9e0f1a2b3c.pdf` | nihms-1577625.pdf |
| `57f967a1-25d6-4a6d-a74a-c4e6b816bd02/45588cd9-d0d3-4fa9-8d01-1bc86f71dca4/e18abf59-e4f5-4a6b-7c8d-9e0f1a2b3c4d.pdf` | Neuroscience.pdf |
| `0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/6ae1b7d3-f5a6-4b7c-8d9e-0f1a2b3c4d5e.docx` | Aro Service Pitch.docx |
| `0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/b0b6eddf-a6b7-4c8d-9e0f-1a2b3c4d5e6f.docx` | Virtual Marketplace.docx |
| `0e4456dd-33fd-43a2-a8a5-a577ebe1c9d6/7f559864-3ffd-4a36-a68c-2ea3d4a7efa6/79047cfb-b7c8-4d9e-0f1a-2b3c4d5e6f7a.pdf` | VouchTails - Deck.pdf |

## Chat-Documents Bucket (6 files)

| File Path | Original Name |
|-----------|---------------|
| `19fc5b98-c8e0-423d-a035-0d09ad6c1f32/28ee4672-dbb5-48e9-8b4a-2c38b4be6b66/spinny car.pdf` | spinny car.pdf |
| `7c98648d-d4be-423e-94dd-6801af01896c/d567aabe-a7b1-472b-9ae7-e23cee426c10/VVAIML_02.pdf` | VVAIML_02.pdf |
| `4fc123f2-eecc-4949-9c89-070807c1722a/922c7db0-ccd2-48f0-8e47-a5ea2d6f3e9e/ARP - Project Brief.docx` | ARP - Project Brief.docx |
| `4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/Aro Service Pitch Deck.docx` | Aro Service Pitch Deck.docx |
| `4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/Aro Audit Report Template.docx` | Aro Audit Report Template.docx |
| `4fc123f2-eecc-4949-9c89-070807c1722a/f7f6c5bd-bba3-41b2-a8e0-bfc24b4b4fd7/ARP - Project Brief.docx` | ARP - Project Brief.docx |

## Migration Steps

1. Go to current Supabase Dashboard → Storage → `documents` bucket
2. Download each file listed above
3. Go to new Supabase Dashboard → Storage → `documents` bucket
4. Create the folder structure and upload files with the **exact same paths**
5. Repeat for `chat-documents` bucket

**Important**: The paths must be identical for the migration to work correctly. The `remap-user-on-login` edge function will copy files from old user paths to new user paths when users log in.

## Secrets to Configure

In your new Supabase project (Settings → Edge Functions → Secrets):

| Secret Name | Value |
|-------------|-------|
| `WORKER_SECRET` | `onlychatz-worker-7f9c2e41c8a54b7fb3a9e0d2a6f1c8b7` |
| `OPENROUTER_API_KEY` | (your existing key) |
| `OPENAI_API_KEY` | (your existing key) |
