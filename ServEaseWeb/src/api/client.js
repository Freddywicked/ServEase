const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const getToken = () => localStorage.getItem('token');
const setToken = (token) => localStorage.setItem('token', token);
const clearToken = () => localStorage.removeItem('token');

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const isForm = body instanceof FormData;
  const headers = isForm ? {} : { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch (networkErr) {
    const err = new Error('Cannot reach the server. It may be starting up — please wait a moment and try again.');
    err.status = 0;
    err.cause = networkErr;
    throw err;
  }

  const data = await res.json().catch(() => null);

  if (res.status === 401 && auth) {
    clearToken();
    window.location.href = '/login'; // point this at your actual login route
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || data?.message || 'Request failed');
    err.status = res.status;
    err.details = data?.error?.details || data?.details;
    throw err;
  }
  return data;
}

const toRegistrationPayload = (form) => {
  const payload = {
    name: form.fullName,
    email: form.email,
    phone_number: form.phone,
    password: form.password,
  };
  if (form.address) payload.address = form.address;
  if (form.birthdate) payload.birthdate = form.birthdate;
  if (form.gender) payload.gender = form.gender;
  return payload;
};

// Step 1
export const requestOtp = (form, channel = 'sms') =>
  request('/auth/request-otp', {
    method: 'POST',
    body: { ...toRegistrationPayload(form), otp_channel: channel },
    auth: false,
  });

// Step 2.1
export const register = async (form, otp, channel = 'sms') => {
  const data = await request('/auth/register', {
    method: 'POST',
    body: { ...toRegistrationPayload(form), otp, otp_channel: channel },
    auth: false,
  });
  setToken(data.token); // this was missing before — register() never saved its token
  return data.user;
};

export const login = async (identifier, password) => {
  const body = identifier.includes('@') ? { email: identifier, password } : { username: identifier, password };
  const data = await request('/auth/login', { method: 'POST', body, auth: false });
  setToken(data.token);
  return { user: data.user, provider: data.provider };
};

export const logout = () => clearToken();
export const me = () => request('/auth/me');
export const setActiveMode = (mode) =>
  request('/users/me', { method: 'PATCH', body: { activeMode: mode } });
export const updateProfile = async ({ name, email, address }) => {
  const data = await request('/users/me', {
    method: 'PATCH',
    body: { name, email, address },
  });
  return data.user;
};

export const uploadUserPhoto = (file) => {
  const body = new FormData();
  body.append('photo', file);
  return request('/users/me/photo', { method: 'POST', body });
};

export const forgotPassword = (email) =>
  request('/auth/forgot-password', {
    method: 'POST',
    body: { email: email.trim().toLowerCase() },
    auth: false,
  });

// Step 2.2
export const verifyResetOtp = (email, otp) =>
  request('/auth/verify-reset-otp', {
    method: 'POST',
    body: { email: email.trim().toLowerCase(), otp },
    auth: false,
  });

// Step 3.1
export const resetPassword = (email, resetToken, password) =>
  request('/auth/reset-password', {
    method: 'POST',
    body: { email: email.trim().toLowerCase(), resetToken, password },
    auth: false,
  });

export const loginWithGoogle = async (accessToken) => {
  const data = await request('/auth/google', {
    method: 'POST',
    body: { access_token: accessToken },
    auth: false,
  });
  setToken(data.token);
  return { user: data.user, provider: data.provider, needsPhone: !!data.needs_phone };
};

export const requestPhoneOtp = (phone) =>
  request('/auth/phone/request-otp', { method: 'POST', body: { phone_number: phone } });

export const verifyPhoneOtp = async (phone, otp) => {
  const data = await request('/auth/phone/verify', {
    method: 'POST',
    body: { phone_number: phone, otp },
  });
  return data.user;
};
export const getAdminStats = () => request('/admin/stats');

// Step 1.1
const CATEGORY_NAMES = {
  'it-related': 'IT-Related Device Repair',
  'phone-repair': 'Phone Repair',
  automotive: 'Automotive Services',
  'home-repair': 'Home Repair Services',
};

export const submitProviderApplication = (step1, files) => {
  const body = new FormData();
  body.append(
    'selectedCategories',
    JSON.stringify((step1.categories || []).map((key) => CATEGORY_NAMES[key] ?? key))
  );
  body.append(
    'homeRepairServices',
    JSON.stringify((step1.homeRepairServices || []).map((service) => service.name))
  );
  body.append('otherServices', JSON.stringify(step1.services || []));
  body.append('yearsOfExperience', String(step1.yearsOfExperience));
  body.append('offersHomeServices', step1.offersHomeService ? 'yes' : 'no');
  if (step1.offersHomeService && step1.homeServiceRadiusKm != null) {
    body.append('homeServiceRadiusKm', String(step1.homeServiceRadiusKm));
  }
  body.append('validId', files.validId);
  body.append('selfie', files.selfie);
  files.supportingDocs.forEach((f) => body.append('supportingDocs', f));
  return request('/providers/apply', { method: 'POST', body });
};

