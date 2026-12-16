-- Corrige a grafia "Rjodactis" na família dos produtos (a loja já exibe "Rhodactis"; isto limpa o dado salvo).
update public.products
set metadata=jsonb_set(metadata,'{family}','"Rhodactis"')
where metadata->>'family' ilike 'rjodactis';
