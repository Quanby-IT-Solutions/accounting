import { AssetEventWorkbench } from "@/features/assets/components/asset-event-workbench"

export default function Page() {
	return (
		<AssetEventWorkbench
			mode="Return"
			title="Asset Return"
			description="Receive returned assets, validate their condition, and restore accountable custody."
		/>
	)
}
