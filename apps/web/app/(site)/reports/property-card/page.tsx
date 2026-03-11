import { GamReportWorkbench } from "@/features/gam/components/gam-report-workbench"
import { newReportConfigs } from "@/features/gam/config/new-report-config"

export default function Page() {
	return <GamReportWorkbench {...newReportConfigs["property-card"]} />
}
