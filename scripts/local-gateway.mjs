// שער מקומי לבדיקות בלבד: מדמה את הכתובת האחת של Supabase
// (/auth/v1, /rest/v1, /storage/v1) מעל קונטיינרים מקומיים. לא נדרש לפריסה.
import http from 'node:http';
import crypto from 'node:crypto';

export const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-token-with-at-least-32-characters-long';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export function signKey(role) {
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ role, iss: 'supabase-local', iat: 1700000000, exp: 2000000000 });
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

const routes = { '/auth/v1': 9999, '/rest/v1': 3000, '/storage/v1': 5000 };
const PORT = Number(process.env.GATEWAY_PORT || 54321);

if (import.meta.url === `file://${process.argv[1]}`) {
  http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, X-Total-Count');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const prefix = Object.keys(routes).find((p) => req.url.startsWith(p));
    if (!prefix) { res.writeHead(404); return res.end(); }
    const up = http.request({ host: '127.0.0.1', port: routes[prefix], method: req.method,
      path: req.url.slice(prefix.length) || '/', headers: { ...req.headers, host: 'localhost' } }, (r) => {
      res.writeHead(r.statusCode, r.headers); r.pipe(res);
    });
    up.on('error', (e) => { res.writeHead(502); res.end(String(e)); });
    req.pipe(up);
  }).listen(PORT, () => {
    console.log(`gateway on http://localhost:${PORT}`);
    console.log(`anon key: ${signKey('anon')}`);
  });
}
