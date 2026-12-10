import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import Track from '../customer/Track';
import RequestDetails from '../customer/RequestDetails';
import RepairDetails from '../customer/RepairDetails';
import IncomingServiceRequest from '../serviceprovider/IncomingServiceRequest';
import ViewServiceRequest from '../serviceprovider/ViewServiceRequest';
import {
  getTrackedRequests,
  getIncomingRequests,
  getServiceRequest,
  getRepairDetails,
  getProviderServiceRequest,
} from '../api/servicerequest_api';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback) => {
    const { useEffect } = require('react');
    useEffect(callback, [callback]);
  },
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }) => ReactModule.createElement(View, props, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('../api/servicerequest_api', () => ({
  getTrackedRequests: jest.fn(),
  getIncomingRequests: jest.fn(),
  getServiceRequest: jest.fn(),
  getRepairDetails: jest.fn(),
  getProviderServiceRequest: jest.fn(),
  respondToQuotation: jest.fn(),
  submitQuotation: jest.fn(),
  declineServiceRequest: jest.fn(),
  approveAdditionalPayment: jest.fn(),
  deferAdditionalPayment: jest.fn(),
  rejectAdditionalPayment: jest.fn(),
  negotiateAdditionalPayment: jest.fn(),
}));
jest.mock('../utils/providerTabBadges', () => ({
  subscribeToProviderTabActivity: jest.fn(() => jest.fn()),
}));
jest.mock('../utils/trackBadges', () => {
  const badgeApi = {
    counts: { pending: 0, active: 0, completed: 0, closed: 0, nav: 0 },
    sync: jest.fn(),
    markTabSeen: jest.fn(),
  };
  return {
    TAB_SOURCES: {
      pending: ['sent'], active: ['approved', 'ongoing'], completed: ['done'], closed: ['declined'],
    },
    ACTION_CARD_TYPES: ['quotation', 'payment'],
    useTrackBadges: () => badgeApi,
  };
});

const { act } = ReactTestRenderer;
const navigation = { navigate: jest.fn(), setParams: jest.fn(), goBack: jest.fn() };
let renderer;

const renderScreen = async (screen) => {
  await act(async () => {
    renderer = ReactTestRenderer.create(screen);
  });
};

const screenText = () => {
  const collect = (node) => {
    if (node === null || node === undefined || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(collect).join(' ');
    return collect(node.children);
  };
  return collect(renderer.toJSON());
};

const buttonWithText = (label) => renderer.root
  .findAllByType(TouchableOpacity)
  .find((node) => node.findAllByType(Text).some((text) => text.props.children === label));

const closedCard = {
  id: 'SR-0170-declined',
  requestId: 'SR-0170',
  requestNumber: 'SR-0170',
  providerName: 'Fred Besmonte',
  cardType: 'declined',
  statusLabel: 'Declined',
  closedBy: 'provider',
  closedAction: 'declined',
  reason: 'Unavailable on the requested date',
};

afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  renderer = null;
  jest.clearAllMocks();
});

