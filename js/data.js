// Pluggable data layer. Every provider implements:
//   ready        -> boolean (can we read/write?)
//   list({before, limit}) -> Promise<{entries:[{id,name,message,photoUrl,createdAt}], more:boolean}>
//   create({name, message, photo:Blob|null}) -> Promise<entry>
// To move to another backend (Firebase, Cloudflare D1/R2, ...) add a provider here.
(function () {
  const cfg = window.TREENET_CONFIG;

  function timeoutFetch(url, opts, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 25000);
    return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
  }

  // ---------- Supabase (REST only, no SDK, to keep the page tiny) ----------
  function supabase() {
    const base = cfg.supabaseUrl.replace(/\/$/, "");
    const headers = { apikey: cfg.supabaseAnonKey };
    if (!/^sb_publishable_/.test(cfg.supabaseAnonKey)) headers.Authorization = "Bearer " + cfg.supabaseAnonKey; // legacy anon JWT; new publishable keys go in apikey only
    const pub = (p) => base + "/storage/v1/object/public/" + cfg.bucket + "/" + p;
    const toEntry = (r) => ({
      id: r.id, name: r.name || "", message: r.message || "",
      photoUrl: r.photo_path ? pub(r.photo_path) : "", createdAt: r.created_at
    });
    return {
      ready: true,
      async list({ before, limit }) {
        let q = base + "/rest/v1/entries?select=id,name,message,photo_path,created_at&order=created_at.desc&limit=" + (limit + 1);
        if (before) q += "&created_at=lt." + encodeURIComponent(before);
        const res = await timeoutFetch(q, { headers }, 20000);
        if (!res.ok) throw new Error("Could not load entries (" + res.status + ")");
        const rows = await res.json();
        return { entries: rows.slice(0, limit).map(toEntry), more: rows.length > limit };
      },
      async create({ name, message, photo }) {
        let photoPath = null;
        if (photo) {
          const ext = photo.type === "image/webp" ? "webp" : "jpg";
          const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
          photoPath = new Date().toISOString().slice(0, 7) + "/" + id + "." + ext;
          const up = await timeoutFetch(base + "/storage/v1/object/" + cfg.bucket + "/" + photoPath, {
            method: "POST",
            headers: Object.assign({ "Content-Type": photo.type, "x-upsert": "false", "cache-control": "max-age=31536000" }, headers),
            body: photo
          }, 60000);
          if (!up.ok) throw new Error("Photo upload failed (" + up.status + ")");
        }
        const res = await timeoutFetch(base + "/rest/v1/entries", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json", Prefer: "return=minimal" }, headers),
          body: JSON.stringify({ name: name || null, message: message || "", photo_path: photoPath })
        }, 20000);
        if (!res.ok) throw new Error("Could not save entry (" + res.status + ")");
        return { id: "new-" + Date.now(), name, message, photoUrl: photo ? URL.createObjectURL(photo) : "", createdAt: new Date().toISOString() };
      }
    };
  }

  // ---------- Local (dev/testing only: ?store=local, keeps entries in THIS browser) ----------
  function local() {
    const KEY = "treenet-local-dev";
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
    const toDataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    return {
      ready: true, devOnly: true,
      async list({ before, limit }) {
        let all = read().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        if (before) all = all.filter((e) => e.createdAt < before);
        return { entries: all.slice(0, limit), more: all.length > limit };
      },
      async create({ name, message, photo }) {
        const e = { id: "l" + Date.now(), name, message, photoUrl: photo ? await toDataUrl(photo) : "", createdAt: new Date().toISOString() };
        const all = read(); all.push(e); localStorage.setItem(KEY, JSON.stringify(all));
        return e;
      }
    };
  }

  const none = { ready: false, async list() { return { entries: [], more: false }; }, async create() { throw new Error("The logbook isn't connected yet."); } };

  const forced = new URLSearchParams(location.search).get("store");
  let provider = none;
  if (forced === "local") provider = local();
  else if (cfg.provider === "supabase" && cfg.supabaseUrl && cfg.supabaseAnonKey) provider = supabase();
  window.TreenetData = provider;
})();
