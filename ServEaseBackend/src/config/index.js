require('dotenv').config();

const env = process.env;
const required = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'JWT_SECRET'];
const missing = required.filter((name) => !env[name]);
if (missing.length > 0) {
  throw new Error(`Missing required values in .env: ${missing.join(', ')}`);
}

const nodeEnv = env.NODE_ENV || 'development';

const config = {
  nodeEnv,
  // Must match BASE_URL in the mobile app's api/client.js.
  port: Number(env.PORT) || 5000,
  // The web app's address(es), used to restrict CORS. Separate several with commas.
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  supabase: {
    url: env.SUPABASE_URL,
    secretKey: env.SUPABASE_SECRET_KEY,
  },
  jwt: {
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_EXPIRES_IN || '7d',
  },
  otp: {
    ttlMinutes: Number(env.OTP_TTL_MINUTES) || 5,
    // Wrong guesses allowed before a code stops working.
    maxAttempts: 5,
    // Minimum wait between two codes for the same email (matches the app's 30s countdown).
    resendCooldownSeconds: Number(env.OTP_RESEND_COOLDOWN_SECONDS) || 30,
  },
  philsms: {
    apiToken: (env.PHILSMS_API_TOKEN || '').trim(),
    senderId: (env.PHILSMS_SENDER_ID || '').trim() || 'PhilSMS',
    allowFallback: nodeEnv !== 'production',
  },
  resend: {
    apiKey: (env.RESEND_API_KEY || '').trim(),
    fromEmail: (env.RESEND_FROM_EMAIL || '').trim(),
  },
  passwordReset: {
    resetTokenTtlMinutes: Number(env.RESET_TOKEN_TTL_MINUTES) || 10,
    hashSecret: env.OTP_HASH_SECRET || env.JWT_SECRET,
  },
  googleMaps: {
    apiKey: env.GOOGLE_MAPS_API_KEY || '',
  },
  ai: {
    apiKey: env.AI_API_KEY || '',
    apiUrl:
      env.AI_API_URL ||
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
  },
  paymongo: {
    secretKey: (env.PAYMONGO_SECRET_KEY || '').trim(),
    publicKey: (env.PAYMONGO_PUBLIC_KEY || '').trim(),
    webhookSecret: (env.PAYMONGO_WEBHOOK_SECRET || '').trim(),
    baseUrl: env.PAYMONGO_BASE_URL || 'https://api.paymongo.com/v1',
  },
  firebase: {
    serviceAccountPath: (env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim(),
  },
  google: {
    clientIds: (env.GOOGLE_CLIENT_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  },
  baseUrl: (env.BASE_URL || 'http://localhost:5000').replace(/\/+$/, ''),
};

module.exports = config;