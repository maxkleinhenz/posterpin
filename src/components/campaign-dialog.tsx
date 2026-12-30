import { zodResolver } from "@hookform/resolvers/zod";
import { useThrottledCallback } from "@tanstack/react-pacer";
import { ClientOnly } from "@tanstack/react-router";
import type { InsertCampaign } from "convex/schema";
import { CalendarIcon, Check, CircleX } from "lucide-react";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { type ReactNode, useId, useState } from "react";
import {
	Controller,
	type ControllerFieldState,
	useForm,
	useWatch,
} from "react-hook-form";
import MapLibre, { Marker } from "react-map-gl/maplibre";
import { z } from "zod";

import { colors, type PinColor } from "@/colors";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { env } from "@/env";
import { cn } from "@/lib/utils";
import { getMapStyleUrl, useMapSettings } from "@/store/map-settings";

import { normalizePinColor, pinColorNames } from "../../shared/pins";

const formSchema = z
	.object({
		name: z.string().min(1, "Name muss ausgefüllt sein"),
		description: z.string(),
		color: z.enum(pinColorNames),
		startAt: z.coerce.date().optional(),
		endAt: z.coerce.date().optional(),
		longitude: z.number(),
		latitude: z.number(),
	})
	.superRefine(({ startAt, endAt }, ctx) => {
		if (!startAt && endAt) {
			ctx.addIssue({
				code: "custom",
				message:
					"Wenn Enddatum ausgefüllt, dann muss auch das Startdatum ausgefüllt sein",
				path: ["startAt"],
			});
		}

		if (startAt && endAt && startAt > endAt) {
			ctx.addIssue({
				code: "custom",
				message: "Startdatum muss vor Enddatum liegen",
				path: ["startAt"],
			});
		}
	});

type FormValues = z.input<typeof formSchema>;
type SubmitValues = z.output<typeof formSchema>;

function toFormValues(campaign: InsertCampaign): FormValues {
	return {
		name: campaign.name,
		description: campaign.description ?? "",
		color: normalizePinColor(campaign.color),
		startAt: campaign.startAt == null ? undefined : new Date(campaign.startAt),
		endAt: campaign.endAt == null ? undefined : new Date(campaign.endAt),
		longitude: campaign.longitude,
		latitude: campaign.latitude,
	};
}

const dateFormatter = new Intl.DateTimeFormat(
	typeof navigator === "undefined" ? "de-DE" : navigator.language,
	{ dateStyle: "short" },
);

