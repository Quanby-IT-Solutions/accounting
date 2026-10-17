export function voidBranchScope(role: string, branchId: number | null) {
	return role === "super_administrator" ? null : branchId
}

export function voidInvoiceMatchesWorkspace(
	workspace: { companyId: string; branchId: number | null },
	invoice: { companyId: string; branchId: number | null }
) {
	return (
		workspace.companyId === invoice.companyId &&
		(workspace.branchId === null || workspace.branchId === invoice.branchId)
	)
}
