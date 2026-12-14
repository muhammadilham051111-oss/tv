// Vercel Serverless Function: /api/feedback
// Password admin diambil dari Environment Variable Vercel: ADMIN_PASSWORD
// Tidak pernah tertulis di HTML / JavaScript frontend!

let memoryReports = [];

async function getReports() {
  // Jika Vercel KV / Upstash Redis dikonfigurasi di Environment Variables, gunakan itu agar permanen
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (kvUrl && kvToken) {
    try {
      const res = await fetch(`${kvUrl}/lrange/ilhamtv_reports/0/199`, {
        headers: { Authorization: `Bearer ${kvToken}` }
      });
      const data = await res.json();
      if (Array.isArray(data.result)) {
        return data.result.map((item) => {
          try { return JSON.parse(item); } catch { return null; }
        }).filter(Boolean);
      }
    } catch (e) {
      console.error('KV Read Error:', e);
    }
  }
  return memoryReports;
}

async function saveReport(report) {
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (kvUrl && kvToken) {
    try {
      await fetch(`${kvUrl}/lpush/ilhamtv_reports`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kvToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([JSON.stringify(report)])
      });
      await fetch(`${kvUrl}/ltrim/ilhamtv_reports/0/199`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${kvToken}` }
      });
      return true;
    } catch (e) {
      console.error('KV Write Error:', e);
    }
  }

  memoryReports.unshift(report);
  if (memoryReports.length > 200) memoryReports.pop();
  return true;
}

async function clearReports() {
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const kvToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  if (kvUrl && kvToken) {
    try {
      await fetch(`${kvUrl}/del/ilhamtv_reports`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${kvToken}` }
      });
    } catch (e) {
      console.error('KV Delete Error:', e);
    }
  }
  memoryReports = [];
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-password');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // POST: Terima laporan otomatis saat channel error atau feedback manual dari penonton
  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const { type, channelName, channelUrl, message } = body;

      if (!message && !channelName) {
        return res.status(400).json({ ok: false, error: 'Data laporan tidak lengkap' });
      }

      const report = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        type: type === 'auto_error' ? 'AUTO ERROR TV' : 'FEEDBACK USER',
        channelName: String(channelName || 'Umum').slice(0, 100),
        channelUrl: String(channelUrl || '-').slice(0, 300),
        message: String(message || 'Stream gagal dimuat / offline').slice(0, 500),
        time: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
      };

      await saveReport(report);
      return res.status(200).json({ ok: true, report });
    } catch (err) {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan laporan' });
    }
  }

  // GET / DELETE: Khusus Admin (Wajib mencocokkan ADMIN_PASSWORD di server)
  const serverPassword = process.env.ADMIN_PASSWORD;
  if (!serverPassword) {
    return res.status(500).json({
      ok: false,
      error: 'ADMIN_PASSWORD belum diatur di Environment Variables Vercel!'
    });
  }

  const clientPassword = req.headers['x-admin-password'] || '';
  if (clientPassword !== serverPassword) {
    return res.status(401).json({ ok: false, error: 'Password admin salah!' });
  }

  if (req.method === 'GET') {
    const reports = await getReports();
    return res.status(200).json({
      ok: true,
      persistent: Boolean(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL),
      reports
    });
  }

  if (req.method === 'DELETE') {
    await clearReports();
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ ok: false, error: 'Method tidak didukung' });
}
