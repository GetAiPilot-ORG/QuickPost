-- OpenPost-style Workspaces, Team Roles, Invitations, Audit History & Client Review Workflow
-- Safe, idempotent migration with automatic Personal Workspace backfill for existing users.

create extension if not exists pgcrypto;

-- 1. Workspaces
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100),
  owner_user_id uuid not null references public.users(id) on delete cascade,
  color text not null default '#ff5600',
  timezone text not null default 'UTC',
  require_client_review boolean not null default false,
  approver_review_only boolean not null default false,
  is_personal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_workspaces_owner on public.workspaces(owner_user_id);

-- 2. Workspace Members
create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('admin', 'editor', 'approver', 'viewer')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user on public.workspace_members(user_id, status);
create index if not exists idx_workspace_members_ws on public.workspace_members(workspace_id, role, status);

-- 3. Workspace Invitations
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null default 'editor' check (role in ('admin', 'editor', 'approver', 'viewer')),
  invited_by_user_id uuid not null references public.users(id) on delete cascade,
  accepted_by_user_id uuid references public.users(id) on delete set null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_invitations_ws on public.workspace_invitations(workspace_id, created_at desc);
create index if not exists idx_workspace_invitations_email on public.workspace_invitations(workspace_id, lower(email));

-- 4. Workspace Access Audit Events
create table if not exists public.workspace_audit_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_user_id uuid references public.users(id) on delete set null,
  event_type text not null,
  target_email text,
  target_role text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_audit_ws on public.workspace_audit_events(workspace_id, created_at desc);

-- 5. Broadcast Client Reviews
create table if not exists public.broadcast_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  broadcast_id uuid not null references public.broadcasts(id) on delete cascade,
  requested_by_user_id uuid not null references public.users(id) on delete cascade,
  reviewer_user_id uuid references public.users(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'changes_requested', 'cancelled')),
  request_note text,
  feedback text,
  version int not null default 1,
  decided_by_user_id uuid references public.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_broadcast_reviews_ws_status on public.broadcast_reviews(workspace_id, status, created_at desc);
create index if not exists idx_broadcast_reviews_broadcast on public.broadcast_reviews(broadcast_id, version desc);

-- 6. Add workspace_id and approval columns to existing tenant tables
alter table public.social_tokens
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table public.instagram_accounts
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table public.broadcasts
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade,
  add column if not exists created_by_user_id uuid references public.users(id) on delete set null,
  add column if not exists approval_status text not null default 'none',
  add column if not exists review_version int not null default 1;

do $$
begin
  alter table public.broadcasts drop constraint if exists broadcasts_approval_status_check;
  alter table public.broadcasts
    add constraint broadcasts_approval_status_check
    check (approval_status in ('none', 'pending', 'approved', 'changes_requested'));
exception
  when others then null;
end $$;

do $$
begin
  alter table public.broadcasts drop constraint if exists broadcasts_status_check;
  alter table public.broadcasts
    add constraint broadcasts_status_check
    check (status in ('draft', 'queued', 'scheduled', 'processing', 'sent', 'partially_sent', 'failed', 'cancelled'));
exception
  when others then null;
end $$;

alter table if exists public.automations
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table if exists public.contacts
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table if exists public.inbox_conversations
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table if exists public.inbox_messages
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

alter table if exists public.inbox_sync_state
  add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

create index if not exists idx_social_tokens_workspace on public.social_tokens(workspace_id, provider);
create index if not exists idx_instagram_accounts_workspace on public.instagram_accounts(workspace_id, is_connected);
create index if not exists idx_broadcasts_workspace_status on public.broadcasts(workspace_id, status, scheduled_for);
create index if not exists idx_inbox_conversations_ws_feed on public.inbox_conversations(workspace_id, last_message_at desc, id desc);

-- 7. Backfill Personal Workspace for all existing users and attach workspace_id
do $$
declare
  u record;
  ws_id uuid;
