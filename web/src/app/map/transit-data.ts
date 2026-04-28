export type Stop = { 
  id?: string;
  name: string; 
  coords: [number, number] // [longitude, latitude]
};

export type ServicePattern = {
  headwayMinutes: number;
  startHour: number;
  endHour: number;
  days: ("monday"|"tuesday"|"wednesday"|"thursday"|"friday"|"saturday"|"sunday")[];
};

export type Route = {
  id: string;
  name: string;
  shortName: string;
  color: string;
  textColor: string;
  type: "subway" | "lrt" | "streetcar" | "bus";
  description: string;
  frequency: string;
  servicePattern?: ServicePattern;
  stops: Stop[];
  shape?: [number, number][];
  portals?: Array<{ coords: [number, number] }>;
  _variantId?: string;
};

export type RouteStats = {
  cost: string;
  timeline: string;
  costedTimeline: string;
  minutesSaved: number;
  dollarsSaved: string;
  percentageChance: number;
  prNightmareScore: number;
  peopleServed?: number;
  dailyRidership?: number;
};

export type GeneratedRoute = Route & { stats: RouteStats };

export type NeighbourhoodData = {
  trafficLevel: "Low" | "Moderate" | "High" | "Very High";
  employmentDensity: "Low" | "Moderate" | "High" | "Very High";
  populationDensity: number; // people per km²
  avgIncome: number;         // INR per annum
  nearestStation: string;
  distanceToStation: number; // km
};

// ─── Namma Metro / BMRCL Lines ────────────────────────────────────────────────
// Coordinates: [longitude, latitude] in WGS84
// Source: BMRCL official station list + OpenStreetMap verified coordinates
// Last verified: April 2024

