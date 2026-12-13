import { PayrollWorkspace } from "@/features/payroll/payroll-workspace"

export default async function PayrollPage({ params }: { params: Promise<{ section?: string[] }> }) {
	const { section } = await params
	return <PayrollWorkspace section={section} />
}
