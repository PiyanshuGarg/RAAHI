import jaipur from "@/assets/jaipur.jpg";
import manali from "@/assets/manali.jpg";
import delhi from "@/assets/delhi.jpg";
import amritsar from "@/assets/amritsar.jpg";
import dehradun from "@/assets/dehradun.jpg";

/** Example journeys for marketing. Prices/times are DEMO data. */
export const POPULAR_ROUTES = [
  { from: "Chandigarh", to: "New Delhi", image: delhi, km: 250, time: "4h 30m", from_price: 390, rides: 14, mood: "The weekday commute" },
  { from: "New Delhi", to: "Jaipur", image: jaipur, km: 280, time: "5h", from_price: 499, rides: 9, mood: "Pink city weekends" },
  { from: "Chandigarh", to: "Manali", image: manali, km: 310, time: "7h 30m", from_price: 750, rides: 6, mood: "Into the mountains" },
  { from: "Amritsar", to: "Chandigarh", image: amritsar, km: 230, time: "4h", from_price: 350, rides: 8, mood: "Golden mornings" },
  { from: "New Delhi", to: "Dehradun", image: dehradun, km: 250, time: "5h", from_price: 540, rides: 7, mood: "Misty hill escapes" },
];
