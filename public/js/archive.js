// soundcheck - post-show archive page

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function formatDate(dateString) {
  if (!dateString) return '';
  const dateObject = new Date(dateString + (dateString.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(dateObject)) return '';
  return `${MONTHS[dateObject.getMonth()]} ${dateObject.getDate()}, ${dateObject.getFullYear()}`;
}

function stars(rating) {
  if (!rating) return '';
  return '★★★★★'.slice(0, rating) + '☆☆☆☆☆'.slice(0, 5 - rating);
}

// notes grid

// builds the photo area of a note card
function buildPhotoArea(note, index) {
  const photos = note.photo_urls || [];
  if (photos.length > 1) {
    return `
      <div class="swiper" id="swiper-${index}">
        <div class="swiper-wrapper">
          ${photos.map((photoUrl) => `<div class="swiper-slide"><img src="${photoUrl}" alt="Show photo"></div>`).join('')}
        </div>
        <div class="swiper-pagination"></div>
        <div class="swiper-button-prev"></div>
        <div class="swiper-button-next"></div>
      </div>`;
  }
  if (photos.length === 1) {
    return `<div class="photo-box"><img src="${photos[0]}" alt="Show photo"></div>`;
  }
  return '<div class="photo-box">no photos yet</div>';
}

function noteCard(note, index) {
  const card = document.createElement('article');
  card.className = 'memory';

  const photoArea = document.createElement('div');
  photoArea.innerHTML = buildPhotoArea(note, index);
  card.appendChild(photoArea.firstElementChild);

  const title = document.createElement('h3');
  title.textContent = note.show ? note.show.artist_name : 'Unknown show';
  card.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'meta';
  meta.textContent = note.show
    ? [formatDate(note.show.show_date), note.show.venue].filter(Boolean).join(' · ') + (note.rating ? ' · ' : '')
    : '';
  if (note.rating) {
    const starSpan = document.createElement('span');
    starSpan.className = 'stars';
    starSpan.setAttribute('aria-label', `Rated ${note.rating} out of 5`);
    starSpan.textContent = stars(note.rating);
    meta.appendChild(starSpan);
  }
  card.appendChild(meta);

  if (note.favorite_moment) {
    const quote = document.createElement('p');
    quote.className = 'quote';
    quote.textContent = `"${note.favorite_moment}"`;
    card.appendChild(quote);
  }

  const favoriteSongs = note.memorable_songs || [];
  if (favoriteSongs.length) {
    const songsLine = document.createElement('p');
    songsLine.className = 'meta';
    songsLine.textContent = `faves: ${favoriteSongs.join(', ')}`;
    card.appendChild(songsLine);
  }

  if (note.userShowId) {
    const openLink = document.createElement('a');
    openLink.className = 'primer-ready';
    openLink.href = `show.html?id=${note.userShowId}`;
    openLink.textContent = 'Open show →';
    card.appendChild(openLink);
  }

  const buttonRow = document.createElement('p');
  buttonRow.className = 'meta';
  const editButton = document.createElement('button');
  editButton.className = 'btn-link';
  editButton.dataset.edit = note.noteId;
  editButton.textContent = 'Edit';
  const deleteButton = document.createElement('button');
  deleteButton.className = 'btn-link';
  deleteButton.dataset.delete = note.noteId;
  deleteButton.textContent = 'Delete';
  buttonRow.appendChild(editButton);
  buttonRow.appendChild(deleteButton);
  card.appendChild(buttonRow);

  return card;
}

async function loadNotes() {
  const notesContainer = document.getElementById('notes-grid');
  try {
    const response = await fetch('/api/notes');
    const notes = await response.json();

    notesContainer.innerHTML = '';
    if (notes.length === 0) {
      notesContainer.innerHTML = '<p class="empty">No memories yet. Mark a show "Went" and add your first note below.</p>';
      return;
    }

    notes.forEach((note, index) => notesContainer.appendChild(noteCard(note, index)));

    // edit + delete buttons
    notesContainer.querySelectorAll('[data-edit]').forEach((editButton) => {
      editButton.addEventListener('click', () => startEdit(notes.find((note) => note.noteId === editButton.dataset.edit)));
    });
    notesContainer.querySelectorAll('[data-delete]').forEach((deleteButton) => {
      deleteButton.addEventListener('click', async () => {
        const note = notes.find((entry) => entry.noteId === deleteButton.dataset.delete);
        const label = note && note.show ? `${note.show.artist_name} (${formatDate(note.show.show_date) || 'no date'})` : 'this note';
        if (!confirm(`Delete the note for ${label}? This also removes its photos.`)) return;
        try {
          const deleteResponse = await fetch(`/api/notes/${deleteButton.dataset.delete}`, { method: 'DELETE' });
          if (!deleteResponse.ok) throw new Error();
          loadNotes();
        } catch (error) {
          alert('Could not delete the note.');
        }
      });
    });

    // init a Swiper for each multi-photo note
    notes.forEach((note, index) => {
      if ((note.photo_urls || []).length > 1) {
        new Swiper(`#swiper-${index}`, {
          loop: true,
          pagination: { el: `#swiper-${index} .swiper-pagination`, clickable: true },
          navigation: {
            nextEl: `#swiper-${index} .swiper-button-next`,
            prevEl: `#swiper-${index} .swiper-button-prev`,
          },
        });
      }
    });

    populateNoteSelect(notes);
  } catch (error) {
    notesContainer.innerHTML = '<p class="error">Could not load your archive.</p>';
  }
}

function populateNoteSelect(notes) {
  const noteSelect = document.getElementById('p-note');
  noteSelect.innerHTML = '';
  if (notes.length === 0) {
    document.getElementById('photo-section').hidden = true;
    return;
  }
  document.getElementById('photo-section').hidden = false;
  for (const note of notes) {
    const option = document.createElement('option');
    option.value = note.noteId;
    option.textContent = `${note.show ? note.show.artist_name : 'Show'} - ${formatDate(note.show && note.show.show_date) || 'no date'}`;
    noteSelect.appendChild(option);
  }
}

// note form

// when set, the form edits this note instead of creating a new one
let editingNoteId = null;

function startEdit(note) {
  if (!note) return;
  editingNoteId = note.noteId;

  const showSelect = document.getElementById('n-show');
  showSelect.value = note.show ? note.show.id : '';
  showSelect.disabled = true; // a note stays attached to its show
  document.getElementById('n-rating').value = note.rating || '';
  document.getElementById('n-moment').value = note.favorite_moment || '';
  document.getElementById('n-songs').value = (note.memorable_songs || []).join(', ');

  document.querySelector('#note-form button[type="submit"]').textContent = 'Update note';
  document.getElementById('cancel-edit').hidden = false;
  document.getElementById('note-msg').textContent = `Editing: ${note.show ? note.show.artist_name : 'note'}`;
  document.getElementById('note-form').scrollIntoView({ behavior: 'smooth' });
}

function cancelEdit() {
  editingNoteId = null;
  document.getElementById('n-show').disabled = false;
  document.getElementById('note-form').reset();
  document.querySelector('#note-form button[type="submit"]').textContent = 'Save note';
  document.getElementById('cancel-edit').hidden = true;
  document.getElementById('note-msg').textContent = '';
}

document.getElementById('cancel-edit').addEventListener('click', (event) => {
  event.preventDefault();
  cancelEdit();
});

async function loadWentShows() {
  const showSelect = document.getElementById('n-show');
  try {
    const response = await fetch('/api/shows?status=went');
    const shows = await response.json();
    showSelect.innerHTML = '';
    if (shows.length === 0) {
      const emptyOption = document.createElement('option');
      emptyOption.value = '';
      emptyOption.textContent = 'No shows marked "Went" yet';
      showSelect.appendChild(emptyOption);
      return;
    }
    for (const show of shows) {
      const option = document.createElement('option');
      option.value = show.id; // shows table id
      option.textContent = `${show.artist_name} - ${formatDate(show.show_date) || 'date TBD'}`;
      showSelect.appendChild(option);
    }
  } catch (error) {
    showSelect.innerHTML = '<option value="">Could not load shows</option>';
  }
}

document.getElementById('note-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.getElementById('note-msg');

  const showId = document.getElementById('n-show').value;
  if (!showId) {
    message.textContent = 'Mark a show as "Went" first.';
    return;
  }

  const songsRaw = document.getElementById('n-songs').value.trim();
  const noteBody = {
    show_id: showId,
    rating: document.getElementById('n-rating').value || null,
    favorite_moment: document.getElementById('n-moment').value.trim() || null,
    memorable_songs: songsRaw ? songsRaw.split(',').map((song) => song.trim()).filter(Boolean) : [],
  };

  const isEditing = Boolean(editingNoteId);
  message.textContent = isEditing ? 'Updating...' : 'Saving...';
  try {
    const response = await fetch(isEditing ? `/api/notes/${editingNoteId}` : '/api/notes', {
      method: isEditing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(noteBody),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Save failed');
    message.textContent = isEditing ? 'Updated!' : 'Saved! Your memory is in the archive above.';
    cancelEdit();
    loadNotes();
  } catch (error) {
    message.textContent = error.message;
  }
});

// photo form

document.getElementById('photo-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.getElementById('photo-msg');
  const noteId = document.getElementById('p-note').value;
  const photoFile = document.getElementById('p-file').files[0];
  if (!noteId || !photoFile) return;

  const formData = new FormData();
  formData.append('photo', photoFile);

  message.textContent = 'Uploading...';
  try {
    const response = await fetch(`/api/notes/${noteId}/photos`, { method: 'POST', body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Upload failed');
    message.textContent = 'Photo added!';
    event.target.reset();
    loadNotes();
  } catch (error) {
    message.textContent = error.message;
  }
});

// init

loadNotes();
loadWentShows();
