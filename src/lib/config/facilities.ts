export interface FacilityOption {
  key: string;
  label: string;
}

export const TURF_FACILITY_OPTIONS: readonly FacilityOption[] = [
  { key: "floodlights", label: "LED Floodlights" },
  { key: "parking", label: "Parking Available" },
  { key: "changing_room", label: "Changing & Locker Room" },
  { key: "washroom", label: "Clean Washrooms" },
  { key: "drinking_water", label: "Drinking Water" },
  { key: "prayer_area", label: "Prayer Area" },
  { key: "seating_gallery", label: "Spectator Seating" },
  { key: "first_aid", label: "First Aid Kit" },
  { key: "cafeteria", label: "Refreshments / Cafe" },
  { key: "equipment_rental", label: "Ball & Bib Rental" },
] as const;

export interface PopularLocation {
  city: string;
  area: string;
  tagline: string;
}

export const POPULAR_BD_LOCATIONS: readonly PopularLocation[] = [
  { city: "Dhaka", area: "Dhanmondi", tagline: "Central evening & weekend arenas" },
  { city: "Dhaka", area: "Uttara", tagline: "Spacious 7v7 & 9v9 turf venues" },
  { city: "Dhaka", area: "Bashundhara R/A", tagline: "Modern floodlit football arenas" },
  { city: "Dhaka", area: "Mirpur", tagline: "Community & academy-grade pitches" },
  { city: "Dhaka", area: "Banani", tagline: "Corporate & late-night 5v5 turfs" },
  { city: "Dhaka", area: "Mohammadpur", tagline: "Accessible neighborhood turfs" },
  { city: "Chattogram", area: "GEC Circle", tagline: "Port city premier venues" },
  { city: "Sylhet", area: "Zindabazar", tagline: "Verified Sylhet football turfs" },
] as const;

export const DAY_OF_WEEK_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
