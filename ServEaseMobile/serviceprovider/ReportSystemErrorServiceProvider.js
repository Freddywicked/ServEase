import React, { useState } from 'react';
import ReportForm from '../components/ReportForm';
import ReportSubmittedModal from '../components/ReportSubmittedModal';
import { REPORT_TYPES, REPORTER_ROLES } from '../api/report_api';

const DEFAULT_RETURN_TO = 'ServiceProviderProfile';

// Opened from "Report a System Error" in ReportProblemServiceProvider.js.
// Submits to POST /reports with type 'system_error', reporter_role 'service_provider'
// (shows on the Admin side). On success, shows the shared "Report Submitted" modal.
const ReportSystemErrorServiceProvider = ({ navigation, route }) => {
    const [showConfirmation, setShowConfirmation] = useState(false);

    const handleCloseConfirmation = () => {
        setShowConfirmation(false);
        navigation.navigate(route?.params?.returnTo || DEFAULT_RETURN_TO);
    };

    return (
        <>
            <ReportForm
                navigation={navigation}
                route={route}
                type={REPORT_TYPES.SYSTEM_ERROR}
                typeLabel="System Error"
                reporterRole={REPORTER_ROLES.SERVICE_PROVIDER}
                defaultReturnTo={DEFAULT_RETURN_TO}
                onSubmitSuccess={() => setShowConfirmation(true)}
            />
            <ReportSubmittedModal
                visible={showConfirmation}
                onClose={handleCloseConfirmation}
            />
        </>
    );
};

export default ReportSystemErrorServiceProvider;