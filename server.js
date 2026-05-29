const express = require('express');
const path = require('path');

const app = express();
app.use(express.static('public'));
app.use(express.json());

// ─── Load API key from .env manually (no dotenv needed) ───────────────────────
const fs = require('fs');
let TMDB_API_KEY = '';
try {
  const env = fs.readFileSync('.env', 'utf8');
  const match = env.match(/TMDB_API_KEY=(.+)/);
  if (match) TMDB_API_KEY = match[1].trim();
} catch (e) {
  console.warn('⚠️  No .env file found. Create one with TMDB_API_KEY=your_key');
}

const TMDB_BASE = 'https://api.themoviedb.org/3';

// ─── Industry → TMDB language + region mapping ────────────────────────────────
const INDUSTRY_MAP = {
  hollywood: { language: 'en-US', region: 'US',   with_original_language: 'en' },
  bollywood: { language: 'hi-IN', region: 'IN',   with_original_language: 'hi' },
  tollywood: { language: 'te-IN', region: 'IN',   with_original_language: 'te' },
  kollywood: { language: 'ta-IN', region: 'IN',   with_original_language: 'ta' },
  korean:    { language: 'ko-KR', region: 'KR',   with_original_language: 'ko' },
  french:    { language: 'fr-FR', region: 'FR',   with_original_language: 'fr' },
};

// ─── GET /api/movies ───────────────────────────────────────────────────────────
// Query params: industry, from (year), to (year), page
app.get('/api/movies', async (req, res) => {
  const { industry = 'hollywood', from = '2000', to = '2024', page = '1' } = req.query;

  if (!TMDB_API_KEY) {
    return res.status(500).json({ error: 'TMDB_API_KEY not configured. Please add it to .env file.' });
  }

  const cfg = INDUSTRY_MAP[industry] || INDUSTRY_MAP.hollywood;

  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    language: cfg.language,
    region: cfg.region,
    with_original_language: cfg.with_original_language,
    'primary_release_date.gte': `${from}-01-01`,
    'primary_release_date.lte': `${to}-12-31`,
    sort_by: 'popularity.desc',
    'vote_count.gte': '50',   // filter out obscure films
    page: page,
  });

  try {
    const url = `${TMDB_BASE}/discover/movie?${params}`;
    // Use built-in fetch (Node 18+) or fallback
    const fetchFn = typeof fetch !== 'undefined' ? fetch : require('node-fetch');
    const response = await fetchFn(url);

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: errText });
    }

    const data = await response.json();

    // Return only the fields we need to keep payload small
    const movies = (data.results || []).map(m => ({
      id: m.id,
      title: m.title,
      year: m.release_date ? m.release_date.slice(0, 4) : '?',
      genre_ids: m.genre_ids,
      popularity: m.popularity,
      vote_average: m.vote_average,
    }));

    res.json({
      page: data.page,
      total_pages: data.total_pages,
      total_results: data.total_results,
      movies,
    });
  } catch (err) {
    console.error('TMDB fetch error:', err.message);
    res.status(500).json({ error: 'Failed to fetch from TMDB: ' + err.message });
  }
});

// ─── GET /api/genres ──────────────────────────────────────────────────────────
app.get('/api/genres', async (req, res) => {
  if (!TMDB_API_KEY) return res.status(500).json({ error: 'No API key' });
  try {
    const fetchFn = typeof fetch !== 'undefined' ? fetch : require('node-fetch');
    const r = await fetchFn(`${TMDB_BASE}/genre/movie/list?api_key=${TMDB_API_KEY}&language=en-US`);
    const d = await r.json();
    res.json(d.genres || []);
  } catch (e) {
    res.json([]);
  }
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ ok: true, apiKeySet: !!TMDB_API_KEY });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎬 Dumb Charades server running!`);
  console.log(`   Open: http://localhost:${PORT}`);
  console.log(`   API Key loaded: ${TMDB_API_KEY ? '✅ Yes' : '❌ No — add TMDB_API_KEY to .env'}\n`);
});

server.on('error', (err) => {
  console.error('❌ Server error:', err.message);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught error:', err.message);
});
});
