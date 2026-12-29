import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { campaignsQueries } from "@/queries/campaigns";
import { pinQueries } from "@/queries/pins";

import CampaignBoard from "./-components/campaign-board";
import CreateCampaign from "./-components/create-campaign";

export const Route = createFileRoute("/")({
	loader: async ({ context: { queryClient } }) => {
		const campaigns = await queryClient.ensureQueryData(
			campaignsQueries.list(),
		);
		// Prefetching never throws: a campaign whose posters fail to load is still
		// listed, just without its numbers.
		await Promise.all(
			campaigns.map(({ _id }) =>
				queryClient.prefetchQuery(pinQueries.summary(_id)),
			),
		);
		// Sent along so server and browser sort the campaigns by the same clock.
		return { now: Date.now() };
	},
	component: App,
});

function App() {
	const { now } = Route.useLoaderData();
	const { data: campaigns } = useSuspenseQuery(campaignsQueries.list());

	return (
		<main className="mx-auto min-h-screen max-w-6xl px-4 py-8 md:px-8 md:py-12">
			<header className="mb-12 flex flex-wrap items-center justify-between gap-4">
				{/* One step above the section headers. Grows with the screen, as the
				    single long word cannot wrap on a phone. */}
				<h1 className="text-[clamp(2rem,10vw,3.75rem)] leading-none font-extrabold tracking-tight">
					Kampagnenplaner
				</h1>
				{campaigns.length > 0 && <CreateCampaign />}
			</header>
			{campaigns.length > 0 ? (
				<CampaignBoard campaigns={campaigns} now={now} />
			) : (
				<EmptyBoard />
			)}
		</main>
	);
}

function EmptyBoard() {
	return (
		<div className="grid justify-items-start gap-6 border-4 border-dashed p-6 md:p-10">
			<div className="grid gap-2">
				<h2 className="text-3xl font-extrabold tracking-tight text-balance md:text-5xl">
					Noch keine Kampagne
				</h2>
				<p className="max-w-prose text-muted-foreground">
					Lege eine Kampagne an und wähle ihren Mittelpunkt auf der Karte.
					Danach kannst du Plakate planen und aufhängen.
				</p>
			</div>
			<CreateCampaign />
		</div>
	);
}
