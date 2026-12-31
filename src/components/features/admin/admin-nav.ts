export function getAdminNavItems(activeHref: string) {
  return [
    { label: "Overview", href: "/admin", active: activeHref === "/admin" },
    {
      label: "Live Analytics",
      href: "/admin/analytics",
      active: activeHref === "/admin/analytics",
    },
    {
      label: "Bookings Monitor",
      href: "/admin/bookings",
      active: activeHref === "/admin/bookings",
    },
    {
      label: "Payments",
      href: "/admin/payments",
      active: activeHref === "/admin/payments",
    },
    {
      label: "Commissions",
      href: "/admin/commissions",
      active: activeHref === "/admin/commissions",
    },
    {
      label: "Trust & Disputes",
      href: "/admin/trust",
      active: activeHref === "/admin/trust",
    },
    {
      label: "Owners & Verification",
      href: "/admin/owners",
      active: activeHref === "/admin/owners",
    },
    {
      label: "Turfs & Approvals",
      href: "/admin/turfs",
      active: activeHref === "/admin/turfs",
    },
    {
      label: "Audit Logs",
      href: "/admin/audit-logs",
      active: activeHref === "/admin/audit-logs",
    },
  ] as const;
}
