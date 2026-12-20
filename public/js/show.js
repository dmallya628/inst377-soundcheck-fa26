// soundcheck - show / artist primer page

const urlParams = new URLSearchParams(window.location.search);
let userShowId = urlParams.get('id');    // saved show mode
let mbid = urlParams.get('mbid');        // ad-hoc primer mode
let artistNameParam = urlParams.get('name');
let currentShow = null;

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function formatDate(dateString) {
  if (!dateString) return 'Date TBD';
  // converting dates: setlist.fm gives DD-MM-YYYY; our database gives YYYY-MM-DD
  let dateObject;
  if (/^\d{2}-\d{2}-\d{4}$/.test(dateString)) {
    const dateParts = dateString.split('-');
    dateObject = new Date(`${dateParts[2]}-${dateParts[1]}-${dateParts[0]}T00:00:00`);
  } else {
    dateObject = new Date(dateString + (dateString.length === 10 ? 'T00:00:00' : ''));
  }
  if (isNaN(dateObject)) return dateString;
  return `${MONTHS[dateObject.getMonth()]} ${dateObject.getDate()}, ${dateObject.getFullYear()}`;
}

// load show context (saved showss)

async function loadShowContext() {
  if (!userShowId) return;
  try {
    const response = await fetch('/api/shows');
    const shows = await response.json();
    currentShow = shows.find((show) => show.userShowId === userShowId);
    if (!currentShow) return;

    mbid = currentShow.artist_mbid || mbid;
    artistNameParam = currentShow.artist_name;

    document.getElementById('show-date').textContent = formatDate(currentShow.show_date);
    document.getElementById('show-venue').textContent =
      [currentShow.venue, currentShow.city].filter(Boolean).join(', ') || 'Venue TBD';
    document.getElementById('show-source').textContent = currentShow.setlistfm_id ? 'setlist.fm' : 'Manual entry';
    document.getElementById('stub-eyebrow').textContent =
      currentShow.status === 'went' ? 'Admit one · Archive' : 'Admit one · Upcoming';

    const statusGroup = document.getElementById('status-buttons');
    statusGroup.hidden = false;
    paintStatus(currentShow.status);
  } catch (error) {
    console.error('Could not load show', error);
  }
}

function paintStatus(status) {
  document.querySelectorAll('#status-buttons button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.status === status));
  });
}

