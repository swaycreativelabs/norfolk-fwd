// practice-knock: emails a signed-in key-holder a sample knock, so they can see exactly what a real one
// looks like and try both buttons. No creator is involved, nothing is saved as a knock, no door is used.
//
// Deploy with "Verify JWT" OFF; the function checks the caller's sign-in token itself.
// Uses RESEND_API_KEY and KNOCK_FROM (optional), same as send-knock.
import { createClient } from "npm:@supabase/supabase-js@2";

function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) { try { const k = JSON.parse(keys); if (k.default) return k.default; } catch { /* fall through */ } }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const SITE = Deno.env.get("SITE_URL") ?? "https://norfolkfwd.com";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const WAIT_MIN = 10; // one practice knock per key-holder every 10 minutes

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
  const { data: who } = await db.auth.getUser(token);
  const user = who?.user;
  if (!user?.email) return json({ error: "Sign in first." }, 401);

  const { data: kh } = await db.from("keyholders").select("full_name, mazes, doors, last_practice_at").eq("id", user.id).maybeSingle();
  if (!kh) return json({ error: "Save your profile first." }, 409);
  if (kh.last_practice_at && Date.now() - new Date(kh.last_practice_at).getTime() < WAIT_MIN * 60e3)
    return json({ error: "One just went out. Check your email (and spam)." }, 429);

  const first = String(kh.full_name ?? "").trim().split(/\s+/)[0] || "there";
  const matched = (kh.mazes ?? []).slice(0, 2);
  const stuck = "Which permits a mobile coffee cart needs in Norfolk";
  const reply = `${SITE}/knock/?result=practice-reply`, pass = `${SITE}/knock/?result=practice-pass`;
  const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#222;max-width:560px">
  <p style="color:#666;font-size:13px">[Practice knock: Sam is a sample creator, so no one is waiting on you.]</p>
  <p>Hi ${esc(first)},</p>
  <p>Sam found you on Norfolk FWD and is stuck on something you know. Here's their knock:</p>
  <div style="margin:16px 0;padding-left:14px;border-left:3px solid #d9806c">
  <p style="margin:0 0 8px"><b>Building:</b> A pop-up coffee cart for Ghent</p>
  <p style="margin:0 0 8px"><b>Stuck on:</b> ${esc(stuck)}</p>
  <p style="margin:0 0 8px"><b>Asking for:</b> A 20-minute call</p>
  <p style="margin:0 0 8px"><b>Needs it by:</b> No rush</p>
  ${matched.length ? `<p style="margin:0 0 8px"><b>Matched on:</b> ${esc(matched.join(", "))}</p>` : ""}
  </div>
  <p>Can you help?<br><a href="${reply}">I've got this</a> &nbsp;·&nbsp; <a href="${pass}">Pass</a></p>
  <p style="color:#666;font-size:13px">In a real knock, "I've got this" opens a reply to the creator and uses one of your doors, and "Pass" lets them know kindly. This practice one doesn't use a door.</p>
  <p style="color:#666;font-size:13px">Norfolk FWD</p>
  </div>`;
  const text = `[Practice knock: Sam is a sample creator, so no one is waiting on you.]\n\nHi ${first},\n\nSam found you on Norfolk FWD and is stuck on something you know.\n\nBuilding: A pop-up coffee cart for Ghent\nStuck on: ${stuck}\nAsking for: A 20-minute call\nNeeds it by: No rush\n\nI've got this: ${reply}\nPass: ${pass}\n\nNorfolk FWD`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
      to: [user.email],
      subject: `[Practice] Sam knocked: ${stuck}`,
      html, text,
    }),
  });
  if (!r.ok) return json({ error: "The practice knock didn't go out. Try again in a minute." }, 502);
  await db.from("keyholders").update({ last_practice_at: new Date().toISOString() }).eq("id", user.id);
  return json({ ok: true, to: user.email });
});
