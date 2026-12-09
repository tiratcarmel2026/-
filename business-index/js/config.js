/* Connection to the index database (Supabase).
   The publishable key is safe to expose in the browser: every table is
   protected by row-level security, so visitors can only read published
   businesses and send join requests. Editing requires an admin login. */
window.TC_CONFIG = {
  supabaseUrl: 'https://hcppfwfoibepzxaihssj.supabase.co',
  supabaseKey: 'sb_publishable_qmmrF9amOPsA1KZhS3UVOw_RxUUN1AN',
  usernameDomain: 'tc-index.local'
};
