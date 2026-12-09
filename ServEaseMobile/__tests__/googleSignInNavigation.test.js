import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text, TouchableOpacity } from 'react-native';
import LoginScreen from '../screens/LoginScreen';
import { useAuth } from '../context/auth_context';
import { signInWithGoogle } from '../utils/googleSignIn';

jest.mock('react-native-linear-gradient', () => 'LinearGradient');

jest.mock('../api/client', () => ({
  login: jest.fn(),
}));

jest.mock('../context/auth_context', () => ({
  ...jest.requireActual('../context/auth_context'),
  useAuth: jest.fn(),
}));

jest.mock('../utils/googleSignIn', () => ({
  signInWithGoogle: jest.fn(),
}));

describe('LoginScreen Google authentication routing', () => {
  let renderer;
  let navigation;
  let setUser;
  let setProvider;

  beforeEach(async () => {
    jest.clearAllMocks();
    navigation = { reset: jest.fn(), navigate: jest.fn() };
    setUser = jest.fn();
    setProvider = jest.fn();
    useAuth.mockReturnValue({ setUser, setProvider });

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<LoginScreen navigation={navigation} />);
    });
  });

  afterEach(() => {
    if (renderer) ReactTestRenderer.act(() => renderer.unmount());
    renderer = null;
  });

  const continueWithGoogle = async () => {
    const googleButton = renderer.root.findAllByType(TouchableOpacity).find((button) =>
      button.findAllByType(Text).some((text) => text.props.children === 'Continue with Google')
    );

    await ReactTestRenderer.act(async () => {
      await googleButton.props.onPress();
    });
  };

  test('logs a returning Google user straight in when their phone is already verified', async () => {
    const user = { user_id: 'returning-user', phone_number: '+639171234567' };
    const provider = null;
    signInWithGoogle.mockResolvedValue({ user, provider, needsPhone: false });

    await continueWithGoogle();

    expect(setUser).toHaveBeenCalledWith(user);
    expect(setProvider).toHaveBeenCalledWith(provider);
    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'CustomerDashboard' }],
    });
    expect(navigation.reset).not.toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'CompleteProfile' }],
    });
  });

  test('still asks a first-time Google user to add and verify a phone number', async () => {
    const user = { user_id: 'new-user', phone_number: null };
    signInWithGoogle.mockResolvedValue({ user, provider: null, needsPhone: true });

    await continueWithGoogle();

    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'CompleteProfile' }],
    });
  });

  test('restores the provider dashboard for a returning verified provider', async () => {
    const user = {
      user_id: 'returning-provider',
      phone_number: '+639171234567',
      active_mode: 'service_provider',
    };
    const provider = { verification_status: 'verified' };
    signInWithGoogle.mockResolvedValue({ user, provider, needsPhone: false });

    await continueWithGoogle();

    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'ServiceProviderDashboard' }],
    });
  });
});
