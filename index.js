const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT || process.env.SERVER_PORT || '10260', 10);
const HTML_FILE = path.join(__dirname, 'lms sederhana SMP .html');

// Baca .env sederhana (KEY=VALUE) agar SUPABASE_URL dan SUPABASE_ANON_KEY terbaca
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) { /* .env opsional */ }

// Hanya URL dan anon key (kunci publik) yang dikirim ke browser
const SUPABASE_CONFIG_JS = 'window.SUPABASE_URL = ' + JSON.stringify(process.env.SUPABASE_URL || '') + ';\n' +
  'window.SUPABASE_ANON_KEY = ' + JSON.stringify(process.env.SUPABASE_ANON_KEY || '') + ';\n';

// File PWA: rute URL -> [nama file, content type]
const STATIC_FILES = {
  '/manifest.json': ['manifest.json', 'application/manifest+json; charset=utf-8'],
  '/sw.js': ['sw.js', 'application/javascript; charset=utf-8'],
  '/icon-192-v2.png': ['icon-192-v2.png', 'image/png'],
  '/icon-512-v2.png': ['icon-512-v2.png', 'image/png'],
  '/manifest-lms.json': ['manifest-lms.json', 'application/manifest+json; charset=utf-8'],
  '/sw-lms.js': ['sw-lms.js', 'application/javascript; charset=utf-8'],
};

// Admin: PIN dicek di server. Penulisan ke Supabase pakai service_role (tidak pernah dikirim ke browser)
const ADMIN_PIN = process.env.ADMIN_PIN || 'pgri2026';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 15000000) { reject(new Error('Data terlalu besar')); req.destroy(); }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

