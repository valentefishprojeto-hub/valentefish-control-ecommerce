insert into public.categories (slug, name, description, sort_order, active)
values
  ('anemonas', 'Anêmonas', 'Anêmonas para aquários marinhos.', 6, true),
  ('sais', 'Sais', 'Sais para preparar a água do aquário marinho.', 7, true),
  ('substratos', 'Substratos', 'Bases e substratos para o aquário.', 8, true)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  active = true;
