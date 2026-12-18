import type { Metadata } from "next";

import { AccountView } from "@/components/account/account-view";

export const metadata: Metadata = {
  title: "Account — Belpatri",
  description:
    "Identity, seller profiles and account preferences for your Belpatri trader account.",
};

export default function AccountPage() {
  return <AccountView />;
}
