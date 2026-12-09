import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { handleMainTabBeforeRemove } from '../navigation/mainTabBackNavigation';

const Stack = createNativeStackNavigator();
const EmptyScreen = () => null;

describe('main tab back stack integration', () => {
  let renderer;
  let navigationRef;

  beforeEach(async () => {
    navigationRef = createNavigationContainerRef();
    const screenListeners = ({ route }) => ({
      beforeRemove: (event) => handleMainTabBeforeRemove(navigationRef, route.name, event),
    });

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <NavigationContainer ref={navigationRef}>
          <Stack.Navigator screenListeners={screenListeners}>
            <Stack.Screen name="CustomerDashboard" component={EmptyScreen} />
            <Stack.Screen name="FindServiceProvider" component={EmptyScreen} />
            <Stack.Screen name="ProviderDetails" component={EmptyScreen} />
            <Stack.Screen name="Track" component={EmptyScreen} />
            <Stack.Screen name="MessageCustomer" component={EmptyScreen} />
            <Stack.Screen name="CustomerProfile" component={EmptyScreen} />
            <Stack.Screen name="ServiceProviderDashboard" component={EmptyScreen} />
            <Stack.Screen name="IncomingServiceRequest" component={EmptyScreen} />
            <Stack.Screen name="Jobs" component={EmptyScreen} />
            <Stack.Screen name="MessageServiceProvider" component={EmptyScreen} />
            <Stack.Screen name="ServiceProviderProfile" component={EmptyScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      );
    });
  });

  afterEach(() => {
    if (renderer) ReactTestRenderer.act(() => renderer.unmount());
    renderer = null;
  });

  const navigate = async (routeName) => {
    await ReactTestRenderer.act(async () => navigationRef.navigate(routeName));
  };

  const goBack = async () => {
    await ReactTestRenderer.act(async () => navigationRef.goBack());
  };

  test('customer back cannot restore the previously visited tabs', async () => {
    await navigate('FindServiceProvider');
    await navigate('Track');
    await navigate('MessageCustomer');
    await navigate('CustomerProfile');

    await goBack();

    expect(navigationRef.getCurrentRoute().name).toBe('CustomerDashboard');
    expect(navigationRef.getRootState().index).toBe(0);
    expect(navigationRef.getRootState().routes).toHaveLength(1);
  });

  test('provider back cannot restore the previously visited tabs', async () => {
    await navigate('ServiceProviderDashboard');
    await navigate('IncomingServiceRequest');
    await navigate('Jobs');
    await navigate('MessageServiceProvider');
    await navigate('ServiceProviderProfile');

    await goBack();

    expect(navigationRef.getCurrentRoute().name).toBe('ServiceProviderDashboard');
    expect(navigationRef.getRootState().index).toBe(0);
    expect(navigationRef.getRootState().routes).toHaveLength(1);
  });

  test('provider details pops to Find before Find returns to Dashboard', async () => {
    await navigate('FindServiceProvider');
    await navigate('ProviderDetails');

    await goBack();
    expect(navigationRef.getCurrentRoute().name).toBe('FindServiceProvider');

    await goBack();
    expect(navigationRef.getCurrentRoute().name).toBe('CustomerDashboard');
    expect(navigationRef.getRootState().routes).toHaveLength(1);
  });
});
