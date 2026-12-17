-- =====================================================================
-- MUN PARFUM POS — 1100 Pelanggan, kartu stempel digital, pengingat & promo WA
--
-- Aturan (diperiksa di SERVER):
--   * pelanggan per outlet, kunci = nomor WhatsApp (disimpan 62xxxxxxxx)
--   * 1 stempel per transaksi selesai yang punya pelanggan dan berisi parfum
--     (produk satuan ML). Transaksi hanya botol tidak dapat stempel.
--   * 5 stempel → pembelian berikutnya gratis parfum senilai RATA-RATA nilai
--     parfum 5 pembelian bertanda stempel itu (dibulatkan ke rupiah).
--     Botol tetap dibayar; hadiah tidak melebihi nilai parfum di keranjang.
--   * transaksi yang memakai hadiah tidak mendapat stempel
--   * stempel dihitung dari transaksi (bukan disimpan terpisah), sehingga
--     transaksi yang dibatalkan otomatis mengoreksi kartu stempel
--   * pengingat & promo hanya untuk pelanggan yang setuju dikabari lewat WA;
--     pesan dikirim manual satu per satu (aplikasi hanya membuka chat WA)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Izin baru: customers.manage (bawaan: owner; dapat didelegasikan)
-- Kasir (pos.sell) tetap bisa mencari pelanggan per nomor & mendaftarkannya.
-- ---------------------------------------------------------------------
create or replace function public.role_default_permissions(p_role public.app_role)
returns text[] language sql immutable set search_path = '' as $$
  select case p_role
    when 'owner' then array[
      'pos.sell','transactions.view_all','transactions.void','products.manage','stock.manage',
      'cost.view','profit.view','reports.view','expenses.view','expenses.manage',
      'closing.perform','users.manage','settings.manage','audit.view','attendance.manage',
      'customers.manage']
    when 'admin' then array[
      'pos.sell','transactions.view_all','transactions.void','products.manage','stock.manage',
      'cost.view','reports.view','closing.perform']
    when 'kasir' then array['pos.sell']
  end
$$;

-- ---------------------------------------------------------------------
-- Nomor WA: 0812…, +62 812…, 62812…, 812… → 62812…
-- ---------------------------------------------------------------------
create function private.normalize_phone(p_phone text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  d text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if d like '0%' then
    d := '62' || substr(d, 2);
  elsif d like '8%' then
    d := '62' || d;
  end if;
  if d !~ '^62[0-9]{8,13}$' then
    raise exception 'Nomor WA tidak valid (contoh: 0812 3456 7890)' using errcode = '22023';
  end if;
  return d;
end $$;

-- ---------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  outlet_id     uuid not null references public.outlets (id) on delete restrict,
  phone         text not null check (phone ~ '^62[0-9]{8,13}$'),
  name          text not null check (length(btrim(name)) between 1 and 100),
  wa_consent    boolean not null default false,   -- setuju dikabari promo/pengingat lewat WA
  wa_consent_at timestamptz,
  notes         text check (notes is null or length(notes) <= 500),
  is_active     boolean not null default true,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (outlet_id, phone),
  unique (id, outlet_id),
  check (wa_consent = (wa_consent_at is not null))
);
create index customers_created_by_idx on public.customers (created_by);
create trigger set_updated_at before update on public.customers
  for each row execute function private.set_updated_at();
create trigger audit_row after insert or update or delete on public.customers
  for each row execute function private.audit_row();

alter table public.transactions
  add column customer_id uuid,
  -- nilai parfum (Σ total item satuan ML setelah diskon item) — dasar rata-rata hadiah
  add column loyalty_perfume_value numeric(14,2) not null default 0 check (loyalty_perfume_value >= 0),
  add column loyalty_stamp boolean not null default false,
  -- nilai hadiah stempel yang dipakai (sudah termasuk di discount_amount)
  add column loyalty_reward numeric(14,2) not null default 0 check (loyalty_reward >= 0),
  add constraint transactions_customer_fk foreign key (customer_id, outlet_id) references public.customers (id, outlet_id),
  add constraint transactions_loyalty_reward_in_discount check (loyalty_reward <= discount_amount),
  add constraint transactions_loyalty_needs_customer check (customer_id is not null or (not loyalty_stamp and loyalty_reward = 0)),
  add constraint transactions_loyalty_stamp_or_reward check (not (loyalty_stamp and loyalty_reward > 0));
