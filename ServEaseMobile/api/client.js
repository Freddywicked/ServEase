// Talks to ServEaseBackend. Requires: npm i @react-native-async-storage/async-storage
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// ----------------------------------------------------------------------------
// SERVER ADDRESS. The backend's port must match (ServEaseBackend/.env -> PORT=5000).
//
//  DEVELOPMENT (__DEV__ === true — `npx react-native run-android`, Metro running):
//
//   A) Physical phone connected by USB (DEFAULT below):
//        1. Run once after plugging the phone in:  adb reverse tcp:5000 tcp:5000
//        2. The app then reaches the backend at 'http://localhost:5000/api'
//           through the USB cable — works even when the phone can't ping the PC
//           (firewall / different Wi-Fi network), which is the case on this setup.
//   B) Phone on the SAME Wi-Fi as the PC (no USB needed):
//        'http://192.168.100.248:5000/api'  (PC's IPv4 from `ipconfig`; needs a
//        Windows Firewall inbound rule for TCP 5000)
//   C) Android emulator: 'http://10.0.2.2:5000/api'   iOS simulator: localhost
//
//  RELEASE (__DEV__ === false — an installed APK/AAB):
//   There is no Metro and no adb. The app must use a PUBLIC, HTTPS address of the
//   deployed backend, e.g. 'https://api.yourdomain.com/api'. Plain http:// is
//   blocked on Android 9+ release builds unless usesCleartextTraffic is true
//   (already set in android/app/src/main/AndroidManifest.xml), but HTTPS is the
//   correct choice for a shipped app.
//
// Test from the PHONE's browser: open `${BASE_URL}/health`. If it doesn't load
// there, the app can't reach it either.
// ----------------------------------------------------------------------------
const DEV_API_URL = Platform.select({
  android: 'http://localhost:5000/api', // A) USB + `adb reverse tcp:5000 tcp:5000`
  // android: 'http://192.168.100.248:5000/api', // B) same Wi-Fi as the PC
  // android: 'http://10.0.2.2:5000/api',        // C) Android emulator
  ios: 'http://localhost:5000/api',
  default: 'http://localhost:5000/api',
});

// Deployed backend on Render (verified live at /api/health). Works from any
// network, so a release APK needs neither USB nor the PC to be on. Must end
// with /api — every request path below (e.g. '/health', '/auth/login') is
// appended directly to this value.
const PROD_API_URL = 'https://servease-vvgp.onrender.com/api';

const BASE_URL = __DEV__ ? DEV_API_URL : PROD_API_URL;

const TOKEN_KEY = 'token';
const TIMEOUT_MS = 15000;

let onUnauthorized = null;
export const setOnUnauthorized = (fn) => {
  onUnauthorized = fn;
};

// Backend field names -> SignupScreen field names.
const FIELD_MAP = {
  name: 'fullName',
  email: 'email',
  phone_number: 'phone',
  password: 'password',
  address: 'address',
  birthdate: 'birthdate',
  gender: 'gender',
  otp_channel: 'otpChannel',
};

const toFormErrors = (details) => {
  if (!details || typeof details !== 'object') return null;
  const out = {};
  Object.entries(details).forEach(([key, msg]) => {
    out[FIELD_MAP[key] || key] = String(msg);
  });
  return Object.keys(out).length ? out : null;
};

// Exported so sibling API modules (providerWork_api.js) share the same base URL,
// auth token and error handling instead of re-implementing fetch.
async function request(path, { method = 'GET', body, auth = true, timeoutMs = TIMEOUT_MS } = {}) {
  const url = `${BASE_URL}${path}`;
  // FormData (file uploads) must NOT get a manual Content-Type — fetch needs
  // to generate its own multipart boundary, which a hardcoded header breaks.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = { Accept: 'application/json' };
  if (!isFormData) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  if (__DEV__) console.log(`[api] -> ${method} ${url}`);

  // Without a timeout, a wrong IP can leave "Sending code..." spinning for minutes.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: isFormData ? body : body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (networkError) {
    const timedOut = networkError.name === 'AbortError';
    if (__DEV__) console.log(`[api] x  ${method} ${url} ->`, timedOut ? 'TIMEOUT' : networkError.message);
    const err = new Error(
      timedOut
        ? `The server at ${BASE_URL} did not respond. Check the IP/port and that the backend is running.`
        : `Cannot reach the server at ${BASE_URL}. Is the backend running?`
    );
    err.isNetworkError = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => null);
  if (__DEV__) console.log(`[api] <- ${res.status} ${method} ${url}`);

  // Only for logged-in requests (a wrong password on /auth/login is also 401).
  if (res.status === 401 && auth) {
    await AsyncStorage.removeItem(TOKEN_KEY);
    onUnauthorized?.();
  }

  if (!res.ok) {
    const baseMessage = data?.error?.message || data?.message || `Request failed (${res.status})`;
    let fieldErrors = toFormErrors(data?.error?.details ?? data?.details);

    if (!fieldErrors && res.status === 409) {
      if (/email/i.test(baseMessage)) fieldErrors = { email: baseMessage };
      else if (/phone/i.test(baseMessage)) fieldErrors = { phone: baseMessage };
    }

    const err = new Error(fieldErrors ? Object.values(fieldErrors).join('\n') : baseMessage);
    err.status = res.status;
    err.fieldErrors = fieldErrors;
    throw err;
  }
  return data;
}

