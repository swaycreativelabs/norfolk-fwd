/* Shared helpers for the Norfolk FWD directory pages. */
(function () {
  const C = window.FWD_CONFIG || {};
  const ready = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const db = ready ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  // Toggle chips: <div data-chips="skills"> holds buttons with aria-pressed.
  function chipButtons(key, list, selected) {
    return list.map((t) => `<button type="button" class="chip" data-key="${key}" data-v="${esc(t)}" aria-pressed="${selected.includes(t)}">${esc(t)}</button>`).join("");
  }
  function groupsHTML(key, groups, selected, order, cols) {
    const by = Object.fromEntries(groups);
    const names = order || groups.map((g) => g[0]);
    return `<div class="groups" style="grid-template-columns:repeat(${cols},1fr)">${names.map((h) =>
      `<div class="g"><h5>${esc(h)}</h5><div class="chips k-${key}">${chipButtons(key, by[h], selected)}</div></div>`).join("")}</div>`;
  }
  function picked(key, root = document) {
    return $$(`.chip[data-key="${key}"][aria-pressed="true"]`, root).map((b) => b.dataset.v);
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".chip[data-key]");
    if (!b || b.classList.contains("ro")) return;
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    b.dispatchEvent(new CustomEvent("chipchange", { bubbles: true }));
  });

  // Sign out from the top bar, on any page.
  document.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-signout]");
    if (!a) return;
    e.preventDefault();
    if (db) await db.auth.signOut();
    location.href = "/";
  });

  // "+ Add your own" that turns into a text box. onAdd(value) returns false to refuse.
  function addOwn(container, label, placeholder, onAdd) {
    const open = () => {
      container.innerHTML = `<span class="addbox"><input type="text" maxlength="32" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"><button type="button" class="btn sm">Add</button><button type="button" class="btn ghost sm" aria-label="Cancel">×</button></span>`;
      const i = $("input", container);
      const done = (save) => { const v = i.value.trim().replace(/\s+/g, " "); if (save && v) onAdd(v.charAt(0).toUpperCase() + v.slice(1)); closed(); };
      i.focus();
      i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); done(true); } if (e.key === "Escape") done(false); });
      $$("button", container)[0].onclick = () => done(true);
      $$("button", container)[1].onclick = () => done(false);
    };
    const closed = () => { container.innerHTML = `<button type="button" class="chip addown">${esc(label)}</button>`; $("button", container).onclick = open; };
    closed();
  }

  // Top bar. With no right-hand content, shows "Sign in", which becomes "My profile" once signed in.
  const sessionP = db ? db.auth.getSession().then(({ data }) => data.session).catch(() => null) : Promise.resolve(null);
  function header(tag, right = "") {
    const acct = !right && tag !== "Council";
    if (tag !== "Council") queueMicrotask(async () => {
      const s = await sessionP;
      if (!s) return;
      $$("[data-acct]").forEach((a) => { a.textContent = "My profile"; a.href = "/join/"; });
      $$("header.top .who").forEach((w) => { if (!w.querySelector("[data-signout]")) w.insertAdjacentHTML("beforeend", `<a class="acct out" href="#" data-signout>Sign out</a>`); });
    });
    const r = acct ? `<a class="acct" data-acct href="/signin/">Sign in</a>` : right;
    return `<header class="top"><div class="wrap"><a class="brand" href="/"><b>Norfolk</b><span class="fwd"><i>F</i><i>W</i><i>D</i></span></a><span class="tagx">${esc(tag)}</span><div class="who">${r}</div></div></header>`;
  }
  function notice(el, msg, err = false) { el.innerHTML = msg ? `<div class="notice ${err ? "err" : ""}" role="status">${msg}</div>` : ""; }

  // Footer sign-up on every page: for anyone curious, not just key-holders and gate-crashers.
  function footerSignup() {
    const f = document.querySelector("footer:not([data-nosignup]) .wrap");
    if (!f || f.querySelector(".fsign")) return;
    f.insertAdjacentHTML("afterbegin", `<form class="fsign" novalidate>
      <label for="fsEmail" class="fs-l">Get the occasional update on what Norfolk FWD is building</label>
      <div class="fs-row"><input type="email" id="fsEmail" placeholder="you@example.com" autocomplete="email" required>
      <button class="btn sm" type="submit">Keep me posted</button></div><p class="fs-m" role="status"></p></form>`);
    const form = f.querySelector(".fsign"), m = form.querySelector(".fs-m");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = form.querySelector("input").value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { m.textContent = "That email doesn't look right."; return; }
      if (!db) { m.textContent = "Almost ready. Try again soon."; return; }
      const { error } = await db.from("mailing_list").insert({ email, role: "other", source: "footer" });
      if (error && error.code !== "23505") { m.textContent = "That didn't go through. Try again in a minute."; return; }
      form.querySelector(".fs-row").hidden = true; m.textContent = "You're on the list. Thanks for caring about Norfolk.";
    });
  }
  function footerLinks() {
    document.querySelectorAll("footer .wrap").forEach((w) => {
      if (w.querySelector(".flinks")) return;
      w.insertAdjacentHTML("beforeend", ` · <a class="flinks" href="/privacy/">Privacy</a>`);
    });
  }
  function footerAll() { footerSignup(); footerLinks(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", footerAll); else footerAll();

  window.FWD = { C, ready, db, esc, $, $$, chipButtons, groupsHTML, picked, addOwn, header, notice };
})();
