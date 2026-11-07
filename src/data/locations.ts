import type { Location } from "@/types";

export const LOCATIONS: Location[] = [
  { id: "chandigarh", name: "Chandigarh", region: "Punjab & Haryana", coords: [76.7794, 30.7333] },
  { id: "delhi", name: "New Delhi", region: "Delhi NCR", coords: [77.209, 28.6139] },
  { id: "jaipur", name: "Jaipur", region: "Rajasthan", coords: [75.7873, 26.9124] },
  { id: "manali", name: "Manali", region: "Himachal Pradesh", coords: [77.1892, 32.2432] },
  { id: "amritsar", name: "Amritsar", region: "Punjab", coords: [74.8723, 31.634] },
  { id: "dehradun", name: "Dehradun", region: "Uttarakhand", coords: [78.0322, 30.3165] },
  { id: "shimla", name: "Shimla", region: "Himachal Pradesh", coords: [77.1734, 31.1048] },
  { id: "ludhiana", name: "Ludhiana", region: "Punjab", coords: [75.8573, 30.901] },
  { id: "gurugram", name: "Gurugram", region: "Haryana", coords: [77.0266, 28.4595] },
  { id: "rishikesh", name: "Rishikesh", region: "Uttarakhand", coords: [78.2676, 30.0869] },
  { id: "ambala", name: "Ambala", region: "Haryana", coords: [76.7821, 30.3782] },
  { id: "panipat", name: "Panipat", region: "Haryana", coords: [76.9635, 29.3909] },
  { id: "mohali", name: "Mohali", region: "Punjab", coords: [76.7179, 30.7046] },
  { id: "noida", name: "Noida", region: "Uttar Pradesh", coords: [77.391, 28.5355] },
  { id: "kullu", name: "Kullu", region: "Himachal Pradesh", coords: [77.1095, 31.9579] },
];

export const getLocation = (id: string) => LOCATIONS.find((l) => l.id === id);

export const findLocationByName = (q: string) => {
  const s = q.trim().toLowerCase();
  if (!s) return undefined;
  return LOCATIONS.find((l) => l.id === s || l.name.toLowerCase() === s) ??
    LOCATIONS.find((l) => l.name.toLowerCase().startsWith(s));
};