create index transactions_customer_idx on public.transactions (customer_id, created_at) where customer_id is not null;

grant select (customer_id, loyalty_stamp, loyalty_reward) on public.transactions to authenticated;

-- Riwayat chat WA yang dibuka dari aplikasi (pengingat / promo). Append-only.
create table public.customer_contacts (
  id          uuid primary key default gen_random_uuid(),
  outlet_id   uuid not null,
  customer_id uuid not null,
  kind        text not null check (kind in ('reminder', 'promo')),
  message     text check (message is null or length(message) <= 2000),
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  foreign key (customer_id, outlet_id) references public.customers (id, outlet_id)
);
create index customer_contacts_customer_idx on public.customer_contacts (customer_id, created_at desc);
create index customer_contacts_created_by_idx on public.customer_contacts (created_by);
create trigger no_change before update or delete on public.customer_contacts
  for each row execute function private.forbid_change();

-- Tanpa policy = tertutup untuk klien; semua akses lewat RPC di bawah.
alter table public.customers enable row level security;
alter table public.customer_contacts enable row level security;

-- ---------------------------------------------------------------------
-- Kartu stempel (dihitung dari transaksi selesai)
-- ---------------------------------------------------------------------
create function private.loyalty_state(p_customer_id uuid)
returns table (stamps integer, reward numeric)
language sql stable set search_path = '' as $$
  with t as (
    select id, created_at, loyalty_stamp, loyalty_reward, loyalty_perfume_value
    from public.transactions
    where customer_id = p_customer_id and status = 'completed'
  ), c as (
    select count(*) filter (where loyalty_stamp)::int as stamped,
           count(*) filter (where loyalty_reward > 0)::int as redeemed
    from t
  )
  select greatest(c.stamped - 5 * c.redeemed, 0),
         case when c.stamped - 5 * c.redeemed >= 5 then (
           select round(avg(s.v), 0) from (
             select t.loyalty_perfume_value as v from t where t.loyalty_stamp
             order by t.created_at, t.id offset 5 * c.redeemed limit 5) s)
         end
  from c
$$;

-- Statistik pembelian semua pelanggan aktif satu outlet
create function private.customer_stats(p_outlet_id uuid)
returns table (
  customer_id uuid, purchase_count integer, visit_days integer, first_date date, last_date date,
  avg_interval_days numeric, total_spent numeric, favorite_product_id uuid, favorite_product text,
  last_contact_at timestamptz, last_contact_kind text
)
language sql stable set search_path = '' as $$
  select c.id,
         coalesce(s.n, 0), coalesce(s.days, 0), s.first_date, s.last_date,
         case when s.days >= 2 then round((s.last_date - s.first_date)::numeric / (s.days - 1), 1) end,
         coalesce(s.spent, 0),
         f.product_id, f.product_name,
         lc.created_at, lc.kind
  from public.customers c
  left join lateral (
    select count(*)::int as n, count(distinct t.business_date)::int as days,
           min(t.business_date) as first_date, max(t.business_date) as last_date, sum(t.total) as spent
    from public.transactions t
    where t.customer_id = c.id and t.status = 'completed'
  ) s on true
  left join lateral (
    select i.product_id, max(i.product_name) as product_name
    from public.transaction_items i
    join public.transactions t on t.id = i.transaction_id
    where t.customer_id = c.id and t.status = 'completed' and i.unit = 'ML'
    group by i.product_id
    order by sum(i.quantity) desc, max(t.created_at) desc
    limit 1
  ) f on true
  left join lateral (
    select cc.created_at, cc.kind from public.customer_contacts cc
    where cc.customer_id = c.id order by cc.created_at desc limit 1
  ) lc on true
  where c.outlet_id = p_outlet_id and c.is_active
