// Key/value storage. On Netlify: Netlify Blobs (strong consistency). Locally (CTA_LOCAL_STORE=dir): JSON files.
import { promises as fs } from 'node:fs';
import path from 'node:path';

function fileStore(dir) {
  const fp = (key) => path.join(dir, key.split('/').map(encodeURIComponent).join('/') + '.json');
  return {
    async get(key) { try { return JSON.parse(await fs.readFile(fp(key), 'utf8')); } catch { return null; } },
    async set(key, val) { await fs.mkdir(path.dirname(fp(key)), { recursive: true }); await fs.writeFile(fp(key), JSON.stringify(val)); },
    async setNew(key, val) { await fs.mkdir(path.dirname(fp(key)), { recursive: true }); try { await fs.writeFile(fp(key), JSON.stringify(val), { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; } },   // atomic like Blobs onlyIfNew
    async del(key) { await fs.rm(fp(key), { force: true }); },
    async list(prefix) {
      const base = path.join(dir, ...prefix.split('/').filter(Boolean).map(encodeURIComponent));
      const out = [];
      const walk = async (d, rel) => {
        let ents = []; try { ents = await fs.readdir(d, { withFileTypes: true }); } catch { return; }
        for (const e of ents) { const r = rel ? rel + '/' + decodeURIComponent(e.name) : decodeURIComponent(e.name); if (e.isDirectory()) await walk(path.join(d, e.name), r); else if (e.name.endsWith('.json')) out.push(r.slice(0, -5)); }
      };
      await walk(base, '');
      const p = prefix.endsWith('/') ? prefix : prefix + '/';
      return out.map((k) => p + k);
    },
  };
}

let blobsMod = null;
async function blobStore() {
  const { getStore } = blobsMod || (blobsMod = await import('@netlify/blobs'));
  const s = getStore({ name: 'cta', consistency: 'strong' });
  return {
    async get(key) { return (await s.get(key, { type: 'json' })) ?? null; },
    async set(key, val) { await s.setJSON(key, val); },
    async setNew(key, val) { const r = await s.setJSON(key, val, { onlyIfNew: true }); return r ? r.modified !== false : true; },
    async del(key) { await s.delete(key); },
    async list(prefix) { const { blobs } = await s.list({ prefix: prefix.endsWith('/') ? prefix : prefix + '/' }); return blobs.map((b) => b.key); },
  };
}

// The local file store is reused; the Blobs store is made fresh for every request, because Netlify gives each
// invocation its own short-lived access token. Caching it in a warm function made every call fail once the
// first token expired ("Failed to decode token: Token expired").
let local = null;
export async function getDB() {
  if (process.env.CTA_LOCAL_STORE) return local || (local = fileStore(process.env.CTA_LOCAL_STORE));
  return blobStore();
}