export const getHomeRepairServices = () =>
  request('/service-categories/home-repair/services');

export const getProviderAvailability = async ({ from, to } = {}) => {
  const data = await request(
    `/providers/availability?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
  );
  return data?.availability ?? data ?? {};
};

export const setProviderAvailability = ({ date, slot, status }) =>
  request('/providers/availability', { method: 'PUT', body: { date, slot, status } });

// --- Admin: user management ---
export const getAdminUsers = ({ tab = 'all', page = 1, pageSize = 30 } = {}) =>
  request(`/admin/users?tab=${encodeURIComponent(tab)}&page=${page}&pageSize=${pageSize}`);
export const approveProvider = (id) => request(`/admin/users/${id}/approve`, { method: 'PATCH' });
export const rejectProvider = (id, reason) =>
  request(`/admin/users/${id}/reject`, { method: 'PATCH', body: { reason } });
export const disableUser = (id) => request(`/admin/users/${id}/disable`, { method: 'PATCH' });
export const enableUser = (id) => request(`/admin/users/${id}/enable`, { method: 'PATCH' });
export const getProviderDocuments = (id, kind) => request(`/admin/users/${id}/documents/${kind}`);

//admin reports
export const getAdminReports = ({ tab = 'all', search = '', page = 1, pageSize = 5 } = {}) => {
  const params = new URLSearchParams({ tab, page: String(page), pageSize: String(pageSize) });
  if (search) params.set('search', search);
  return request(`/admin/reports?${params.toString()}`);
};
export const getAdminReport = (id) => request(`/admin/reports/${id}`);
export const updateAdminReportStatus = (id, { status, admin_note }) =>
  request(`/admin/reports/${id}/status`, { method: 'PATCH', body: { status, admin_note } });
export const getServiceRequestOptions = () => request('/service-requests/options');
export const getAppointmentSlots = ({ date, category, latitude, longitude, radiusKm } = {}) => {
  const params = new URLSearchParams({ date });
  if (category) params.set('category', category);
  if (latitude != null) params.set('latitude', latitude);
  if (longitude != null) params.set('longitude', longitude);
  if (radiusKm != null) params.set('radiusKm', radiusKm);
  return request(`/service-requests/time-slots?${params.toString()}`);
};

// Step 1 of the create-request flow.
export const createServiceRequest = (formData) =>
  request('/service-requests', { method: 'POST', body: formData });
export const getMyServiceRequests = () => request('/service-requests');
export const getServiceRequest = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}`);
export const runAiDiagnosis = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/ai-diagnosis`, { method: 'POST' });
export const skipAiDiagnosis = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/skip-ai`, { method: 'POST' });
export const cancelDraftRequest = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/draft`, { method: 'DELETE' });
export const resolveServiceRequest = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/resolve`, { method: 'POST' });
export const getRecommendedProviders = (requestId, { radiusKm } = {}) => {
  const params = new URLSearchParams();
  if (radiusKm !== undefined && radiusKm !== null && radiusKm !== '') {
    params.set('radiusKm', radiusKm);
  }
  const query = params.toString();
  return request(
    `/service-requests/${encodeURIComponent(requestId)}/providers${query ? `?${query}` : ''}`
  );
};
export const submitServiceRequest = (requestId, providerIds) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/submit`, {
    method: 'POST',
    body: { providerIds },
  });
const DRAFT_REQUEST_KEY = 'draftRequestId';
const DRAFT_PROVIDER_KEY = 'draftServiceProvider';
export const setDraftRequestId = (id) => sessionStorage.setItem(DRAFT_REQUEST_KEY, id);
export const getDraftRequestId = () => sessionStorage.getItem(DRAFT_REQUEST_KEY);
export const setDraftProvider = (provider) =>
  sessionStorage.setItem(
    DRAFT_PROVIDER_KEY,
    JSON.stringify({
      id: provider.id,
      name: provider.name,
      categories: Array.isArray(provider.categories) ? provider.categories : [],
    })
  );
export const getDraftProvider = () => {
  try {
    const provider = JSON.parse(sessionStorage.getItem(DRAFT_PROVIDER_KEY) || 'null');
    return provider?.id ? provider : null;
  } catch {
    sessionStorage.removeItem(DRAFT_PROVIDER_KEY);
    return null;
  }
};
export const clearDraftProvider = () => sessionStorage.removeItem(DRAFT_PROVIDER_KEY);
export const clearDraftRequestId = () => {
  sessionStorage.removeItem(DRAFT_REQUEST_KEY);
  clearDraftProvider();
};

// Shared by Skip AI and AI Result when the customer chose a provider before creating the draft.
export const submitDraftToSelectedProvider = async (requestId) => {
  const provider = getDraftProvider();
  if (!provider?.id) throw new Error('Choose a service provider before submitting this request.');
  await submitServiceRequest(requestId, [provider.id]);
  return provider;
};

//Service requests: provider side 
export const getProviderServiceRequests = () => request('/providers/requests?filter=everything');

// Service categories
export const getServiceCategories = () => request('/categories', { auth: false });

// Request details
export const getProviderServiceRequest = (requestId) =>
  request(`/providers/requests/${encodeURIComponent(requestId)}`);

// Approve
export const sendQuote = (requestId, { laborPrice, itemPrice, notes } = {}) =>
  request(`/providers/requests/${encodeURIComponent(requestId)}/quote`, {
    method: 'POST',
    body: { laborPrice, itemPrice, notes },
  });

// Decline the request
export const rejectServiceRequest = (requestId, { reason } = {}) =>
  request(`/providers/requests/${encodeURIComponent(requestId)}/reject`, {
    method: 'POST',
    body: { reason },
  });

//customer dashboard

export const getActiveRepair = () => request('/service-requests/active');
export const getTrackingCards = () =>
  request('/service-requests/tracking?includeAwaitingPayment=true');
export const getRepairDetails = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/repair-details`);
export const answerScheduleProposal = (requestId, proposalId, answer) =>
  request(
    `/service-requests/${encodeURIComponent(requestId)}/schedule-proposals/${encodeURIComponent(proposalId)}/${answer}`,
    { method: 'POST' }
  );

