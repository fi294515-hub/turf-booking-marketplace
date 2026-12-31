export function getCustomerNavItems(activeHref: string, unreadCount = 0) {
  return [
    { label: "Overview", href: "/account", active: activeHref === "/account" },
    {
      label: "My Bookings",
      href: "/account/bookings",
      active: activeHref === "/account/bookings",
    },
    {
      label: "Payments",
      href: "/account/payments",
      active: activeHref === "/account/payments",
    },
    {
      label: "Favorite Turfs",
      href: "/account/favorites",
      active: activeHref === "/account/favorites",
    },
    {
      label:
        unreadCount > 0 ? `Notifications (${unreadCount})` : "Notifications",
      href: "/account/notifications",
      active: activeHref === "/account/notifications",
    },
    {
      label: "Support & Disputes",
      href: "/account/support",
      active: activeHref === "/account/support",
    },
    {
      label: "Find a Turf",
      href: "/turfs",
      active: activeHref === "/turfs",
    },
  ] as const;
}
