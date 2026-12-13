// Prints SQL that inserts clearly-flagged sample events (is_seed = 1). Dates are relative to "now"
// so the demo is never stale. Re-runs keep existing rows (and their seat counts) and only refresh the artwork and city.
const DAY = 86_400_000;
const now = Date.now();

// Unsplash photos (free Unsplash License) in public/seed/, one per event, served by the app itself (no external image host).
const ART: Record<string, string> = {
  "BLR-SUNSET-LIVE": "concert",
  "MUM-JAZZ-NIGHT": "jazz",
  "DEL-TECH-SUMMIT": "summit",
  "HYD-PRODUCT-CONF": "conference",
  "CHE-IPL-VIEWING": "sports",
  "PUN-HALF-MARATHON": "run",
  "KOL-THEATRE-FEST": "theatre",
  "BLR-STANDUP-LOL": "comedy",
  "GOA-SUNBURN-LITE": "concert",
  "BLR-POTTERY-WS": "workshop",
  "MUM-STARTUP-PITCH": "conference",
  "JAI-FOLK-EVE": "festival",
};

const events = [
  [
    "BLR-SUNSET-LIVE",
    "Sunset Sessions Live",
    "Indie rock and folk at golden hour, with three bands on an open-air stage.",
    "Phoenix Open Grounds, Bengaluru",
    "concert",
    6,
    18,
    149900,
    400,
  ],
  [
    "MUM-JAZZ-NIGHT",
    "Blue Note Jazz Night",
    "A quartet evening of modern jazz standards and original compositions.",
    "NCPA Experimental Theatre, Mumbai",
    "concert",
    9,
    20,
    99900,
    120,
  ],
  [
    "DEL-TECH-SUMMIT",
    "India Cloud & Edge Summit",
    "One day of talks on serverless, edge computing and developer tooling.",
    "Pragati Maidan Hall 4, New Delhi",
    "conference",
    21,
    9,
    249900,
    600,
  ],
  [
    "HYD-PRODUCT-CONF",
    "Product Builders Conference",
    "Practical sessions on shipping products: discovery, delivery and growth.",
    "HITEX Exhibition Centre, Hyderabad",
    "conference",
    35,
    9,
    349900,
    300,
  ],
  [
    "CHE-IPL-VIEWING",
    "Super Over: Cricket Fan Night",
    "Big-screen cricket with commentary panels and a fan quiz.",
    "Marina Sports Arena, Chennai",
    "sports",
    4,
    19,
    49900,
    250,
  ],
  [
    "PUN-HALF-MARATHON",
    "Pune Half Marathon",
    "21K, 10K and 5K routes through the city's riverfront.",
    "Mula Riverfront, Pune",
    "sports",
    28,
    5,
    79900,
    1500,
  ],
  [
    "KOL-THEATRE-FEST",
    "Hamlet: A Bengali Retelling",
    "A fresh staging of Shakespeare's tragedy, performed in Bengali with English surtitles.",
    "Academy of Fine Arts, Kolkata",
    "theatre",
    12,
    18,
    59900,
    180,
  ],
  [
    "BLR-STANDUP-LOL",
    "The Laugh Factory Open Mic",
    "Six comics, one stage, zero filter. Ages 16+.",
    "Alliance Française, Bengaluru",
    "comedy",
    3,
    20,
    39900,
    90,
  ],
  [
    "GOA-SUNBURN-LITE",
    "Coastline Music Festival",
    "Two days of electronic and fusion acts on the beach.",
    "Vagator Beach Grounds, Goa",
    "festival",
    45,
    14,
    399900,
    2000,
  ],
  [
    "BLR-POTTERY-WS",
    "Wheel-Throwing Pottery Workshop",
    "A hands-on beginner class; clay, tools and firing included.",
    "Clay Studio Indiranagar, Bengaluru",
    "workshop",
    7,
    11,
    129900,
    16,
  ],
  [
    "MUM-STARTUP-PITCH",
    "Founders' Pitch Night",
    "Ten early-stage startups pitch to a panel of investors.",
    "WeWork BKC, Mumbai",
    "conference",
    14,
    17,
    0,
    150,
  ],
  [
    "JAI-FOLK-EVE",
    "Rajasthani Folk Evening",
    "Folk music and dance under the fort walls.",
    "Amer Fort Courtyard, Jaipur",
    "festival",
    18,
    19,
    89900,
    220,
  ],
] as const;

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
// The code prefix names the city, e.g. BLR-… is Bengaluru; it powers the public city pages.
const CITY: Record<string, string> = {
  BLR: "Bengaluru",
  MUM: "Mumbai",
  DEL: "Delhi",
  HYD: "Hyderabad",
  CHE: "Chennai",
  PUN: "Pune",
  KOL: "Kolkata",
  GOA: "Goa",
  JAI: "Jaipur",
};
const city = (code: string) => q(CITY[code.slice(0, 3)] ?? "");

const art = (code: string) => (ART[code] ? q(`/seed/${ART[code]}.jpg`) : "NULL");
const rows = events.map(([code, name, desc, venue, cat, days, hour, price, seats]) => {
  const d = new Date(now + days * DAY);
  // Local start hour is IST (UTC+5:30): store the matching UTC instant.
  d.setUTCHours(0, hour * 60 - 330, 0, 0);
  return `(${q(crypto.randomUUID())}, ${q(code)}, ${q(name)}, ${q(desc)}, ${q(venue)}, ${city(code)}, ${q(cat)}, ${d.getTime()}, ${price}, ${seats}, ${seats}, 1, ${now}, ${now}, ${art(code)})`;
});

console.log(
  `INSERT INTO events (id, code, name, description, venue, city, category, starts_at, price_paise, total_seats, available_seats, is_seed, created_at, updated_at, image_url) VALUES\n${rows.join(",\n")}\nON CONFLICT(code) DO UPDATE SET image_url = excluded.image_url, city = excluded.city WHERE events.is_seed = 1 AND events.image_key IS NULL;`,
);
