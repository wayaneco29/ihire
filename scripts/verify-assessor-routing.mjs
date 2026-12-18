import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const env = Object.fromEntries(
  [...readFileSync(".env.local", "utf8").matchAll(/^([A-Z_]+)\s*=\s*(.*)$/gm)]
    .map((match) => [match[1], match[2].trim().replace(/^["']|["']$/g, "")]),
);
assert(["localhost", "127.0.0.1"].includes(new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname));
const appUrl = "http://localhost:3000";
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const email = `phase6-route-${crypto.randomUUID()}@example.invalid`;
const password = `P6!${crypto.randomUUID()}aA`;
let userId;

try {
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "DIVISION_ASSESSOR" },
  });
  assert.ifError(createError);
  userId = created.user.id;
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("id, role, is_active").eq("id", userId).single();
  assert.ifError(profileError);
  assert.equal(profile.role, "DIVISION_ASSESSOR");

  let cookies = [];
  const session = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: { getAll: () => cookies, setAll: (entries) => { cookies = entries; } },
  });
  const { error: signInError } = await session.auth.signInWithPassword({ email, password });
  assert.ifError(signInError);
  const cookie = cookies.map((entry) => `${entry.name}=${entry.value}`).join("; ");
  const request = (path) => fetch(`${appUrl}${path}`, { headers: { cookie }, redirect: "manual" });

  const active = await request("/division-office");
  assert.equal(active.status, 200, `Active assessor route: ${active.status} ${active.headers.get("location")}`);
  const { error: pauseError } = await admin.from("profiles").update({ is_active: false }).eq("id", userId);
  assert.ifError(pauseError);
  const paused = await request("/division-office");
  assert.equal(paused.status, 307);
  assert.equal(new URL(paused.headers.get("location"), appUrl).pathname, "/");
  const home = await request("/");
  assert.equal(home.status, 200, `Paused assessor home: ${home.status} ${home.headers.get("location")}`);
  console.log("PASS active assessor route; paused assessor returns to sign-in without a redirect loop");
} finally {
  if (userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    assert.ifError(error);
  }
}
