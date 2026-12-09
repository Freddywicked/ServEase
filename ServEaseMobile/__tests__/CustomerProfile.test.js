import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, StyleSheet } from 'react-native';
import CustomerProfile from '../customer/CustomerProfile';
import { useAuth } from '../context/auth_context';
import { setActiveMode } from '../api/client';

jest.mock('../context/auth_context', () => ({
  VERIFIED_STATUS: 'verified',
  useAuth: jest.fn(),
}));

jest.mock('../api/client', () => ({
  setActiveMode: jest.fn(),
}));

const findPressableForText = (renderer, text) => {
  const label = renderer.root.findAll((node) => node.props.children === text)[0];
  expect(label).toBeDefined();
  let node = label;
  while (node && typeof node.props.onPress !== 'function') node = node.parent;
  return node;
};

describe('CustomerProfile provider switching', () => {
  let renderer;
  let navigation;
  let refreshUser;

  beforeEach(() => {
    jest.clearAllMocks();
    navigation = { navigate: jest.fn(), reset: jest.fn() };
    refreshUser = jest.fn().mockResolvedValue({});
    setActiveMode.mockResolvedValue({ user: { active_mode: 'service_provider' } });
    useAuth.mockReturnValue({
      user: { user_id: 'user-1', name: 'Fred Besmonte' },
      provider: { verification_status: 'verified' },
      refreshUser,
      signOut: jest.fn(),
    });
  });

  afterEach(() => {
    if (renderer) ReactTestRenderer.act(() => renderer.unmount());
    renderer = null;
    jest.restoreAllMocks();
  });

  const renderProfile = async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<CustomerProfile navigation={navigation} />);
    });
  };

  test('shows the complete Switch as Service Provider label and saves provider mode', async () => {
    await renderProfile();
    const button = findPressableForText(renderer, 'Switch as Service Provider');
    expect(button).toBeDefined();

    await ReactTestRenderer.act(async () => button.props.onPress());

    expect(setActiveMode).toHaveBeenCalledWith('service_provider');
    expect(refreshUser).toHaveBeenCalledTimes(1);
    expect(setActiveMode.mock.invocationCallOrder[0]).toBeLessThan(refreshUser.mock.invocationCallOrder[0]);
    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'ServiceProviderDashboard' }],
    });
  });

  test('reserves the remaining row width and scales the complete provider label when needed', async () => {
    await renderProfile();
    const label = renderer.root.findAll(
      (node) => node.props.children === 'Switch as Service Provider'
    )[0];

    expect(label).toBeDefined();
    expect(label.props.numberOfLines).toBe(1);
    expect(label.props.adjustsFontSizeToFit).toBe(true);
    expect(label.props.minimumFontScale).toBe(0.75);
    expect(StyleSheet.flatten(label.props.style)).toMatchObject({ flex: 1, flexShrink: 1 });
  });

  test('does not switch dashboards when provider mode cannot be saved', async () => {
    setActiveMode.mockRejectedValue(new Error('Network unavailable'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderProfile();

    await ReactTestRenderer.act(async () => {
      await findPressableForText(renderer, 'Switch as Service Provider').props.onPress();
    });

    expect(refreshUser).not.toHaveBeenCalled();
    expect(navigation.reset).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Unable to switch account', 'Network unavailable');
  });
});
