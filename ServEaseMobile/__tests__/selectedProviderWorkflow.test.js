import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import ProviderDetails from '../customer/ProviderDetails';
import CreateServiceRequest from '../customer/CreateServiceRequest';
import AIDiagnosis from '../customer/AIDiagnosis';
import AIResult from '../customer/AIResult';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { submitServiceRequestToProvider } from '../utils/submitServiceRequestToProvider';
import { createServiceRequest, getCategories, getServiceProviderDetails } from '../api/servicerequest_api';

jest.mock('../api/servicerequest_api', () => ({
  createServiceRequest: jest.fn(),
  diagnoseServiceRequest: jest.fn(),
  getCategories: jest.fn(),
  getServiceProviderDetails: jest.fn(),
  getRadiusMap: jest.fn(),
  reverseGeocode: jest.fn(),
  uploadServiceRequestPhoto: jest.fn(),
  uploadServiceRequestVideo: jest.fn(),
}));

jest.mock('../utils/submitServiceRequestToProvider', () => ({
  submitServiceRequestToProvider: jest.fn(),
}));

jest.mock('../components/ExitRequestModal', () => ({
  __esModule: true,
  default: () => null,
  useExitServiceRequest: () => ({
    isExitModalVisible: false,
    requestExit: jest.fn(),
    continueRequest: jest.fn(),
    cancelRequest: jest.fn(),
  }),
}));

const CATEGORIES = [
  { key: 'home-repair', label: 'Home Repair', specializationNames: ['Home Repair Services'] },
  { key: 'automotive', label: 'Automotive', specializationNames: ['Automotive Services'] },
  { key: 'it-related-devices', label: 'IT-Related Devices', specializationNames: ['IT-Related Device Repair'] },
  { key: 'phone-device', label: 'Phone Device', specializationNames: ['Phone Repair'] },
];

const PROVIDER = {
  id: 'provider-1',
  name: 'Adrianne Paglinawan',
  available: true,
  categories: [{ key: 'phone-device', label: 'Phone Device' }],
  specialities: 'Phone Repair',
  reviews: [],
};

const makeNavigation = () => ({
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  goBack: jest.fn(),
  isFocused: jest.fn(() => true),
});

const render = async (component) => {
  let renderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(component);
  });
  return renderer;
};

const textFromJSON = (node) => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textFromJSON).join('');
  return textFromJSON(node.children);
};

const press = async (renderer, accessibilityLabel) => {
  const button = renderer.root.findAll(
    (node) => node.props.accessibilityLabel === accessibilityLabel && typeof node.props.onPress === 'function'
  )[0];
  expect(button).toBeDefined();
  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  useServiceRequestDraftStore.getState().resetDraft();
  getCategories.mockResolvedValue(CATEGORIES);
  getServiceProviderDetails.mockResolvedValue(PROVIDER);
  submitServiceRequestToProvider.mockResolvedValue({ requestId: 'request-1', referenceCode: 'SR-0001' });
  createServiceRequest.mockResolvedValue({ requestId: 'request-1', referenceCode: 'SR-0001' });
});

test('a provider with one category starts a fresh draft with that category preselected', () => {
  const store = useServiceRequestDraftStore.getState();
  store.setDraft({ description: 'Old request', categoryKey: 'automotive' });
  store.startProviderDraft(PROVIDER);

  expect(useServiceRequestDraftStore.getState()).toMatchObject({
    providerId: 'provider-1',
    providerName: 'Adrianne Paglinawan',
    providerCategoryKeys: ['phone-device'],
    categoryKey: 'phone-device',
    description: '',
  });
});

test('a provider with multiple categories requires the customer to choose one', () => {
  useServiceRequestDraftStore.getState().startProviderDraft({
    ...PROVIDER,
    categories: [CATEGORIES[2], CATEGORIES[3], CATEGORIES[3]],
  });

  expect(useServiceRequestDraftStore.getState()).toMatchObject({
    providerCategoryKeys: ['it-related-devices', 'phone-device'],
    categoryKey: null,
  });
});

