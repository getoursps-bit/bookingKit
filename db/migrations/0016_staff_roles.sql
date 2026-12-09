-- R9.1–R9.4: each staff member has one role, and the owner invites more
-- people by email. What each role may do is a fixed list in the code
-- (src/core/platform/staff/permissions.ts), so it is tested, not stored.
-- Until now everyone who could sign in could do everything, so every
-- existing account becomes an owner and nobody loses access.
alter table staff
  add column role text not null default 'owner'
    check (role in ('owner', 'manager', 'reception', 'viewer')),
  add column invited_by bigint;

-- An invitation waiting to be accepted. The link carries a random token;
-- only its keyed hash is kept. The authenticator key is made when the link
-- is first opened, so reloading the page shows the same key. An accepted
-- invitation becomes a staff row and is deleted; the audit log keeps it.
create table staff_invites (
  id bigint generated always as identity primary key,
  email text not null,
  role text not null check (role in ('owner', 'manager', 'reception', 'viewer')),
  token_hash text not null unique,
  totp_secret text,
  invited_by bigint references staff (id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index staff_invites_email on staff_invites (lower(email));
alter table staff_invites enable row level security;
