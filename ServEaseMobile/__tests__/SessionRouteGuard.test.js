import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { navigationRef, SessionRouteGuard } from '../App';
import { useAuth } from '../context/auth_context';

jest.mock('../context/auth_context', () => ({
  ...jest.requireActual('../context/auth_context'),
  useAuth: jest.fn(),
}));

describe('SessionRouteGuard navigation routing', () => {
  let renderer;

  const renderGuard = async (routeName) => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionRouteGuard routeName={routeName} />);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({
      user: { user_id: 'user-1' },
      provider: null,
      restoring: false,
    });
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    jest.spyOn(navigationRef, 'reset').mockImplementation(() => {});
  });

  afterEach(() => {
    if (renderer) ReactTestRenderer.act(() => renderer.unmount());
    renderer = null;
    jest.restoreAllMocks();
  });

  test('does not override CompleteProfile with a stale LoginScreen route state', async () => {
    jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'CompleteProfile' });

    await renderGuard('LoginScreen');

    expect(navigationRef.reset).not.toHaveBeenCalled();
  });

  test('still redirects an authenticated user away from LoginScreen', async () => {
    jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'LoginScreen' });

    await renderGuard('LoginScreen');

    expect(navigationRef.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'CustomerDashboard' }],
    });
  });

  test('still redirects an expired session away from a protected screen', async () => {
    useAuth.mockReturnValue({ user: null, provider: null, restoring: false });
    jest.spyOn(navigationRef, 'getCurrentRoute').mockReturnValue({ name: 'CustomerDashboard' });

    await renderGuard('CustomerDashboard');

    expect(navigationRef.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'LoginScreen' }],
    });
  });
});
