/* ═══════════════════════════════════════════════════════════
   DUMB CHARADES — app.js
   All frontend logic: fetching, session state, timer, UI
═══════════════════════════════════════════════════════════ */

// ─── GAME STATE ────────────────────────────────────────────
const state = {
  // Session movie pool (fetched once per game)
  allMovies: [],
  usedMovieIds: new Set(),

  // Current game settings
  industry: 'hollywood',
  fromYear: 2000,
  toYear: 2024,

  // Timer
  timerEnabled: false,
  timerSeconds: 60,
  timerRemaining: 0,
  timerInterval: null,
  timerRunning: false,

  // UI
  currentMovie: null,
};

// ─── DOM HELPERS ───────────────────────────────────────────
const $ = id => document.getElementById(id);

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
}

function showOverlay(id)  { $(id).classList.remove('hidden'); }
function hideOverlay(id)  { $(id).classList.add('hidden'); }

// ─── SCREEN TRANSITIONS ────────────────────────────────────
function goToSetup() {
  stopTimer();
  hideOverlay('timeup-overlay');
  hideOverlay('done-overlay');
  showScreen('setup');
}

// ─── RANGE SLIDER SETUP ───────────────────────────────────
function initRangeSliders() {
  const fromSlider = $('from-year');
  const toSlider   = $('to-year');
  const fill       = $('range-fill');

  function update() {
    let from = parseInt(fromSlider.value);
    let to   = parseInt(toSlider.value);

    // Prevent crossing
    if (from > to) {
      if (document.activeElement === fromSlider) {
        fromSlider.value = to;
        from = to;
      } else {
        toSlider.value = from;
        to = from;
      }
    }

    state.fromYear = from;
    state.toYear   = to;

    $('from-label').textContent = from;
    $('to-label').textContent   = to;
    $('year-range-label').textContent = `${from} – ${to}`;

    // Update track fill
    const min = parseInt(fromSlider.min);
    const max = parseInt(fromSlider.max);
    const pct = v => ((v - min) / (max - min)) * 100;
    fill.style.left  = pct(from) + '%';
    fill.style.width = (pct(to) - pct(from)) + '%';
  }

  fromSlider.addEventListener('input', update);
  toSlider.addEventListener('input', update);
  update(); // initial paint
}

// ─── TIMER PRESET BUTTONS ─────────────────────────────────
function initTimerPresets() {
  const toggle    = $('timer-toggle');
  const options   = $('timer-options');
  const customRow = $('custom-timer-row');
  const customIn  = $('custom-seconds');

  toggle.addEventListener('change', () => {
    state.timerEnabled = toggle.checked;
    options.classList.toggle('hidden', !toggle.checked);
  });

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (btn.dataset.secs === 'custom') {
        customRow.classList.remove('hidden');
      } else {
        customRow.classList.add('hidden');
        state.timerSeconds = parseInt(btn.dataset.secs);
      }
    });
  });

  customIn.addEventListener('input', () => {
    const v = parseInt(customIn.value);
    if (v >= 5 && v <= 600) state.timerSeconds = v;
  });
}

