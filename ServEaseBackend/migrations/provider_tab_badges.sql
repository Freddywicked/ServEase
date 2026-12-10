alter table notifications add column if not exists tab_seen_at timestamptz;

update notifications set tab_seen_at = now() where tab_seen_at is null;