import React, { useState } from 'react';
import ReportForm from '../components/ReportForm';
import ReportSubmittedModal from '../components/ReportSubmittedModal';
import { REPORT_TYPES } from '../api/report_api';

const DEFAULT_RETURN_TO = 'CustomerProfile';
const ReportUserCustomer = ({ navigation, route }) => {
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

export default ReportUserCustomer;