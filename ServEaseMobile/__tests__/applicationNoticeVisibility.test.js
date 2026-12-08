import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import useApplicationNoticeVisibility, {
  applicationNoticeStorageKey,
} from '../hooks/useApplicationNoticeVisibility';

let visible;
const CaptureVisibility = ({ userId, status }) => {
  visible = useApplicationNoticeVisibility(userId, status);
  return null;
};

describe('provider application notice visibility', () => {
  let renderer;

  const renderNotice = async (status, userId = 'user-1') => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<CaptureVisibility userId={userId} status={status} />);
    });
  };

  const unmountNotice = async () => {
    await ReactTestRenderer.act(async () => renderer.unmount());
    renderer = null;
  };

  beforeEach(async () => {
    visible = undefined;
    await AsyncStorage.clear();
  });

  afterEach(async () => {
    if (renderer) await unmountNotice();
  });

  test('an approval notice appears once and stays hidden after a remount', async () => {
    await renderNotice('verified');
    expect(visible).toBe(true);
    expect(await AsyncStorage.getItem(applicationNoticeStorageKey('user-1', 'verified'))).toBe('true');

    await unmountNotice();
    await renderNotice('verified');
    expect(visible).toBe(false);
  });

  test('pending remains visible and a new application can show its next decision', async () => {
    await renderNotice('verified');
    expect(visible).toBe(true);
    await unmountNotice();

    await renderNotice('pending');
    expect(visible).toBe(true);
    await unmountNotice();

    await renderNotice('pending');
    expect(visible).toBe(true);
    await unmountNotice();

    await renderNotice('verified');
    expect(visible).toBe(true);
  });

  test('notices are acknowledged independently for each account', async () => {
    await renderNotice('verified', 'user-1');
    await unmountNotice();

    await renderNotice('verified', 'user-2');
    expect(visible).toBe(true);
  });
});
