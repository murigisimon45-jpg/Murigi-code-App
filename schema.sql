-- Run this in Supabase > SQL Editor > New query > Run
-- It creates the 3 tables the backend uses. Run it once.

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null default 'Untitled project',
  prompt text not null default '',
  code text not null default '',
  duration int not null default 0,
  speed text not null default 'Normal',
  created_at timestamptz not null default now()
);

create table if not exists workspaces (
  user_id uuid primary key references users(id) on delete cascade,
  prompt text not null default '',
  code text not null default '',
  duration int not null default 0,
  speed text not null default 'Normal',
  view text not null default 'code',
  built_prompt text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_idx on projects(user_id, created_at desc);

