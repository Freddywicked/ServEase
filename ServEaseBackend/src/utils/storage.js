const supabaseModule = require('../config/supabase');
const { randomUUID } = require('node:crypto');
const supabase = supabaseModule.supabase || supabaseModule;
const BUCKET = 'provider-applications';
const SERVICE_REQUEST_BUCKET = 'service-request-photos';
const PROFILE_PHOTO_BUCKET = 'profile-photos';
const REPORT_ATTACHMENT_BUCKET = 'report-attachments';
const bucketReady = {};

const ensureBucket = (bucket) => {
  if (!bucketReady[bucket]) {
    bucketReady[bucket] = (async () => {
      const { data } = await supabase.storage.getBucket(bucket);
      if (data) return;

      const { error } = await supabase.storage.createBucket(bucket, { public: false });
      // Ignore "already exists" in case of a race or a slow dashboard refresh.
      if (error && !/already exists/i.test(error.message)) {
        throw new Error(`Could not create bucket "${bucket}": ${error.message}`);
      }
    })().catch((err) => {
      bucketReady[bucket] = null; // let the next request try again
      throw err;
    });
  }
  return bucketReady[bucket];
};

const uploadFile = async (bucket, userId, kind, file) => {
  await ensureBucket(bucket);

  const ext = (file.originalname.split('.').pop() || 'bin').toLowerCase();
  const path = `${userId}/${kind}-${Date.now()}-${randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
  if (error) throw new Error(`Upload failed (${kind}): ${error.message}`);

  return path;
};

const uploadProviderFile = (userId, kind, file) => uploadFile(BUCKET, userId, kind, file);
const uploadServiceRequestPhoto = (userId, file) =>
  uploadFile(SERVICE_REQUEST_BUCKET, userId, file.mimetype.startsWith('video/') ? 'video' : 'photo', file);
const getServiceRequestPhotoUrl = async (path, seconds = 60 * 10) => {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(SERVICE_REQUEST_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
};

const getProviderFileUrl = async (path, seconds = 60 * 10) => {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
};

const uploadUserPhoto = (userId, file) => uploadFile(PROFILE_PHOTO_BUCKET, userId, 'photo', file);

const getUserPhotoUrl = async (path, seconds = 60 * 10) => {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(PROFILE_PHOTO_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
};

const uploadReportAttachment = (userId, file) =>
  uploadFile(REPORT_ATTACHMENT_BUCKET, userId, file.mimetype.startsWith('video/') ? 'video' : 'image', file);

const getReportAttachmentUrl = async (path, seconds = 60 * 10) => {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(REPORT_ATTACHMENT_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
};

module.exports = {
  uploadProviderFile,
  uploadServiceRequestPhoto,
  getServiceRequestPhotoUrl,
  getProviderFileUrl,
  uploadUserPhoto,
  getUserPhotoUrl,
  uploadReportAttachment,
  getReportAttachmentUrl,
  BUCKET,
  SERVICE_REQUEST_BUCKET,
  PROFILE_PHOTO_BUCKET,
  REPORT_ATTACHMENT_BUCKET,
};