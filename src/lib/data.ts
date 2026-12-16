import type { Account, Category, Market, Order } from "./types";

export const categories: Category[] = [
  { id: "all", label: "All Commodities", icon: "grid" },
  { id: "grains", label: "Grains & Pulses", icon: "wheat" },
  { id: "fruits", label: "Fresh Fruits", icon: "apple" },
  { id: "spices", label: "Spices & Herbs", icon: "flower" },
  { id: "greens", label: "Organic Greens", icon: "leaf" },
  { id: "dairy", label: "Dairy & Oils", icon: "milk" },
  { id: "oilseeds", label: "Oilseeds", icon: "sprout" },
];

export const markets: Market[] = [
  {
    id: "managed",
    label: "Managed",
    eyebrow: "Wholesale Trade Hub",
    title: "Managed Direct Supply",
    subtitle:
      "Aggregated lots with verified quality certificate and zero individual middleman disputes.",
    description:
      "Belpatri aggregates certified lots from multiple trade yards, runs moisture and purity checks, and holds every payment in escrow until unloading is signed off.",
    features: ["Escrow Protected", "24h Cold Dispatch"],
    gradient: "from-green-800 via-emerald-900 to-stone-900",
  },
  {
    id: "vendor",
    label: "Vendor Store",
    eyebrow: "Verified Vendor Stores",
    title: "Vendor Store Network",
    subtitle:
      "Shop directly from licensed merchants and co-operatives with transparent storefronts.",
    description:
      "Each vendor store carries its own catalogue, minimum order value and dispatch lead time. Products from different vendors are never mixed in one cart.",
    features: ["Licensed Stores", "Direct Storefronts"],
    gradient: "from-emerald-800 via-green-900 to-teal-950",
  },
  {
    id: "farmer",
    label: "Farmer Direct",
    eyebrow: "Farm-gate Trade",
    title: "Farmer Direct Exchange",
    subtitle:
      "Harvest lots directly negotiated at farm-gate with on-field moisture check and Belpatri weighbridge.",
    description:
      "Trade straight with verified growers. Every lot is weighed at the Belpatri weighbridge, graded on site, and paid out without brokerage.",
    features: ["Zero Brokerage", "Direct Farm-gate Pickup"],
    gradient: "from-green-800 via-emerald-900 to-stone-900",
  },
];

export const marketById = Object.fromEntries(markets.map((m) => [m.id, m])) as Record<
  Market["id"],
  Market
>;

export const orders: Order[] = [
  {
    id: "BPT-88219",
    market: "managed",
    title: "Standard Sharbati Wheat",
    quantity: "20 Quintals (Chitwan Farm-Gate)",
    status: "In Transit",
    escrow: 64000,
    partner: "Ramesh Khadka (FPO #419)",
    gatePass: "GP-CHT-90124",
    quality: "11.8% / Grade A+",
    settlement: "Bharatpur Agriculture Market",
    eta: "Today, 6:30 PM",
    vehicle: "BA-15-PA-9210",
    placedAt: "Today, 09:15 AM",
    timeline: [
      { label: "Order Placed", detail: "Escrow secured", done: true },
      { label: "Weighbridge", detail: "Lot weighed and signed", done: true },
      { label: "Quality Check", detail: "Moisture 11.8%, Grade A+", done: true },
      { label: "In Transit", detail: "Prithvi Highway · 42 km to hub", done: true, current: true },
      { label: "Warehouse Inward", detail: "Awaiting unloading signoff", done: false },
    ],
  },
  {
    id: "BPT-87902",
    market: "vendor",
    title: "Ilam Curcumin Turmeric Fingers",
    quantity: "100 kg (Morang Hub)",
    status: "Quality Check",
    escrow: 18000,
    partner: "Ilam Spices Consortium",
    gatePass: "GP-ILM-44112",
    quality: "Curcumin 3.92% (Clear)",
    settlement: "Biratnagar Spice Yard",
    eta: "Tomorrow, 11:00 AM",
    vehicle: "KO-2-PA-4471",
    placedAt: "Yesterday, 4:40 PM",
    timeline: [
      { label: "Order Placed", detail: "Escrow secured", done: true },
      { label: "Vendor Packing", detail: "Vacuum food-grade jute", done: true },
      { label: "Quality Check", detail: "Lab certificate issued", done: true, current: true },
      { label: "In Transit", detail: "Awaiting dispatch", done: false },
      { label: "Delivered", detail: "Hub unloading", done: false },
    ],
  },
  {
    id: "BPT-86411",
    market: "farmer",
    title: "Organic Kavre Red Onions",
    quantity: "100 kg (Dhulikhel Farm-Gate)",
    status: "Delivered",
    escrow: 0,
    partner: "Ramesh Khadka",
    gatePass: "GP-DHU-11890",
    quality: "Dry / NPOP Organic",
    settlement: "Dhulikhel Municipal Market",
    eta: "Delivered 2 days ago",
    vehicle: "BA-15-KHA-2210",
    placedAt: "12 Nov, 08:20 AM",
    timeline: [
      { label: "Order Placed", detail: "Escrow secured", done: true },
      { label: "Farm Weighing", detail: "Belpatri weighbridge", done: true },
      { label: "In Transit", detail: "Delivered to Kathmandu hub", done: true },
      { label: "Delivered", detail: "Escrow released to farmer", done: true, current: true },
    ],
  },
];

export const account: Account = {
  name: "Rajesh Shrestha",
  company: "Himalayan Commercial Trade Pvt Ltd",
  traderId: "BPT-8821",
  license: "Trade Licence (Bagmati)",
  tier: "Tier 1 High-Volume Escrow",
  avatar: "/images/farmer.jpg",
  stats: [
    { label: "Active Trades", value: "2" },
    { label: "Completed", value: "14" },
    { label: "Escrow Held", value: "रू 82,000" },
    { label: "Repeat Vendors", value: "6" },
  ],
};
