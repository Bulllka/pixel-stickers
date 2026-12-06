// Синхронізація спільних стікерів напряму між комп'ютерами (Hyperswarm, без сервера).
//
// Безпека: код стікера ніколи не передається в мережу. У DHT оголошується лише
// хеш-«тема», а кожен співрозмовник доводить знання коду через HMAC, прив'язаний
// до ключів саме цього з'єднання (канал уже зашифрований Noise). Хто не знає коду —
// не отримає й не змінить жодної справи.

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { StringDecoder } = require('node:string_decoder');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: без I, L, O, U
const CODE_LEN = 24; // 120 біт

function newCode() {
  const bytes = crypto.randomBytes(15);
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

// Код друга — «F» + 24 символи. Він відкриває канал дружби, через який
// програми самі передають одна одній запрошення до нових спільних стікерів.
const newFriendCode = () => 'F' + newCode();

function clean(input) {
  return String(input || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
}
const valid = (s) => s.length === CODE_LEN && [...s].every((c) => ALPHABET.includes(c));
const fix = (s) => s.replace(/O/g, '0').replace(/[IL]/g, '1');

// Повертає { kind: 'sticker' | 'friend', code } або null
function parseCode(input) {
  const s = clean(input);
  if (s.length === CODE_LEN + 1 && s[0] === 'F' && valid(fix(s.slice(1)))) return { kind: 'friend', code: 'F' + fix(s.slice(1)) };
  if (valid(fix(s))) return { kind: 'sticker', code: fix(s) };
  return null;
}

function normalizeCode(input) {
  const p = parseCode(input);
  return p && p.kind === 'sticker' ? p.code : null;
}

const prettyCode = (code) =>
  code.length === CODE_LEN + 1 ? 'F-' + code.slice(1).match(/.{1,4}/g).join('-') : code.match(/.{1,4}/g).join('-');
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const topicOf = (code) => sha('pixel-stickers/topic/v1/' + code);
const topicHex = (code) => topicOf(code).toString('hex');

class P2P extends EventEmitter {
  constructor() {
    super();
    this.swarm = null;
    this.topics = new Map(); // hex -> { key, discovery }
    this.peers = new Set();
    this.name = 'Гравець';
  }

  _ensure() {
    if (this.swarm) return;
    const Hyperswarm = require('hyperswarm');
    this.swarm = new Hyperswarm();
    this.swarm.on('connection', (sock) => this._onConn(sock));
  }

  setName(name) {
    this.name = String(name || '').trim().slice(0, 24) || 'Гравець';
    for (const p of this.peers) this._write(p, { t: 'hello', name: this.name });
  }

  join(code) {
    const hex = topicHex(code);
    if (this.topics.has(hex)) return hex;
    this._ensure();
    const discovery = this.swarm.join(topicOf(code), { server: true, client: true });
    this.topics.set(hex, { key: sha('pixel-stickers/auth/v1/' + code), discovery });
    for (const p of this.peers) this._sendAuth(p, hex);
    return hex;
  }

  leave(hex) {
    const t = this.topics.get(hex);
    if (!t) return;
    this.topics.delete(hex);
    Promise.resolve(t.discovery.destroy()).catch(() => {});
    for (const p of this.peers) {
      if (p.authed.delete(hex)) this._write(p, { t: 'leave', topic: hex });
    }
  }

  peerNames(hex) {
    return [...this.peers].filter((p) => p.authed.has(hex)).map((p) => p.name);
  }

  broadcast(hex, state) {
    for (const p of this.peers) if (p.authed.has(hex)) this._write(p, { t: 'state', topic: hex, state });
  }

  sendTo(peer, hex, state) {
    if (peer.authed.has(hex)) this._write(peer, { t: 'state', topic: hex, state });
  }

  // Довільні повідомлення в межах теми (запрошення від друзів тощо)
  broadcastMsg(hex, msg) {
    for (const p of this.peers) if (p.authed.has(hex)) this._write(p, { t: 'msg', topic: hex, msg });
  }

  sendMsg(peer, hex, msg) {
    if (peer.authed.has(hex)) this._write(peer, { t: 'msg', topic: hex, msg });
  }

  async destroy() {
    if (this.swarm) await this.swarm.destroy().catch(() => {});
    this.swarm = null;
  }

  // ---------- з'єднання ----------

  _onConn(sock) {
    const peer = { sock, name: 'Друг', authed: new Set(), replied: new Set(), buf: '' };
    const decoder = new StringDecoder('utf8');
    this.peers.add(peer);

    sock.on('data', (chunk) => {
      peer.buf += decoder.write(chunk);
      if (peer.buf.length > 8 * 1024 * 1024) return sock.destroy();
      let i;
      while ((i = peer.buf.indexOf('\n')) >= 0) {
        const line = peer.buf.slice(0, i);
        peer.buf = peer.buf.slice(i + 1);
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg && typeof msg === 'object') this._onMsg(peer, msg);
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => {
      this.peers.delete(peer);
      for (const hex of peer.authed) this.emit('peers', hex);
    });

    this._write(peer, { t: 'hello', name: this.name });
    for (const hex of this.topics.keys()) this._sendAuth(peer, hex);
  }

  _write(peer, msg) {
    try {
      if (!peer.sock.destroyed) peer.sock.write(JSON.stringify(msg) + '\n');
    } catch {}
  }

  _mac(key, a, b) {
    return crypto.createHmac('sha256', key).update(Buffer.concat([a, b])).digest();
  }

  _sendAuth(peer, hex) {
    const t = this.topics.get(hex);
    if (!t) return;
    const mac = this._mac(t.key, peer.sock.publicKey, peer.sock.remotePublicKey);
    this._write(peer, { t: 'auth', topic: hex, mac: mac.toString('hex') });
  }

  _onMsg(peer, m) {
    const hex = typeof m.topic === 'string' ? m.topic : null;
    switch (m.t) {
      case 'hello':
        peer.name = String(m.name || '').trim().slice(0, 24) || 'Друг';
        for (const h of peer.authed) this.emit('peers', h);
        break;

      case 'auth': {
        const t = hex && this.topics.get(hex);
        if (!t || typeof m.mac !== 'string' || peer.authed.has(hex)) return;
        const expect = this._mac(t.key, peer.sock.remotePublicKey, peer.sock.publicKey);
        const got = Buffer.from(m.mac, 'hex');
        if (got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return;
        peer.authed.add(hex);
        // друг міг пропустити наш auth, якщо приєднався до теми пізніше — відповідаємо ще раз
        if (!peer.replied.has(hex)) {
          peer.replied.add(hex);
          this._sendAuth(peer, hex);
        }
        this.emit('authed', hex, peer);
        this.emit('peers', hex);
        break;
      }

      case 'state':
        if (hex && peer.authed.has(hex)) this.emit('state', hex, m.state);
        break;

      case 'msg':
        if (hex && peer.authed.has(hex) && m.msg && typeof m.msg === 'object') this.emit('msg', hex, m.msg, peer);
        break;

      case 'leave':
        if (hex && peer.authed.delete(hex)) {
          peer.replied.delete(hex);
          this.emit('peers', hex);
        }
        break;
    }
  }
}

module.exports = { P2P, newCode, newFriendCode, parseCode, normalizeCode, prettyCode, topicHex };
