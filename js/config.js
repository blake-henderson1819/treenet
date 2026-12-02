// treenet.club configuration.
// provider: "supabase" (production) | "none" (read-only notice) 
// The anon key is PUBLIC by design; row-level security (supabase/schema.sql) limits it to
// "read entries" + "insert entries" + "upload photos". It cannot update or delete anything.
window.TREENET_CONFIG = {
  provider: "supabase",
  supabaseUrl: "https://tdagbpiaqzvsknyhajyl.supabase.co",      // e.g. https://abcdefgh.supabase.co
  supabaseAnonKey: "sb_publishable_Af3u1sHDvlmQ-IjG22rzow_Cv6QMoQU",  // the "anon / public" key from Project Settings > API
  bucket: "photos",
  pageSize: 20,
  limits: { name: 40, message: 500 },
  image: { maxEdge: 1600, quality: 0.82 }
};
