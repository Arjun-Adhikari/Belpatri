import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Clock3,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Store,
  TriangleAlert,
  Truck,
} from "lucide-react";

import { Container } from "@/components/layout/container";
import { VendorCatalogue } from "@/components/marketplace/vendor-catalogue";
import { getStoreCatalogue } from "@/lib/catalog";
import { cn } from "@/lib/utils";

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const catalogue = await getStoreCatalogue(slug);
    if (!catalogue) return { title: "Vendor not found — Belpatri" };
    return {
      title: `${catalogue.vendor.name} — Verified Storefront | Belpatri`,
      description: catalogue.vendor.description,
    };
  } catch {
    return { title: "Vendor store — Belpatri" };
  }
}

export default async function VendorStorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { userId } = await auth();
  const signedIn = Boolean(userId);

  let catalogue: Awaited<ReturnType<typeof getStoreCatalogue>>;
  try {
    catalogue = await getStoreCatalogue(slug);
  } catch {
    return (
      <Container className="pt-10 pb-12">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-12 text-center">
          <TriangleAlert className="mx-auto mb-2 size-9 text-amber-600" />
          <h1 className="text-lg font-bold text-amber-950">
            Storefront temporarily unavailable
          </h1>
          <p className="mt-1 text-[13px] text-amber-900/70">
            The marketplace API could not be reached. Please try again shortly.
          </p>
        </div>
      </Container>
    );
  }

  if (!catalogue) notFound();
  const { vendor, products: catalogueProducts } = catalogue;

  return (
    <Container className="space-y-6 pt-5 pb-12">
      <nav className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
        <Link href="/" className="transition hover:text-green-800">
          Marketplace
        </Link>
        <span aria-hidden>/</span>
        <Link
          href="/?market=vendor"
          className="transition hover:text-green-800"
        >
          Vendor Directory
        </Link>
        <span aria-hidden>/</span>
        <span className="font-semibold text-slate-800">{vendor.name}</span>
      </nav>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="relative bg-gradient-to-br from-emerald-800 via-green-900 to-teal-950 px-6 pt-7 pb-16 text-white sm:px-8">
          <div className="absolute -right-6 -bottom-14 opacity-10">
            <Store className="size-64" strokeWidth={1} />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 py-1 text-[11px] font-bold tracking-[0.14em] uppercase backdrop-blur-md">
            Licensed Storefront
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {vendor.name}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-3 text-[13px] text-green-100/80">
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" />
              {vendor.location}
            </span>
            <span className="font-mono">{vendor.badge}</span>
          </p>
        </div>

        <div className="relative -mt-10 px-6 pb-6 sm:px-8">
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "flex size-12 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white shadow-sm",
                  vendor.avatarBg,
                )}
              >
                {vendor.initials}
              </span>
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  {vendor.name}
                  <BadgeCheck className="size-4 text-green-700" />
                </p>
                <p className="text-xs text-slate-500">
                  {vendor.specializations.join(" · ")}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <Clock3 className="mx-auto mb-0.5 size-3.5 text-green-700" />
                <span className="block font-bold text-slate-800">
                  {vendor.leadTime}
                </span>
                <span className="text-[11px] text-slate-400">Lead time</span>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <PackageCheck className="mx-auto mb-0.5 size-3.5 text-green-700" />
                <span className="block font-bold text-slate-800">
                  {vendor.minOrder}
                </span>
                <span className="text-[11px] text-slate-400">Min order</span>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <Truck className="mx-auto mb-0.5 size-3.5 text-green-700" />
                <span className="block font-bold text-slate-800">
                  {catalogueProducts.length}
                </span>
                <span className="text-[11px] text-slate-400">Live lots</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-950">
        <span className="flex items-center gap-2">
          <Store className="size-4 text-amber-700" />
          Vendor cart locked to <strong>{vendor.name}</strong>
        </span>
        <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
          Single-Vendor Rule
        </span>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Store catalogue</h2>
            <p className="text-[13px] text-slate-500">
              Every category listed by {vendor.name}, ready for a single-vendor
              cart.
            </p>
          </div>
          <Link
            href="/?market=vendor"
            className="inline-flex items-center gap-1 text-[13px] font-bold text-green-700 transition hover:text-green-800"
          >
            <ArrowLeft className="size-3.5" />
            All vendor stores
          </Link>
        </div>
        <VendorCatalogue
          products={catalogueProducts}
          vendorSlug={vendor.slug}
          vendorId={vendor.id}
          vendorName={vendor.name}
          signedIn={signedIn}
        />
      </section>

      <section className="grid gap-3 rounded-2xl border border-green-200 bg-green-50/60 p-4 sm:grid-cols-3">
        {[
          {
            title: "Escrow Protected",
            description: "Funds release after unloading signoff.",
            icon: ShieldCheck,
          },
          {
            title: "Signed Gate Pass",
            description: "Weighbridge record per lot.",
            icon: BadgeCheck,
          },
          {
            title: "Cold Logistics",
            description: "Temperature-controlled dispatch.",
            icon: Truck,
          },
        ].map((item) => (
          <div key={item.title} className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-green-700 shadow-xs">
              <item.icon className="size-[18px]" />
            </span>
            <div>
              <p className="text-[13px] font-bold text-slate-900">{item.title}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-slate-600">
                {item.description}
              </p>
            </div>
          </div>
        ))}
      </section>
    </Container>
  );
}
