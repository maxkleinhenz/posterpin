export type CampaignPhase = "running" | "upcoming" | "ended";

type Period = { startAt?: number | null; endAt?: number | null };

const DAY = 24 * 60 * 60 * 1000;

// Dates are stored as the midnight a day starts with, and a campaign still runs
// on its end date. Adding a day instead of looking up the end of that day keeps
// the result independent of the time zone the server renders in.
function getEnd(endAt: number) {
	return endAt + DAY;
}

export function getCampaignPhase(
	{ startAt, endAt }: Period,
	now: number,
): CampaignPhase {
	if (endAt != null && now >= getEnd(endAt)) return "ended";
	if (startAt != null && now < startAt) return "upcoming";
	return "running";
}

export function groupCampaigns<T extends Period>(campaigns: T[], now: number) {
	const groups: Record<CampaignPhase, T[]> = {
		running: [],
		upcoming: [],
		ended: [],
	};
	for (const campaign of campaigns)
		groups[getCampaignPhase(campaign, now)].push(campaign);

	const end = (campaign: T) => campaign.endAt ?? Number.MAX_SAFE_INTEGER;
	groups.running.sort((a, b) => end(a) - end(b));
	groups.upcoming.sort((a, b) => (a.startAt ?? 0) - (b.startAt ?? 0));
	groups.ended.sort((a, b) => end(b) - end(a));
	return groups;
}

export function describeTimeLeft(campaign: Period, now: number) {
	const phase = getCampaignPhase(campaign, now);
	if (phase === "upcoming" && campaign.startAt != null)
		return `Startet ${inDays(Math.ceil((campaign.startAt - now) / DAY))}`;
	if (phase === "running" && campaign.endAt != null)
		return `Endet ${inDays(Math.ceil((campaign.endAt - now) / DAY))}`;
	return null;
}

function inDays(days: number) {
	if (days <= 0) return "heute";
	return days === 1 ? "morgen" : `in ${days} Tagen`;
}

export function formatPeriod({ startAt, endAt }: Period, timeZone?: string) {
	const dayAndMonth = { day: "numeric", month: "long", timeZone } as const;
	const full = new Intl.DateTimeFormat("de-DE", {
		...dayAndMonth,
		year: "numeric",
	});
	if (startAt == null)
		return endAt == null ? "Ohne Zeitraum" : `Bis ${full.format(endAt)}`;
	if (endAt == null) return `Ab ${full.format(startAt)}`;
	const start = full.format(startAt);
	const end = full.format(endAt);
	if (start === end) return end;
	// "Same year" has to be judged in the time zone the dates are shown in.
	const year = new Intl.DateTimeFormat("de-DE", { year: "numeric", timeZone });
	const sameYear = year.format(startAt) === year.format(endAt);
	return `${sameYear ? new Intl.DateTimeFormat("de-DE", dayAndMonth).format(startAt) : start} – ${end}`;
}
