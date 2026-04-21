import { AssetEventWorkbench } from "@/features/assets/components/asset-event-workbench"

export default function Page() {
	return (
		<AssetEventWorkbench
			mode="Pullout"
			title="Asset Pullout"
			description="Track temporary removals for repair, inspection, and other off-cycle custody changes."
		/>
	)
}
