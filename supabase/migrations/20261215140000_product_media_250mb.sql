-- Vídeos de produto: limite por arquivo de 250 MB (antes 50 MB).
-- Se o upload ainda falhar acima de 50 MB, aumente também o limite global em
-- Supabase > Storage > Settings > "Upload file size limit" (planos pagos).
update storage.buckets
set file_size_limit = 262144000
where id = 'product-media';
