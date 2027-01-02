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
  const btn = (href: string, label: string, primary = false) =>
    `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 16px;border-radius:3px;font:700 14px Arial;text-decoration:none;${primary ? "background:#d9806c;color:#1d1a17" : "border:2px solid #1d1a17;color:#1d1a17"}">${label}</a>`;
  const row = (k: string, v: string) =>
    v ? `<tr><td style="padding:6px 14px 6px 0;font:600 12px Arial;letter-spacing:.1em;text-transform:uppercase;color:#5b524a;vertical-align:top">${k}</td><td style="padding:6px 0;font:15px/1.45 Arial;color:#1d1a17">${esc(v)}</td></tr>` : "";
  const html = `<div style="background:#f3ecd8;padding:28px"><div style="max-width:600px;margin:0 auto;background:#faf5e6;border:1.5px solid #ddd2b8;padding:26px">
  <p style="margin:0 0 16px;padding:10px 14px;background:#1d1a17;color:#f3ecd8;font:700 13px/1.4 Arial;letter-spacing:.06em;text-transform:uppercase">Practice knock. Sam is a sample creator, so no one is waiting on you.</p>
  <p style="font:900 22px Arial;margin:0 0 14px">Knock, knock.</p>
  <p style="font:16px/1.5 Arial;margin:0 0 16px">Hi ${esc(first)}, someone's stuck on something you know. Here's their knock:</p>
  <table style="border-left:6px solid #d9806c;background:#f3ecd8;padding:10px 16px;width:100%">
  ${row("From", "Sam (sample creator)")}${row("Building", "A pop-up coffee cart for Ghent")}${row("Stuck on", stuck)}${row("Asking for", "A 20-minute call")}${row("Needs it by", "No rush")}${row("Matched on", matched.join(", "))}
  </table>
  <p style="font:600 15px/1.5 Arial;margin:20px 0 12px">Can you help? Tap one:</p>
  ${btn(`${SITE}/knock/?result=practice-reply`, "I've got this", true)}${btn(`${SITE}/knock/?result=practice-pass`, "Pass")}
  <p style="font:13px/1.5 Arial;color:#5b524a;margin:4px 0 0">"I've got this" opens a reply in your email and uses one door. "Pass" lets the creator know kindly, so they can knock on someone else. In a real knock, hitting reply on this email reaches the creator directly.</p>
  <p style="font:13px/1.5 Arial;color:#5b524a;margin:16px 0 0">In a real knock you'd also see how many of your ${kh.doors ?? 1} door${(kh.doors ?? 1) > 1 ? "s" : ""} are left this month. This practice one doesn't use any.</p>
  </div></div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
      to: [user.email],
      subject: `[Practice] Sam knocked: ${stuck}`,
      html,
    }),
  });
  if (!r.ok) return json({ error: "The practice knock didn't go out. Try again in a minute." }, 502);
  await db.from("keyholders").update({ last_practice_at: new Date().toISOString() }).eq("id", user.id);
  return json({ ok: true, to: user.email });
});
