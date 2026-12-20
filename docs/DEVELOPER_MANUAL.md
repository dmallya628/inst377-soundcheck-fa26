# soundcheck - Developer Manual

## Installation

1. Clone the repository and install dependencies:
   ```sh
   git clone [https://github.com/dmallya628/inst377-soundcheck-fa26.git](https://github.com/dmallya628/inst377-soundcheck-fa26.git)
   cd inst377-soundcheck-fa26
   npm install
   ```

2. Create a `.env` file in the project root with these variables:
   ```env
   SUPABASE_URL=https://<your-project>.supabase.co
   SUPABASE_KEY=<your-supabase-key>
   SETLISTFM_API_KEY=<your-setlist.fm-api-key>
   THEAUDIODB_API_KEY=123
   ```
   - **Supabase credentials:** In the Supabase dashboard under Project Settings -> API Keys.
   - **setlist.fm key:** Request a free API key at https://api.setlist.fm/docs/
   - **TheAudioDB:** `123` is the free public test key.

3. Set up the database: In the Supabase dashboard, open the **SQL Editor** and run `supabase/schema.sql`. This creates the tables and the `show-photos` storage bucket.

## Running the Server

```sh
npm start
```

This starts the Express server with nodemon on `http://localhost:3000` (it restarts automatically when files change). The front end is served statically from `/public`.

## Running Tests

There isn't an automated test suite yet. I tested the endpoints manually with `curl` in a local server and a live Supabase project, for example:

```sh
curl "http://localhost:3000/api/artists/search?name=BTS"
curl "http://localhost:3000/api/shows"
curl -X POST http://localhost:3000/api/shows \
  -H "Content-Type: application/json" \
  -d '{"artist_name":"Radiohead","status":"going","show_date":"2026-08-14"}'
```

## API Documentation

The browser only ever calls these backend routes in `index.js`, and the Express server handles calling the external APIs (MusicBrainz, TheAudioDB, Deezer, and setlist.fm).

### External data endpoints

- **`GET /api/artists/search?name=<name>`** - Searches MusicBrainz for artists matching `name`. Returns up to 5 artists with their MBIDs, a `400` if `name` is missing, or a `502` if MusicBrainz can't be reached.
- **`GET /api/primer/:mbid?name=<artist name>`** - Builds the artist primer fresh from all four APIs: MusicBrainz (genres and studio albums), TheAudioDB (bio), Deezer (top tracks and similar artists), and setlist.fm (song frequency tallied from recent setlists, plus past show dates). Returns the assembled primer object, or a `502` if it can't be built.

### Database read endpoints

- **`GET /api/shows?status=<interested|going|went>`** - Returns all saved shows along with their status, newest first. The `status` query parameter is optional.
- **`GET /api/notes`** - Returns all post-show notes joined with their show, sorted latest show first.

### Database write endpoints

- **`POST /api/shows`** - Saves a show and sets its status. Expected body: `{ artist_name, artist_mbid, show_date, venue, city, setlistfm_id, status }`. If a `setlistfm_id` already exists in the database, it reuses that show row. Returns `400` for a missing artist or status, an invalid status, or a `show_date` that isn't in `YYYY-MM-DD` format.
- **`PATCH /api/shows/:userShowId/status`** - Updates a saved show's status (`interested`, `going`, or `went`).
- **`POST /api/notes`** - Saves a post-show note. Expected body: `{ show_id, rating, favorite_moment, memorable_songs }` where `rating` is 1-5 and `memorable_songs` is an array of strings.
- **`PATCH /api/notes/:noteId`** - Updates a note's rating, favorite moment, or memorable songs.
- **`DELETE /api/notes/:noteId`** - Deletes a note and removes any photos it stored in the `show-photos` bucket.
- **`POST /api/notes/:noteId/photos`** - Uploads a photo for a note (`multipart/form-data` with a single `photo` file field). The file goes into Supabase Storage, and its public URL gets appended to the note.

## Known Bugs / Limitations

- **MusicBrainz rate limiting and outages:** MusicBrainz often returns global `503` errors, meaning searches and primer builds can still fail during an outage.
- **Primers aren't cached:** Every time you load an artist primer, it goes through all four external APIs, so it takes a few seconds and depends on all four being up.
- **No authentication:** The app is single-user, so anyone with the link can add or edit shows and notes.
- **No show delete:** You can't delete shows from the UI right now (only directly in Supabase). Notes can be edited and deleted from the Archive page.
- **Manual shows without an MBID:** When a show doesn't have a MusicBrainz ID, the primer page instead uses a name search and picks the first result, which can grab the wrong artist if the name is too ambiguous.
- **No upcoming-show source:** None of the four APIs reliably lists upcoming concerts, so upcoming shows have to be added manually. Past dates from setlist.fm (when listed) can be saved straight from the primer page.

## Future Development Roadmap
- **User accounts** with Supabase Auth and Row Level Security so each user gets their own private archive.
- **Primer caching with expiry** so repeat views load faster instead of going through all four APIs.
- **Delete and edit for shows**
- **Concert discovery:** using a ticketing API (like Ticketmaster or Bandsintown) for upcoming show listings if a student-friendly option is available.
- **Festival support:** primers featuring several artists attached to a single saved show.
- **Listening links:** link the top songs section straight to Spotify or Apple Music.
- **Automated tests** for the API routes (for example, using Jest and supertest).