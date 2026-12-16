import type { Metadata } from "next";

import { ListingsView } from "@/components/seller/listings-view";

export const metadata: Metadata = {
  title: "My listings — Belpatri",
  description: "Manage the product listings you have published to Belpatri.",
};

export default function SellerListingsPage() {
  return <ListingsView />;
}
