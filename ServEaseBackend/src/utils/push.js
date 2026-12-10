const path = require('path');
const config = require('../config');

let admin = null;
let initError = null;

const getAdmin = () => {
  if (admin || initError) return admin;
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const filePath = config.firebase.serviceAccountPath;
    if (!raw && !filePath) {
      initError = 'no FIREBASE_SERVICE_ACCOUNT_JSON / _PATH configured';
      return null;
    }
    const firebaseAdmin = require('firebase-admin');
    const credential = raw
      ? firebaseAdmin.cert(JSON.parse(raw))
      : firebaseAdmin.cert(require(path.resolve(filePath)));
    firebaseAdmin.initializeApp({ credential });
    admin = firebaseAdmin;
  } catch (err) {
    initError = err.message;
    console.error('[push] Firebase init failed:', err.message);
  }
  return admin;
};

const sendPushToUser = async (userId, { title, body, data = {}, audience = null }) => {
  const firebaseAdmin = getAdmin();
  if (!firebaseAdmin) {
    if (initError) console.log(`[push] skipped (${initError})`);
    return;
  }
  const Workflow = require('../models/workflow_model');
  const tokens = await Workflow.listDeviceTokens(userId, audience);
  if (!tokens.length) return;

  const response = await require('firebase-admin/messaging').getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    android: {
      priority: 'HIGH',
      notification: {
        channelId: 'servease_notifications',
        sound: 'default',
      },
    },
    data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
  });

  response.responses.forEach((r, i) => {
    const code = r.error?.code || '';
    if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token')) {
      Workflow.deleteDeviceToken(tokens[i]).catch(() => {});
    } else if (r.error) {
      console.error('[push] send failed:', r.error.message);
    }
  });
};

module.exports = { sendPushToUser };
