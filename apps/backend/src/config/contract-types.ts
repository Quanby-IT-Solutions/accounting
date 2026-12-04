import type { InferContractRouterInputs, InferContractRouterOutputs } from "@orpc/contract"

import { type v1Contract } from "@repo/contracts"
import type { paymentsContract } from "@repo/contracts/src/modules/v1/payments/payments.contract"
import type { refundTransactionsContract } from "@repo/contracts/src/modules/v1/refund-transactions/refund-transactions.contract"
import type { salesReturnsContract } from "@repo/contracts/src/modules/v1/sales-returns/sales-returns.contract"

// These services also support invoicing internally without exposing standalone API routes.
type InternalServiceContracts = {
	payments: typeof paymentsContract
	refundTransactions: typeof refundTransactionsContract
	salesReturns: typeof salesReturnsContract
}

type BackendContracts = typeof v1Contract & InternalServiceContracts

export type V1Inputs = InferContractRouterInputs<BackendContracts>
export type V1Outputs = InferContractRouterOutputs<BackendContracts>
