-- soundcheck database schema
-- shows: concert metadata, entered manually or pulled from setlist.fm

create table if not exists shows (
  id            uuid primary key default gen_random_uuid(),
  artist_name   text not null,
  artist_mbid   text,                 -- MusicBrainz ID (used for setlist.fm + primer lookups)
  show_date     date,                 -- date of the show (null if TBD)
  venue         text,
  city          text,
  setlistfm_id  text unique,          -- setlist.fm setlist ID, if imported from setlist.fm
  created_at    timestamptz not null default now()
);


-- user_shows: links a show to the user's status for it
-- status: 'interested' | 'going' | 'went'

create table if not exists user_shows (
  id          uuid primary key default gen_random_uuid(),
  show_id     uuid not null references shows(id) on delete cascade,
  status      text not null check (status in ('interested', 'going', 'went')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (show_id)
);


-- primers: cached artist primer so we don't re-query all four
-- external APIs (MusicBrainz, TheAudioDB, Deezer, setlist.fm)
-- on every page view

create table if not exists primers (
  id            uuid primary key default gen_random_uuid(),
  artist_mbid   text not null unique, -- MusicBrainz ID is the cache key
  artist_name   text not null,
  bio           text,                 -- from TheAudioDB
  genres        jsonb,                -- array of genre strings, from MusicBrainz
  albums        jsonb,                -- array of { title, year }, from MusicBrainz
  top_tracks    jsonb,                -- array of { title, preview, link }, from Deezer
  similar_artists jsonb,              -- array of { name, picture }, from Deezer
  setlist_stats jsonb,                -- array of { song, count } from setlist.fm
  past_shows    jsonb,                -- array of { date, venue, city, setlistfmId }, from setlist.fm
  fetched_at    timestamptz not null default now()
);


-- notes: post-show memories

create table if not exists notes (
  id              uuid primary key default gen_random_uuid(),
  show_id         uuid not null references shows(id) on delete cascade,
  rating          int check (rating between 1 and 5),
  favorite_moment text,
  memorable_songs jsonb,              -- array of song title strings (checklist picks)
  photo_urls      jsonb,              -- array of Supabase Storage image URLs
  created_at      timestamptz not null default now()
);


-- keep user_shows.updated_at current on status changes

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists user_shows_updated_at on user_shows;
create trigger user_shows_updated_at
  before update on user_shows
  for each row execute function set_updated_at();


-- storage bucket for post-show photos

insert into storage.buckets (id, name, public)
values ('show-photos', 'show-photos', true)
on conflict (id) do nothing;

-- allow public read access to photos
drop policy if exists "Public read show photos" on storage.objects;
create policy "Public read show photos"
  on storage.objects for select
  using (bucket_id = 'show-photos');

-- allow uploads via the anon key
drop policy if exists "Anon upload show photos" on storage.objects;
create policy "Anon upload show photos"
  on storage.objects for insert
  with check (bucket_id = 'show-photos');
