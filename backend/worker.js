const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET,POST,OPTIONS" }
});
const code = () => "ARIA" + crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
const enc = (value) => btoa(String.fromCharCode(...new TextEncoder().encode(value))).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
async function signToken(payload, secret) {
  const data = enc(JSON.stringify(payload));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return data + "." + btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}
async function isAdmin(request, env) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  const [data, signature] = token.split(".");
  if (!data || !signature || !env.TOKEN_SECRET) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TOKEN_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const raw = Uint8Array.from(atob(signature.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((signature.length + 3) % 4)), c => c.charCodeAt(0));
  const valid = await crypto.subtle.verify("HMAC", key, raw, new TextEncoder().encode(data));
  if (!valid) return false;
  try { return JSON.parse(atob(data.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((data.length + 3) % 4))).exp > Date.now(); } catch { return false; }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return json({});
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] !== "api") return new Response("CASE-001 API", { status: 200 });

    if (parts[1] === "admin" && parts[2] === "rooms" && request.method === "POST") {
      if (!env.ADMIN_SECRET || request.headers.get("authorization") !== `Bearer ${env.ADMIN_SECRET}`) return json({ error: "دسترسی مدیر تأیید نشد." }, 401);
      const payload = await request.json();
      const roomCode = code();
      const id = env.ROOMS.idFromName(roomCode);
      const stub = env.ROOMS.get(id);
      const response = await stub.fetch("https://room.internal/init", {
        method: "POST", headers: { "content-type": "application/json", "x-case-admin": "1" },
        body: JSON.stringify({ roomCode, title: payload.title || "قتل در عمارت آریا", story: payload.story || "" })
      });
      return new Response(response.body, response);
    }

    if (parts[1] !== "rooms" || !parts[2]) return json({ error: "مسیر پیدا نشد." }, 404);
    const roomCode = parts[2].toUpperCase();
    const id = env.ROOMS.idFromName(roomCode);
    const stub = env.ROOMS.get(id);
    const adminAccess = await isAdmin(request, env);
    const forwarded = new Request(request);
    if (adminAccess) forwarded.headers.set("x-case-admin", "1");
    return stub.fetch(new Request("https://room.internal/" + parts.slice(3).join("/") + url.search, forwarded));
  }
};

export class CaseRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async read() { return (await this.ctx.storage.get("room")) || null; }
  async save(room) { await this.ctx.storage.put("room", room); }
  async fetch(request) {
    const url = new URL(request.url);
    const method = request.method;
    const admin = request.headers.get("x-case-admin") === "1";
    if (url.pathname === "/init" && method === "POST") {\n      if (!admin) return json({ error: "دسترسی مدیر لازم است." }, 401);
      if (await this.read()) return json({ error: "این کد اتاق قبلاً استفاده شده است." }, 409);
      const body = await request.json();
      const room = { roomCode: body.roomCode, title: body.title, story: body.story, status: "waiting", players: [], suspects: [], clues: [], announcements: [], votes: {}, createdAt: new Date().toISOString() };
      await this.save(room);
      return json({ roomCode: room.roomCode, title: room.title, status: room.status });
    }
    const room = await this.read();
    if (!room) return json({ error: "اتاق پیدا نشد." }, 404);
    if (url.pathname === "/state" && method === "GET") return json({ ...room, clues: room.clues.filter(c => c.released), votes: undefined });
    if (url.pathname === "/join" && method === "POST") {
      const body = await request.json();
      const nickname = String(body.nickname || "").trim().slice(0, 24);
      const playerId = String(body.playerId || crypto.randomUUID()).slice(0, 80);
      if (nickname.length < 2) return json({ error: "نام بازیکن باید حداقل دو حرف باشد." }, 400);
      let player = room.players.find(p => p.id === playerId);
      if (!player) { player = { id: playerId, nickname, joinedAt: new Date().toISOString() }; room.players.push(player); }
      else player.nickname = nickname;
      await this.save(room);
      return json({ playerId, roomCode: room.roomCode });
    }
    if (url.pathname === "/vote" && method === "POST") {
      const body = await request.json();
      if (room.status !== "voting") return json({ error: "رأی‌گیری فعال نیست." }, 409);
      if (!room.players.some(p => p.id === body.playerId)) return json({ error: "بازیکن در اتاق نیست." }, 403);
      if (!room.suspects.some(s => s.id === body.suspectId)) return json({ error: "مظنون معتبر نیست." }, 400);
      room.votes[body.playerId] = body.suspectId;
      await this.save(room);
      return json({ ok: true });
    }
    if (!admin) return json({ error: "دسترسی مدیر لازم است." }, 401);
    if (method !== "POST") return json({ error: "روش درخواست پشتیبانی نمی‌شود." }, 405);
    const body = await request.json().catch(() => ({}));
    if (url.pathname === "/phase") {
      if (!["waiting", "investigation", "voting", "finished"].includes(body.status)) return json({ error: "مرحله نامعتبر است." }, 400);
      room.status = body.status;
    } else if (url.pathname === "/suspects") {
      if (room.suspects.length >= 5) return json({ error: "حداکثر پنج مظنون مجاز است." }, 400);
      if (!body.name || !String(body.name).trim()) return json({ error: "نام مظنون الزامی است." }, 400);
      room.suspects.push({ id: crypto.randomUUID(), name: String(body.name).trim().slice(0, 80), description: String(body.description || "").slice(0, 500) });
    } else if (url.pathname === "/clues") {
      if (!body.title || !body.text) return json({ error: "عنوان و متن سرنخ الزامی است." }, 400);
      room.clues.push({ id: crypto.randomUUID(), title: String(body.title).slice(0, 120), text: String(body.text).slice(0, 3000), released: false });
    } else if (url.pathname.startsWith("/clues/") && url.pathname.endsWith("/release")) {
      const clueId = url.pathname.split("/")[2];
      const clue = room.clues.find(c => c.id === clueId);
      if (!clue) return json({ error: "سرنخ پیدا نشد." }, 404);
      clue.released = true;
    } else if (url.pathname === "/announcements") {
      if (!body.text) return json({ error: "متن اطلاعیه الزامی است." }, 400);
      room.announcements.unshift({ id: crypto.randomUUID(), text: String(body.text).slice(0, 1000), createdAt: new Date().toISOString() });
    } else if (url.pathname === "/players/remove") {
      room.players = room.players.filter(p => p.id !== body.playerId);
      delete room.votes[body.playerId];
    } else return json({ error: "عملیات ناشناخته است." }, 404);
    await this.save(room);
    return json({ ok: true, room });
  }
}
