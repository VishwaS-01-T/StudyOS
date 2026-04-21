import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasSupabaseConfig =
  !!supabaseUrl &&
  !!supabaseServiceRoleKey &&
  supabaseUrl.startsWith("http");

export const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseServiceRoleKey)
  : null;