document.getElementById('status-buttons').addEventListener('click', async (event) => {
  const clickedButton = event.target.closest('button[data-status]');
  if (!clickedButton || !userShowId) return;
  const hint = document.getElementById('status-hint');
  paintStatus(clickedButton.dataset.status);
  try {
    const response = await fetch(`/api/shows/${userShowId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: clickedButton.dataset.status }),
    });
    if (!response.ok) throw new Error();
    hint.textContent = clickedButton.dataset.status === 'went'
      ? 'Marked as Went - head to the Archive to add your notes and photos.'
      : `Status updated to ${clickedButton.textContent}.`;
  } catch (error) {
    hint.textContent = 'Could not update status.';
  }
});

// primer/guide

async function loadPrimer() {
  const loading = document.getElementById('primer-loading');

  if (!mbid) {
    // no MusicBrainz ID (manual show) - search for one by name first
    if (!artistNameParam) {
      loading.textContent = 'No show specified.';
      return;
    }
    try {
      const response = await fetch(`/api/artists/search?name=${encodeURIComponent(artistNameParam)}`);
      const artists = await response.json();
      if (artists.length && artists[0].mbid) {
        mbid = artists[0].mbid;
      } else {
        loading.textContent = 'Could not find this artist on MusicBrainz.';
        return;
      }
    } catch (error) {
      loading.textContent = 'Could not reach the server.';
      return;
    }
  }

  try {
    const primerUrl = `/api/primer/${mbid}${artistNameParam ? `?name=${encodeURIComponent(artistNameParam)}` : ''}`;
    const response = await fetch(primerUrl);
    const primer = await response.json();
    if (!response.ok) throw new Error(primer.message || 'Primer failed');

    document.title = `soundcheck - ${primer.artist_name}`;
    document.getElementById('artist-name').textContent = primer.artist_name;

    // bio + genres
    document.getElementById('bio').textContent =
      primer.bio || 'No bio available for this artist yet - check out their albums below.';
    const genresContainer = document.getElementById('genres');
    genresContainer.innerHTML = '';
    (primer.genres || []).forEach((genre) => {
      const tag = document.createElement('span');
      tag.textContent = genre;
      genresContainer.appendChild(tag);
    });

    // albums
    const albumsContainer = document.getElementById('albums-list');
    albumsContainer.innerHTML = '';
    const albums = (primer.albums || []).slice(-6).reverse(); // most recent few
    if (albums.length === 0) albumsContainer.innerHTML = '<p class="empty">No albums found.</p>';
    for (const album of albums) {
      const albumCard = document.createElement('article');
      albumCard.className = 'album';
      const title = document.createElement('h3');
      title.textContent = album.title;
      const year = document.createElement('p');
      year.textContent = album.year;
      albumCard.appendChild(title);
      albumCard.appendChild(year);
      albumsContainer.appendChild(albumCard);
    }

    // setlist chart
    buildSetlistSection(primer.setlist_stats || []);

    // top songs
    const tracksContainer = document.getElementById('top-tracks');
    tracksContainer.innerHTML = '';
    const tracks = (primer.top_tracks || []).slice(0, 5);
    if (tracks.length === 0) tracksContainer.innerHTML = '<li><span class="t">No track data available.</span></li>';
    tracks.forEach((track) => {
      const listItem = document.createElement('li');
      const trackTitle = document.createElement('span');
      trackTitle.className = 't';
      trackTitle.textContent = track.title;
      listItem.appendChild(trackTitle);
      tracksContainer.appendChild(listItem);
    });

    // similar artists
    const similarContainer = document.getElementById('similar-artists');
    similarContainer.innerHTML = '';
    const similarArtists = primer.similar_artists || [];
    if (similarArtists.length === 0) similarContainer.innerHTML = '<p class="empty">No similar artists found.</p>';
    for (const similarArtist of similarArtists) {
      const simCard = document.createElement('div');
      simCard.className = 'sim-card';
      if (similarArtist.picture) {
        const picture = document.createElement('img');
        picture.src = similarArtist.picture;
        picture.alt = similarArtist.name;
        simCard.appendChild(picture);
      }
      const name = document.createElement('span');
      name.textContent = similarArtist.name;
      simCard.appendChild(name);
      similarContainer.appendChild(simCard);
    }

    // past shows
    buildPastShows(primer);

    loading.hidden = true;
    document.getElementById('primer').hidden = false;
  } catch (error) {
    loading.textContent = `Could not build the primer: ${error.message}`;
  }
}

// setlist chart (Chart.js)

let chart = null;

function buildSetlistSection(stats) {
  const spoiler = document.getElementById('spoiler');
  const chartBox = document.getElementById('setlist-chart');

  if (stats.length === 0) {
    spoiler.querySelector('.big').textContent = 'No recent setlists found.';
    spoiler.querySelector('.small').textContent =
      'This artist may not have shows recorded on setlist.fm yet. The rest of the primer still works.';
    document.getElementById('show-setlist').hidden = true;
    return;
  }

  const topSongs = stats.slice(0, 15);
  const totalShows = topSongs[0].total || 20;
  document.getElementById('tour-sub').textContent =
    `From their last ${totalShows} setlists on setlist.fm.`;

  document.getElementById('show-setlist').addEventListener('click', () => {
    spoiler.hidden = true;
    chartBox.hidden = false;
    if (!chart) {
      chart = new Chart(document.getElementById('setlist-canvas'), {
        type: 'bar',
        data: {
          labels: topSongs.map((stat) => stat.song),
          datasets: [{
            label: `Shows played (of last ${totalShows})`,
            data: topSongs.map((stat) => stat.count),
            backgroundColor: '#444',
            borderRadius: 3,
          }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: true,
          plugins: {
            legend: { labels: { color: '#555' } },
            tooltip: {
              callbacks: {
                label: (context) => `Played at ${context.parsed.x} of the last ${totalShows} shows`,
              },
            },
          },
          scales: {
            x: {
              max: totalShows,
              ticks: { color: '#555', stepSize: Math.max(1, Math.floor(totalShows / 5)) },
              grid: { color: '#e5e5e5' },
            },
            y: {
              ticks: { color: '#222', font: { size: 13 } },
              grid: { display: false },
            },
          },
        },
      });
    }
  });

  document.getElementById('hide-setlist').addEventListener('click', () => {
    chartBox.hidden = true;
    spoiler.hidden = false;
  });
}

// past shows

function buildPastShows(primer) {
  const showsContainer = document.getElementById('past-shows');
  showsContainer.innerHTML = '';
  const pastShows = (primer.past_shows || []).slice(0, 10);
  if (pastShows.length === 0) {
    showsContainer.innerHTML = '<p class="empty" style="margin:16px 0">No past shows found on setlist.fm.</p>';
    return;
  }

  for (const pastShow of pastShows) {
    const row = document.createElement('div');
    row.className = 'result';

    const info = document.createElement('div');
    const venueName = document.createElement('div');
    venueName.className = 'r-name';
    venueName.style.fontSize = '18px';
    venueName.textContent = pastShow.venue || 'Unknown venue';
    const meta = document.createElement('div');
    meta.className = 'r-meta';
    meta.textContent = [formatDate(pastShow.date), pastShow.city].filter(Boolean).join(' · ');
    info.appendChild(venueName);
    info.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'r-actions';
    row.appendChild(info);
    row.appendChild(actions);

    for (const status of ['went', 'interested']) {
      const saveButton = document.createElement('button');
      saveButton.className = 'btn-link';
      saveButton.textContent = status === 'went' ? 'I went to this' : 'Save as interested';
      saveButton.addEventListener('click', async () => {
        saveButton.textContent = 'Saving...';
        try {
          const response = await fetch('/api/shows', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              artist_name: primer.artist_name,
              artist_mbid: primer.artist_mbid,
              show_date: pastShow.date && /^\d{2}-\d{2}-\d{4}$/.test(pastShow.date)
                ? pastShow.date.split('-').reverse().join('-')
                : undefined,
              venue: pastShow.venue,
              city: pastShow.city,
              setlistfm_id: pastShow.setlistfmId,
              status,
            }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message);
          actions.innerHTML = `<a class="btn-link" href="show.html?id=${data.userShowId}">Saved - open show →</a>`;
        } catch (error) {
          saveButton.textContent = 'Save failed';
        }
      });
      actions.appendChild(saveButton);
    }
    showsContainer.appendChild(row);
  }
}

// init

async function init() {
  await loadShowContext();
  if (artistNameParam) document.getElementById('artist-name').textContent = artistNameParam;
  loadPrimer();
}

init();