begin
  for u in select id, name, email from public.users loop
    select w.id into ws_id
    from public.workspaces w
    where w.owner_user_id = u.id and w.is_personal = true
    order by w.created_at asc
    limit 1;

    if ws_id is null then
      insert into public.workspaces (name, owner_user_id, is_personal)
      values (
        coalesce(nullif(trim(u.name), ''), split_part(coalesce(u.email, 'Personal'), '@', 1), 'Personal') || ' Workspace',
        u.id,
        true
      )
      returning id into ws_id;
    end if;

    insert into public.workspace_members (workspace_id, user_id, role, status)
    values (ws_id, u.id, 'admin', 'active')
    on conflict (workspace_id, user_id) do nothing;

    update public.social_tokens set workspace_id = ws_id where user_id = u.id and workspace_id is null;
    update public.instagram_accounts set workspace_id = ws_id where user_id = u.id and workspace_id is null;
    update public.broadcasts set workspace_id = ws_id, created_by_user_id = coalesce(created_by_user_id, user_id) where user_id = u.id and workspace_id is null;

    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='automations' and column_name='user_id') then
      execute 'update public.automations set workspace_id = $1 where user_id = $2 and workspace_id is null' using ws_id, u.id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='contacts' and column_name='user_id') then
      execute 'update public.contacts set workspace_id = $1 where user_id = $2 and workspace_id is null' using ws_id, u.id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='inbox_conversations' and column_name='user_id') then
      execute 'update public.inbox_conversations set workspace_id = $1 where user_id = $2 and workspace_id is null' using ws_id, u.id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='inbox_messages' and column_name='user_id') then
      execute 'update public.inbox_messages set workspace_id = $1 where user_id = $2 and workspace_id is null' using ws_id, u.id;
    end if;
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='inbox_sync_state' and column_name='user_id') then
      execute 'update public.inbox_sync_state set workspace_id = $1 where user_id = $2 and workspace_id is null' using ws_id, u.id;
    end if;
  end loop;

  -- Backfill legacy automations & contacts whose user_id came from auth.users via instagram_accounts
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='automations' and column_name='instagram_account_id') then
    execute 'update public.automations a set workspace_id = ig.workspace_id from public.instagram_accounts ig where a.instagram_account_id = ig.id and a.workspace_id is null and ig.workspace_id is not null';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='contacts' and column_name='instagram_account_id') then
    execute 'update public.contacts c set workspace_id = ig.workspace_id from public.instagram_accounts ig where c.instagram_account_id = ig.id and c.workspace_id is null and ig.workspace_id is not null';
  end if;
end $$;

-- 8. Workspace lookup indexes (preserve existing user_id unique constraints used by OAuth upserts)
create index if not exists idx_social_tokens_ws_provider_account
  on public.social_tokens (workspace_id, provider, account_id);

-- 9. Update scheduler claim RPC so posts awaiting/rejected in review are never published prematurely
create or replace function public.claim_scheduled_broadcast(p_id uuid)
returns boolean
language plpgsql
as $$
declare
  v_updated int := 0;
  v_workspace_id uuid;
  v_require_review boolean := false;
begin
  select workspace_id into v_workspace_id
  from public.broadcasts
  where id = p_id;

  if not found then
    return false;
  end if;

  if v_workspace_id is not null then
    select coalesce(require_client_review, false) into v_require_review
    from public.workspaces
    where id = v_workspace_id;
  end if;

  update public.broadcasts
  set
    status = 'processing',
    processing_started_at = now(),
    attempt_count = coalesce(attempt_count, 0) + 1,
    updated_at = now()
  where
    id = p_id
    and status = 'scheduled'
    and scheduled_for <= now()
    and (
      (coalesce(v_require_review, false) = true and approval_status = 'approved')
      or (coalesce(v_require_review, false) = false and coalesce(approval_status, 'none') not in ('pending', 'changes_requested'))
    );

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- 9b. Auto-attach Personal Workspace on INSERT when workspace_id is omitted (protects Edge Functions & legacy writers)
create or replace function public.attach_personal_workspace_on_insert()
returns trigger
language plpgsql
security definer
as $$
declare
  v_ws_id uuid;
  v_user_name text;
  v_user_email text;
begin
  if new.workspace_id is null and new.user_id is not null then
    select w.id into v_ws_id
    from public.workspaces w
    where w.owner_user_id = new.user_id and w.is_personal = true
    order by w.created_at asc
    limit 1;

    if v_ws_id is null then
      select name, email into v_user_name, v_user_email
      from public.users
      where id = new.user_id
      limit 1;

      if found then
        insert into public.workspaces (name, owner_user_id, is_personal)
        values (
          coalesce(nullif(trim(v_user_name), ''), split_part(coalesce(v_user_email, 'Personal'), '@', 1), 'Personal') || ' Workspace',
          new.user_id,
          true
        )
        returning id into v_ws_id;

        insert into public.workspace_members (workspace_id, user_id, role, status)
        values (v_ws_id, new.user_id, 'admin', 'active')
        on conflict (workspace_id, user_id) do nothing;
      end if;
    end if;

    if v_ws_id is not null then
      new.workspace_id := v_ws_id;
    end if;
  end if;

  return new;
