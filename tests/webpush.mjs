// Web Push: our hand-written RFC 8291 encryption and RFC 8292 VAPID JWT are
// checked against an INDEPENDENT implementation using node:crypto, then the
// whole path (customer books → staff device gets a push) runs end to end.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { createD1, nextWeekday } from './_d1.mjs';
import { encryptPayload, vapidHeader, getVapid, b64u, fromB64u } from '../functions/lib/webpush.js';

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const worker = (await import('../dist/worker/index.js')).default;

// --- a fake browser push subscription (what PushManager.subscribe returns)
function fakeBrowser() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ecdh, auth, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } };
}
// --- RFC 8291 decryption with node:crypto only (independent of webpush.js)
function decrypt(browser, body) {
  const buf = Buffer.from(body);
  const salt = buf.subarray(0, 16);
  const rs = buf.readUInt32BE(16);
  const idlen = buf[20];
  const asPublic = buf.subarray(21, 21 + idlen);
  const cipher = buf.subarray(21 + idlen);
  assert.equal(rs, 4096);
  const shared = browser.ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), browser.ecdh.getPublicKey(), asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, browser.auth, info, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
  return plain.subarray(0, plain.length - 1).toString('utf8');
}
function verifyVapid(header, publicKeyB64u, endpoint) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.ok(m, header);
  assert.equal(m[2], publicKeyB64u);
  const [h, p, s] = m[1].split('.');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(fromB64u(publicKeyB64u).slice(1, 33)), y: b64u(fromB64u(publicKeyB64u).slice(33)) }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(fromB64u(s))), 'ES256 signature');
  const claims = JSON.parse(Buffer.from(fromB64u(p)).toString());
  assert.equal(claims.aud, new URL(endpoint).origin);
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600);
  assert.ok(/^(https:|mailto:)/.test(claims.sub));
}

// 1. Encryption round trip + VAPID signature
{
  const b = fakeBrowser();
  const msg = JSON.stringify({ title: 'Web予約が入りました', body: '11/27（金） 10:00' });
  assert.equal(decrypt(b, await encryptPayload(msg, b.keys.p256dh, b.keys.auth)), msg);
  const db = createD1(schema);
  const vapid = await getVapid({ DB: db });
  assert.equal(fromB64u(vapid.publicKey).length, 65);
  assert.deepEqual(await getVapid({ DB: db }), vapid, 'key pair is generated once and reused');
  verifyVapid(await vapidHeader('https://web.push.apple.com/QGuQyavXutnMH', vapid, 'https://x.test'), vapid.publicKey, 'https://web.push.apple.com/QGuQyavXutnMH');
  console.log('PASS: push encryption decrypts (RFC 8291) and the VAPID JWT verifies (RFC 8292)');
}

