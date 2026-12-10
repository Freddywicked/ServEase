import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import Payment, { isPaymentMethodUnavailable } from '../customer/Payment';

jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children }) => children,
}));

jest.mock('react-native-view-shot', () => ({
    captureRef: jest.fn(),
}));

jest.mock('@react-native-camera-roll/camera-roll', () => ({
    CameraRoll: { saveAsset: jest.fn(), save: jest.fn() },
}));

jest.mock('../api/servicerequest_api', () => ({
    payForServiceRequest: jest.fn(),
    getPaymentStatus: jest.fn(),
    getPaymentDue: jest.fn(),
}));

jest.mock('../context/auth_context', () => ({
    useAuth: () => ({ user: null }),
}));

const UNAVAILABLE_MESSAGE = 'This payment method is unavailable right now';

const findMethod = (renderer, label) => {
    const labelNode = renderer.root.findAll((node) => node.props.children === label)[0];
    let touchable = labelNode;
    while (touchable && typeof touchable.props.onPress !== 'function') {
        touchable = touchable.parent;
    }
    return touchable;
};

const hasUnavailableNotice = (renderer) => renderer.root
    .findAll((node) => node.props.children === UNAVAILABLE_MESSAGE).length > 0;

describe('payment method availability', () => {
    test.each([
        ['initial', { gcash: true, qrph: false, card: true, cash: true }],
        ['additional', { gcash: true, qrph: false, card: true, cash: true }],
        ['final', { gcash: true, qrph: false, card: true, cash: false }],
    ])('%s payment uses the correct method rules', (stage, methods) => {
        for (const [method, unavailable] of Object.entries(methods)) {
            expect(isPaymentMethodUnavailable(stage, method)).toBe(unavailable);
        }
        expect(isPaymentMethodUnavailable(stage, null)).toBe(false);
    });

    test.each(['initial', 'additional', 'final'])('%s selection updates the indicator immediately', (paymentStage) => {
        let renderer;
        ReactTestRenderer.act(() => {
            renderer = ReactTestRenderer.create(
                <Payment
                    navigation={{ goBack: jest.fn() }}
                    route={{ params: { paymentStage, amount: 100 } }}
                />,
            );
        });

        expect(hasUnavailableNotice(renderer)).toBe(false);

        ReactTestRenderer.act(() => findMethod(renderer, 'Gcash').props.onPress());
        expect(hasUnavailableNotice(renderer)).toBe(true);

        ReactTestRenderer.act(() => findMethod(renderer, 'QR PH').props.onPress());
        expect(hasUnavailableNotice(renderer)).toBe(false);

        ReactTestRenderer.act(() => findMethod(renderer, 'Debit/Credit').props.onPress());
        expect(hasUnavailableNotice(renderer)).toBe(true);

        ReactTestRenderer.act(() => findMethod(renderer, 'Cash').props.onPress());
        expect(hasUnavailableNotice(renderer)).toBe(paymentStage !== 'final');

        ReactTestRenderer.act(() => renderer.unmount());
    });
});