test('customer Closed card opens full request details with its closure context', async () => {
  getTrackedRequests.mockResolvedValue({ sent: [], approved: [], ongoing: [], done: [], declined: [closedCard] });
  await renderScreen(<Track navigation={navigation} route={{ params: { tab: 'closed' } }} />);

  act(() => buttonWithText('View').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('RequestDetails', {
    requestId: 'SR-0170',
    requestNumber: 'SR-0170',
    readOnly: true,
    closedBy: 'provider',
    closedAction: 'declined',
    closedStatusLabel: 'Declined',
    closedReason: closedCard.reason,
    providerName: 'Fred Besmonte',
  });
});

test('provider Closed card opens the existing request details screen', async () => {
  getIncomingRequests.mockResolvedValue([{ ...closedCard, id: 'SR-0170', status: 'closed', customerName: 'Mark Cerillo' }]);
  await renderScreen(<IncomingServiceRequest navigation={navigation} />);

  act(() => buttonWithText('View').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('ViewServiceRequest', {
    requestId: 'SR-0170', requestNumber: 'SR-0170',
  });
});

test('customer details show closed request content without quotation actions', async () => {
  getServiceRequest.mockResolvedValue({
    id: 'SR-0170',
    status: 'Declined',
    category: 'Engine Repair',
    description: 'The engine is making a loud tapping noise.',
    appointmentDate: '2026-12-12',
    appointmentTime: '10:00 AM',
    serviceLocationType: 'shop',
    ai: { probableCause: 'Low engine oil level', confidencePercent: 65, relatedChecks: ['Noisy valve lifters'] },
    attachments: [{ url: 'https://example.test/engine.jpg', type: 'image' }],
    providers: [{ name: 'Fred Besmonte', status: 'declined' }],
  });
  await renderScreen(<RequestDetails navigation={navigation} route={{ params: {
    requestId: 'SR-0170', readOnly: true, closedBy: 'provider', closedAction: 'declined',
    closedStatusLabel: 'Declined', closedReason: closedCard.reason, providerName: 'Fred Besmonte',
  } }} />);

  const text = screenText();
  expect(text).toContain('The engine is making a loud tapping noise.');
  expect(text).toContain('2026-12-12 at 10:00 AM');
  expect(text).toContain('Low engine oil level');
  expect(text).toContain(closedCard.reason);
  expect(text).not.toContain('There is no open quotation');
  expect(buttonWithText('Approve')).toBeUndefined();
  expect(buttonWithText('Decline')).toBeUndefined();
});

test('customer details show the submitted request before a quotation exists', async () => {
  getServiceRequest.mockResolvedValue({
    id: 'SR-0187',
    status: 'Pending',
    category: 'Automotive',
    description: 'Black smoke comes from the exhaust when accelerating.',
    appointmentDate: '2026-12-12',
    appointmentTime: '10:00 AM',
    serviceLocationType: 'home',
    ai: null,
    attachments: [],
    providers: [{ name: 'Fred Besmonte', status: 'sent', quote: null }],
  });
  await renderScreen(<RequestDetails navigation={navigation} route={{ params: { requestId: 'SR-0187' } }} />);

  const text = screenText();
  expect(text).toContain('Black smoke comes from the exhaust when accelerating.');
  expect(text).toContain('Home-based');
  expect(text).toContain('There is no open quotation for this request yet.');
  expect(buttonWithText('Approve')).toBeUndefined();
  expect(buttonWithText('Decline')).toBeUndefined();
});

test('active repair details show the original concern with the progress timeline', async () => {
  getRepairDetails.mockResolvedValue({
    requestNumber: 'SR-0187',
    providerName: 'Fred Besmonte',
    description: 'Black smoke comes from the exhaust when accelerating.',
    serviceLocationType: 'home',
    statusLabel: 'In progress',
    steps: [],
  });
  await renderScreen(<RepairDetails navigation={navigation} route={{ params: { requestId: 'SR-0187' } }} />);

  const text = screenText();
  expect(text).toContain('Your Concern');
  expect(text).toContain('Black smoke comes from the exhaust when accelerating.');
  expect(text).toContain('SR-0187');
});

test('provider details show the decline reason and hide closed-request actions', async () => {
  getProviderServiceRequest.mockResolvedValue({
    id: 'SR-0165', status: 'closed', canApprove: true, closedBy: 'provider',
    declinedReason: 'Fully booked', concern: 'Noisy valve lifters', customer: { name: 'Mark Cerillo' },
  });
  await renderScreen(<ViewServiceRequest navigation={navigation} route={{ params: { requestId: 'SR-0165' } }} />);

  expect(screenText()).toContain('Noisy valve lifters');
  expect(screenText()).toContain('Fully booked');
  expect(buttonWithText('Accept')).toBeUndefined();
  expect(buttonWithText('Decline')).toBeUndefined();
});