test('direct submission uses the selected provider and saves confirmation data', async () => {
  useServiceRequestDraftStore.getState().startProviderDraft(PROVIDER);
  useServiceRequestDraftStore.getState().setDraft({ description: 'Cracked screen' });
  const { submitServiceRequestToProvider: submitActual } = jest.requireActual(
    '../utils/submitServiceRequestToProvider'
  );

  await submitActual();

  expect(createServiceRequest).toHaveBeenCalledWith(
    expect.objectContaining({ providerId: 'provider-1', categoryKey: 'phone-device' }),
    { providerId: 'provider-1' }
  );
  expect(useServiceRequestDraftStore.getState()).toMatchObject({
    submittedRequestId: 'request-1',
    submittedReferenceCode: 'SR-0001',
  });
});

test('an unavailable provider cannot start a request', async () => {
  getServiceProviderDetails.mockResolvedValue({ ...PROVIDER, available: false });
  const navigation = makeNavigation();
  const renderer = await render(
    <ProviderDetails navigation={navigation} route={{ params: { providerId: PROVIDER.id, provider: PROVIDER } }} />
  );

  const button = renderer.root.findAll(
    (node) => node.props.accessibilityLabel === 'Choose this Service Provider' && typeof node.props.onPress === 'function'
  )[0];
  expect(button.props.disabled).toBe(true);
  await press(renderer, 'Choose this Service Provider');

  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(useServiceRequestDraftStore.getState().providerId).toBeNull();
  ReactTestRenderer.act(() => renderer.unmount());
});

test('the create form limits options and explains the multiple-category choice', async () => {
  useServiceRequestDraftStore.getState().startProviderDraft({
    ...PROVIDER,
    categories: [CATEGORIES[2], CATEGORIES[3]],
  });
  const renderer = await render(<CreateServiceRequest navigation={makeNavigation()} />);
  const output = textFromJSON(renderer.toJSON());

  expect(output).toContain('The service provider you selected has 2 service categories. Please select one.');
  expect(output).toContain('IT-Related Devices');
  expect(output).toContain('Phone Device');
  expect(output).not.toContain('Automotive');
  expect(output).not.toContain('Home Repair');
  ReactTestRenderer.act(() => renderer.unmount());
});

test('Skip AI submits directly to the dynamically named selected provider', async () => {
  useServiceRequestDraftStore.getState().startProviderDraft(PROVIDER);
  const navigation = makeNavigation();
  const renderer = await render(<AIDiagnosis navigation={navigation} />);

  await press(renderer, 'Skip AI and Submit request to Adrianne Paglinawan');

  expect(submitServiceRequestToProvider).toHaveBeenCalledTimes(1);
  expect(navigation.replace).toHaveBeenCalledWith('SubmitServiceRequest');
  expect(navigation.navigate).not.toHaveBeenCalled();
  ReactTestRenderer.act(() => renderer.unmount());
});

test('the AI result submits to the selected provider instead of opening recommendations', async () => {
  useServiceRequestDraftStore.getState().startProviderDraft(PROVIDER);
  useServiceRequestDraftStore.getState().setDraft({
    aiDiagnosis: {
      probableCause: 'Charging port damage',
      confidence: 82,
      tags: [],
      troubleshootingSteps: [],
    },
  });
  const navigation = makeNavigation();
  const renderer = await render(<AIResult navigation={navigation} />);

  await press(renderer, 'Submit request to Adrianne Paglinawan');

  expect(submitServiceRequestToProvider).toHaveBeenCalledTimes(1);
  expect(navigation.replace).toHaveBeenCalledWith('SubmitServiceRequest');
  expect(navigation.navigate).not.toHaveBeenCalled();
  ReactTestRenderer.act(() => renderer.unmount());
});

test('requests without a preselected provider keep the original recommendation flow', async () => {
  const navigation = makeNavigation();
  const renderer = await render(<AIDiagnosis navigation={navigation} />);

  await press(renderer, 'Skip AI and Find Service Providers');

  expect(submitServiceRequestToProvider).not.toHaveBeenCalled();
  expect(navigation.navigate).toHaveBeenCalledWith('RecommendServiceProvider');
  ReactTestRenderer.act(() => renderer.unmount());
});
