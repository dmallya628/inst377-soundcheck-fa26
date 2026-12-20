const express = require('express');
const bodyParser = require('body-parser');
const supabaseClient = require('@supabase/supabase-js');
const multer = require('multer');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static(__dirname + '/public'));

// clients
const supabase = supabaseClient.createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

const upload = multer({ storage: multer.memoryStorage() });

const SETLISTFM_KEY = process.env.SETLISTFM_API_KEY;
const AUDIODB_KEY = process.env.THEAUDIODB_API_KEY || '123';

// helpers

// musicBrainz requires a descriptive User-Agent header on every request.
// they rate-limit aggressively (503s), so retry with backoff.
async function mbFetch(path, attempt = 1) {
  const res = await fetch(`https://musicbrainz.org/ws/2/${path}`, {
    headers: { 'User-Agent': 'soundcheck/1.0 (inst377 final project)' },
  });
  if (res.status === 503 && attempt <= 3) {
    await new Promise((r) => setTimeout(r, attempt * 1500));
    return mbFetch(path, attempt + 1);
  }
  if (!res.ok) throw new Error(`MusicBrainz error ${res.status} for ${path}`);
  return res.json();
}

async function jsonFetch(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`Fetch error ${res.status} for ${url}`);
  return res.json();
}

// pages
app.get('/', (req, res) => {
  res.sendFile('public/index.html', { root: __dirname });
});

// get /api/artists/search?name=<artist>
// proxies MusicBrainz artist search. Returns matching artists + MBIDs.
app.get('/api/artists/search', async (req, res) => {
  const name = (req.query.name || '').trim();
  if (!name) {
    return res.status(400).json({ message: 'Query parameter "name" is required' });
  }

  try {
    const data = await mbFetch(
      `artist/?query=artist:${encodeURIComponent(name)}&fmt=json&limit=5`
    );
    const artists = (data.artists || []).map((a) => ({
      mbid: a.id,
      name: a.name,
      disambiguation: a.disambiguation || null,
      country: a.country || (a.area && a.area.name) || null,
      type: a.type || null,
    }));
    res.json(artists);
  } catch (err) {
    console.error(err);
    res.status(502).json({ message: 'Failed to search MusicBrainz' });
  }
});

// get /api/primer/:mbid?name=<artist name>
// returns the artist primer, built fresh on every request by
// calling MusicBrainz, TheAudioDB, Deezer and setlist.fm.
app.get('/api/primer/:mbid', async (req, res) => {
  const mbid = req.params.mbid;

  try {
    // 1. MusicBrainz: artist info (genres/tags) + studio albums
    const [artistInfo, releaseGroups] = await Promise.all([
      mbFetch(`artist/${mbid}?inc=genres+tags&fmt=json`),
      mbFetch(`release-group?artist=${mbid}&type=album&fmt=json&limit=100`),
    ]);

    const artistName = req.query.name || artistInfo.name;

    const genres = (artistInfo.genres || [])
      .sort((a, b) => (b.count || 0) - (a.count || 0))
      .slice(0, 8)
      .map((g) => g.name);

    const albums = (releaseGroups['release-groups'] || [])
      .filter((rg) => !rg['secondary-types'] || rg['secondary-types'].length === 0)
      .map((rg) => ({ title: rg.title, year: (rg['first-release-date'] || '').slice(0, 4) }))
      .filter((a) => a.year)
      .sort((a, b) => a.year.localeCompare(b.year));

    // 2. TheAudioDB: bio  |  Deezer: top tracks + similar artists
    // 3. setlist.fm: recent setlists -> song frequency tally + past shows
    const [bio, deezerData, setlistData] = await Promise.all([
      fetchAudioDbBio(artistName),
      fetchDeezerData(artistName),
      fetchSetlistData(mbid),
    ]);

    const primer = {
      artist_mbid: mbid,
      artist_name: artistName,
      bio,
      genres,
      albums,
      top_tracks: deezerData.topTracks,
      similar_artists: deezerData.similarArtists,
      setlist_stats: setlistData.setlistStats,
      past_shows: setlistData.pastShows,
    };

    res.json(primer);
  } catch (err) {
    console.error(err);
    res.status(502).json({ message: `Failed to build primer: ${err.message}` });
  }
});

async function fetchAudioDbBio(artistName) {
  try {
    const data = await jsonFetch(
      `https://www.theaudiodb.com/api/v1/json/${AUDIODB_KEY}/search.php?s=${encodeURIComponent(artistName)}`
    );
    const artist = data.artists && data.artists[0];
    // theaudiodb stores english bios in strBiographyEN on some records
    // and strBiography on others, so check both
    let bio = artist ? artist.strBiographyEN || artist.strBiography || null : null;

    // some bios are disambiguation lists ("there are at least three known
    // artists with this name: 1) ... 2) ..."). keep only the first artist.
    if (bio && /known artists? (with|under) this name/i.test(bio) && bio.includes('1)')) {
      const first = bio.slice(bio.indexOf('1)') + 2);
      const next = first.search(/\s?\d\)/);
      bio = (next > 0 ? first.slice(0, next) : first).trim();
    }

    return bio;
  } catch (err) {
    console.error('TheAudioDB error:', err.message);
    return null;
  }
}

