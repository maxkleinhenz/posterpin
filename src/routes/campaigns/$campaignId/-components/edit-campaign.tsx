import type { Campaign } from "convex/schema";
import { SquarePen } from "lucide-react";

import { CampaignDialog } from "@/components/campaign-dialog";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useUpdateCampaignMutation } from "@/queries/campaigns";

export default function EditCampaign({ campaign }: { campaign: Campaign }) {
	const updateCampaignMutation = useUpdateCampaignMutation();

	return (
		<CampaignDialog
			trigger={
				<Tooltip>
					<TooltipTrigger asChild>
						<DialogTrigger asChild>
							{/* A plain pencil already stands for drawing on the map. */}
							<Button
								variant="ghost"
								size="icon-xl"
								aria-label="Kampagne bearbeiten"
							>
								<SquarePen className="size-5" />
							</Button>
						</DialogTrigger>
					</TooltipTrigger>
					<TooltipContent className="px-2 py-1 text-xs" side="bottom">
						Kampagne bearbeiten
					</TooltipContent>
				</Tooltip>
			}
			title="Kampagne bearbeiten"
			description="Ändere die Angaben der Kampagne. Bewege die Karte, um den Standardmittelpunkt zu setzen."
			campaign={campaign}
			onSave={(data) =>
				updateCampaignMutation.mutateAsync({ id: campaign._id, ...data })
			}
			saveLabel={
				updateCampaignMutation.isPending ? "Speichere..." : "Speichern"
			}
			isSaving={updateCampaignMutation.isPending}
		/>
	);
}
