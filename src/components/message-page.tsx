import type { ReactNode } from "react";

// A page that only has something to say, such as an error.
export function MessagePage({
	title,
	text,
	children,
}: {
	title: string;
	text: string;
	children: ReactNode;
}) {
	return (
		<main className="mx-auto grid max-w-6xl justify-items-start gap-6 px-4 py-8 md:px-8 md:py-12">
			<div className="grid gap-2">
				<h1 className="text-3xl font-extrabold tracking-tight text-balance hyphens-auto md:text-5xl">
					{title}
				</h1>
				<p className="max-w-prose text-muted-foreground">{text}</p>
			</div>
			<div className="flex flex-wrap gap-2">{children}</div>
		</main>
	);
}
