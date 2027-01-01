/* Norfolk FWD site settings. Fill these in from Supabase → Project Settings → API. Both are safe to publish:
   the anon key can only do what the database's row-level security allows. */
window.FWD_CONFIG = {
  SUPABASE_URL: "",       // e.g. https://abcd1234.supabase.co
  SUPABASE_ANON_KEY: "",  // the "anon" / publishable key, never the service_role key
  CREATOR_DOOR_OPEN: false // flip to true when the gate-crasher side launches (also set the function secret)
};
