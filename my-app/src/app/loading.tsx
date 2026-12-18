import { Container } from "@/components/layout/container";

/**
 * Route-level Suspense fallback shown while a segment's server data loads.
 * Kept static and lightweight so it can be prerendered into the instant shell.
 */
export default function Loading() {
	return (
		<Container className="space-y-6 pt-5 pb-12" aria-busy="true">
			<span className="sr-only">Loading…</span>
			<div className="h-11 w-full animate-pulse rounded-2xl bg-slate-100" />
			<div className="h-40 w-full animate-pulse rounded-3xl bg-slate-100" />
			<div className="flex items-center justify-between gap-4">
				<div className="h-9 w-56 animate-pulse rounded-xl bg-slate-100" />
				<div className="h-9 w-36 animate-pulse rounded-xl bg-slate-100" />
			</div>
			<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{[0, 1, 2, 3, 4, 5].map((key) => (
					<div
						key={key}
						className="h-72 w-full animate-pulse rounded-2xl border border-slate-200 bg-white"
					/>
				))}
			</div>
		</Container>
	);
}
