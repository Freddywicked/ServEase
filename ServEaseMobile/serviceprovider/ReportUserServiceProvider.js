import React, { useState } from 'react';
import ReportForm from '../components/ReportForm';
import ReportSubmittedModal from '../components/ReportSubmittedModal';
import { REPORT_TYPES, REPORTER_ROLES } from '../api/report_api';

const DEFAULT_RETURN_TO = 'ServiceProviderProfile';

// Opened from "Report a User" in ReportProblemServiceProvider.js.
// Submits to POST /reports with type 'user_report', reporter_role 'service_provider'
// (shows on the Admin side). On success, shows the shared "Report Submitted" modal.
// Optional route params forwarded to the backend when a screen opens this form
// about a specific person: { reportedUserId, reportedUserName, serviceRequestId, returnTo }.
const ReportUserServiceProvider = ({ navigation, route }) => {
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
                type={REPORT_TYPES.USER_REPORT}
                typeLabel="User Report"
                showUserName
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

export default ReportUserServiceProvider;