end;
$$;

-- Dedicated trigger for automations/contacts so instagram_account_id is never referenced on other tables
create or replace function public.attach_ig_linked_workspace_on_insert()
returns trigger
language plpgsql
security definer
as $$
declare
  v_ws_id uuid;
begin
  if new.workspace_id is null and new.instagram_account_id is not null then
    select workspace_id into v_ws_id
    from public.instagram_accounts
    where id = new.instagram_account_id
    limit 1;

    if v_ws_id is not null then
      new.workspace_id := v_ws_id;
    end if;
  end if;

  return new;
end;
$$;

-- Dedicated trigger for broadcasts so created_by_user_id is never referenced on other tables
create or replace function public.attach_broadcast_defaults_on_insert()
returns trigger
language plpgsql
security definer
as $$
begin
  if new.created_by_user_id is null and new.user_id is not null then
    new.created_by_user_id := new.user_id;
  end if;
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'social_tokens',
    'instagram_accounts',
    'broadcasts',
    'automations',
    'contacts',
    'inbox_conversations',
    'inbox_messages',
    'inbox_sync_state'
  ] loop
    if to_regclass('public.' || tbl) is not null then
      execute format('drop trigger if exists trg_%I_attach_personal_workspace on public.%I', tbl, tbl);
      execute format(
        'create trigger trg_%I_attach_personal_workspace before insert on public.%I for each row execute function public.attach_personal_workspace_on_insert()',
        tbl,
        tbl
      );
    end if;
  end loop;

  if to_regclass('public.automations') is not null then
    drop trigger if exists trg_automations_attach_ig_workspace on public.automations;
    create trigger trg_automations_attach_ig_workspace
      before insert on public.automations
      for each row execute function public.attach_ig_linked_workspace_on_insert();
  end if;

  if to_regclass('public.contacts') is not null then
    drop trigger if exists trg_contacts_attach_ig_workspace on public.contacts;
    create trigger trg_contacts_attach_ig_workspace
      before insert on public.contacts
      for each row execute function public.attach_ig_linked_workspace_on_insert();
  end if;

  if to_regclass('public.broadcasts') is not null then
    drop trigger if exists trg_broadcasts_attach_creator on public.broadcasts;
    create trigger trg_broadcasts_attach_creator
      before insert on public.broadcasts
      for each row execute function public.attach_broadcast_defaults_on_insert();
  end if;
end $$;

-- 10. Updated_at triggers & RLS
create or replace function public.touch_workspace_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_workspaces_updated_at on public.workspaces;
create trigger trg_workspaces_updated_at before update on public.workspaces
for each row execute function public.touch_workspace_updated_at();

drop trigger if exists trg_workspace_members_updated_at on public.workspace_members;
create trigger trg_workspace_members_updated_at before update on public.workspace_members
for each row execute function public.touch_workspace_updated_at();

drop trigger if exists trg_broadcast_reviews_updated_at on public.broadcast_reviews;
create trigger trg_broadcast_reviews_updated_at before update on public.broadcast_reviews
for each row execute function public.touch_workspace_updated_at();

create or replace function public.is_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = p_user_id
      and wm.status = 'active'
  );
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.workspace_audit_events enable row level security;
alter table public.broadcast_reviews enable row level security;

drop policy if exists "members read workspaces" on public.workspaces;
create policy "members read workspaces" on public.workspaces
  for select to authenticated
  using (owner_user_id = auth.uid() or public.is_workspace_member(id, auth.uid()));

drop policy if exists "members read workspace_members" on public.workspace_members;
create policy "members read workspace_members" on public.workspace_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_workspace_member(workspace_id, auth.uid()));

drop policy if exists "members read broadcast_reviews" on public.broadcast_reviews;
create policy "members read broadcast_reviews" on public.broadcast_reviews
  for select to authenticated
  using (public.is_workspace_member(workspace_id, auth.uid()));
