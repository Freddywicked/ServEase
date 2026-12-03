import { normalizeHistoryDetails } from '../utils/historyHelpers';

const historyResponse = {
    payments: [
        { id: 'initial', stage: 'initial', label: 'Initial Payment', amount: 300, serviceFee: 15, total: 315 },
        { id: 'additional', stage: 'additional', label: 'Additional Payment', amount: 100, serviceFee: 0, total: 100 },
        { id: 'final', stage: 'final', label: 'Final Payment', amount: 1200, serviceFee: 60, total: 1260 },
    ],
    serviceFee: 75,
    totalPaid: 1675,
    totalPayment: 1675,
    netEarnings: 1600,
};

describe('history payment details', () => {
    test('customer sees stage amounts, service fee, and gross total paid', () => {
        const result = normalizeHistoryDetails(historyResponse, 'customer');

        expect(result.payments).toEqual([
            { key: 'initial', label: 'Initial Payment', value: 300 },
            { key: 'additional', label: 'Additional Payment', value: 100 },
            { key: 'final', label: 'Final Payment', value: 1200 },
            { key: 'serviceFee', label: 'Service Fee', value: 75 },
            { key: 'total', label: 'Total paid', value: 1675, bold: true },
        ]);
    });

    test('provider sees the same stages and net total payment without fee breakdown rows', () => {
        const result = normalizeHistoryDetails(historyResponse, 'provider');

        expect(result.payments).toEqual([
            { key: 'initial', label: 'Initial Payment', value: 300 },
            { key: 'additional', label: 'Additional Payment', value: 100 },
            { key: 'final', label: 'Final Payment', value: 1200 },
            { key: 'total', label: 'Total payment', value: 1600, bold: true },
        ]);
    });

    test('older aggregate-only provider responses remain supported', () => {
        const result = normalizeHistoryDetails({ totalPayment: 1675, serviceFee: 75, netEarnings: 1600 }, 'provider');

        expect(result.payments.map((row) => row.label)).toEqual(['Total payment', 'Service fee', 'Net earnings']);
    });
});