async function fetchDeezerData(artistName) {
  try {
    const search = await jsonFetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=1`
    );
    const artist = search.data && search.data[0];
    if (!artist) return { topTracks: [], similarArtists: [] };

    const [top, related] = await Promise.all([
      jsonFetch(`https://api.deezer.com/artist/${artist.id}/top?limit=10`),
      jsonFetch(`https://api.deezer.com/artist/${artist.id}/related?limit=6`),
    ]);

    return {
      topTracks: (top.data || []).map((t) => ({
        title: t.title,
        preview: t.preview,
        link: t.link,
      })),
      similarArtists: (related.data || []).map((a) => ({
        name: a.name,
        picture: a.picture_medium,
      })),
    };
  } catch (err) {
    console.error('Deezer error:', err.message);
    return { topTracks: [], similarArtists: [] };
  }
}

async function fetchSetlistData(mbid) {
  try {
    const data = await jsonFetch(
      `https://api.setlist.fm/rest/1.0/artist/${mbid}/setlists?p=1`,
      { 'x-api-key': SETLISTFM_KEY, Accept: 'application/json' }
    );

    const setlists = (data.setlist || []).slice(0, 20);
    const tally = {};
    const pastShows = [];

    for (const sl of setlists) {
      pastShows.push({
        date: sl.eventDate, // DD-MM-YYYY from setlist.fm
        venue: sl.venue && sl.venue.name,
        city: sl.venue && sl.venue.city && sl.venue.city.name,
        setlistfmId: sl.id,
      });

      const songsInShow = new Set();
      for (const set of sl.sets.set || []) {
        for (const song of set.song || []) {
          songsInShow.add(song.name);
        }
      }
      for (const name of songsInShow) {
        tally[name] = (tally[name] || 0) + 1;
      }
    }

    const setlistStats = Object.entries(tally)
      .map(([song, count]) => ({ song, count, total: setlists.length }))
      .sort((a, b) => b.count - a.count);

    return { setlistStats, pastShows };
  } catch (err) {
    console.error('setlist.fm error:', err.message);
    return { setlistStats: [], pastShows: [] };
  }
}

// get /api/shows?status=going
// returns saved shows joined with their user_shows status.
app.get('/api/shows', async (req, res) => {
  let query = supabase
    .from('user_shows')
    .select('id, status, created_at, shows(*)')
    .order('created_at', { ascending: false });

  if (req.query.status) {
    query = query.eq('status', req.query.status);
  }

  const { data, error } = await query;
  if (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to retrieve shows' });
  }

  res.json(
    data.map((row) => ({
      userShowId: row.id,
      status: row.status,
      savedAt: row.created_at,
      ...row.shows,
    }))
  );
});