// Answer an additional-payment request. Rejections require the same trimmed reason as mobile.
export const answerPaymentRequest = (requestId, paymentRequestId, answer, { reason } = {}) => {
  const trimmedReason = String(reason ?? '').trim();
  if (answer === 'reject' && !trimmedReason) {
    return Promise.reject(new Error('State a reason for rejection.'));
  }
  return request(
    `/service-requests/${encodeURIComponent(requestId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/${answer}`,
    { method: 'POST', ...(answer === 'reject' ? { body: { reason: trimmedReason } } : {}) }
  );
};

// Approve (when still pending) and defer this extra to the final payment in one server operation.
export const deferPaymentRequest = (requestId, paymentRequestId) =>
  request(
    `/service-requests/${encodeURIComponent(requestId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/pay-later`,
    { method: 'POST' }
  );

// Counter-offer on an additional payment (Negotiate modal on Track).
export const negotiatePaymentRequest = (requestId, paymentRequestId, { proposedAmount, message } = {}) =>
  request(
    `/service-requests/${encodeURIComponent(requestId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/negotiate`,
    { method: 'POST', body: { proposedAmount, message } }
  );

// Approve/decline a provider's quotation.
export const respondToQuotation = (requestId, response, legacyReason = '') => {
  const { approve, reason } =
    typeof response === 'object' && response !== null
      ? response
      : { approve: response, reason: legacyReason };
  const body = { approve: Boolean(approve) };
  if (!body.approve) {
    const trimmedReason = String(reason ?? '').trim();
    if (!trimmedReason) return Promise.reject(new Error('State a reason for rejection.'));
    body.reason = trimmedReason;
  }
  return request(`/service-requests/${encodeURIComponent(requestId)}/quotation/respond`, {
    method: 'POST',
    body,
  });
};
export const getPaymentDue = (requestId, { paymentRequestId } = {}) => {
  const params = new URLSearchParams();
  if (paymentRequestId) params.set('paymentRequestId', paymentRequestId);
  const query = params.toString();
  return request(
    `/service-requests/${encodeURIComponent(requestId)}/payment-due${query ? `?${query}` : ''}`
  );
};

export const payForRequest = (requestId, { amount, method, stage, paymentRequestId }) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/payment`, {
    method: 'POST',
    body: {
      amount,
      method,
      stage,
      ...(stage === 'additional' && paymentRequestId ? { paymentRequestId } : {}),
    },
  });

export const getPaymentStatus = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/payment-status`);

