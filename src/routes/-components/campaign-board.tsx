import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useHydrated } from "@tanstack/react-router";
import type { Campaign } from "convex/schema";
import { ChevronDown, ChevronRight } from "lucide-react";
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
	const summaries = new Map(
		useQueries({
			queries: campaigns.map(({ _id }) => pinQueries.summary(_id)),
		}).map(({ data }, index) => [campaigns[index]._id, data]),
	);
	// Null while the posters of one of them are not known, instead of a sum that
	// is too low.
	function count(group: Campaign[], status: keyof PinSummary) {
		let sum = 0;
		for (const { _id } of group) {
			const summary = summaries.get(_id);
			if (!summary) return null;
			sum += summary[status];
		}
		return sum;
	}
	// Whether posters still hang decides what is left to do. Until that is known,
	// an ended campaign is called neither overdue nor done.
	const hungIn = ({ _id }: Campaign) => summaries.get(_id)?.hung;
	const overdue = ended.filter((campaign) => (hungIn(campaign) ?? 0) > 0);
	const done = ended.filter((campaign) => hungIn(campaign) === 0);
	const unknown = ended.filter((campaign) => hungIn(campaign) == null);

	return (
		<div className="grid grid-cols-1 gap-12">
			{running.length > 0 && (
				<Section
					title="Läuft"
					count={count(running, "hung")}
					label={(count) => (count === 1 ? "hängt" : "hängen")}
				>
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
				<Section
					title="Demnächst"
					count={count(upcoming, "planned")}
					label={() => "geplant"}
				>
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
			{overdue.length > 0 && (
				<Section
					title="Überfällig"
					count={count(overdue, "hung")}
					label={() => "abhängen"}
				>
					<EndedCampaigns campaigns={overdue} />
				</Section>
			)}
			{unknown.length > 0 && (
				<Section title="Beendet">
					<EndedCampaigns campaigns={unknown} />
				</Section>
			)}
			{done.length > 0 && (
				<details className="group/done">
					<summary className="flex min-h-11 cursor-pointer list-none items-center justify-between border-b font-semibold outline-offset-2 outline-foreground focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
						{`Abgeschlossen (${done.length})`}
						<ChevronDown
							aria-hidden
							className="size-5 group-open/done:rotate-180"
						/>
					</summary>
					<ul className="divide-y border-b">
						{done.map((campaign) => (
							<EndedCampaign key={campaign._id} campaign={campaign} />
						))}
					</ul>
				</details>
			)}
		</div>
	);
}

function Section({
	title,
	count,
	label,
	children,
}: {
	title: string;
	count?: number | null;
	label?: (count: number) => string;
	children: ReactNode;
}) {
	return (
		<section className="grid grid-cols-1 gap-4">
			<div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b-4 border-foreground pb-2">
				<h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">
					{title}
				</h2>
				{count != null && count > 0 && (
					<p className="font-semibold tabular-nums">
						{`${count.toLocaleString("de-DE")} ${count === 1 ? "Plakat" : "Plakate"} ${label?.(count) ?? ""}`}
					</p>
				)}
			</div>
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
	const titleSize = isRunning
		? "text-3xl leading-none md:text-5xl"
		: "text-2xl leading-tight";

	return (
		<li
			style={{ "--poster": color.rgb } as CSSProperties}
			className={cn(
				linkedArea,
				// Shares its two rows with the cards next to it, so that period and
				// progress line up no matter how much the others have to show.
				"pressable row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid",
				isRunning
					? ["bg-(--poster) p-6 md:p-8", color.text]
					: "border-4 border-(--poster) bg-(--poster)/18 p-5",
			)}
		>
			<div
				className={cn(
					"flex flex-col justify-between",
					isRunning ? "min-h-40 gap-10" : "min-h-24 gap-8",
				)}
			>
				<div className="flex items-baseline justify-between gap-4">
					<div className="grid min-w-0 flex-1 grid-cols-1 gap-2">
						<h3
							className={cn(
								"font-extrabold tracking-tight text-balance wrap-break-word hyphens-auto",
								titleSize,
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
						// Centered on the capitals of the first title line: it stands on the
						// baseline and moves down by what it is taller than half of them.
						className={cn(
							"shrink-0 translate-y-[calc(50%-0.5cap)]",
							titleSize,
							isRunning ? "size-8" : "size-6",
						)}
					/>
				</div>
				<p className="flex flex-wrap-reverse justify-between gap-x-6">
					<span>
						<Period campaign={campaign} />
					</span>
					{timeLeft && <span className="font-semibold">{timeLeft}</span>}
				</p>
			</div>
			{summary.data ? (
				<PosterProgress summary={summary.data} />
			) : (
				<p className={belowNoBar}>
					{summary.isError
						? "Plakate konnten nicht geladen werden."
						: "Lade Plakate …"}
				</p>
			)}
		</li>
	);
}

// Keeps text on the line of the legend where there is no bar above it: the bar
// is 1.25rem high, and 0.375rem away from the legend.
const belowNoBar = "pt-[1.625rem]";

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
	const isEmpty = states.length === 0;

	return (
		<div className="grid content-start gap-1.5">
			<div
				aria-hidden
				className={cn(
					"flex h-5 gap-1",
					isEmpty && "border-2 border-current/25",
				)}
			>
				{states.map(({ key, swatch }) => (
					<div
						key={key}
						className={cn("min-w-2 basis-0", swatch)}
						style={{ flexGrow: summary[key] }}
					/>
				))}
			</div>
			{isEmpty ? (
				<p>Noch keine Plakate</p>
			) : (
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
			)}
		</div>
	);
}

function EndedCampaigns({ campaigns }: { campaigns: Campaign[] }) {
	return (
		<ul className="-mt-4 divide-y border-b">
			{campaigns.map((campaign) => (
				<EndedCampaign key={campaign._id} campaign={campaign} />
			))}
		</ul>
	);
}

function EndedCampaign({ campaign }: { campaign: Campaign }) {
	const summary = useQuery(pinQueries.summary(campaign._id));

	return (
		<li
			className={cn(
				linkedArea,
				"grid items-center gap-x-6 gap-y-1 active:bg-muted py-4 pr-8 md:grid-cols-[1fr_auto_10rem]",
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
