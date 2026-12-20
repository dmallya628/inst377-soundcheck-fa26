// soundcheck - my shows / find artist page

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function formatDateParts(dateString) {
  if (!dateString) return null;
  const dateObject = new Date(dateString + (dateString.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(dateObject)) return null;
  return {
    month: MONTHS[dateObject.getMonth()],
    day: String(dateObject.getDate()).padStart(2, '0'),
  };
}

// artist search

async function searchArtists(searchTerm) {
  const resultsContainer = document.getElementById('search-results');
  resultsContainer.hidden = false;
  resultsContainer.innerHTML = '<p class="loading" style="padding:16px 4px">Searching MusicBrainz...</p>';

  try {
    const response = await fetch(`/api/artists/search?name=${encodeURIComponent(searchTerm)}`);
    const artists = await response.json();

    resultsContainer.innerHTML = '';
    if (!Array.isArray(artists) || artists.length === 0) {
      resultsContainer.innerHTML = '<p class="empty" style="margin:16px 0">No artists found. Try a different spelling.</p>';
      return;
    }

    for (const artist of artists) {
      const row = document.createElement('div');
      row.className = 'result';

      const info = document.createElement('div');
      const artistName = document.createElement('div');
      artistName.className = 'r-name';
      artistName.textContent = artist.name;
      const meta = document.createElement('div');
      meta.className = 'r-meta';
      meta.textContent = [artist.disambiguation, artist.country].filter(Boolean).join(' · ') || 'Artist';
      info.appendChild(artistName);
      info.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'r-actions';
      const openLink = document.createElement('a');
      openLink.className = 'btn-primary';
      openLink.style.cssText = 'display:inline-flex;align-items:center;text-decoration:none';
      openLink.href = `show.html?mbid=${artist.mbid}&name=${encodeURIComponent(artist.name)}`;
      openLink.textContent = 'Open primer →';
      actions.appendChild(openLink);

      row.appendChild(info);
      row.appendChild(actions);
      resultsContainer.appendChild(row);
    }
  } catch (error) {
    resultsContainer.innerHTML = '<p class="error" style="padding:16px 4px">Search failed - the server could not reach MusicBrainz.</p>';
  }
}

document.getElementById('artist-search').addEventListener('submit', (event) => {
  event.preventDefault();
  const query = document.getElementById('q').value.trim();
  if (query) searchArtists(query);
});

// run search automatically if ?q= is in the URL
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('q')) {
  document.getElementById('q').value = urlParams.get('q');
  searchArtists(urlParams.get('q'));
}

// saved shows

async function loadSavedShows() {
  const showsContainer = document.getElementById('saved-stubs');
  try {
    const response = await fetch('/api/shows');
    const shows = await response.json();

    showsContainer.innerHTML = '';
    if (shows.length === 0) {
      showsContainer.innerHTML = '<p class="empty">Nothing saved yet. Search for an artist above, or add a show manually below.</p>';
      return;
    }

    for (const show of shows) {
      const dateParts = formatDateParts(show.show_date);
      const statusLabel = show.status.charAt(0).toUpperCase() + show.status.slice(1);

      const card = document.createElement('a');
      card.className = 'stub-card';
      card.href = `show.html?id=${show.userShowId}`;

      const cardMain = document.createElement('div');
      cardMain.className = 'stub-main';
      const badge = document.createElement('span');
      badge.className = show.status === 'going' ? 'badge going' : 'badge';
      badge.textContent = statusLabel;
      const titleWrap = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = show.artist_name;
      const venue = document.createElement('p');
      venue.className = 'venue';
      venue.textContent = [show.venue, show.city].filter(Boolean).join(', ') || 'Venue TBD';
      titleWrap.appendChild(title);
      titleWrap.appendChild(venue);
      const link = document.createElement('span');
      link.className = 'primer-ready';
      link.textContent = 'View primer →';
      cardMain.appendChild(badge);
      cardMain.appendChild(titleWrap);
      cardMain.appendChild(link);

      const dateBox = document.createElement('div');
      dateBox.className = 'stub-date';
      const month = document.createElement('span');
      month.className = 'm';
      month.textContent = dateParts ? dateParts.month : '—';
      const day = document.createElement('span');
      day.className = 'd';
      day.textContent = dateParts ? dateParts.day : '';
      dateBox.appendChild(month);
      dateBox.appendChild(day);

      card.appendChild(cardMain);
      card.appendChild(dateBox);
      showsContainer.appendChild(card);
    }
  } catch (error) {
    showsContainer.innerHTML = '<p class="error">Could not load your shows.</p>';
  }
}

// manual add

document.getElementById('manual-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.getElementById('manual-msg');
  message.textContent = 'Saving...';

  const newShow = {
    artist_name: document.getElementById('m-artist').value.trim(),
    show_date: document.getElementById('m-date').value.trim() || undefined,
    venue: document.getElementById('m-venue').value.trim() || undefined,
    city: document.getElementById('m-city').value.trim() || undefined,
    status: document.getElementById('m-status').value,
  };

  try {
    const response = await fetch('/api/shows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newShow),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Save failed');
    message.textContent = 'Saved! It now appears in your shows above.';
    event.target.reset();
    loadSavedShows();
  } catch (error) {
    message.textContent = error.message;
  }
});

loadSavedShows();