export const rateRequest = (requestId, { rating, review }) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/rating`, {
    method: 'POST',
    body: { rating, review },
  });

// Customer History screen
export const getCustomerHistory = (type = 'all') =>
  request(`/service-requests/history?type=${encodeURIComponent(type)}`);

// Customer History Details
export const getCustomerHistoryDetails = (requestId) =>
  request(`/service-requests/${encodeURIComponent(requestId)}/history`);

// Provider History
export const getProviderHistory = () => request('/provider/history');

// Provider History Details
export const getProviderHistoryDetails = (requestId) =>
  request(`/provider/history/${encodeURIComponent(requestId)}`);

//Notifications
export const getNotifications = (audience) =>
  request(`/notifications${audience ? `?audience=${encodeURIComponent(audience)}` : ''}`);
export const markNotificationRead = (notificationId) =>
  request(`/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'POST' });
export const getMyProviderProfile = () => request('/providers/me/profile');

// Provider Edit Profile
export const updateMyProviderProfile = (changes) =>
  request('/providers/me/profile', { method: 'PATCH', body: changes });

// Upload a new provider profile photo
export const uploadProviderPhoto = (file) => {
  const body = new FormData();
  body.append('photo', file);
  return request('/providers/me/photo', { method: 'POST', body });
};

//find service provider
const currentCalendarQuery = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    slot: `${pad(now.getHours())}:00`,
  };
};

export const browseServiceProviders = ({ search, category, available, sort } = {}) => {
  const params = new URLSearchParams(currentCalendarQuery());
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (available) params.set('available', 'true');
  if (sort) params.set('sort', sort);
  const qs = params.toString();
  return request(`/service-providers${qs ? `?${qs}` : ''}`);
};

export const getMyReviewSummary = () => request('/providers/me/reviews/summary');
export const getMyReviews = ({ rating = null, page = 1, limit = 10 } = {}) => {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (rating) params.set('rating', String(rating));
  return request(`/providers/me/reviews?${params.toString()}`);
};
export const getServiceProviderDetails = (providerId) => {
  const params = new URLSearchParams(currentCalendarQuery());
  return request(`/service-providers/${encodeURIComponent(providerId)}?${params.toString()}`);
};
export const getConversations = () => request('/conversations');
export const getConversationMessages = (conversationId) =>
  request(`/conversations/${encodeURIComponent(conversationId)}/messages`);
export const sendConversationMessage = (conversationId, text) =>
  request(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    body: { text },
  });

//jobs and earnings
export const getProviderJobs = () => request('/provider/jobs');
export const updateProviderJobStatus = (jobId, { stage, notes, files = [] } = {}) => {
  const body = new FormData();
  body.append('stage', stage);
  if (notes) body.append('notes', notes);
  files.forEach((file) => body.append('attachments', file));
  return request(`/provider/jobs/${encodeURIComponent(jobId)}/status`, {
    method: 'PATCH',
    body,
  });
};

// Ask the customer for an additional-parts payment -> { paymentRequest }.
export const notifyAdditionalParts = (jobId, { additionalCost, notes } = {}) =>
  request(`/provider/jobs/${encodeURIComponent(jobId)}/additional-parts`, {
    method: 'POST',
    body: { additionalCost, notes },
  });

// Price negotiations from customers
export const getProviderJobQuotations = () =>
  request('/provider/jobs/quotations?includePaymentRequests=true');

// Accept the customer's suggested amount: the additional payment becomes that amount -> { ok, status, amount }.
export const acceptJobNegotiation = (jobId, paymentRequestId) =>
  request(
    `/provider/jobs/${encodeURIComponent(jobId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/negotiation/accept`,
    { method: 'POST' }
  );

// Decline the customer's suggested amount (reason required) -> { ok, status }.
export const rejectJobNegotiation = (jobId, paymentRequestId, { reason } = {}) =>
  request(
    `/provider/jobs/${encodeURIComponent(jobId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/negotiation/reject`,
    { method: 'POST', body: { reason } }
  );

// Earnings screen
export const getProviderEarnings = () => request('/provider/earnings');

// Provider dashboard
export const getProviderDashboard = () => request('/provider/dashboard');

// --- Report a Problem
export const submitReport = ({
  type,
  reporterRole = 'customer',
  subject,
  details,
  reportedUserName,
  reportedUserId,
  serviceRequestId,
  images = [],
  video,
}) => {
  const body = new FormData();
  body.append('type', type);
  body.append('reporter_role', reporterRole);
  body.append('subject', subject);
  body.append('details', details);
  if (reportedUserName) body.append('reported_user_name', reportedUserName);
  if (reportedUserId) body.append('reported_user_id', reportedUserId);
  if (serviceRequestId) body.append('service_request_id', serviceRequestId);
  images.forEach((file) => body.append('images', file));
  if (video) body.append('video', video);
  return request('/reports', { method: 'POST', body });
};