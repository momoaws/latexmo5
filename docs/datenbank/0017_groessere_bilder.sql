-- Ein Bild darf 50 MB haben statt 25 MB.
-- Angewendet im Supabase-Projekt der App als Migration "image_limit_50_mb".

-- Supabase's free plan allows no single file above 50 MB, so this is also the most it can be.
UPDATE storage.buckets SET file_size_limit = 52428800 WHERE id = 'project-images';
