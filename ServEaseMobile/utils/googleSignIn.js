const WEB_CLIENT_ID = '299475570445-jigm82j3fc3m5224datdh5haes9gmp8u.apps.googleusercontent.com';
const getGoogleSigninModule = () => require('@react-native-google-signin/google-signin');

let configured = false;
const ensureConfigured = () => {
    if (configured) return;
    const { GoogleSignin } = getGoogleSigninModule();
    GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, offlineAccess: false });
    configured = true;
};

export const signInWithGoogle = async () => {
    ensureConfigured();
    const { GoogleSignin, statusCodes } = getGoogleSigninModule();
    const { loginWithGoogle } = require('../api/client');
    try {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const response = await GoogleSignin.signIn();
        const idToken = response?.data?.idToken;
        if (!idToken) throw new Error('Google did not return an ID token. Please try again.');
        return await loginWithGoogle(idToken);
    } catch (error) {
        if (error?.code === statusCodes.SIGN_IN_CANCELLED) {
            const cancelled = new Error('Sign-in cancelled');
            cancelled.cancelled = true;
            throw cancelled;
        }
        if (error?.code === statusCodes.DEVELOPER_ERROR) {
            throw new Error(
                'Google sign-in is misconfigured (DEVELOPER_ERROR). Re-check the SHA-1 fingerprint in Firebase and that google-services.json is up to date.'
            );
        }
        throw error;
    }
};

export const signOutGoogle = async () => {
    try {
        ensureConfigured();
        const { GoogleSignin } = getGoogleSigninModule();
        await GoogleSignin.signOut();
    } catch {
    }
};
