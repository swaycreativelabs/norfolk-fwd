/* Norfolk FWD site settings. Fill these in from Supabase → Project Settings → API. Both are safe to publish:
   the anon key can only do what the database's row-level security allows. */
window.FWD_CONFIG = {
  SUPABASE_URL: "https://gbvlapzrxahvlycqtdlz.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_oaOkUZGLD3AmljlyNKRMnA_Vcx-E2KP", // publishable key only, never a secret key
  CREATOR_DOOR_OPEN: false // flip to true when the gate-crasher side launches (also set the function secret)
};