// post /api/shows
// body: { artist_name, artist_mbid?, show_date?, venue?, city?,
//         setlistfm_id?, status: 'interested'|'going'|'went' }
// saves the show (or reuses an existing setlist.fm show) and sets
// the user's status for it.
app.post('/api/shows', async (req, res) => {
  const { artist_name, artist_mbid, show_date, venue, city, setlistfm_id, status } = req.body;

  if (!artist_name || !status) {
    return res.status(400).json({ message: 'artist_name and status are required' });
  }
  if (!['interested', 'going', 'went'].includes(status)) {
    return res.status(400).json({ message: 'status must be interested, going, or went' });
  }
  if (show_date && !/^\d{4}-\d{2}-\d{2}$/.test(show_date)) {
    return res.status(400).json({ message: 'show_date must be in YYYY-MM-DD format' });
  }

  try {
    // reuse an existing show row when imported from setlist.fm
    let showId;
    if (setlistfm_id) {
      const { data: existing } = await supabase
        .from('shows')
        .select('id')
        .eq('setlistfm_id', setlistfm_id)
        .maybeSingle();
      showId = existing && existing.id;
    }

    if (!showId) {
      const { data: show, error: showErr } = await supabase
        .from('shows')
        .insert([{ artist_name, artist_mbid, show_date: show_date || null, venue, city, setlistfm_id }])
        .select()
        .single();
      if (showErr) throw showErr;
      showId = show.id;
    }

    // one status per show: upsert on the unique show_id
    const { data: userShow, error: usErr } = await supabase
      .from('user_shows')
      .upsert({ show_id: showId, status }, { onConflict: 'show_id' })
      .select()
      .single();
    if (usErr) throw usErr;

    res.status(201).json({ userShowId: userShow.id, showId, status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to save show' });
  }
});

// patch /api/shows/:userShowId/status
// body: { status } — updates interested/going/went.
app.patch('/api/shows/:userShowId/status', async (req, res) => {
  const { status } = req.body;
  if (!['interested', 'going', 'went'].includes(status)) {
    return res.status(400).json({ message: 'status must be interested, going, or went' });
  }

  const { data, error } = await supabase
    .from('user_shows')
    .update({ status })
    .eq('id', req.params.userShowId)
    .select()
    .single();

  if (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to update status' });
  }
  res.json(data);
});

// get /api/notes
// returns all post-show notes joined with their show info.
app.get('/api/notes', async (req, res) => {
  const { data, error } = await supabase
    .from('notes')
    .select('*, shows(*, user_shows(id))');

  if (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to retrieve notes' });
  }

  // sort latest show first; shows without a date go last
  data.sort((a, b) => {
    if (!a.shows.show_date) return 1;
    if (!b.shows.show_date) return -1;
    return b.shows.show_date.localeCompare(a.shows.show_date);
  });

  res.json(
    data.map((row) => ({
      noteId: row.id,
      userShowId: row.shows.user_shows
        ? (Array.isArray(row.shows.user_shows) ? row.shows.user_shows[0] : row.shows.user_shows).id
        : null,
      rating: row.rating,
      favorite_moment: row.favorite_moment,
      memorable_songs: row.memorable_songs,
      photo_urls: row.photo_urls,
      created_at: row.created_at,
      show: { ...row.shows, user_shows: undefined },
    }))
  );
});

// post /api/notes
// body: { show_id, rating?, favorite_moment?, memorable_songs? }
app.post('/api/notes', async (req, res) => {
  const { show_id, rating, favorite_moment, memorable_songs } = req.body;

  if (!show_id) {
    return res.status(400).json({ message: 'show_id is required' });
  }
  if (rating != null && (rating < 1 || rating > 5)) {
    return res.status(400).json({ message: 'rating must be between 1 and 5' });
  }

  const { data, error } = await supabase
    .from('notes')
    .insert([{ show_id, rating, favorite_moment, memorable_songs, photo_urls: [] }])
    .select()
    .single();

  if (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to save note' });
  }
  res.status(201).json(data);
});

// patch /api/notes/:noteId
// body: { rating?, favorite_moment?, memorable_songs? }
// edits an existing note (photos are managed separately).
app.patch('/api/notes/:noteId', async (req, res) => {
  const { rating, favorite_moment, memorable_songs } = req.body;

  if (rating != null && (rating < 1 || rating > 5)) {
    return res.status(400).json({ message: 'rating must be between 1 and 5' });
  }

  const { data, error } = await supabase
    .from('notes')
    .update({ rating: rating ?? null, favorite_moment, memorable_songs })
    .eq('id', req.params.noteId)
    .select()
    .single();

  if (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to update note' });
  }
  res.json(data);
});

// delete /api/notes/:noteId
// removes a note and any photos it stored in the bucket.
app.delete('/api/notes/:noteId', async (req, res) => {
  try {
    // remove stored photos first
    const { data: files } = await supabase.storage
      .from('show-photos')
      .list(req.params.noteId);
    if (files && files.length > 0) {
      await supabase.storage
        .from('show-photos')
        .remove(files.map((f) => `${req.params.noteId}/${f.name}`));
    }

    const { error } = await supabase.from('notes').delete().eq('id', req.params.noteId);
    if (error) throw error;
    res.json({ message: 'Note deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete note' });
  }
});

// post /api/notes/:noteId/photos
// multipart/form-data with a "photo" file field. Uploads to the
// show-photos Supabase Storage bucket and appends the public URL
// to the note's photo_urls array.
app.post('/api/notes/:noteId/photos', upload.single('photo'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'A "photo" file field is required' });
  }

  try {
    const ext = (req.file.originalname.split('.').pop() || 'jpg').toLowerCase();
    const path = `${req.params.noteId}/${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from('show-photos')
      .upload(path, req.file.buffer, { contentType: req.file.mimetype });
    if (upErr) throw upErr;

    const { data: urlData } = supabase.storage.from('show-photos').getPublicUrl(path);
    const photoUrl = urlData.publicUrl;

    // append the URL to the note
    const { data: note, error: readErr } = await supabase
      .from('notes')
      .select('photo_urls')
      .eq('id', req.params.noteId)
      .single();
    if (readErr) throw readErr;

    const { error: updErr } = await supabase
      .from('notes')
      .update({ photo_urls: [...(note.photo_urls || []), photoUrl] })
      .eq('id', req.params.noteId);
    if (updErr) throw updErr;

    res.status(201).json({ photoUrl });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to upload photo' });
  }
});

app.listen(port, () => {
  console.log(`soundcheck is available on port: ${port}`);
});
