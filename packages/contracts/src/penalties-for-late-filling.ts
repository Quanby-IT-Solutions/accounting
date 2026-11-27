export type CompromiseTableType = 'WITH_TAX_DUE' | 'NO_TAX_DUE';

export interface PenaltyTier {
    minBracket: number;
    maxBracket: number | null; // null represents the top tier ("Over X")
    penaltyAmount: number;
}

/**
 * Statutory Compromise Penalty Matrix for Late Filing 
 * Source: BIR Revenue Memorandum Order (RMO) No. 7-2015 Annex A
 */
export const BIR_COMPROMISE_MATRIX: Record<CompromiseTableType, PenaltyTier[]> = {
    // Table 1: Returns WITH Tax Due (evaluated against unpaid tax amount)
    WITH_TAX_DUE: [
        { minBracket: 0, maxBracket: 5000, penaltyAmount: 1000 },
        { minBracket: 5000, maxBracket: 10000, penaltyAmount: 3000 },
        { minBracket: 10000, maxBracket: 20000, penaltyAmount: 5000 },
        { minBracket: 20000, maxBracket: 50000, penaltyAmount: 10000 },
        { minBracket: 50000, maxBracket: 100000, penaltyAmount: 15000 },
        { minBracket: 100000, maxBracket: 500000, penaltyAmount: 20000 },
        { minBracket: 500000, maxBracket: 1000000, penaltyAmount: 30000 },
        { minBracket: 1000000, maxBracket: 5000000, penaltyAmount: 40000 },
        { minBracket: 5000000, maxBracket: null, penaltyAmount: 50000 },
    ],

    // Table 2: Returns WITHOUT Tax Due (evaluated against gross sales/receipts)
    NO_TAX_DUE: [
        { minBracket: 0, maxBracket: 50000, penaltyAmount: 1000 },
        { minBracket: 50000, maxBracket: 100000, penaltyAmount: 3000 },
        { minBracket: 100000, maxBracket: 500000, penaltyAmount: 5000 },
        { minBracket: 500000, maxBracket: 5000000, penaltyAmount: 10000 },
        { minBracket: 5000000, maxBracket: 10000000, penaltyAmount: 15000 },
        { minBracket: 10000000, maxBracket: 25000000, penaltyAmount: 20000 },
        { minBracket: 25000000, maxBracket: null, penaltyAmount: 25000 },
    ],
};