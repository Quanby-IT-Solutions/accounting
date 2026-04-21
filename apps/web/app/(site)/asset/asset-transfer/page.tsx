import { AssetEventWorkbench } from "@/features/assets/components/asset-event-workbench"

export default function Page() {
	return (
		<AssetEventWorkbench
			mode="Transfer"
			title="Asset Transfer"
			description="Reassign issued assets across people and offices while preserving the custody chain."
		/>
	)
}
