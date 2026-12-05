import { request } from '../api/client';
import { submitReport } from '../api/report_api';
import { getMyReviewSummary, getMyReviews } from '../api/reviews_api';

jest.mock('../api/client', () => ({ request: jest.fn() }));

const OriginalFormData = global.FormData;
let parts;
beforeAll(() => {
  global.FormData = class MockFormData {
    append(name, value) { parts.push({ name, value }); }
  };
});
afterAll(() => { global.FormData = OriginalFormData; });
beforeEach(() => {
  parts = [];
  request.mockReset();
  request.mockResolvedValue({ ok: true });
});

test('mobile report sends both roles, context and media through the shared client', async () => {
  await submitReport({
    type: 'user_report', reporterRole: 'service_provider', subject: 'Report', details: 'Details',
    reportedUserName: 'customer2', serviceRequestId: 'request-1',
    media: [
      { kind: 'image', uri: 'file://photo.jpg', name: 'photo.jpg', type: 'image/jpeg' },
      { kind: 'video', uri: 'file://video.mp4', name: 'video.mp4', type: 'video/mp4' },
    ],
  });
  expect(request).toHaveBeenCalledWith('/reports', { method: 'POST', body: expect.any(Object) });
  expect(parts.map((part) => part.name)).toEqual([
    'type', 'subject', 'details', 'reporter_role', 'reported_user_name',
    'service_request_id', 'images', 'video',
  ]);
  expect(parts.find((part) => part.name === 'reporter_role').value).toBe('service_provider');
});

test('mobile review APIs request summaries and filtered pages', async () => {
  await getMyReviewSummary();
  await getMyReviews({ rating: 4, page: 2, limit: 10 });
  expect(request.mock.calls[0][0]).toBe('/providers/me/reviews/summary');
  expect(request.mock.calls[1][0]).toBe('/providers/me/reviews?page=2&limit=10&rating=4');
});
