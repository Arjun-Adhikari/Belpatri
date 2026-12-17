import { ArrowLeft, SearchX } from "lucide-react";
import Link from "next/link";

import { Container } from "@/components/layout/container";

export default function NotFound() {
	return (
		<Container className="flex flex-1 flex-col items-center justify-center py-16 text-center">
			<div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white px-6 py-10 shadow-xs">
				<SearchX className="mx-auto mb-2 size-10 text-slate-300" />
				<p className="text-[11px] font-bold tracking-[0.14em] text-green-700 uppercase">
					404 — Not found
				</p>
				<h1 className="mt-2 text-xl font-extrabold tracking-tight text-slate-900">
					This page isn&apos;t on the marketplace
				</h1>
				<p className="mt-1 text-[13px] text-slate-500">
					The lot, storefront or page you were looking for may have been
					removed, renamed or never existed.
				</p>
				<Link
					href="/"
					className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-[13px] font-bold text-white transition hover:bg-green-800"
				>
					<ArrowLeft className="size-4" />
					Back to marketplace
				</Link>
			</div>
		</Container>
	);
}