// ─── FETCH MOVIES FROM BACKEND ─────────────────────────────
async function fetchAllMovies(industry, fromYear, toYear) {
  $('loading-text').textContent = 'Fetching movies from TMDB…';

  const PAGES_TO_FETCH = 6; // ~120 movies
  const promises = [];

  for (let p = 1; p <= PAGES_TO_FETCH; p++) {
    const url = `/api/movies?industry=${industry}&from=${fromYear}&to=${toYear}&page=${p}`;
    promises.push(
      fetch(url)
        .then(r => {
          if (!r.ok) return r.json().then(e => Promise.reject(e));
          return r.json();
        })
        .catch(() => ({ movies: [] }))
    );
  }

  $('loading-text').textContent = 'Loading your movie list…';
  const results = await Promise.all(promises);
  const movies  = results.flatMap(r => r.movies || []);

  // Deduplicate by id
  const seen = new Set();
  return movies.filter(m => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

// ─── START GAME ────────────────────────────────────────────
async function startGame() {
  const btn = $('start-btn');
  const err = $('setup-error');

  // Read settings
  state.industry  = $('industry').value;
  state.fromYear  = parseInt($('from-year').value);
  state.toYear    = parseInt($('to-year').value);

  err.classList.add('hidden');
  btn.disabled = true;
  btn.querySelector('.btn-text').classList.add('hidden');
  btn.querySelector('.btn-loading').classList.remove('hidden');

  showScreen('loading');

  try {
    // Check API key
    const health = await fetch('/api/health').then(r => r.json());
    if (!health.apiKeySet) {
      throw new Error('TMDB API key not configured! Please add it to your .env file and restart the server.');
    }

    const movies = await fetchAllMovies(state.industry, state.fromYear, state.toYear);

    if (movies.length === 0) {
      throw new Error('No movies found for this combination. Try a different industry or wider year range.');
    }

    // Reset session
    state.allMovies    = movies;
    state.usedMovieIds = new Set();
    state.currentMovie = null;

    // Update header badges
    const industryLabels = {
      hollywood: '🇺🇸 Hollywood', bollywood: '🇮🇳 Bollywood',
      tollywood: '🎭 Tollywood',  kollywood: '🎭 Kollywood',
      korean: '🇰🇷 Korean',       french: '🇫🇷 French',
    };
    $('industry-badge').textContent = industryLabels[state.industry] || state.industry;
    $('year-badge').textContent = `${state.fromYear}–${state.toYear}`;

    updateCounter();
    resetCardToIdle();

    // Show/hide timer ring based on setting
    $('timer-ring-wrap').classList.toggle('hidden', !state.timerEnabled);

    // Show/hide timer control buttons
    $('timer-start-btn').classList.toggle('hidden', !state.timerEnabled);
    $('timer-stop-btn').classList.add('hidden');
    $('timer-reset-btn').classList.toggle('hidden', !state.timerEnabled);

    showScreen('game');

  } catch (e) {
    showScreen('setup');
    err.textContent = e.message || 'Something went wrong. Please try again.';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.querySelector('.btn-text').classList.remove('hidden');
    btn.querySelector('.btn-loading').classList.add('hidden');
  }
}

// ─── PICK A MOVIE ──────────────────────────────────────────
function pickMovie() {
  stopTimer();

  const available = state.allMovies.filter(m => !state.usedMovieIds.has(m.id));

  if (available.length === 0) {
    $('done-count').textContent =
      `You went through all ${state.allMovies.length} movies!`;
    showOverlay('done-overlay');
    return;
  }

  // Pick random
  const movie = available[Math.floor(Math.random() * available.length)];
  state.usedMovieIds.add(movie.id);
  state.currentMovie = movie;

  // Reveal card
  $('movie-title').textContent = movie.title;
  $('movie-year').textContent  = movie.year;

  const card = $('movie-card');
  // Flash reset then reveal
  card.classList.remove('revealed');
  void card.offsetWidth; // reflow
  setTimeout(() => card.classList.add('revealed'), 30);

  updateCounter();

  // Auto-start timer if enabled
  if (state.timerEnabled) {
    setTimeout(() => startTimer(), 700); // wait for card flip
  }
}

// ─── TIMER LOGIC ───────────────────────────────────────────
function startTimer() {
  if (state.timerRunning) return;
  if (state.timerRemaining === 0) state.timerRemaining = state.timerSeconds;

  state.timerRunning = true;
  $('timer-stop-btn').classList.remove('hidden');
  $('timer-start-btn').classList.add('hidden');

  state.timerInterval = setInterval(() => {
    state.timerRemaining--;
    updateTimerDisplay(state.timerRemaining, state.timerSeconds);

    if (state.timerRemaining <= 0) {
      stopTimer();
      handleTimeUp();
    }
  }, 1000);

  updateTimerDisplay(state.timerRemaining, state.timerSeconds);
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
  state.timerRunning = false;

  if (state.timerEnabled) {
    $('timer-stop-btn').classList.add('hidden');
    $('timer-start-btn').classList.remove('hidden');
  }
}

function resetTimerState() {
  stopTimer();
  state.timerRemaining = state.timerSeconds;
  updateTimerDisplay(state.timerSeconds, state.timerSeconds);
}

function updateTimerDisplay(remaining, total) {
  $('timer-display').textContent = remaining;
  $('timer-display').classList.toggle('warning', remaining <= 10);

  // Update SVG ring
  const circ  = 326.7; // 2π × r (r=52)
  const pct   = Math.max(0, remaining / total);
  const offset = circ * (1 - pct);
  $('ring-progress').style.strokeDashoffset = offset;
  $('ring-progress').classList.toggle('warning', remaining <= 10);
}

function handleTimeUp() {
  resetTimerState();
  showOverlay('timeup-overlay');
}

// ─── UI HELPERS ────────────────────────────────────────────
function resetCardToIdle() {
  const card = $('movie-card');
  card.classList.remove('revealed');
  card.classList.add('idle');
}

function updateCounter() {
  const shown = state.usedMovieIds.size;
  const left  = state.allMovies.length - shown;
  $('movies-shown').textContent = shown;
  $('movies-left').textContent  = left;
}

// ─── RESTART (keep same settings) ──────────────────────────
function restartGame() {
  stopTimer();
  hideOverlay('done-overlay');
  state.usedMovieIds = new Set();
  state.currentMovie = null;
  resetCardToIdle();
  updateCounter();
  if (state.timerEnabled) resetTimerState();
}

// ─── WIRE UP ALL EVENT LISTENERS ───────────────────────────
function init() {
  initRangeSliders();
  initTimerPresets();

  // Setup screen
  $('start-btn').addEventListener('click', startGame);

  // Game screen
  $('pick-btn').addEventListener('click', pickMovie);
  $('back-btn').addEventListener('click', goToSetup);

  // Timer controls
  $('timer-start-btn').addEventListener('click', startTimer);
  $('timer-stop-btn').addEventListener('click', stopTimer);
  $('timer-reset-btn').addEventListener('click', resetTimerState);

  // Time-up overlay
  $('timeup-next').addEventListener('click', () => {
    hideOverlay('timeup-overlay');
    pickMovie();
  });
  $('timeup-dismiss').addEventListener('click', () => {
    hideOverlay('timeup-overlay');
  });

  // Done overlay
  $('restart-btn').addEventListener('click', restartGame);
  $('change-setup-btn').addEventListener('click', () => {
    hideOverlay('done-overlay');
    goToSetup();
  });
}

// ─── BOOT ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