$$;

create function private.customer_card(p_customer_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'outlet_id', c.outlet_id, 'phone', c.phone, 'name', c.name,
    'wa_consent', c.wa_consent, 'notes', c.notes, 'is_active', c.is_active, 'created_at', c.created_at,
    'stamps', l.stamps, 'stamps_required', 5, 'reward', l.reward,
    'purchase_count', (select count(*) from public.transactions t where t.customer_id = c.id and t.status = 'completed'),
    'last_purchase_date', (select max(t.business_date) from public.transactions t where t.customer_id = c.id and t.status = 'completed'))
  from public.customers c, private.loyalty_state(c.id) l
  where c.id = p_customer_id
$$;

-- ---------------------------------------------------------------------
-- RPC pelanggan
-- ---------------------------------------------------------------------

-- Kasir: cari pelanggan per nomor WA (null bila belum terdaftar)
create function public.find_customer(p_outlet_id uuid, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_auth();
  if not (public.has_permission(p_outlet_id, 'pos.sell') or public.has_permission(p_outlet_id, 'customers.manage')) then
    raise exception 'Akses ditolak: izin pos.sell diperlukan' using errcode = '42501';
  end if;
  select id into v_id from public.customers
    where outlet_id = p_outlet_id and phone = private.normalize_phone(p_phone) and is_active;
  if v_id is null then
    return null;
  end if;
  return private.customer_card(v_id);
end $$;

-- Daftar baru (kasir boleh) atau ubah data (customers.manage)
create function public.save_customer(
  p_outlet_id   uuid,
  p_phone       text,
  p_name        text,
  p_wa_consent  boolean,
  p_notes       text default null,
  p_customer_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  v_phone text := private.normalize_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_existing public.customers;
  v_id uuid;
begin
  if v_name = '' then
    raise exception 'Nama pelanggan wajib diisi' using errcode = '22023';
  end if;
  if p_wa_consent is null then
    raise exception 'Tanyakan dulu apakah pelanggan mau dikabari lewat WA' using errcode = '22023';
  end if;

  if p_customer_id is null then
    if not (public.has_permission(p_outlet_id, 'pos.sell') or public.has_permission(p_outlet_id, 'customers.manage')) then
      raise exception 'Akses ditolak: izin pos.sell diperlukan' using errcode = '42501';
    end if;
    select * into v_existing from public.customers where outlet_id = p_outlet_id and phone = v_phone for update;
    if found and v_existing.is_active then
      raise exception 'Nomor % sudah terdaftar atas nama %', v_phone, v_existing.name using errcode = '23505';
    elsif found then
      -- pelanggan yang pernah dihapus didaftarkan lagi
      update public.customers set
        name = v_name, is_active = true, notes = nullif(btrim(p_notes), ''),
        wa_consent = p_wa_consent, wa_consent_at = case when p_wa_consent then now() end
      where id = v_existing.id;
      v_id := v_existing.id;
    else
      insert into public.customers (outlet_id, phone, name, wa_consent, wa_consent_at, notes, created_by)
      values (p_outlet_id, v_phone, v_name, p_wa_consent, case when p_wa_consent then now() end,
              nullif(btrim(p_notes), ''), v_uid)
      returning id into v_id;
    end if;
  else
    select * into v_existing from public.customers where id = p_customer_id for update;
    if not found or v_existing.outlet_id <> p_outlet_id then
      raise exception 'Pelanggan tidak ditemukan di outlet ini' using errcode = 'P0002';
    end if;
    perform private.require_permission(p_outlet_id, 'customers.manage');
    if exists (select 1 from public.customers where outlet_id = p_outlet_id and phone = v_phone and id <> p_customer_id) then
      raise exception 'Nomor % sudah dipakai pelanggan lain', v_phone using errcode = '23505';
    end if;
    update public.customers set
      phone = v_phone, name = v_name, notes = nullif(btrim(p_notes), ''),
      wa_consent = p_wa_consent,
      wa_consent_at = case when not p_wa_consent then null
                           when v_existing.wa_consent then v_existing.wa_consent_at else now() end
    where id = p_customer_id;
    v_id := p_customer_id;
  end if;
  return private.customer_card(v_id);
end $$;

-- "Hapus" pelanggan = nonaktifkan (riwayat transaksi tetap utuh)
create function public.set_customer_active(p_customer_id uuid, p_is_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_outlet uuid;
begin
  perform private.require_auth();
  select outlet_id into v_outlet from public.customers where id = p_customer_id;
  if v_outlet is null then
    raise exception 'Pelanggan tidak ditemukan' using errcode = 'P0002';
  end if;
  perform private.require_permission(v_outlet, 'customers.manage');
  update public.customers set is_active = coalesce(p_is_active, false) where id = p_customer_id;
end $$;

-- Daftar pelanggan + kartu stempel + statistik (maks 1000, terbaru dulu)
create function public.list_customers(p_outlet_id uuid, p_search text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_digits text := regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g');
begin
  perform private.require_auth();
  perform private.require_permission(p_outlet_id, 'customers.manage');
  if v_digits like '0%' then v_digits := '62' || substr(v_digits, 2); end if;
  return coalesce((
    select jsonb_agg(x.j order by x.last_date desc nulls last, x.created_at desc)
    from (
      select private.customer_card(c.id) || jsonb_build_object(
               'visit_days', s.visit_days, 'first_date', s.first_date, 'avg_interval_days', s.avg_interval_days,
               'total_spent', s.total_spent, 'favorite_product', s.favorite_product,
               'last_contact_at', s.last_contact_at, 'last_contact_kind', s.last_contact_kind) as j,
             s.last_date, c.created_at
      from public.customers c
      join private.customer_stats(p_outlet_id) s on s.customer_id = c.id
      where v_q is null
         or c.name ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%'
         or (length(v_digits) >= 3 and c.phone like '%' || v_digits || '%')
      order by s.last_date desc nulls last, c.created_at desc
      limit 1000
    ) x), '[]'::jsonb);
end $$;

-- Detail satu pelanggan + 20 transaksi terakhir
create function public.get_customer_detail(p_customer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_outlet uuid;
begin
  perform private.require_auth();
  select outlet_id into v_outlet from public.customers where id = p_customer_id;
  if v_outlet is null then
    raise exception 'Pelanggan tidak ditemukan' using errcode = 'P0002';
  end if;
  perform private.require_permission(v_outlet, 'customers.manage');
  return private.customer_card(p_customer_id) || jsonb_build_object(
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'number', t.number, 'business_date', t.business_date, 'total', t.total,
               'loyalty_stamp', t.loyalty_stamp, 'loyalty_reward', t.loyalty_reward,
               'items', (select string_agg(i.product_name || ' ' || trim(to_char(i.quantity, 'FM999990.###')) || ' ' || lower(i.unit::text), ', ' order by i.product_name)
                         from public.transaction_items i where i.transaction_id = t.id))
             order by t.created_at desc)
      from (select * from public.transactions
            where customer_id = p_customer_id and status = 'completed'
            order by created_at desc limit 20) t), '[]'::jsonb));
end $$;

-- Jarak beli ulang (hari): rata-rata pelanggan (minimal 7) atau bawaan bila baru 1x belanja
create function private.repeat_interval(p_avg numeric, p_default integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_avg is null then p_default else greatest(round(p_avg)::int, 7) end
$$;

/*
 * Pengingat beli ulang: pelanggan yang sudah lewat jarak beli biasanya.
 * Jarak = rata-rata hari antar-hari belanja (minimal 7 hari);
 * pelanggan yang baru 1 kali belanja memakai p_default_days.
 */
create function public.get_repeat_reminders(p_outlet_id uuid, p_default_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.business_date();
  v_default integer := coalesce(p_default_days, 30);
begin
  perform private.require_auth();
  perform private.require_permission(p_outlet_id, 'customers.manage');
  if v_default not between 7 and 365 then
    raise exception 'Jarak bawaan harus 7–365 hari' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'today', v_today,
    'hidden_no_consent', (
      select count(*) from public.customers c join private.customer_stats(p_outlet_id) s on s.customer_id = c.id
      where not c.wa_consent and s.last_date is not null
        and s.last_date + private.repeat_interval(s.avg_interval_days, v_default) <= v_today),
    'items', coalesce((
      select jsonb_agg(x.j order by x.overdue desc)
      from (
        select private.customer_card(c.id) || jsonb_build_object(
                 'visit_days', s.visit_days, 'last_date', s.last_date,
                 'interval_days', private.repeat_interval(s.avg_interval_days, v_default),
                 'interval_estimated', s.avg_interval_days is null,
                 'due_date', s.last_date + private.repeat_interval(s.avg_interval_days, v_default),
                 'days_overdue', v_today - (s.last_date + private.repeat_interval(s.avg_interval_days, v_default)),
                 'favorite_product', s.favorite_product,
                 'reminded_at', (select max(cc.created_at) from public.customer_contacts cc
                                 where cc.customer_id = c.id and cc.kind = 'reminder'
                                   and private.business_date(cc.created_at) >= s.last_date)) as j,
               v_today - (s.last_date + private.repeat_interval(s.avg_interval_days, v_default)) as overdue
        from public.customers c
        join private.customer_stats(p_outlet_id) s on s.customer_id = c.id
        where c.wa_consent and s.last_date is not null
          and s.last_date + private.repeat_interval(s.avg_interval_days, v_default) <= v_today
      ) x), '[]'::jsonb));
end $$;

-- Target promo: hanya pelanggan yang setuju dikabari lewat WA
create function public.list_promo_targets(
  p_outlet_id       uuid,
  p_product_id      uuid default null,     -- pernah membeli aroma ini
  p_min_days_since  integer default null,  -- sudah ≥ N hari tidak belanja
  p_max_days_since  integer default null,  -- belanja dalam N hari terakhir
  p_min_purchases   integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.business_date();
begin
  perform private.require_auth();
  perform private.require_permission(p_outlet_id, 'customers.manage');
  return (
    with base as (
      select c.id, c.wa_consent, s.*
      from public.customers c
      join private.customer_stats(p_outlet_id) s on s.customer_id = c.id
      where (p_product_id is null or exists (
               select 1 from public.transaction_items i join public.transactions t on t.id = i.transaction_id
               where t.customer_id = c.id and t.status = 'completed' and i.product_id = p_product_id))
        and (p_min_days_since is null or (s.last_date is not null and v_today - s.last_date >= p_min_days_since))
        and (p_max_days_since is null or (s.last_date is not null and v_today - s.last_date <= p_max_days_since))
        and s.purchase_count >= coalesce(p_min_purchases, 0)
    )
    select jsonb_build_object(
      'today', v_today,
      'hidden_no_consent', (select count(*) from base where not wa_consent),
      'items', coalesce((
        select jsonb_agg(private.customer_card(b.id) || jsonb_build_object(
                 'last_date', b.last_date, 'favorite_product', b.favorite_product,
                 'days_since', v_today - b.last_date,
                 'promo_sent_at', (select max(cc.created_at) from public.customer_contacts cc
                                   where cc.customer_id = b.id and cc.kind = 'promo'))
               order by b.last_date desc nulls last)
        from base b where b.wa_consent), '[]'::jsonb)));
end $$;

-- Catat bahwa chat WA (pengingat/promo) dibuka untuk pelanggan ini
create function public.log_customer_contact(p_customer_id uuid, p_kind text, p_message text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.customers;
begin
  perform private.require_auth();
  select * into v_c from public.customers where id = p_customer_id and is_active;
  if not found then
    raise exception 'Pelanggan tidak ditemukan' using errcode = 'P0002';
  end if;
  perform private.require_permission(v_c.outlet_id, 'customers.manage');
  if not v_c.wa_consent then
    raise exception 'Pelanggan ini belum setuju dikabari lewat WA' using errcode = '42501';
  end if;
  if p_kind not in ('reminder', 'promo') then
    raise exception 'Jenis kontak tidak dikenal' using errcode = '22023';
  end if;
  insert into public.customer_contacts (outlet_id, customer_id, kind, message, created_by)
  values (v_c.outlet_id, v_c.id, p_kind, left(p_message, 2000), auth.uid());
end $$;

-- ---------------------------------------------------------------------
-- Penjualan: pelanggan + stempel + hadiah
-- ---------------------------------------------------------------------
create or replace function private.sale_result(p_transaction_id uuid, p_replayed boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'number', t.number, 'outlet_id', t.outlet_id, 'business_date', t.business_date,
    'status', t.status, 'subtotal', t.subtotal, 'item_discount_total', t.item_discount_total,
    'discount_amount', t.discount_amount, 'total', t.total, 'item_count', t.item_count,
    'payment_method', t.payment_method, 'amount_paid', t.amount_paid, 'change_amount', t.change_amount,
    'created_at', t.created_at, 'replayed', p_replayed,
    'customer_id', t.customer_id, 'customer_name', t.customer_name,
    'loyalty_stamp', t.loyalty_stamp, 'loyalty_reward', t.loyalty_reward,
    'stamps', (select l.stamps from private.loyalty_state(t.customer_id) l where t.customer_id is not null))
  from public.transactions t where t.id = p_transaction_id
$$;

drop function public.create_sale(uuid, jsonb, public.payment_method, numeric, uuid, numeric, text, text, text);

/*
 * create_sale — menyimpan penjualan secara atomik (lihat 0300), ditambah:
 *   p_customer_id   : pelanggan (opsional) → stempel otomatis
 *   p_redeem_reward : pakai hadiah 5 stempel (parfum gratis, botol tetap bayar)
 */
create function public.create_sale(
  p_outlet_id        uuid,
  p_items            jsonb,
  p_payment_method   public.payment_method,
  p_amount_received  numeric,
  p_idempotency_key  uuid,
  p_discount_amount  numeric default 0,
  p_payment_reference text default null,
  p_customer_name    text default null,
  p_note             text default null,
  p_customer_id      uuid default null,
  p_redeem_reward    boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  v_existing public.transactions;
  v_outlet public.outlets;
  v_customer public.customers;
  v_redeem boolean := coalesce(p_redeem_reward, false);
  v_trx_id uuid := gen_random_uuid();
  v_bdate date := private.business_date();
  v_number text;
  v_session uuid;
  v_allow_negative boolean;
  v_item record;
  v_product public.products;
  v_line_sub numeric(14,2);
  v_line_disc numeric(14,2);
  v_line_cost numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_item_disc numeric(14,2) := 0;
  v_cost numeric(14,2) := 0;
  v_perfume numeric(14,2) := 0;
  v_manual_disc numeric(14,2) := coalesce(p_discount_amount, 0);
  v_stamps integer;
  v_reward_cap numeric(14,2);
  v_reward numeric(14,2) := 0;
  v_stamp boolean := false;
  v_total numeric(14,2);
  v_received numeric(14,2);
  v_change numeric(14,2) := 0;
  v_count integer := 0;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency_key wajib diisi' using errcode = '22023';
  end if;

  -- Serialisasi permintaan dengan kunci yang sama → tidak ada transaksi ganda
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into v_existing from public.transactions where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.cashier_id <> v_uid then
      raise exception 'idempotency_key sudah dipakai' using errcode = '23505';
    end if;
    return private.sale_result(v_existing.id, true);
  end if;

  perform private.require_permission(p_outlet_id, 'pos.sell');
  select * into v_outlet from public.outlets where id = p_outlet_id and is_active;
  if not found then
    raise exception 'Outlet tidak aktif' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'Maksimal 200 item per transaksi' using errcode = '22023';
  end if;
  perform private.validate_money(v_manual_disc, 'Diskon transaksi');

  if p_customer_id is not null then
    -- kunci baris pelanggan: dua transaksi bersamaan tidak memakai hadiah yang sama
    select * into v_customer from public.customers
      where id = p_customer_id and outlet_id = p_outlet_id and is_active for update;
    if not found then
      raise exception 'Pelanggan tidak ditemukan di outlet ini' using errcode = 'P0002';
    end if;
  elsif v_redeem then
    raise exception 'Pilih pelanggan dulu untuk memakai hadiah stempel' using errcode = '22023';
  end if;

  v_allow_negative := private.setting_bool(p_outlet_id, 'allow_negative_stock', false);
  select id into v_session from public.cash_sessions
    where outlet_id = p_outlet_id and opened_by = v_uid and status = 'open';

  v_number := format('MP-%s-%s-%s', v_outlet.code, to_char(v_bdate, 'YYYYMMDD'),
                     lpad(private.next_counter(p_outlet_id, 'trx:' || to_char(v_bdate, 'YYYYMMDD'))::text, 4, '0'));

  insert into public.transactions (id, outlet_id, number, business_date, cashier_id, cash_session_id,
                                   customer_id, customer_name, note, payment_method, idempotency_key)
  values (v_trx_id, p_outlet_id, v_number, v_bdate, v_uid, v_session, v_customer.id,
          coalesce(nullif(btrim(p_customer_name), ''), v_customer.name), nullif(btrim(p_note), ''),
          p_payment_method, p_idempotency_key);

  -- urutkan per product_id agar urutan lock konsisten (hindari deadlock)
  for v_item in
    select x.ord, x.product_id, x.quantity, coalesce(x.discount_amount, 0) as discount_amount
    from jsonb_to_recordset(
      (select jsonb_agg(e || jsonb_build_object('ord', o)) from jsonb_array_elements(p_items) with ordinality as a(e, o))
    ) as x(ord int, product_id uuid, quantity numeric, discount_amount numeric)
    order by x.product_id, x.ord
  loop
    if v_item.product_id is null then
      raise exception 'product_id wajib diisi' using errcode = '22023';
    end if;
    select * into v_product from public.products
      where id = v_item.product_id and outlet_id = p_outlet_id for update;
    if not found then
      raise exception 'Produk tidak ditemukan di outlet ini' using errcode = 'P0002';
    end if;
    if not v_product.is_active then
      raise exception 'Produk % tidak aktif', v_product.name using errcode = '22023';
    end if;
    perform private.validate_quantity(v_item.quantity, v_product.unit);
    perform private.validate_money(v_item.discount_amount, 'Diskon item');

    v_line_sub  := round(v_product.sell_price * v_item.quantity, 0);
    v_line_disc := v_item.discount_amount;
    if v_line_disc > v_line_sub then
      raise exception 'Diskon item % melebihi subtotal', v_product.name using errcode = '22023';
    end if;
    v_line_cost := round(v_product.cost_price * v_item.quantity, 2);

    insert into public.transaction_items (transaction_id, outlet_id, product_id, product_name, sku, unit,
      quantity, unit_price, unit_cost, subtotal, discount_amount, total, cost_total, gross_profit)
    values (v_trx_id, p_outlet_id, v_product.id, v_product.name, v_product.sku, v_product.unit,
      v_item.quantity, v_product.sell_price, v_product.cost_price, v_line_sub, v_line_disc,
      v_line_sub - v_line_disc, v_line_cost, (v_line_sub - v_line_disc) - v_line_cost);

    perform private.apply_stock_change(v_product.id, -v_item.quantity, 'sale',
                                       'Penjualan ' || v_number, v_trx_id, null, v_allow_negative);

    v_subtotal  := v_subtotal + (v_line_sub - v_line_disc);
    v_item_disc := v_item_disc + v_line_disc;
    v_cost      := v_cost + v_line_cost;
    v_count     := v_count + 1;
    if v_product.unit = 'ML' then
      v_perfume := v_perfume + (v_line_sub - v_line_disc);
    end if;
  end loop;

  if v_manual_disc > v_subtotal then
    raise exception 'Diskon transaksi melebihi subtotal' using errcode = '22023';
  end if;

  if v_redeem then
    select s.stamps, s.reward into v_stamps, v_reward_cap from private.loyalty_state(v_customer.id) s;
    if v_stamps < 5 then
      raise exception 'Stempel belum cukup (%/5)', v_stamps using errcode = '22023';
    end if;
    v_reward := least(v_reward_cap, v_perfume, v_subtotal - v_manual_disc);
    if v_reward <= 0 then
      raise exception 'Hadiah stempel hanya untuk parfum (ml). Tambahkan parfum ke keranjang.' using errcode = '22023';
    end if;
  elsif v_customer.id is not null and v_perfume > 0 then
    v_stamp := true;
  end if;

  v_total := v_subtotal - v_manual_disc - v_reward;

  if p_payment_method = 'cash' then
    perform private.validate_money(p_amount_received, 'Uang diterima');
    v_received := p_amount_received;
    if v_received < v_total then
      raise exception 'Uang diterima kurang dari total belanja' using errcode = '22023', hint = 'INSUFFICIENT_PAYMENT';
    end if;
    v_change := v_received - v_total;
  else
    -- non-tunai: dibayar tepat sebesar total
    if p_amount_received is not null and p_amount_received <> v_total then
      raise exception 'Nominal pembayaran non-tunai harus sama dengan total' using errcode = '22023';
    end if;
    v_received := v_total;
  end if;

  perform set_config('app.trx_write', 'on', true);
  update public.transactions set
    subtotal = v_subtotal, item_discount_total = v_item_disc,
    discount_amount = v_manual_disc + v_reward, total = v_total,
    cost_total = v_cost, gross_profit = v_total - v_cost, item_count = v_count,
    amount_paid = v_received, change_amount = v_change,
    loyalty_perfume_value = v_perfume, loyalty_stamp = v_stamp, loyalty_reward = v_reward
  where id = v_trx_id;
  perform set_config('app.trx_write', 'off', true);

  insert into public.payments (transaction_id, outlet_id, method, amount, amount_received, change_amount, reference)
  values (v_trx_id, p_outlet_id, p_payment_method, v_total, v_received, v_change, nullif(btrim(p_payment_reference), ''));

  perform private.log_audit(p_outlet_id, 'create', 'transactions', v_trx_id,
    jsonb_strip_nulls(jsonb_build_object('number', v_number, 'total', v_total, 'payment_method', p_payment_method,
      'customer_id', v_customer.id, 'loyalty_stamp', case when v_stamp then true end,
      'loyalty_reward', case when v_reward > 0 then v_reward end)));

  return private.sale_result(v_trx_id, false);
end $$;

-- ---------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon, authenticated;

grant execute on function
  public.create_sale(uuid, jsonb, public.payment_method, numeric, uuid, numeric, text, text, text, uuid, boolean),
  public.find_customer(uuid, text),
  public.save_customer(uuid, text, text, boolean, text, uuid),
  public.set_customer_active(uuid, boolean),
  public.list_customers(uuid, text),
  public.get_customer_detail(uuid),
  public.get_repeat_reminders(uuid, integer),
  public.list_promo_targets(uuid, uuid, integer, integer, integer),
  public.log_customer_contact(uuid, text, text)
to authenticated;

-- PostgREST memuat ulang daftar fungsi (signature create_sale berubah)
notify pgrst, 'reload schema';