// 2. End to end: staff subscribes, customer books / changes / cancels → pushes
{
  const db = createD1(schema);
  db.raw.prepare("UPDATE settings SET value=? WHERE key='business_hours'").run(JSON.stringify(Object.fromEntries([0,1,2,3,4,5,6].map(d => [d, ['10:00', '19:00']]))));
  db.raw.prepare('INSERT INTO sessions(token,expires_at) VALUES(?,?)').run('staff', Date.now() + 3600e3);
  const pending = [];
  const ctx = { waitUntil: p => pending.push(p), passThroughOnException() {} };
  const ASSETS = { fetch: () => new Response('asset') };
  let ip = 0;
  const call = (path, body, admin) => worker.fetch(new Request('https://clinic.example' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', 'CF-Connecting-IP': `203.0.113.${++ip}`, ...(admin ? { Cookie: 'session=staff' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), { DB: db, ASSETS }, ctx);
  const settle = async () => { await Promise.all(pending.splice(0)); };

  // Fake push services
  const sent = [];
  let gone = new Set();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://push.example/')) {
      sent.push({ url: String(url), headers: init.headers, body: init.body });
      return new Response('', { status: gone.has(String(url)) ? 410 : 201 });
    }
    return realFetch(url, init);
  };

  try {
    assert.equal((await call('/api/admin/push')).status, 401, 'staff only');
    const info = await (await call('/api/admin/push', null, true)).json();
    assert.equal(info.devices, 0);
    const phone = fakeBrowser(), tablet = fakeBrowser();
    for (const [b, id, lang] of [[phone, 'phone', 'ja'], [tablet, 'tablet', 'zh']]) {
      const r = await call('/api/admin/push', { action: 'subscribe', lang, label: id, subscription: { endpoint: `https://push.example/${id}`, keys: b.keys } }, true);
      assert.equal(r.status, 200, await r.clone().text());
    }
    assert.equal((await call('/api/admin/push', { action: 'subscribe', subscription: { endpoint: 'http://evil.test/x', keys: phone.keys } }, true)).status, 400);
    assert.equal((await (await call('/api/admin/push', null, true)).json()).devices, 2);

    // test notification to one device
    const t = await call('/api/admin/push', { action: 'test', endpoint: 'https://push.example/phone' }, true);
    assert.equal(t.status, 200);
    assert.equal(sent.length, 1);
    assert.equal(JSON.parse(decrypt(phone, sent[0].body)).title, 'テスト通知');
    verifyVapid(sent[0].headers.Authorization, info.publicKey, 'https://push.example/phone');
    assert.equal(sent[0].headers['Content-Encoding'], 'aes128gcm');
    sent.length = 0;

    // customer books
    const D = nextWeekday(3);
    const r = await call('/api/reserve', { date: D, time: '15:10', name: '秘密 花子', phone: '090-1111-2222', note: '腰痛' });
    assert.equal(r.status, 200, await r.clone().text());
    await settle();
    assert.equal(sent.length, 2, 'both devices');
    const byUrl = Object.fromEntries(sent.map(s => [s.url, s]));
    const ja = JSON.parse(decrypt(phone, byUrl['https://push.example/phone'].body));
    const zh = JSON.parse(decrypt(tablet, byUrl['https://push.example/tablet'].body));
    assert.equal(ja.title, 'Web予約が入りました');
    assert.equal(zh.title, '有新的网上预约');
    assert.match(ja.body, /15:10/);
    assert.equal(ja.url, `/admin.html?date=${D}`);
    for (const m of [ja, zh]) {
      const all = JSON.stringify(m);
      assert.ok(!all.includes('秘密') && !all.includes('花子') && !all.includes('090') && !all.includes('腰痛'), 'no customer data in a push: ' + all);
      assert.ok(!all.includes('通常'), 'menu named only when several are offered');
    }
    sent.length = 0;

    // customer moves it
    const v = await call('/api/manage', { action: 'update', original: { date: D, time: '15:10', name: '秘密 花子', phone: '090-1111-2222' }, date: D, time: '16:20', name: '秘密 花子', phone: '090-1111-2222', extensionMinutes: 0, note: '' });
    assert.equal(v.status, 200, await v.clone().text());
    await settle();
    const moved = JSON.parse(decrypt(phone, sent.find(s => s.url.endsWith('/phone')).body));
    assert.equal(moved.title, 'Web予約の日時が変更されました');
    assert.match(moved.body, /15:10 → .*16:20/);
    sent.length = 0;

    // a device that was removed (410) is forgotten; customer cancels
    gone.add('https://push.example/tablet');
    const c = await call('/api/manage', { action: 'cancel', date: D, time: '16:20', name: '秘密 花子', phone: '090-1111-2222' });
    assert.equal(c.status, 200, await c.clone().text());
    await settle();
    assert.equal(JSON.parse(decrypt(phone, sent.find(s => s.url.endsWith('/phone')).body)).title, 'Web予約がキャンセルされました');
    assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n, 1, '410 → subscription deleted');
    sent.length = 0;

    // staff's own booking does not push
    const s = await call('/api/admin/reserve', { date: D, time: '11:00', name: 'スタッフ入力' }, true);
    assert.equal(s.status, 200, await s.clone().text());
    await settle();
    assert.equal(sent.length, 0, 'no push for staff entries');

    // unsubscribe
    await call('/api/admin/push', { action: 'unsubscribe', endpoint: 'https://push.example/phone' }, true);
    assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('PASS: Web booking / change / cancel push to staff devices (no names), 410 cleans up, staff entries do not push');
}