async function sbAdmin(method, pathQS, body, extraHeaders) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase belum dikonfigurasi');
  const r = await fetch(url + '/rest/v1/' + pathQS, {
    method,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(extraHeaders || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error('Supabase HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r;
}

async function handleAdmin(req, res, fn) {
  try {
    if ((req.headers['x-admin-pin'] || '') !== ADMIN_PIN) return sendJson(res, 401, { ok: false, error: 'PIN salah' });
    const raw = await readBody(req);
    const body = raw ? JSON.parse(raw) : {};
    sendJson(res, 200, await fn(body));
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String(err.message || err) });
  }
}

const MERGE = { Prefer: 'resolution=merge-duplicates,return=minimal' };

// ===== LMS sederhana: tugas, pengumuman, jawaban, absensi disimpan di tabel lms_data =====
function httpError(status, msg) { const e = new Error(msg); e.status = status; return e; }
function clip(v, n) { return String(v == null ? '' : v).slice(0, n); }

async function lmsGet(key) {
  const r = await sbAdmin('GET', 'lms_data?key=eq.' + key + '&select=value');
  const rows = await r.json();
  return rows[0] && Array.isArray(rows[0].value) ? rows[0].value : null;
}

async function lmsGetRaw(key) {
  const r = await sbAdmin('GET', 'lms_data?key=eq.' + key + '&select=value');
  const rows = await r.json();
  return rows[0] ? rows[0].value : null;
}

async function lmsSet(key, value) {
  await sbAdmin('POST', 'lms_data?on_conflict=key', [{ key, value, updated_at: new Date().toISOString() }], MERGE);
}

// Handler LMS: needPin true = wajib header x-admin-pin
async function handleLms(req, res, fn, needPin) {
  try {
    if (needPin && (req.headers['x-admin-pin'] || '') !== ADMIN_PIN) return sendJson(res, 401, { ok: false, error: 'PIN salah' });
    const raw = req.method === 'POST' ? await readBody(req) : '';
    const body = raw ? JSON.parse(raw) : {};
    sendJson(res, 200, await fn(body));
  } catch (err) {
    sendJson(res, err.status || 500, { ok: false, error: String(err.message || err) });
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/admin/materi' && req.method === 'POST') {
    return handleAdmin(req, res, async (body) => {
      if (!Array.isArray(body.modules)) throw new Error('modules harus berupa daftar');
      await sbAdmin('POST', 'pengaturan_app?on_conflict=key', [{ key: 'materi', value: { modules: body.modules }, updated_at: new Date().toISOString() }], MERGE);
      return { ok: true };
    });
  }

  if (urlPath === '/api/admin/reset' && req.method === 'POST') {
    return handleAdmin(req, res, async () => {
      await sbAdmin('DELETE', 'nilai_siswa?nama=not.is.null', null, { Prefer: 'return=minimal' });
      const version = Date.now();
      await sbAdmin('POST', 'pengaturan_app?on_conflict=key', [{ key: 'reset', value: { version }, updated_at: new Date().toISOString() }], MERGE);
      return { ok: true, version };
    });
  }

  // Publik: data tugas dan pengumuman untuk siswa
  if (urlPath === '/api/lms/data' && req.method === 'GET') {
    return handleLms(req, res, async () => {
      const [tasks, announcements, reset] = await Promise.all([lmsGet('tasks'), lmsGet('announcements'), lmsGetRaw('reset')]);
      return { ok: true, tasks, announcements, resetAt: reset && reset.at ? Number(reset.at) : 0 };
    }, false);
  }

  // Admin: baca semua jawaban dan absensi siswa
  if (urlPath === '/api/admin/lms' && req.method === 'GET') {
    return handleLms(req, res, async () => {
      const [submissions, attendance] = await Promise.all([lmsGet('submissions'), lmsGet('attendance')]);
      return { ok: true, submissions: submissions || [], attendance: attendance || [] };
    }, true);
  }

  // Admin: simpan tugas dan pengumuman
  if (urlPath === '/api/admin/lms' && req.method === 'POST') {
    return handleLms(req, res, async (body) => {
      if (body.tasks !== undefined && !Array.isArray(body.tasks)) throw httpError(400, 'tasks harus berupa daftar');
      if (body.announcements !== undefined && !Array.isArray(body.announcements)) throw httpError(400, 'announcements harus berupa daftar');
      if (Array.isArray(body.tasks)) await lmsSet('tasks', body.tasks);
      if (Array.isArray(body.announcements)) await lmsSet('announcements', body.announcements);
      return { ok: true };
    }, true);
  }

  // Siswa: kirim jawaban tugas
  if (urlPath === '/api/lms/submit' && req.method === 'POST') {
    return handleLms(req, res, async (b) => {
      const title = clip(b.title, 300).trim();
      const student = clip(b.student, 200).trim();
      if (!title || !student) throw httpError(400, 'Nama dan judul tugas wajib diisi');
      if (typeof b.fileData === 'string' && b.fileData.length > 4000000) throw httpError(400, 'Lampiran terlalu besar (maks 2.5 MB)');
      const entry = {
        type: 'Tugas',
        title,
        student,
        answer: clip(b.answer, 5000),
        fileName: b.fileName ? clip(b.fileName, 200) : null,
        fileData: typeof b.fileData === 'string' && b.fileData.startsWith('data:') ? b.fileData : null,
        timestamp: Date.now(),
        time: clip(b.time, 60),
      };
      const list = (await lmsGet('submissions')) || [];
      list.unshift(entry);
      await lmsSet('submissions', list);
      return { ok: true };
    }, false);
  }

  // Siswa: kirim absensi
  if (urlPath === '/api/lms/attendance' && req.method === 'POST') {
    return handleLms(req, res, async (b) => {
      const student = clip(b.student, 200).trim();
      if (!student) throw httpError(400, 'Nama siswa wajib diisi');
      const entry = {
        type: 'Absensi',
        student,
        status: clip(b.status, 20),
        note: clip(b.note, 300) || '-',
        timestamp: Date.now(),
        time: clip(b.time, 60),
      };
      const list = (await lmsGet('attendance')) || [];
      list.unshift(entry);
      await lmsSet('attendance', list);
      return { ok: true };
    }, false);
  }

  // Admin: reset data admin (tugas dan pengumuman). Riwayat siswa tidak ikut terhapus.
  if (urlPath === '/api/admin/lms/reset-admin' && req.method === 'POST') {
    return handleLms(req, res, async () => {
      await lmsSet('tasks', []);
      await lmsSet('announcements', []);
      await lmsSet('submissions', []);
      await lmsSet('attendance', []);
      return { ok: true };
    }, true);
  }

  // Admin: reset riwayat siswa (jawaban, absensi, dan riwayat di HP siswa). Tugas dan pengumuman tetap.
  if (urlPath === '/api/admin/lms/reset' && req.method === 'POST') {
    return handleLms(req, res, async () => {
      await lmsSet('submissions', []);
      await lmsSet('attendance', []);
      await lmsSet('reset', { at: Date.now() });
      return { ok: true };
    }, true);
  }

  if (urlPath === '/supabase-config.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(SUPABASE_CONFIG_JS);
  }

  if (STATIC_FILES[urlPath]) {
    const [file, type] = STATIC_FILES[urlPath];
    return fs.readFile(path.join(__dirname, file), (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  }

  if (urlPath !== '/' && urlPath !== '/index.html') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not Found');
  }
  fs.readFile(HTML_FILE, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Gagal membaca file HTML');
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server berjalan di port ${PORT}`);
});
