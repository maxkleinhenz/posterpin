import { useQuery } from "@tanstack/react-query";
import { Link, useHydrated } from "@tanstack/react-router";
import type { Campaign } from "convex/schema";
import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { colors } from "@/colors";
import {
	describeTimeLeft,
	formatPeriod,
	groupCampaigns,
} from "@/lib/campaign-phase";
import { cn } from "@/lib/utils";
import { pinQueries } from "@/queries/pins";

import { normalizePinColor, type PinSummary } from "../../../shared/pins";

// Campaigns look like their pins do on the map: running ones are solid like a
// hung poster, upcoming ones an outline with a wash like a planned one.
export default function CampaignBoard({
	campaigns,
	now,
}: {
	campaigns: Campaign[];
	now: number;
}) {
	const { running, upcoming, ended } = groupCampaigns(campaigns, now);

	return (
		<div className="grid grid-cols-1 gap-12">
			{running.length > 0 && (
				<Section title="Läuft">
					<ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] gap-4">
						{running.map((campaign) => (
							<CampaignSheet
								key={campaign._id}
								campaign={campaign}
								now={now}
								variant="running"
							/>
						))}
					</ul>
				</Section>
			)}
			{upcoming.length > 0 && (
				<Section title="Demnächst">
					<ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4">
						{upcoming.map((campaign) => (
							<CampaignSheet
								key={campaign._id}
								campaign={campaign}
								now={now}
								variant="upcoming"
							/>
						))}
					</ul>
				</Section>
			)}
			{ended.length > 0 && (
				<Section title="Beendet">
					<ul className="divide-y border-y">
						{ended.map((campaign) => (
							<EndedCampaign key={campaign._id} campaign={campaign} />
						))}
					</ul>
				</Section>
			)}
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="grid grid-cols-1 gap-3">
			<h2 className="font-semibold">{title}</h2>
			{children}
		</section>
	);
}

// The link covers its whole campaign, so the focus ring goes around that too.
const linkedArea =
	"group relative outline-offset-2 outline-foreground has-[a:focus-visible]:outline-2";

function CampaignLink({ campaign }: { campaign: Campaign }) {
	return (
		<Link
			to="/campaigns/$campaignId"
			params={{ campaignId: campaign._id }}
			className="outline-none after:absolute after:inset-0 group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4"
		>
			{campaign.name}
		</Link>
	);
}

function Period({ campaign }: { campaign: Campaign }) {
	// Until the page is interactive the visitor's time zone is unknown, and the
	// first render has to match what the server sent.
	const hydrated = useHydrated();
	return formatPeriod(campaign, hydrated ? undefined : "Europe/Berlin");
}

function CampaignSheet({
	campaign,
	now,
	variant,
}: {
	campaign: Campaign;
	now: number;
	variant: "running" | "upcoming";
}) {
	const summary = useQuery(pinQueries.summary(campaign._id));
	const color = colors[normalizePinColor(campaign.color)];
	const timeLeft = describeTimeLeft(campaign, now);
	const isRunning = variant === "running";

	return (
		<li
			style={{ "--poster": color.rgb } as CSSProperties}
			className={cn(
				linkedArea,
				"flex min-w-0 flex-col justify-between",
				isRunning
					? ["min-h-72 gap-10 bg-(--poster) p-6 md:p-8", color.text]
					: "min-h-52 gap-8 border-4 border-(--poster) bg-(--poster)/18 p-5",
			)}
		>
			<div className="flex items-start justify-between gap-4">
				<div className="grid min-w-0 flex-1 grid-cols-1 gap-2">
					<h3
						className={cn(
							"font-extrabold tracking-tight text-balance wrap-break-word hyphens-auto",
							isRunning
								? "text-3xl leading-none md:text-5xl"
								: "text-2xl leading-tight",
						)}
					>
						<CampaignLink campaign={campaign} />
					</h3>
					{campaign.description && (
						<p className="line-clamp-3 max-w-prose wrap-break-word">
							{campaign.description}
						</p>
					)}
				</div>
				<ChevronRight
					aria-hidden
					className={cn("shrink-0", isRunning ? "size-8" : "size-6")}
				/>
			</div>
			<div className="grid gap-4">
				<p className="flex flex-wrap justify-between gap-x-6">
					<span>
						<Period campaign={campaign} />
					</span>
					{timeLeft && <span className="font-semibold">{timeLeft}</span>}
				</p>
				{summary.data ? (
					<PosterProgress summary={summary.data} />
				) : (
					<p>
						{summary.isError
							? "Plakate konnten nicht geladen werden."
							: "Lade Plakate …"}
					</p>
				)}
			</div>
		</li>
	);
}

const posterStates = [
	{ key: "hung", label: "hängen", swatch: "bg-current" },
	{
		key: "planned",
		label: "geplant",
		swatch: "border-2 border-current",
	},
	{ key: "tookDown", label: "abgehängt", swatch: "bg-current/35" },
] as const;

function PosterProgress({ summary }: { summary: PinSummary }) {
	const states = posterStates.filter(({ key }) => summary[key] > 0);
	if (states.length === 0) return <p>Noch keine Plakate</p>;

	return (
		<div className="grid gap-3">
			<div aria-hidden className="flex h-5 gap-1">
				{states.map(({ key, swatch }) => (
					<div
						key={key}
						className={cn("min-w-2 basis-0", swatch)}
						style={{ flexGrow: summary[key] }}
					/>
				))}
			</div>
			<ul className="flex flex-wrap gap-x-5 gap-y-1">
				{states.map(({ key, label, swatch }) => (
					<li key={key} className="flex items-center gap-2">
						<span aria-hidden className={cn("size-3", swatch)} />
						<span>
							<strong className="tabular-nums">
								{summary[key].toLocaleString("de-DE")}
							</strong>{" "}
							{key === "hung" && summary.hung === 1 ? "hängt" : label}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}

function EndedCampaign({ campaign }: { campaign: Campaign }) {
	const summary = useQuery(pinQueries.summary(campaign._id));

	return (
		<li
			className={cn(
				linkedArea,
				"grid items-center gap-x-6 gap-y-1 py-4 pr-8 md:grid-cols-[1fr_auto_10rem]",
			)}
		>
			<div className="flex min-w-0 items-center gap-3">
				<span
					aria-hidden
					className="size-3 shrink-0"
					style={{ background: colors[normalizePinColor(campaign.color)].rgb }}
				/>
				<h3 className="min-w-0 font-medium wrap-break-word">
					<CampaignLink campaign={campaign} />
				</h3>
			</div>
			<p className="text-sm text-muted-foreground">
				<Period campaign={campaign} />
			</p>
			<p className="text-sm md:text-right">
				{summary.data && <Leftovers summary={summary.data} />}
			</p>
			<ChevronRight
				aria-hidden
				className="absolute top-1/2 right-0 size-5 -translate-y-1/2 text-muted-foreground"
			/>
		</li>
	);
}

// Once a campaign is over, the one thing left to do is taking its posters down.
function Leftovers({ summary }: { summary: PinSummary }) {
	if (summary.hung > 0)
		return (
			<span className="font-semibold">
				{summary.hung.toLocaleString("de-DE")}{" "}
				{summary.hung === 1 ? "hängt" : "hängen"} noch
			</span>
		);
	return (
		<span className="text-muted-foreground">
			{summary.tookDown > 0 ? "Alle abgehängt" : "Keine Plakate"}
		</span>
	);
}
