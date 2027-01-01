// knock-action: the two buttons in a knock email.
//   "I've got this" (a=reply): marks the knock picked up, then opens the key-holder's email app
//                              with a reply to the creator already addressed (via norfolkfwd.com/knock).
//   "Pass"          (a=pass):  marks it passed and emails the creator a kind note to knock on someone else.
// GET ...?k=<id>&t=<token>&info=1 returns the reply details as JSON for the /knock page (token-guarded).
// Deploy with "Verify JWT" turned OFF: it's opened from an email link, and the secret token guards it.

import { createClient } from "npm:@supabase/supabase-js@2";

// Server-only key: new-style secret key if the project has one, else the legacy service_role key.
function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) { try { const k = JSON.parse(keys); if (k.default) return k.default; } catch { /* fall through */ } }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

const SITE = Deno.env.get("SITE_URL") ?? "https://norfolkfwd.com";
const FROM = Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>";
const STATUS: Record<string, string> = { reply: "replied", pass: "passed", decline: "declined" };
const CORS = { "Access-Control-Allow-Origin": SITE, "Content-Type": "application/json" };
const uuid = /^[0-9a-f-]{36}$/i;
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const id = u.searchParams.get("k") ?? "";
  const token = u.searchParams.get("t") ?? "";
  const a = u.searchParams.get("a") ?? "";
  const info = u.searchParams.has("info");
  const go = (q: string) => Response.redirect(`${SITE}/knock/?${q}`, 303);
  if (!uuid.test(id) || !uuid.test(token)) return info ? new Response("{}", { status: 400, headers: CORS }) : go("result=invalid");

  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());
  const { data: k } = await db.from("knocks")
    .select("id,status,action_token,creator_name,creator_email,stuck,keyholder_id").eq("id", id).maybeSingle();
  if (!k || k.action_token !== token) return info ? new Response("{}", { status: 404, headers: CORS }) : go("result=invalid");

  // The /knock page asks for the reply details after an "I've got this".
  if (info) {
    if (k.status !== "replied") return new Response("{}", { status: 409, headers: CORS });
    return new Response(JSON.stringify({ name: k.creator_name, email: k.creator_email, subject: `Re: ${k.stuck}` }), { headers: CORS });
  }

  if (!STATUS[a]) return go("result=invalid");
  if (k.status !== "sent") {
    // Tapping "I've got this" twice still opens the reply.
    return k.status === "replied" && a === "reply" ? go(`result=replied&k=${id}&t=${token}`) : go("result=already");
  }
  await db.from("knocks").update({ status: STATUS[a], acted_at: new Date().toISOString() }).eq("id", id);

  if (a === "reply") return go(`result=replied&k=${id}&t=${token}`);

  // Passed or declined: let the creator know kindly, so they can knock on someone else.
  const key = Deno.env.get("RESEND_API_KEY");
  if (key) {
    const first = String(k.creator_name ?? "").trim().split(/\s+/)[0] || "there";
    const html = `<div style="background:#f3ecd8;padding:28px"><div style="max-width:560px;margin:0 auto;background:#faf5e6;border:1.5px solid #ddd2b8;padding:24px;font:16px/1.55 Arial;color:#1d1a17">
      <p style="margin:0 0 12px">Hi ${esc(first)},</p>
      <p style="margin:0 0 12px">The key-holder you knocked on about <b>${esc(k.stuck)}</b> can't take this one right now. That's about timing, not your idea.</p>
      <p style="margin:0 0 18px">Your knock slot is free again. There are other people who've run this maze:</p>
      <a href="${SITE}/find/" style="display:inline-block;padding:11px 16px;border-radius:3px;background:#d9806c;color:#1d1a17;font:700 14px Arial;text-decoration:none">Find someone else</a>
      <p style="margin:18px 0 0;font-size:13px;color:#5b524a">Norfolk FWD · Sending the elevator back down</p></div></div>`;
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [k.creator_email], subject: "Your knock: let's find you someone else", html }),
    }).catch(() => {});
  }
  return go(`result=${STATUS[a]}`);
});