export function CampaignDialog({
	trigger,
	title,
	description,
	campaign,
	onSave,
	saveLabel,
	isSaving,
}: {
	trigger: ReactNode;
	title: string;
	description: string;
	// What the form starts with each time the dialog opens.
	campaign: InsertCampaign;
	onSave: (campaign: InsertCampaign) => Promise<unknown>;
	saveLabel: string;
	isSaving: boolean;
}) {
	const mapStyle = useMapSettings((state) => state.mapStyle);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [movingCenter, setMovingCenter] = useState(false);
	const nameInputId = useId();
	const descriptionInputId = useId();
	const mapId = useId();

	const form = useForm<FormValues, undefined, SubmitValues>({
		resolver: zodResolver(formSchema),
		defaultValues: toFormValues(campaign),
	});
	const [watchedName, watchedColor, watchedLongitude, watchedLatitude] =
		useWatch({
			control: form.control,
			name: ["name", "color", "longitude", "latitude"],
		});

	async function onSubmit(data: SubmitValues) {
		const campaignName = data.name.trim();
		if (campaignName.length === 0) {
			return;
		}
		const campaignDescription = data.description.trim();

		try {
			await onSave({
				name: campaignName,
				description:
					campaignDescription === "" ? undefined : campaignDescription,
				color: data.color,
				longitude: data.longitude,
				latitude: data.latitude,
				startAt: data.startAt?.getTime(),
				endAt: data.endAt?.getTime(),
			});

			setDialogOpen(false);
		} catch {
			// The global mutation handler displays the error; keep the form for retry.
		}
	}

	const throttleMapMove = useThrottledCallback(
		(longitude: number, latitude: number) => {
			form.setValue("longitude", longitude, {
				shouldDirty: true,
			});
			form.setValue("latitude", latitude, {
				shouldDirty: true,
			});
		},
		{
			wait: 100,
		},
	);

	return (
		<Dialog
			open={dialogOpen}
			onOpenChange={(open) => {
				// Resetting on close would show in the dialog while it fades out.
				if (open) {
					form.reset(toFormValues(campaign));
					setMovingCenter(false);
				}
				setDialogOpen(open);
			}}
		>
			{trigger}
			<DialogContent
				// Previews the box the campaign gets on the dashboard. While fading
				// out the form is still filled, so it must not be submitted again.
				className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] border-6 sm:border-8 transition-[border-color] data-[state=closed]:pointer-events-none motion-reduce:transition-none sm:max-w-2xl"
				style={{ borderColor: colors[watchedColor].rgb }}
			>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>

				<form
					className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4"
					onSubmit={form.handleSubmit(onSubmit)}
				>
					{/* Only the fields scroll, so that saving is always in view. The
					    padding leaves room for their focus rings. */}
					<FieldGroup className="-mx-1 w-auto overflow-y-auto p-1">
						<Controller
							name="name"
							control={form.control}
							render={({ field, fieldState }) => (
								<Field data-invalid={fieldState.invalid}>
									<FieldLabel htmlFor={nameInputId}>Name</FieldLabel>
									<Input
										{...field}
										id={nameInputId}
										aria-invalid={fieldState.invalid}
										autoComplete="off"
									/>
									{fieldState.invalid && (
										<FieldError errors={[fieldState.error]} />
									)}
								</Field>
							)}
						/>
						<Controller
							name="description"
							control={form.control}
							render={({ field, fieldState }) => (
								<Field data-invalid={fieldState.invalid}>
									<FieldLabel htmlFor={descriptionInputId}>
										Beschreibung (optional)
									</FieldLabel>
									<Input
										{...field}
										id={descriptionInputId}
										aria-invalid={fieldState.invalid}
										autoComplete="off"
									/>
									{fieldState.invalid && (
										<FieldError errors={[fieldState.error]} />
									)}
								</Field>
							)}
						/>
						<Controller
							name="color"
							control={form.control}
							render={({ field }) => (
								<ColorField value={field.value} onChange={field.onChange} />
							)}
						/>
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<Controller
								name="startAt"
								control={form.control}
								render={({ field, fieldState }) => (
									<DateField
										label="Startdatum (optional)"
										value={field.value}
										onChange={field.onChange}
										fieldState={fieldState}
									/>
								)}
							/>
							<Controller
								name="endAt"
								control={form.control}
								render={({ field, fieldState }) => (
									<DateField
										label="Enddatum (optional)"
										value={field.value}
										onChange={field.onChange}
										fieldState={fieldState}
									/>
								)}
							/>
						</div>

						<div className="grid gap-2">
							<p className="text-sm font-medium">Standardmittelpunkt</p>
							<div className="relative h-64 w-full overflow-hidden rounded-md border">
								{/* Otherwise scrolling past the map would move the center. */}
								<div inert={!movingCenter} className="absolute inset-0">
									<ClientOnly>
										<MapLibre
											// Without an id, the campaign page would take it for its
											// own map.
											id={mapId}
											workerUrl={maplibreWorkerUrl}
											initialViewState={{
												longitude: watchedLongitude,
												latitude: watchedLatitude,
												zoom: 13,
											}}
											dragRotate={false}
											pitchWithRotate={false}
											keyboard={true}
											style={{ width: "100%", height: "100%" }}
											mapStyle={getMapStyleUrl(mapStyle, env.VITE_MAPTILER_KEY)}
											onMove={(event) =>
												throttleMapMove(
													event.viewState.longitude,
													event.viewState.latitude,
												)
											}
										>
											<Marker
												longitude={watchedLongitude}
												latitude={watchedLatitude}
												anchor="bottom"
											>
												<div className="size-4 rounded-full border-2 border-white bg-blue-600" />
											</Marker>
										</MapLibre>
									</ClientOnly>
								</div>
								{/* On the map, so that nothing moves when it is unlocked. */}
								<div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-end gap-2">
									{movingCenter && (
										<p className="mr-auto bg-background px-3 py-2 text-xs shadow-md">
											Bewege die Karte, bis der Punkt richtig liegt.
										</p>
									)}
									<Button
										type="button"
										variant="outline"
										className="pointer-events-auto h-11 border-0 shadow-md"
										onClick={() => setMovingCenter(!movingCenter)}
									>
										{movingCenter ? "Fertig" : "Mittelpunkt ändern"}
									</Button>
								</div>
								<div className="absolute bottom-0 left-0 bg-background p-2">
									<p className="text-muted-foreground text-xs">
										{watchedLatitude.toFixed(6)}, {watchedLongitude.toFixed(6)}
									</p>
								</div>
							</div>
						</div>
					</FieldGroup>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => setDialogOpen(false)}
						>
							Abbrechen
						</Button>
						<Button
							type="submit"
							disabled={watchedName.trim().length === 0 || isSaving}
						>
							{saveLabel}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function DateField({
	label,
	value,
	onChange,
	fieldState,
}: {
	label: string;
	value: unknown;
	onChange: (date: Date | undefined) => void;
	fieldState: ControllerFieldState;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);
	const selectedDate = value instanceof Date ? value : undefined;

	return (
		<Field data-invalid={fieldState.invalid}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Popover open={open} onOpenChange={setOpen}>
				<div className="flex gap-1">
					<PopoverTrigger asChild className="flex-1">
						<Button
							id={id}
							variant="outline"
							className={cn(
								"w-full justify-between font-normal",
								!selectedDate && "text-muted-foreground",
							)}
						>
							{selectedDate
								? dateFormatter.format(selectedDate)
								: "Datum wählen"}
							<CalendarIcon className="size-4 opacity-50" />
						</Button>
					</PopoverTrigger>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant="ghost"
								disabled={!selectedDate}
								type="button"
								aria-label="Datum entfernen"
								onClick={() => onChange(undefined)}
							>
								<CircleX className="size-4 opacity-50" />
							</Button>
						</TooltipTrigger>
						<TooltipContent className="px-2 py-1 text-xs" side="bottom">
							Datum entfernen
						</TooltipContent>
					</Tooltip>
				</div>
				<PopoverContent className="w-auto p-0" align="start">
					<Calendar
						mode="single"
						// Picking the same day again confirms it. Removing it has a button
						// of its own.
						required
						selected={selectedDate}
						defaultMonth={selectedDate}
						onSelect={(date) => {
							onChange(date);
							setOpen(false);
						}}
					/>
				</PopoverContent>
			</Popover>
			{fieldState.invalid && <FieldError errors={[fieldState.error]} />}
		</Field>
	);
}

function ColorField({
	value,
	onChange,
}: {
	value: PinColor;
	onChange: (color: PinColor) => void;
}) {
	const name = useId();

	return (
		<FieldSet className="gap-0">
			<FieldLegend variant="label">Farbe</FieldLegend>
			<div className="flex flex-wrap gap-2">
				{pinColorNames.map((color) => (
					<label
						key={color}
						title={colors[color].label}
						className={cn(
							"relative grid size-10 cursor-pointer place-items-center rounded-full outline-offset-2 outline-foreground has-focus-visible:outline-2",
							colors[color].bg,
							colors[color].text,
						)}
					>
						<input
							type="radio"
							name={name}
							value={color}
							checked={color === value}
							onChange={() => onChange(color)}
							aria-label={colors[color].label}
							className="absolute inset-0 cursor-pointer appearance-none outline-none"
						/>
						{color === value && (
							<Check aria-hidden className="size-5 stroke-3" />
						)}
					</label>
				))}
			</div>
		</FieldSet>
	);
}
