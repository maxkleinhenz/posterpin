import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, useRouter } from "@tanstack/react-router";

import { MessagePage } from "./message-page";
import { Button } from "./ui/button";

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
	const router = useRouter();

	console.error(error);

	return (
		<MessagePage
			title="Etwas ist schiefgelaufen"
			text="Bitte prüfe deine Verbindung und versuche es erneut."
		>
			<Button onClick={() => router.invalidate()}>Erneut versuchen</Button>
			<Button variant="outline" asChild>
				<Link to="/">Zu den Kampagnen</Link>
			</Button>
		</MessagePage>
	);
}
