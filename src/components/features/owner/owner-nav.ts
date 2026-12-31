export function getOwnerNavItems(activeHref: string, unreadCount = 0) {
  return [
    { label: "Overview", href: "/owner", active: activeHref === "/owner" },
    {
      label: "Booking Requests",
      href: "/owner/bookings",
      active: activeHref === "/owner/bookings",
    },
    {
      label: "Payment Verification",
      href: "/owner/payments",
      active: activeHref === "/owner/payments",
    },
    {
      label: "Commissions",
      href: "/owner/commissions",
      active: activeHref === "/owner/commissions",
    },
    {
      label: "My Turfs & Availability",
      href: "/owner/turfs",
      active: activeHref === "/owner/turfs",
    },
    {
      label: "Booking Calendar",
      href: "/owner/calendar",
      active: activeHref === "/owner/calendar",
    },
    {
      label: "Reviews",
      href: "/owner/reviews",
      active: activeHref === "/owner/reviews",
    },
    {
      label: "Disputes & Refunds",
      href: "/owner/disputes",
      active: activeHref === "/owner/disputes",
    },
    {
      label:
        unreadCount > 0 ? `Notifications (${unreadCount})` : "Notifications",
      href: "/owner/notifications",
      active: activeHref === "/owner/notifications",
    },
  ] as const;
}