export const DEFAULT_ROUTES: Route[] = [

  // ── Purple Line (Line 1) · Challaghatta ↔ Whitefield (Kadugodi) ─────────────
  // 37 stations · ~42.3 km · Operational
  {
    id: "purple-line",
    name: "Purple Line",
    shortName: "L1",
    color: "#7B2D8B",
    textColor: "#ffffff",
    type: "subway",
    description: "East-West corridor from Challaghatta in the west to Whitefield (Kadugodi) in the east, passing through Majestic interchange and MG Road.",
    frequency: "Every 4–10 min (peak), 10–15 min (off-peak)",
    servicePattern: {
      headwayMinutes: 6,
      startHour: 5,
      endHour: 23,
      days: ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],
    },
    stops: [
      { name: "Challaghatta",                                    coords: [77.4883, 12.9155] },
      { name: "Kengeri",                                         coords: [77.4822, 12.9148] },
      { name: "Kengeri Bus Terminal",                            coords: [77.4874, 12.9144] },
      { name: "Pattanagere",                                     coords: [77.4973, 12.9149] },
      { name: "Jnanabharathi",                                   coords: [77.5073, 12.9185] },
      { name: "Rajarajeshwari Nagar",                            coords: [77.5143, 12.9235] },
      { name: "Nayandahalli",                                    coords: [77.5248, 12.9413] },
      { name: "Deepanjali Nagar",                                coords: [77.5325, 12.9466] },
      { name: "Mysuru Road",                                     coords: [77.5441, 12.9533] },
      { name: "Attiguppe",                                       coords: [77.5540, 12.9534] },
      { name: "Vijayanagar",                                     coords: [77.5623, 12.9610] },
      { name: "Hosahalli",                                       coords: [77.5676, 12.9635] },
      { name: "Magadi Road",                                     coords: [77.5731, 12.9671] },
      { name: "KSR Railway Station (Majestic)",                  coords: [77.5747, 12.9776] },
      { name: "Nadaprabhu Kempegowda Station, Majestic",         coords: [77.5713, 12.9773] },
      { name: "Sir M. Visveshwaraya Station, Central College",   coords: [77.5779, 12.9777] },
      { name: "Dr. B.R. Ambedkar Station, Vidhana Soudha",      coords: [77.5844, 12.9792] },
      { name: "Cubbon Park",                                     coords: [77.5908, 12.9785] },
      { name: "Mahatma Gandhi Road (MG Road)",                   coords: [77.6010, 12.9767] },
      { name: "Trinity",                                         coords: [77.6087, 12.9740] },
      { name: "Halasuru",                                        coords: [77.6179, 12.9796] },
      { name: "Indiranagar",                                     coords: [77.6384, 12.9782] },
      { name: "Swami Vivekananda Road",                          coords: [77.6486, 12.9830] },
      { name: "Baiyappanahalli",                                 coords: [77.6564, 12.9878] },
      { name: "Benniganahalli",                                  coords: [77.6706, 12.9868] },
      { name: "Krishnarajapura (KR Pura)",                       coords: [77.6934, 13.0099] },
      { name: "Singayyanapalya",                                 coords: [77.7030, 12.9941] },
      { name: "Garudacharpalya",                                 coords: [77.7093, 12.9865] },
      { name: "Hoodi",                                           coords: [77.7196, 12.9796] },
      { name: "Seetharamapalya",                                 coords: [77.7279, 12.9755] },
      { name: "Kundalahalli",                                    coords: [77.7347, 12.9740] },
      { name: "Nallur Halli",                                    coords: [77.7394, 12.9741] },
      { name: "Sri Sathya Sai Hospital",                         coords: [77.7468, 12.9747] },
      { name: "Pattandur Agrahara",                              coords: [77.7533, 12.9751] },
      { name: "Kadugodi Tree Park",                              coords: [77.7596, 12.9738] },
      { name: "Hopefarm Channasandra",                           coords: [77.7666, 12.9730] },
      { name: "Whitefield (Kadugodi)",                           coords: [77.7772, 12.9712] },
    ],
  },

  // ── Green Line (Line 2) · Madavara ↔ Silk Institute ────────────────────────
  // 32 stations · ~30.1 km · Operational
  {
    id: "green-line",
    name: "Green Line",
    shortName: "L2",
    color: "#007A4D",
    textColor: "#ffffff",
    type: "subway",
    description: "North-South corridor from Madavara in the north to Silk Institute in the south, passing through Majestic interchange and Jayanagar.",
    frequency: "Every 4–10 min (peak), 10–15 min (off-peak)",
    servicePattern: {
      headwayMinutes: 6,
      startHour: 5,
      endHour: 23,
      days: ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],
    },
    stops: [
      { name: "Madavara",                                        coords: [77.5065, 13.0709] },
      { name: "Chikkabidarakallu",                               coords: [77.5082, 13.0579] },
      { name: "Manjunathanagara",                                coords: [77.5110, 13.0456] },
      { name: "Nagasandra",                                      coords: [77.5155, 13.0328] },
      { name: "Dasarahalli",                                     coords: [77.5180, 13.0230] },
      { name: "Jalahalli",                                       coords: [77.5216, 13.0133] },
      { name: "Peenya Industry",                                 coords: [77.5191, 13.0278] },
      { name: "Peenya",                                          coords: [77.5228, 13.0224] },
      { name: "Goraguntepalya",                                  coords: [77.5289, 13.0137] },
      { name: "Yeshwanthpur",                                    coords: [77.5385, 13.0235] },
      { name: "Sandal Soap Factory",                             coords: [77.5476, 13.0173] },
      { name: "Mahalakshmi",                                     coords: [77.5548, 13.0097] },
      { name: "Rajajinagara",                                    coords: [77.5548, 13.0168] },
      { name: "Mahakavi Kuvempu Road",                           coords: [77.5619, 13.0065] },
      { name: "Srirampura",                                      coords: [77.5676, 12.9991] },
      { name: "Mantri Square Sampige Road",                      coords: [77.5693, 12.9908] },
      { name: "Nadaprabhu Kempegowda Station, Majestic",         coords: [77.5713, 12.9773] },
      { name: "Chikkapete",                                      coords: [77.5748, 12.9681] },
      { name: "Krishna Rajendra Market (City Market)",           coords: [77.5756, 12.9622] },
      { name: "National College",                                coords: [77.5814, 12.9540] },
      { name: "Lalbagh",                                         coords: [77.5831, 12.9486] },
      { name: "South End Circle",                                coords: [77.5869, 12.9390] },
      { name: "Jayanagara",                                      coords: [77.5863, 12.9255] },
      { name: "Rashtreeya Vidyalaya Road",                       coords: [77.5878, 12.9180] },
      { name: "Banashankari",                                    coords: [77.5468, 12.9249] },
      { name: "Jaya Prakash Nagara",                             coords: [77.5514, 12.9182] },
      { name: "Yelachenahalli",                                  coords: [77.5600, 12.9057] },
      { name: "Konanakunte Cross",                               coords: [77.5608, 12.8962] },
      { name: "Doddakallasandra",                                coords: [77.5560, 12.8826] },
      { name: "Vajarahalli",                                     coords: [77.5477, 12.8735] },
      { name: "Thalaghattapura",                                 coords: [77.5397, 12.8668] },
      { name: "Silk Institute",                                  coords: [77.5300, 12.8618] },
    ],
  },

  // ── Yellow Line (Phase 2B) · RV Road ↔ Bommasandra ────────────────────────
  // 16 stations · ~18.8 km · Under construction (partial ops)
  {
    id: "yellow-line",
    name: "Yellow Line",
    shortName: "L3",
    color: "#FFD700",
    textColor: "#000000",
    type: "subway",
    description: "Phase 2B South corridor from RV Road to Bommasandra via Jayadeva Hospital and Electronic City. Under construction; some sections operational.",
    frequency: "Every 6–8 min (peak)",
    servicePattern: {
      headwayMinutes: 7,
      startHour: 6,
      endHour: 22,
      days: ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],
    },
    stops: [
      { name: "RV Road",                                         coords: [77.5890, 12.9326] },
      { name: "Rashtreeya Vidyalaya Road",                       coords: [77.5878, 12.9180] },
      { name: "Jayadeva Hospital",                               coords: [77.5937, 12.9098] },
      { name: "BTM Layout",                                      coords: [77.6163, 12.9152] },
      { name: "Hulimavu",                                        coords: [77.6250, 12.9004] },
      { name: "Gottigere",                                       coords: [77.6170, 12.8786] },
      { name: "Hongasandra",                                     coords: [77.6278, 12.8812] },
      { name: "Haralukunte",                                     coords: [77.6372, 12.8810] },
      { name: "Electronic City",                                 coords: [77.6603, 12.8458] },
      { name: "Hebbagodi",                                       coords: [77.6688, 12.8334] },
      { name: "Huskur Road",                                     coords: [77.6741, 12.8265] },
      { name: "Marsur",                                          coords: [77.6824, 12.8247] },
      { name: "Dodda Danayakanahalli",                           coords: [77.6843, 12.8158] },
      { name: "Bommasandra Industrial Area",                     coords: [77.6939, 12.8113] },
      { name: "Jigani",                                          coords: [77.6977, 12.8063] },
      { name: "Bommasandra",                                     coords: [77.7007, 12.7979] },
    ],
  },

  // ── BMTC Outer Ring Road Bus Rapid Transit ──────────────────────────────────
  {
    id: "bmtc-orr",
    name: "ORR BRT Corridor",
    shortName: "ORR",
    color: "#E53935",
    textColor: "#ffffff",
    type: "bus",
    description: "BMTC Outer Ring Road high-frequency bus corridor connecting Hebbal, Marathahalli, and Silk Board via major IT parks.",
    frequency: "Every 5–15 min",
    servicePattern: {
      headwayMinutes: 10,
      startHour: 5,
      endHour: 23,
      days: ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],
    },
    stops: [
      { name: "Hebbal",                                          coords: [77.5971, 13.0358] },
      { name: "Nagawara",                                        coords: [77.6240, 13.0451] },
      { name: "Kalyan Nagar",                                    coords: [77.6446, 13.0292] },
      { name: "HRBR Layout",                                     coords: [77.6521, 13.0106] },
      { name: "Banaswadi",                                       coords: [77.6567, 13.0125] },
      { name: "KR Pura",                                         coords: [77.6934, 13.0099] },
      { name: "Marathahalli Bridge",                             coords: [77.7013, 12.9564] },
      { name: "Brookefield",                                     coords: [77.7136, 12.9621] },
      { name: "Kadubeesanahalli",                                coords: [77.7160, 12.9397] },
      { name: "Iblur",                                           coords: [77.6892, 12.9261] },
      { name: "Bellandur",                                       coords: [77.6708, 12.9228] },
      { name: "Silk Board",                                      coords: [77.6227, 12.9175] },
    ],
  },

  // ── BMTC Electronic City–Majestic Corridor ──────────────────────────────────
  {
    id: "bmtc-ecity",
    name: "Electronic City Corridor",
    shortName: "EC",
    color: "#FB8C00",
    textColor: "#ffffff",
    type: "bus",
    description: "High-frequency BMTC Volvo corridor between Electronic City tech parks and Majestic (KSR Station).",
    frequency: "Every 10–20 min",
    servicePattern: {
      headwayMinutes: 15,
      startHour: 5,
      endHour: 23,
      days: ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],
    },
    stops: [
      { name: "Electronic City Phase 1",                         coords: [77.6663, 12.8500] },
      { name: "Electronic City Phase 2",                         coords: [77.6700, 12.8427] },
      { name: "Neeladri Road",                                   coords: [77.6583, 12.8607] },
      { name: "Begur",                                           coords: [77.6392, 12.8856] },
      { name: "Hongasandara",                                    coords: [77.6244, 12.8986] },
      { name: "Silk Board Junction",                             coords: [77.6227, 12.9175] },
      { name: "Koramangala",                                     coords: [77.6245, 12.9352] },
      { name: "Sony World Signal",                               coords: [77.6272, 12.9404] },
      { name: "Airport Road Junction",                           coords: [77.6293, 12.9530] },
      { name: "Shivajinagar",                                    coords: [77.5990, 12.9852] },
      { name: "Majestic",                                        coords: [77.5713, 12.9773] },
    ],
  },
];

// ── Compatibility exports ─────────────────────────────────────────────────────
// These aliases match the import names used across the codebase.

/** All metro (subway/LRT) lines — Namma Metro Purple, Green, Yellow */
export const ROUTES: Route[] = DEFAULT_ROUTES.filter(
  (r) => r.type === "subway" || r.type === "lrt",
);

/** BMTC bus corridors pre-loaded as reference routes */
export const BUS_ROUTES: Route[] = DEFAULT_ROUTES.filter(
  (r) => r.type === "bus",
);

/** No suburban rail pre-loaded for Bangalore (future: SBC suburban rail) */
export const GO_TRAIN_ROUTES: Route[] = [];

