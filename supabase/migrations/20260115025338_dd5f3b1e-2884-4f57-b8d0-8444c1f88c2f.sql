-- Add models column to store multi-model selection (JSONB array)
ALTER TABLE chats 
ADD COLUMN IF NOT EXISTS models jsonb DEFAULT '["google/gemini-3-flash-preview"]'::jsonb;

-- Migrate existing default_model data to models array
UPDATE chats 
SET models = jsonb_build_array(COALESCE(default_model, 'google/gemini-3-flash-preview'))
WHERE models IS NULL OR models = '[]'::jsonb;