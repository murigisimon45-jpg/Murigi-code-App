// Study Code by Murigi - Backend
// Node + Express + Supabase Postgres
// Run: npm install && npm start
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET, PORT
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret';
const PORT = process.env.PORT || 10000;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.warn('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY - set them in Render env vars');
}
let supabase = null;
try {
  if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
    supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  } else {
    console.error('SUPABASE_URL or SERVICE_KEY missing - API will return error until env vars are set in Render');
  }
} catch (e) { console.error('Failed to init Supabase:', e.message); }

function signToken(user) {
  return jwt.sign({ id: user.id, username: user.username, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
}
async function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Session expired. Please login again.' });
  }
}

app.get('/', (req, res) => {
  const lower = path.join(__dirname, 'index.html');
  const upper = path.join(__dirname, 'Index.html');
  const file = fs.existsSync(lower) ? lower : upper;
  if (fs.existsSync(file)) return res.sendFile(file);
  return res.json({ ok: true, message: 'Backend is running but index.html not found. Upload index.html to GitHub root next to server.js' });
});
app.get('/health', (req, res) => res.json({ ok: true, service: 'study-code-backend' }));

app.post('/api/auth/signup', async (req, res) => {
  if (!supabase) return res.status(500).json({ error: 'Backend Supabase keys not set in Render. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Environment.' });
  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!name || !username || !password) return res.status(400).json({ error: 'Fill in all fields.' });
  const nameParts = name.split(/\s+/).filter(Boolean);
  if (nameParts.length < 2 || nameParts.some(p => p.length < 2)) return res.status(400).json({ error: 'Enter your full name - first name and last name.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const { data: existing, error: checkError } = await supabase.from('users').select('id').eq('username', username).maybeSingle();
  if (checkError) { console.error('SIGNUP CHECK FAILED:', checkError.message); return res.status(500).json({ error: 'Database error: ' + checkError.message + ' - Did you run schema.sql in Supabase?' }); }
  if (existing) return res.status(409).json({ error: 'That username is already taken.' });
  const password_hash = await bcrypt.hash(password, 10);
  const { data, error } = await supabase.from('users').insert([{ name, username, password_hash }]).select('id,name,username').single();
  if (error) { console.error('SIGNUP INSERT FAILED:', error.message); return res.status(500).json({ error: 'Could not create account: ' + error.message }); }
  const token = signToken(data);
  res.json({ token, user: data });
});

app.post('/api/auth/login', async (req, res) => {
  if (!supabase) return res.status(500).json({ error: 'Backend Supabase keys not set in Render. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Environment.' });
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.status(400).json({ error: 'Enter username and password.' });
  const { data: user, error } = await supabase.from('users').select('*').eq('username', username).maybeSingle();
  if (error || !user) return res.status(401).json({ error: 'Account not found. Create an account first.' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Wrong password.' });
  const token = signToken(user);
  res.json({ token, user: { id: user.id, name: user.name, username: user.username } });
});

app.post('/api/auth/logout', (req, res) => res.json({ ok: true }));
app.get('/api/me', auth, async (req, res) => {
  const { data } = await supabase.from('users').select('id,name,username').eq('id', req.user.id).maybeSingle();
  if (!data) return res.status(404).json({ error: 'User not found' });
  res.json({ user: data });
});

app.get('/api/projects', auth, async (req, res) => {
  const { data, error } = await supabase.from('projects').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(100);
  if (error) return res.status(500).json({ error: 'Could not load projects' });
  res.json({ projects: data || [] });
});

app.post('/api/projects', auth, async (req, res) => {
  const title = String(req.body?.title || 'Untitled project').slice(0, 80);
  const prompt = String(req.body?.prompt || '');
  const code = String(req.body?.code || '');
  const duration = Number(req.body?.duration || 0);
  const speed = String(req.body?.speed || 'Normal');
  const { data, error } = await supabase.from('projects').insert([{ user_id: req.user.id, title, prompt, code, duration, speed }]).select('*').single();
  if (error) return res.status(500).json({ error: 'Could not save project' });
  res.json({ project: data });
});

app.delete('/api/projects/:id', auth, async (req, res) => {
  const { error } = await supabase.from('projects').delete().eq('id', req.params.id).eq('user_id', req.user.id);
  if (error) return res.status(500).json({ error: 'Could not delete project' });
  res.json({ ok: true });
});

app.get('/api/workspace', auth, async (req, res) => {
  const { data } = await supabase.from('workspaces').select('*').eq('user_id', req.user.id).maybeSingle();
  res.json({ workspace: data || null });
});

app.put('/api/workspace', auth, async (req, res) => {
  const row = {
    user_id: req.user.id,
    prompt: String(req.body?.prompt || ''),
    code: String(req.body?.code || ''),
    duration: Number(req.body?.duration || 0),
    speed: String(req.body?.speed || 'Normal'),
    view: String(req.body?.view || 'code'),
    built_prompt: String(req.body?.builtPrompt || req.body?.built_prompt || ''),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase.from('workspaces').upsert(row, { onConflict: 'user_id' }).select('*').single();
  if (error) return res.status(500).json({ error: 'Could not save workspace' });
  res.json({ workspace: data });
});

app.listen(PORT, () => console.log('Study Code backend on port ' + PORT));
