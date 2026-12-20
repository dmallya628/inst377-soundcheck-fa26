// soundcheck - home page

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

// builds one show card
function stubCard(show) {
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
  return card;
}

async function loadUpcoming() {
  const showsContainer = document.getElementById('upcoming-stubs');
  try {
    const response = await fetch('/api/shows');
    const shows = await response.json();
    const upcoming = shows.filter((show) => show.status !== 'went');

    showsContainer.innerHTML = '';
    if (upcoming.length === 0) {
      showsContainer.innerHTML = '<p class="empty">No upcoming shows yet. Search for an artist above and save a show.</p>';
      return;
    }
    upcoming.slice(0, 6).forEach((show) => showsContainer.appendChild(stubCard(show)));
  } catch (error) {
    showsContainer.innerHTML = '<p class="error">Could not load your shows.</p>';
  }
}

function stars(rating) {
  if (!rating) return '';
  return '★★★★★'.slice(0, rating) + '☆☆☆☆☆'.slice(0, 5 - rating);
}

// builds one archive memory card
function memoryCard(note) {
  const card = document.createElement(note.userShowId ? 'a' : 'article');
  card.className = 'memory';
  if (note.userShowId) card.href = `show.html?id=${note.userShowId}`;

  const photoBox = document.createElement('div');
  photoBox.className = 'photo-box';
  const firstPhoto = note.photo_urls && note.photo_urls[0];
  if (firstPhoto) {
    const image = document.createElement('img');
    image.src = firstPhoto;
    image.alt = `Photo from ${note.show.artist_name}`;
    photoBox.appendChild(image);
  } else {
    photoBox.textContent = 'photo';
  }

  const title = document.createElement('h3');
  title.textContent = note.show ? note.show.artist_name : 'Unknown show';

  const meta = document.createElement('p');
  meta.className = 'meta';
  const dateParts = note.show && formatDateParts(note.show.show_date);
  let metaText = dateParts ? `${dateParts.month} ${dateParts.day}` : '';
  if (note.rating) metaText += ' · ';
  meta.textContent = metaText;
  if (note.rating) {
    const starSpan = document.createElement('span');
    starSpan.className = 'stars';
    starSpan.setAttribute('aria-label', `Rated ${note.rating} out of 5`);
    starSpan.textContent = stars(note.rating);
    meta.appendChild(starSpan);
  }

  const quote = document.createElement('p');
  quote.className = 'quote';
  quote.textContent = `"${note.favorite_moment || ''}"`;

  card.appendChild(photoBox);
  card.appendChild(title);
  card.appendChild(meta);
  card.appendChild(quote);

  if (note.userShowId) {
    const link = document.createElement('span');
    link.className = 'primer-ready';
    link.textContent = 'Open show →';
    card.appendChild(link);
  }
  return card;
}

async function loadArchivePreview() {
  const notesContainer = document.getElementById('archive-grid');
  try {
    const response = await fetch('/api/notes');
    const notes = await response.json();

    notesContainer.innerHTML = '';
    if (notes.length === 0) {
      notesContainer.innerHTML = '<p class="empty">No memories yet. After a show, mark it "Went" and add your notes.</p>';
      return;
    }
    notes.slice(0, 4).forEach((note) => notesContainer.appendChild(memoryCard(note)));
  } catch (error) {
    notesContainer.innerHTML = '<p class="error">Could not load your archive.</p>';
  }
}

document.getElementById('main-search').addEventListener('submit', (event) => {
  event.preventDefault();
  const query = document.getElementById('q').value.trim();
  if (query) window.location.href = `my_shows.html?q=${encodeURIComponent(query)}`;
});

loadUpcoming();
loadArchivePreview();
