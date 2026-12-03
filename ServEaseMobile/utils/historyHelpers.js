// Normalizes whatever the backend returns for a history record. Nothing is hard-coded:
// every value shown on the History screens is read from the response. Several key names are
// accepted per field because endpoints / DB columns name them differently.

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const pick = (source, keys) => {
    if (!source || typeof source !== 'object') return undefined;
    for (const key of keys) {
        const value = source[key];
        if (value !== undefined && value !== null && value !== '') return value;
    }
    return undefined;
};

const pickObject = (source, keys) => {
    const value = pick(source, keys);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
};

export const toNumber = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(String(value).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : null;
};

export const formatMoney = (value) => {
    const n = toNumber(value);
    if (n === null) return '–';
    const abs = Math.abs(n);
    const fixed = Number.isInteger(abs) ? String(abs) : abs.toFixed(2);
    const [whole, decimals] = fixed.split('.');
    const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${n < 0 ? '−' : ''}₱${withCommas}${decimals ? `.${decimals}` : ''}`;
};

// "25 Oct"
export const formatDayMonth = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
};

// "in_progress" -> "In Progress"
export const statusLabel = (value) =>
    String(value ?? '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());

const isCompletedStatus = (status) => /complete|paid|done/i.test(String(status ?? ''));

// A history row counts as a "transaction" once money is involved.
export const isTransactionItem = (item) => {
    if (isCompletedStatus(item?.status ?? item?.statusLabel)) return true;
    const amount = pick(item, ['totalPayment', 'total_payment', 'netEarnings', 'net_earnings', 'totalPaid', 'total_paid', 'amount']);
    return toNumber(amount) !== null;
};

// ---- concern / problem details -------------------------------------------------------------
const PROBLEM_DETAIL_KEYS = [
    'problemDescription', 'problem_description', 'problemDetails', 'problem_details',
    'issueDescription', 'issue_description', 'description', 'details',
    'issue', 'problem', 'concern', 'summary', 'notes',
];
const NESTED_REQUEST_KEYS = ['serviceRequest', 'service_request', 'request'];

const readDetailText = (source) => {
    if (!source || typeof source !== 'object') return '';
    for (const key of PROBLEM_DETAIL_KEYS) {
        const value = source[key];
        if (typeof value === 'string' && value.trim()) return value.replace(/\s+/g, ' ').trim();
    }
    return '';
};

const readConcern = (src) => {
    const direct = readDetailText(src);
    if (direct) return direct;
    for (const key of NESTED_REQUEST_KEYS) {
        const nested = readDetailText(src?.[key]);
        if (nested) return nested;
    }
    return '';
};

// ---- attachments ---------------------------------------------------------------------------
const VIDEO_EXT = /\.(mp4|mov|m4v|avi|webm|3gp)(\?|$)/i;

export const normalizeAttachments = (src) => {
    const list = [];
    for (const key of ['attachments', 'media', 'mediaFiles', 'media_files', 'images', 'photos', 'videos']) {
        if (Array.isArray(src?.[key])) list.push(...src[key].map((entry) => ({ entry, hint: key })));
    }
    return list
        .map(({ entry, hint }, index) => {
            const url = typeof entry === 'string'
                ? entry
                : pick(entry, ['url', 'uri', 'fileUrl', 'file_url', 'path', 'secure_url']);
            if (!url) return null;
            const type = String(typeof entry === 'object' ? pick(entry, ['type', 'mimeType', 'mime_type', 'mediaType', 'media_type']) ?? '' : '');
            const isVideo = /video/i.test(type) || /video/i.test(hint) || VIDEO_EXT.test(url);
            return { id: `${index}-${url}`, url, isVideo };
        })
        .filter(Boolean);
};

// ---- timeline ------------------------------------------------------------------------------
const TIMELINE_ARRAY_KEYS = ['timeline', 'steps', 'trackingSteps', 'tracking_steps', 'statusHistory', 'status_history'];

// Used only when the backend sends plain timestamps instead of a ready-made timeline array.
const STEP_DEFS = [
    { customer: 'Request received', provider: 'Request received', keys: ['createdAt', 'created_at', 'requestedAt', 'submittedAt'] },
    { customer: 'Quotation approved', provider: 'Quotation sent & approved', keys: ['quotationApprovedAt', 'quotation_approved_at', 'quoteApprovedAt', 'approvedAt'] },
    { customer: 'Provider arrived', provider: 'Arrived at location', keys: ['arrivedAt', 'arrived_at', 'providerArrivedAt'] },
    { customer: 'Repair completed', provider: 'Job completed', keys: ['completedAt', 'completed_at', 'finishedAt'] },
];

const buildTimeline = (src, isProvider) => {
    for (const key of TIMELINE_ARRAY_KEYS) {
        if (Array.isArray(src?.[key]) && src[key].length > 0) {
            return src[key]
                .map((step, index) => ({
                    key: String(pick(step, ['key', 'id', 'status']) ?? index),
                    label: pick(step, ['label', 'title', 'name']) ?? statusLabel(pick(step, ['status'])),
                    date: formatDayMonth(pick(step, ['date', 'timestamp', 'at', 'createdAt', 'created_at'])),
                }))
                .filter((step) => step.label);
        }
    }
    return STEP_DEFS
        .map((def, index) => ({
            key: String(index),
            label: isProvider ? def.provider : def.customer,
            date: formatDayMonth(pick(src, def.keys)),
        }))
        .filter((step) => step.date);
};

// ---- payments ------------------------------------------------------------------------------
const buildPayments = (src, isProvider) => {
    const rows = [];
    const paymentList = Array.isArray(src?.payments) ? src.payments : [];

    if (isProvider) {
        paymentList.forEach((payment, index) => {
            const value = toNumber(pick(payment, ['amount', 'value']));
            if (value === null) return;
            rows.push({
                key: String(pick(payment, ['id']) ?? index),
                label: pick(payment, ['label', 'title', 'name'])
                    ?? statusLabel(pick(payment, ['stage', 'type'])),
                value,
            });
        });
        if (rows.length > 0) {
            const gross = toNumber(pick(src, ['totalPayment', 'total_payment', 'totalAmount', 'total_amount', 'amount']));
            const fee = toNumber(pick(src, ['serviceFee', 'service_fee', 'platformFee', 'platform_fee']));
            const net = toNumber(pick(src, ['netEarnings', 'net_earnings', 'net']))
                ?? (gross !== null ? gross - (fee ?? 0) : rows.reduce((sum, row) => sum + row.value, 0));
            rows.push({ key: 'total', label: 'Total payment', value: net, bold: true });
            return rows;
        }

        // Compatibility with older responses that contain only aggregate earnings.
        let net = toNumber(pick(src, ['netEarnings', 'net_earnings', 'net']));
        const total = toNumber(pick(src, ['totalPayment', 'total_payment', 'totalAmount', 'total_amount', 'amount']));
        let fee = toNumber(pick(src, ['serviceFee', 'service_fee', 'platformFee', 'platform_fee']));
        const percent = toNumber(pick(src, ['serviceFeePercent', 'service_fee_percent', 'serviceFeeRate', 'service_fee_rate']));
        if (fee === null && total !== null && net !== null) fee = total - net;
        if (net === null && total !== null && fee !== null) net = total - fee;
        if (total !== null) rows.push({ key: 'total', label: 'Total payment', value: total });
        if (fee !== null) rows.push({ key: 'fee', label: percent !== null ? `Service fee (${percent}%)` : 'Service fee', value: -Math.abs(fee) });
        if (net !== null) rows.push({ key: 'net', label: 'Net earnings', value: net, bold: true });
        return rows;
    }

    if (paymentList.length > 0) {
        paymentList.forEach((payment, index) => {
            const value = toNumber(pick(payment, ['amount', 'value']));
            if (value === null) return;
            rows.push({
                key: String(pick(payment, ['id']) ?? index),
                label: pick(payment, ['label', 'title', 'name'])
                    ?? statusLabel(pick(payment, ['stage', 'type'])),
                value,
            });
        });
    } else {
        const fields = [
            ['initial', 'Initial Payment', ['initialPayment', 'initial_payment']],
            ['additional', 'Additional Payment', ['additionalPayment', 'additional_payment']],
            ['final', 'Final Payment', ['finalPayment', 'final_payment']],
        ];
        fields.forEach(([key, label, keys]) => {
            const value = toNumber(pick(src, keys));
            if (value !== null) rows.push({ key, label, value });
        });
    }
    if (rows.length === 0) return rows;

    const serviceFee = toNumber(pick(src, ['serviceFee', 'service_fee']))
        ?? (paymentList.some((payment) => toNumber(pick(payment, ['serviceFee', 'service_fee'])) !== null)
            ? paymentList.reduce((sum, payment) => sum + (toNumber(pick(payment, ['serviceFee', 'service_fee'])) ?? 0), 0)
            : null);
    if (serviceFee !== null) rows.push({ key: 'serviceFee', label: 'Service Fee', value: serviceFee });
    const total = toNumber(pick(src, ['totalPaid', 'total_paid', 'totalPayment', 'total_payment']))
        ?? rows.reduce((sum, row) => sum + row.value, 0);
    rows.push({ key: 'total', label: 'Total paid', value: total, bold: true });
    return rows;
};

// ---- main ----------------------------------------------------------------------------------
const unwrap = (raw) => {
    if (!raw || typeof raw !== 'object') return {};
    for (const key of ['request', 'serviceRequest', 'service_request', 'data']) {
        if (raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) return { ...raw, ...raw[key] };
    }
    return raw;
};

export const normalizeHistoryDetails = (raw, role) => {
    const src = unwrap(raw);
    const isProvider = role === 'provider';

    const personRaw = isProvider
        ? pickObject(src, ['customer', 'customerInfo', 'customer_info', 'requester'])
        : pickObject(src, ['provider', 'serviceProvider', 'service_provider', 'providerInfo', 'provider_info']);
    const person = {
        name: String(pick(personRaw, ['name', 'fullName', 'full_name', 'displayName'])
            ?? pick(src, isProvider ? ['customerName', 'customer_name'] : ['providerName', 'provider_name'])
            ?? ''),
        address: String(pick(personRaw, ['address', 'fullAddress', 'full_address', 'location'])
            ?? pick(src, isProvider ? ['customerAddress', 'customer_address', 'address'] : ['providerAddress', 'provider_address'])
            ?? ''),
        photo: pick(personRaw, ['photo', 'photoUrl', 'photo_url', 'avatar', 'avatarUrl', 'avatar_url', 'profilePhoto', 'profile_photo', 'profileImage']) ?? null,
        rating: isProvider ? null : toNumber(pick(personRaw, ['rating', 'averageRating', 'average_rating'])),
        distanceKm: toNumber(pick(personRaw, ['distanceKm', 'distance_km', 'distance']) ?? pick(src, ['distanceKm', 'distance_km', 'distance'])),
    };

    const status = pick(src, ['statusLabel', 'status']) ?? '';
    const isCompleted = isCompletedStatus(status);

    const reviewRaw = pickObject(src, ['review', 'customerReview', 'customer_review']);
    const reviewRating = toNumber(pick(reviewRaw, ['rating', 'stars', 'score']) ?? pick(src, ['reviewRating', 'review_rating']));
    const reviewComment = String(
        pick(reviewRaw, ['comment', 'text', 'feedback']) ?? pick(src, ['reviewComment', 'review_comment']) ?? '',
    ).trim();
    const hasReviewed = reviewRating !== null || !!reviewComment || src.hasReviewed === true || src.reviewed === true;

    return {
        id: String(pick(src, ['requestNumber', 'request_number', 'id', 'requestId']) ?? ''),
        status: statusLabel(status),
        category: pick(src, ['category', 'categoryName']) ?? '',
        concern: readConcern(src),
        attachments: normalizeAttachments(src),
        person,
        timeline: buildTimeline(src, isProvider),
        payments: buildPayments(src, isProvider),
        review: { rating: reviewRating, comment: reviewComment },
        hasReviewed,
        // Customer sees Rate and Review only while the job is done and not yet reviewed.
        canReview: src.canReview !== undefined ? !!src.canReview : isCompleted && !hasReviewed,
        providerId: pick(src, ['providerId', 'provider_id']) ?? pick(personRaw, ['id', 'providerId']),
        // Receipt of the FINAL payment (null until the final payment is paid). Shown by "View Receipt".
        receipt: pickObject(src, ['receipt']),
    };
};