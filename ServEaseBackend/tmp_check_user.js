require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

(async () => {
  const { data, error } = await supabase
    .from('users')
    .select('user_id, email, name, created_at')
    .ilike('email', '%cerillo%');
  if (error) { console.error('ERROR:', error); process.exit(1); }
  console.log('Users matching "cerillo":', JSON.stringify(data, null, 2));

  const { data: resets, error: rerr } = await supabase
    .from('password_resets')
    .select('email, last_sent_at, otp_expires_at');
  if (rerr) { console.error('RESETS ERROR:', rerr); process.exit(1); }
  console.log('password_resets rows:', JSON.stringify(resets, null, 2));
})();
