import type { Driver, Review, User } from "@/types";

const av = (n: number) => `https://i.pravatar.cc/160?img=${n}`;

const reviews = (seed: number): Review[] => [
  { id: `rv${seed}a`, author: "Ishita K.", avatar: av(47), rating: 5, text: "Punctual, calm driver and a spotless car. Would ride again.", date: "Sep 2026" },
  { id: `rv${seed}b`, author: "Rahul M.", avatar: av(12), rating: 4.8, text: "Great conversation and a smooth highway drive. Pickup was easy to find.", date: "Aug 2026" },
  { id: `rv${seed}c`, author: "Neha S.", avatar: av(45), rating: 4.9, text: "Made the trip feel short. Kept everyone updated on timings.", date: "Jul 2026" },
];

const base = (i: number, name: string, avatar: number, rating: number, trips: number, vehicle: Driver["vehicle"], bio: string): Driver => ({
  id: `drv-${i}`,
  name,
  email: `${name.split(" ")[0].toLowerCase()}@example.com`,
  avatar: av(avatar),
  role: "driver",
  bio,
  memberSince: `${2021 + (i % 4)}`,
  verified: { email: true, phone: true, id: i % 3 !== 2 },
  rating,
  reviews: reviews(i),
  vehicle,
  tripsCompleted: trips,
});

export const DRIVERS: Driver[] = [
  base(1, "Arjun Mehta", 13, 4.9, 214, { make: "Hyundai", model: "Creta", color: "Abyss Black", year: 2023, plate: "CH 01 AK 4412", seats: 4 }, "Weekend Himalaya regular. Coffee stop guaranteed."),
  base(2, "Simran Kaur", 44, 4.8, 156, { make: "Tata", model: "Nexon EV", color: "Pristine White", year: 2024, plate: "PB 10 HG 2210", seats: 4 }, "All-electric, all-quiet. I commute Ludhiana–Chandigarh daily."),
  base(3, "Vikram Rao", 15, 4.7, 98, { make: "Maruti", model: "Ertiga", color: "Magma Grey", year: 2022, plate: "DL 3C BT 7788", seats: 6 }, "Spacious car, lots of luggage room. Family-friendly."),
  base(4, "Ananya Iyer", 32, 5.0, 61, { make: "Honda", model: "City", color: "Radiant Red", year: 2023, plate: "HR 26 DQ 0921", seats: 4 }, "Product designer. Good playlists, gentle braking."),
  base(5, "Karan Singh", 59, 4.6, 302, { make: "Toyota", model: "Innova Crysta", color: "Silver", year: 2021, plate: "UK 07 AB 1180", seats: 6 }, "Hill routes are my speciality. Ten years of mountain driving."),
  base(6, "Meera Joshi", 26, 4.9, 133, { make: "Kia", model: "Seltos", color: "Forest Green", year: 2024, plate: "RJ 14 CM 6619", seats: 4 }, "Jaipur ↔ Delhi every week. Women-friendly rides."),
];

export const DEMO_USER: User = {
  id: "me",
  name: "Piya Sharma",
  email: "piya@example.com",
  phone: "+91 98•••• ••21",
  avatar: av(49),
  role: "passenger",
  bio: "Student. Weekend explorer. Window-seat person.",
  memberSince: "2025",
  verified: { email: true, phone: false, id: false },
  rating: 4.9,
  reviews: reviews(99).slice(0, 2),
};