const toRegistrationPayload = (form) => {
  const payload = {
    name: form.fullName.trim(),
    email: form.email.trim().toLowerCase(),
    phone_number: form.phone.trim(),
    password: form.password,
  };
  if (form.address) payload.address = form.address.trim();
  if (form.birthdate) payload.birthdate = form.birthdate; // 'YYYY-MM-DD'
  if (form.gender) payload.gender = form.gender;          // 'male' | 'female'
  // Where the OTP is delivered, chosen on SendOTP: 'sms' (-> phone_number) or 'email' (-> email).
  // BACKEND: /auth/request-otp and /auth/register must read `otp_channel`.
  if (form.otpChannel) payload.otp_channel = form.otpChannel;
  return payload;
};

export const API_BASE_URL = BASE_URL;
export { request };
export const getToken = () => AsyncStorage.getItem(TOKEN_KEY);
export const healthCheck = () => request('/health', { auth: false });

export const requestOtp = (form) =>
  request('/auth/request-otp', { method: 'POST', body: toRegistrationPayload(form), auth: false });

export const register = async (form, otp) => {
  const data = await request('/auth/register', {
    method: 'POST',
    body: { ...toRegistrationPayload(form), otp },
    auth: false,
  });
  await AsyncStorage.setItem(TOKEN_KEY, data.token);
  return data.user;
};

export const login = async (identifier, password) => {
  const id = identifier.trim();
  const body = id.includes('@') ? { email: id.toLowerCase(), password } : { username: id.toLowerCase(), password };
  const data = await request('/auth/login', { method: 'POST', body, auth: false });
  await AsyncStorage.setItem(TOKEN_KEY, data.token);
  return { user: data.user, provider: data.provider };
};

export const logout = () => AsyncStorage.removeItem(TOKEN_KEY);
export const me = async () => {
  const data = await request('/auth/me');
  // The backend renews the seven-day token after a valid session check.
  if (data?.token) await AsyncStorage.setItem(TOKEN_KEY, data.token);
  return data;
};

// Google sign-in: the native SDK (utils/googleSignIn.js) returns Google's ID
// token; the backend verifies it (POST /auth/google) and answers with the same
// shape as /auth/login plus needs_phone (Google accounts have no phone number
// on first sign-in — the app then shows CompleteProfile).
export const loginWithGoogle = async (idToken) => {
  const data = await request('/auth/google', {
    method: 'POST',
    body: { id_token: idToken },
    auth: false,
  });
  await AsyncStorage.setItem(TOKEN_KEY, data.token);
  return { user: data.user, provider: data.provider, needsPhone: !!data.needs_phone };
};

// Complete-profile flow: attach a verified phone number to a Google-created
// account. Requires the session token (request() sends it by default).
export const requestPhoneOtp = (phone) =>
  request('/auth/phone/request-otp', { method: 'POST', body: { phone_number: phone } });

export const verifyPhoneOtp = (phone, otp) =>
  request('/auth/phone/verify', { method: 'POST', body: { phone_number: phone, otp } });

// Confirmed against provider_routes.js: the real path is /apply, and it
// expects the files under validId/selfie/supportingDocs — see the matching
// fix in ServiceProviderVerificationRequirements.js.
export const submitServiceProviderApplication = (formData) =>
  request('/providers/apply', { method: 'POST', body: formData });

// Logged-in provider's own profile (experience, specializations, photo, status).
// Returns { provider } — provider is null when the user has not applied.
export const getProviderProfile = () => request('/providers/me');

// Persists which side of the app the account is using, so it opens in the same
// mode on the next login. mode: 'customer' | 'service_provider'.
// BACKEND: needs PATCH /api/users/me to accept { activeMode } and store it on the user.
// Returns the backend's response (ideally the updated user).
export const setActiveMode = (mode) =>
  request('/users/me', { method: 'PATCH', body: { activeMode: mode } });

// --- Provider availability (the "Manage Calendar" modal on ServiceProviderDashboard) ---
// GET -> { availability: {...}, slots: ['YYYY-MM-DDTHH:00', ...] } — the dashboard
// reads `slots`. A missing date/slot means available.
export const getProviderUnavailableSlots = () => request('/providers/availability');

// date: 'YYYY-MM-DD', slot: 'HH:00' (24h, the dashboard's TIME_SLOTS values),
// makeAvailable: true clears the mark, false marks the slot unavailable.
export const setProviderSlotAvailability = (date, slot, makeAvailable) =>
  request('/providers/availability', {
    method: 'PUT',
    body: { date, slot, status: makeAvailable ? 'available' : 'unavailable' },
  });

// --- Push notifications (FCM) ---
// Called by utils/pushNotifications.js: after login + whenever Firebase rotates
// the token, and on logout so this phone stops getting the old account's pushes.
export const registerDeviceToken = (fcmToken, platform = 'android', audience) =>
  request('/devices', { method: 'POST', body: { fcmToken, platform, audience } });

export const unregisterDeviceToken = (fcmToken) =>
  request('/devices', { method: 'DELETE', body: { fcmToken } });

// --- Service radius (km) ---
// Provider: how far they will travel for home-service jobs (5-100). Also sent once at
// application time (see ServiceProviderVerificationRequirements). BACKEND: PATCH /providers/me
// must accept { homeServiceRadiusKm } and store it in service_providers.home_service_radius_km.
export const updateProviderHomeRadius = (homeServiceRadiusKm) =>
  request('/providers/me', { method: 'PATCH', body: { homeServiceRadiusKm } });