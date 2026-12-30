import { Plus } from "lucide-react";

import { CampaignDialog } from "@/components/campaign-dialog";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { useAddCampaignMutation } from "@/queries/campaigns";

import { defaultPinColor } from "../../../shared/pins";

const emptyCampaign = {
	name: "",
	color: defaultPinColor,
	longitude: 13.7266,
	latitude: 51.0299,
};

export default function CreateCampaign() {
	const addCampaignMutation = useAddCampaignMutation();

	return (
		<CampaignDialog
			trigger={
				<DialogTrigger asChild>
					<Button>
						<Plus /> Neue Kampagne
					</Button>
				</DialogTrigger>
			}
			title="Neue Kampagne"
			description="Lege eine neue Kampagne an. Bewege die Karte, um den Standardmittelpunkt zu setzen."
			campaign={emptyCampaign}
			onSave={addCampaignMutation.mutateAsync}
			saveLabel={
				addCampaignMutation.isPending ? "Erstelle..." : "Kampagne erstellen"
			}
			isSaving={addCampaignMutation.isPending}
		/>
	);
}
