import React, { useState } from 'react';
import ReportForm from '../components/ReportForm';
import ReportSubmittedModal from '../components/ReportSubmittedModal';
import { REPORT_TYPES } from '../api/report_api';

const DEFAULT_RETURN_TO = 'CustomerProfile';

// Opened from "Report a System Error" in ReportProblemCustomer.js.
// Submits to POST /reports with type 'system_error' (shows on the Admin side).
// On success, shows the shared "Report Submitted" modal.
const ReportSystemErrorCustomer = ({ navigation, route }) => {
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

export default ReportSystemErrorCustomer;