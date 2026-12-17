"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";

import { Container } from "@/components/layout/container";
import { Button } from "@/components/ui/button";

/**
 * Root error boundary for route segments. Client Components are required here;
 * `retry()` re-fetches and re-renders the failed segment (Next.js 16 docs).
 */
export default function RootError({
	error,
	retry,
}: {
	error: unknown;
	retry: () => void;
}) {
	useEffect(() => {
		console.error(error);
	}, [error]);

	return (
		<Container className="flex flex-1 flex-col items-center justify-center py-16 text-center">
			<div className="w-full max-w-md rounded-2xl border border-amber-200 bg-amber-50 px-6 py-10">
				<TriangleAlert className="mx-auto mb-2 size-10 text-amber-600" />
				<h1 className="text-lg font-bold text-amber-950">
					Something went wrong
				</h1>
				<p className="mt-1 text-[13px] text-amber-900/70">
					The page could not be rendered. If this keeps happening, the
					marketplace API may be unavailable.
				</p>
				<Button
					type="button"
					variant="outline"
					className="mt-5 rounded-xl border-amber-300 bg-white text-[13px] font-semibold text-amber-900 hover:bg-amber-100"
					onClick={() => retry()}
				>
					<RefreshCw className="size-4" />
					Try again
				</Button>
			</div>
		</Container>
	);
}
