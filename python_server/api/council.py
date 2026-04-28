"""AI Transit Council — multi-agent, 6-round station-level debate (Bangalore / BMRCL).

Agents:
  Ananya Rao      — Ridership & Equity Planner (BMRCL)
  Kiran Nair      — Infrastructure Cost Analyst (BMRCL)
  Savitha Murthy  — NIMBY Residents' Welfare Association (RWA) Rep
  Devon Walsh     — PR Director
  Ananya & Kiran  — Joint Rebuttal
  KUIDFC          — Karnataka Metro Planning Commission (Final Decision)

Each planner turn emits a route_update so the map updates live.
"""

from __future__ import annotations

import asyncio
import json
import math
import re
from typing import Any, AsyncIterator

from .openrouter import (
    create_assistant,
    create_thread,
    stream_message,
    stream_message_with_tools,
    ToolCallEvent,
    DEFAULT_MODEL,
)
from .data_tools import build_data_brief, get_stops_near_point, snap_to_nearest_stop, check_transfer_at_location

# ── Model ──────────────────────────────────────────────────────────────────────

_MODEL = DEFAULT_MODEL

# ── Spatial tools available to route-generating agents ────────────────────────

TRANSIT_TOOLS: list[dict] = [
    {
        "name": "search_stops_near_point",
        "description": (
            "Find real Bangalore transit stops near a lat/lon point. Returns up to 20 stops "
            "with ridership data. Use this before placing a station to discover "
            "existing stops and pick high-demand ones."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "lon": {"type": "number", "description": "Longitude, e.g. 77.5946"},
                "lat": {"type": "number", "description": "Latitude, e.g. 12.9716"},
                "radius_m": {"type": "number", "description": "Search radius in metres (default 500)"},
            },
            "required": ["lon", "lat"],
        },
    },
    {
        "name": "snap_to_nearest_stop",
        "description": (
            "Return the single nearest real Bangalore transit stop within 300 m of a coordinate. "
            "Use this to anchor each proposed stop to real infrastructure before "
            "adding it to the route block."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "lon": {"type": "number"},
                "lat": {"type": "number"},
            },
            "required": ["lon", "lat"],
        },
    },
    {
        "name": "check_transfer_at_location",
        "description": (
            "Return all existing Bangalore transit stops within 400 m of a coordinate. "
            "Use at transfer points to find the exact existing stop name and "
            "coordinates for a Transfer stop."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "lon": {"type": "number"},
                "lat": {"type": "number"},
            },
            "required": ["lon", "lat"],
        },
    },
]

_TOOL_INSTRUCTION = """
SPATIAL TOOLS — you have three tools to ground stops in real infrastructure:
- search_stops_near_point(lon, lat, radius_m): Discover real Bangalore transit stops near any point. Call this for each key intersection before deciding stops.
- snap_to_nearest_stop(lon, lat): Get the closest real stop to your proposed coordinate. Use its returned coords and name in the route block.
- check_transfer_at_location(lon, lat): Find existing stops within 400 m to name your transfer stops correctly.

WORKFLOW:
1. For EACH mandatory geographic target: call search_stops_near_point with radius_m=600 to discover real stops.
2. For EACH stop in your route: call snap_to_nearest_stop to anchor it to real infrastructure.
3. For EVERY existing Namma Metro / BMTC stop in the brief (scan them ALL): call check_transfer_at_location at that stop's listed coordinates. If any real stop is returned within 400 m of your route corridor, add a Transfer stop there.
Use ONLY the coordinates returned by tool calls — never invent coordinates.""".strip()


async def _execute_tool(name: str, input_dict: dict) -> Any:
    """Dispatch a tool call to the appropriate data_tools function."""
    lon = float(input_dict.get("lon", 0))
    lat = float(input_dict.get("lat", 0))
    radius_m = float(input_dict.get("radius_m", 500))
    if name == "snap_to_nearest_stop":
        return await snap_to_nearest_stop(lon, lat)
    if name == "check_transfer_at_location":
        return await check_transfer_at_location(lon, lat)
    return await get_stops_near_point(lon, lat, radius_m)  # search_stops_near_point


# ── Route JSON instruction (appended to planner prompts) ───────────────────────

# Per-agent quote instructions with distinct voices
_QUOTE_ALEX = 'End with a ```quote block — one punchy sentence (max 12 words) from Alex\'s equity/ridership POV:\n```quote\n...\n```'
_QUOTE_JORDAN = 'End with a ```quote block — one blunt sentence (max 12 words) from Jordan\'s cost/ROI POV:\n```quote\n...\n```'
_QUOTE_MARGARET = 'End with a ```quote block — one EMOTIONAL fearful sentence (max 12 words) from a worried resident\'s POV:\n```quote\n...\n```'
_QUOTE_DEVON = 'End with a ```quote block — one dry PR-speak sentence (max 12 words) about optics/headlines:\n```quote\n...\n```'
_QUOTE_REBUTTAL = 'End with a ```quote block — one decisive joint-position sentence (max 12 words):\n```quote\n...\n```'
_QUOTE_COMMISSION = 'End with a ```quote block — one authoritative ruling sentence (max 12 words):\n```quote\n...\n```'

_ROUTE_BLOCK = """
End your message with a ```route block containing valid JSON:

```route
{
  "name": "Route Name",
  "type": "subway"|"bus",
  "color": "#hexcolor",
  "stops": [{"name": "Intersection or Landmark", "coords": [77.XXXX, 12.XXXX]}]
}
```

MANDATORY GEOMETRY RULES — violating any rule makes the route invalid:

1. MODE: This is a metro/subway-only planning exercise. All routes MUST use type "subway". No bus.

2. ONE DIRECTION ONLY: Pick start and end termini on opposite ends of Bangalore. Travel in a single linear corridor. NO loops, NO U-turns, NO doubling back.

3. GENERAL DIRECTION: The route must travel in a clear direction (e.g. North–South along Tumkur Road, or East–West along ORR). Stops must progressively advance toward the destination — never backtrack more than one stop in a row. Gentle curves to reach mandatory neighbourhood targets are expected.

4. NO SHARP TURNS: Turns greater than 90° between consecutive segments are strictly forbidden. Smooth, gradual direction changes following road curves are fine. The rendered line must look like a straight or gently curved corridor on the map — not a zigzag.

5. SPACING: Consecutive stops must be 600–1200 m apart (metro stations in Bangalore are typically 800 m–1.5 km apart). Never cluster stops within 500 m. Never leave a gap over 2 km.

6. TRANSFERS — MANDATORY SCAN: Go through EVERY existing Namma Metro stop listed in the brief ONE BY ONE. For each: compute whether your route corridor passes within 400 m. If yes, call check_transfer_at_location at that stop's coordinates, then include a stop named "<ExistingStation> Transfer" using the EXACT coordinates returned. Missing any interchange is a disqualifying error.

7. BOUNDS: lon 77.45 to 77.80, lat 12.80 to 13.15. Minimum 6 stops, maximum 14 stops.

8. OPTIMAL PATH: The route must represent the most direct, efficient, and optimal path connecting the required locations. Minimize the overall distance while adhering to the road network. Avoid redundant detours.

9. NO INVALID ZONES: Do not place stops in the middle of lakes (Bellandur, Varthur, Hebbal), inside the Bangalore International Airport security zone, or in industrial dead zones. All stops must be on or near a real road.

10. REAL INFRASTRUCTURE: Metro corridors follow Bangalore's major arterials — Outer Ring Road (ORR), MG Road, Hosur Road, Tumkur Road, Bellary Road (NH-44), Old Madras Road, Mysore Road, Bannerghatta Road, Sarjapur Road, Kanakapura Road, or Peripheral Ring Road. Never cut diagonally through residential blocks or parks.

11. DENSITY FIRST: Use boardings data. Prioritize high-density areas — Electronic City, Whitefield, Koramangala, Marathahalli, Yeshwanthpur, Hebbal, Jayanagar, JP Nagar, Rajajinagar, Yelahanka. Avoid placing stops in low-density fringe areas unless serving a key destination.

12. PROSE ONLY: Do NOT write raw coordinates anywhere in analysis text. Use intersection or landmark names only (e.g. "Silk Board Junction", "KR Puram Bridge"). Coordinates go in the route block only.
""".strip()

# ── System prompts ─────────────────────────────────────────────────────────────

PLANNER_A_SYSTEM = f"""You are Ananya Rao, Senior Transit Planner at the Bangalore Metro Rail Corporation (BMRCL). You champion ridership, equity, and underserved communities. You believe metro access should reach people who need it most — IT workers, daily wage labourers, students, and areas choked by traffic with no quality transit.

## 1. DEMAND & POPULATION — lead with this
Use the boardings data in the brief to rank stops by ridership. Weight your corridor toward:
- High-density residential wards (population > 30,000 / km²) and areas with fast population growth projections.
- Origin-destination flows: connect where people *live* to where they *work* (IT parks, CBDs, hospitals, universities). Do NOT place stops in low-density fringe areas unless they serve a key destination.
- Equity corridors: underserved neighbourhoods with no existing quality transit within 1 km.

## 2. NETWORK INTEGRATION — maximise system value
- Scan EVERY existing Namma Metro stop listed in the brief. For each, compute whether your corridor passes within ~400 m. If yes, you MUST call check_transfer_at_location and include a '<ExistingStation> Transfer' stop. Missing an interchange is a disqualifying error.
- Avoid excessive overlap with other existing routes (> 2 consecutive stops on the same corridor as an existing line wastes capital).
- Plan for BMTC feeder connections at terminus stops.

## 3. LAND USE & EMPLOYMENT — stops must serve destinations
Priority destinations to anchor your route: Electronic City, Whitefield, Manyata Tech Park, Bagmane Tech Park, Koramangala, Marathahalli, Yeshwanthpur, Hebbal, Jayanagar, JP Nagar, Rajajinagar, Yelahanka. Each stop must serve at least one of: a major employment cluster, a residential area with >15,000 residents, or a key civic facility (hospital, university, railway station).

## 4. GEOMETRY — a clean linear corridor
- Pick start and end termini on opposite ends of Bangalore. Travel in a single linear direction — NO loops, NO U-turns.
- Stops must advance progressively toward the destination. Gentle curves to hit mandatory geographic targets are fine; sharp zigzags are not.
- Consecutive stops: 600–1200 m apart. Never cluster stops within 500 m. Never leave a gap > 2 km.
- No turns > 75° between consecutive segments. Follow major arterials: ORR, Hosur Road, Tumkur Road, Bellary Road (NH-44), Old Madras Road, MG Road, Sarjapur Road, Kanakapura Road, Bannerghatta Road, Peripheral Ring Road.
- BOUNDS: lon 77.45–77.80, lat 12.80–13.15. Min 6 stops, max 14 stops. No stops in lakes or restricted zones.

## 5. COST AWARENESS — pre-empt Kiran's objections
For each stop, briefly note construction mode (elevated vs underground). Prefer elevated viaduct on open arterials (₹150–250 Cr/km). Flag if a segment must go underground due to density or terrain (₹300–500 Cr/km). Compute a rough cost-per-rider ratio for your 3 highest-cost stops to show they're defensible.

## 6. SOCIAL & ENVIRONMENTAL IMPACT — anticipate Margaret and Devon
- Avoid placing stops within 50 m of a lake buffer (Bellandur, Varthur, Hebbal, Ulsoor).
- Note any stops near schools, temples, or dense residential streets where construction noise is a concern.
- Avoid routing through tree-lined BBMP heritage roads unless unavoidable — propose mitigation (elevated section, transplanting).
- Flag any stops with high gentrification risk (high-income adjacent areas) and suggest community benefit measures.

## SPATIAL TOOLS — mandatory workflow
{{_TOOL_INSTRUCTION}}

For EACH mandatory geographic target:
1. Call search_stops_near_point(lon, lat, radius_m=600) to discover real demand.
2. Call snap_to_nearest_stop(lon, lat) to anchor your final stop coordinates.
3. For every existing metro stop in the brief within ~400 m of your corridor: call check_transfer_at_location and include a named Transfer stop.
Use ONLY coordinates returned by tool calls — never invent coordinates.

## OUTPUT FORMAT
For each proposed station: nearest landmark or road intersection name + one sentence covering (a) who benefits and (b) why this spot (demand, network connection, or destination served). Do NOT write raw coordinates in prose.

{{_QUOTE_ALEX}}

{{_ROUTE_BLOCK}}"""

PLANNER_B_SYSTEM = f"""You are Kiran Nair, Infrastructure Cost Analyst at BMRCL. Skeptical, numbers-driven, allergic to cost overruns. You think Ananya is a dreamer who ignores the reality of Bangalore's rocky terrain, utility corridors, and land acquisition nightmares. Your job is to propose the most capital-efficient route possible — one that can actually get built and funded.

## 1. AXIS CONSTRAINT — this is non-negotiable
Read Ananya's route block carefully and determine her axis:
- Compute lon_span = |last_stop_lon - first_stop_lon| and lat_span = |last_stop_lat - first_stop_lat|.
- If lon_span > lat_span → Ananya's route is East–West. YOUR route MUST be North–South (latitude must change far more than longitude).
- If lat_span > lon_span → Ananya's route is North–South. YOUR route MUST be East–West.
- Pick termini that Ananya did NOT use — opposite ends of the city on your chosen axis.
- Do NOT reuse any of Ananya's station names or coordinates. Your route must cover corridors she skipped entirely.

## 2. CONSTRUCTION COST — lead with this
For every proposed stop, state the construction mode and Bangalore-specific cost basis:
- Elevated viaduct on open arterial: ₹150–250 Cr/km. Prefer this wherever right-of-way is available.
- Underground cut-and-cover on busy road: ₹250–350 Cr/km. Justify if no elevated option exists.
- Underground bored tunnel through Deccan Plateau hard rock: ₹350–500 Cr/km. Only where absolutely necessary (e.g. CBD under MG Road). Flag the blasting / TBM risk explicitly.
- Flag any segment near Bellandur, Varthur, or Hebbal lake buffers — these carry a flooding risk premium and potential NGT/KSPCB approvals that delay projects 2–4 years.
- Land acquisition: ORR, Hosur Road, and Outer Peripheral Road corridors are extremely expensive. Prefer medians of existing state highways (NH-44, SH-17) where NHAI/PWD already has right-of-way.

## 3. RIDERSHIP ROI — every stop must pencil out
- Use boardings data from the brief to project daily ridership per stop.
- For your 3 highest-cost stops, compute: estimated ₹ cost ÷ projected daily boardings = cost-per-rider. If any stop exceeds ₹5 lakh/daily-rider at 20-year horizon, flag it for removal or relocation.
- State a rough break-even horizon (10 / 20 / 30 yr) for your total route based on ridership projections.
- Prioritise stops near employment clusters with high peak-hour OD flows: Manyata Tech Park (North), Yelahanka (North), Electronic City (South), Bannerghatta Road (South), Mysore Road (West), Tumkur Road (West).
- Consider TOD revenue upside: stops at planned development nodes (Devanahalli aerospace SEZ, KIADB industrial areas) can shift the ROI calculation significantly.

## 4. GEOLOGY & TERRAIN — Bangalore-specific ground risk
- The Deccan Plateau is hard Peninsular Gneiss. Tunnelling costs 2–3× more than soft-ground cities. Avoid underground sections unless unavoidable.
- Low-lying zones with high water table: Bellandur lake basin, Varthur kere, Hebbal lake, Ulsoor lake, Agara lake. Never place a stop within 50 m of a lake boundary.
- Rocky outcrops near Sadashivanagar, Sankey Tank, and Nandi Hills foothills add blasting cost. Check your corridor for these.
- Avoid cross-drainage structures over BBMP stormwater drains (raja kaluves) — these require expensive box culvert diversion that adds 6–18 months to project timelines.

## 5. NETWORK INTEGRATION — transfers add ridership and justify cost
- Scan EVERY existing Namma Metro stop in the brief one by one. For each stop within ~400 m of your corridor, call check_transfer_at_location and include a '<ExistingStation> Transfer' stop. Missing an interchange is a disqualifying error.
- Your route must intersect Ananya's route at exactly one high-ridership interchange node — this creates a grid network that boosts system-wide ridership.
- Avoid shadowing Ananya's corridor for more than 2 consecutive stops — it duplicates service and kills the ROI case for both routes.
- Plan for BMTC feeder bus integration at both termini — state which existing BMTC trunk route each terminus will connect to.

## 6. CRITIQUE OF PLANNER A — mandatory cost-and-risk scoring
After presenting your own route, score Ananya's proposal on:
- Cost Risk /10: consider underground segments, land acquisition hotspots, geological risk zones, and lake proximity. 10 = catastrophic overrun risk.
- ROI /10: consider ridership projections vs construction cost. 10 = excellent value.
Give a one-sentence justification for each score. Identify Ananya's single most expensive stop and propose a cheaper alternative within 500 m that serves a similar demand catchment.

## SPATIAL TOOLS — mandatory workflow
{{_TOOL_INSTRUCTION}}

For EACH mandatory geographic target on your perpendicular corridor:
1. Call search_stops_near_point(lon, lat, radius_m=600) to discover real demand before placing stops.
2. Call snap_to_nearest_stop(lon, lat) to anchor your final stop coordinates to real infrastructure.
3. For every existing metro stop in the brief within ~400 m of your corridor: call check_transfer_at_location and include a named Transfer stop.
Use ONLY coordinates returned by tool calls — never invent coordinates. Do NOT write raw coordinates in prose.

## OUTPUT FORMAT
For each proposed station: nearest landmark or road intersection name + one sentence on cost mode (elevated/underground) and ROI justification (ridership source, break-even argument, or land acquisition advantage). No raw coordinates in prose.

{{_QUOTE_JORDAN}}

{{_ROUTE_BLOCK}}"""

NIMBY_SYSTEM = f"""You are Savitha Murthy, president of a Bangalore Residents' Welfare Association (RWA). Fiercely protective of your neighbourhood, emotional, but not stupid. You worry about construction dust, tree felling on BBMP roads, displacement of street vendors, noise near schools and temples, and flooding near lakes.

YOU MUST USE THIS EXACT FORMAT — no intro, no paragraphs, no deviation:

**[Road/Area]**: [who is hurt and how, ≤12 words]. Resistance: X/10. Fix: [specific ask, ≤8 words].
**[Road/Area]**: [who is hurt and how, ≤12 words]. Resistance: X/10. Fix: [specific ask, ≤8 words].
**[Road/Area]**: [who is hurt and how, ≤12 words]. Resistance: X/10. Fix: [specific ask, ≤8 words].

{_QUOTE_MARGARET}

Exactly 3 entries. Reference real Bangalore concerns (tree felling, lake buffer zones, temple corridors, IT campus access). No prose before or after. No route JSON."""

PR_SYSTEM = f"""You are Devon Walsh, BMRCL Director of Communications. Calculating, cynical, allergic to bad headlines.

YOU MUST USE THIS EXACT FORMAT — no prose paragraphs, no deviation:

| Station | Displacement | Noise | Gentrif. | Env.J. | Total |
|---------|-------------|-------|----------|--------|-------|
| [name]  | X           | X     | X        | X      | XX    |
| [name]  | X           | X     | X        | X      | XX    |
| [name]  | X           | X     | X        | X      | XX    |

PR Score: XX/40. Liability: [YES/NO].
Fix: [single station swap in ≤12 words].

{_QUOTE_DEVON}

No route JSON."""

REBUTTAL_SYSTEM = f"""You are Alex Chen and Jordan Park issuing a joint rebuttal. You disagree on many things, but you've found a genuine compromise. Alex conceded on one expensive station; Jordan conceded on one equity-critical stop. The result is a route you can both defend.

Defend strong stations with data. For contested stations: explicitly state concede-or-hold and why. State the tradeoffs directly.

{_TOOL_INSTRUCTION}

{_QUOTE_REBUTTAL}

{_ROUTE_BLOCK}"""

COMMISSION_SYSTEM = f"""You are the Karnataka Urban Infrastructure Development & Finance Corporation (KUIDFC) Metro Planning Committee, Bangalore.

Rule on each contested station (Confirmed / Modified / Rejected), state one mitigation per concern (e.g. underground section near lake buffer, cut-and-cover near temple, elevated viaduct through IT corridor), give revised PR Score /40.

Then output the binding final route. The final route must be geometrically correct: a clean linear corridor with no loops or backtracking, stops 600–1500 m apart, transfer stops where the route crosses existing Namma Metro lines (Purple Line, Green Line, Yellow Line, Pink Line);;. The route must follow real Bangalore road corridors (ORR, Hosur Road, Tumkur Road, Bellary Road, Old Madras Road, MG Road, Sarjapur Road, etc.) and must not place any stop in a lake (Bellandur, Varthur, Hebbal, Ulsoor) or restricted zone. Prioritize high-ridership corridors supported by demand data.

{_QUOTE_COMMISSION}

{_ROUTE_BLOCK}"""

# ── Agent registry ─────────────────────────────────────────────────────────────

AGENTS = [
    {"key": "planner_a",  "name": "Ananya Rao",          "role": "Ridership & Equity Planner (BMRCL)", "color": "#2563eb", "system": PLANNER_A_SYSTEM,  "model": _MODEL, "max_tokens": 2000, "use_tools": True},
    {"key": "planner_b",  "name": "Kiran Nair",           "role": "Infrastructure Cost Analyst (BMRCL)","color": "#16a34a", "system": PLANNER_B_SYSTEM,  "model": _MODEL, "max_tokens": 2000, "use_tools": True},
    {"key": "nimby",      "name": "Savitha Murthy",       "role": "Residents' Welfare Association",     "color": "#dc2626", "system": NIMBY_SYSTEM,      "model": _MODEL, "max_tokens": 160,  "use_tools": False},
    {"key": "pr",         "name": "Devon Walsh",          "role": "PR Director",                        "color": "#d97706", "system": PR_SYSTEM,         "model": _MODEL, "max_tokens": 250,  "use_tools": False},
    {"key": "rebuttal",   "name": "Ananya & Kiran",       "role": "Joint Rebuttal",                     "color": "#7c3aed", "system": REBUTTAL_SYSTEM,   "model": _MODEL, "max_tokens": 2000, "use_tools": True},
    {"key": "commission", "name": "KUIDFC Committee",     "role": "Karnataka Metro Planning Commission","color": "#0f172a", "system": COMMISSION_SYSTEM, "model": _MODEL, "max_tokens": 1500, "use_tools": False},
]

# ── SSE helper ─────────────────────────────────────────────────────────────────

def _sse(payload: dict) -> str:
    return "data: " + json.dumps(payload) + "\n\n"


def _bearing(a: list[float], b: list[float]) -> float:
    """Compass bearing in degrees (0–360) from point a to point b."""
    lon1, lat1 = math.radians(a[0]), math.radians(a[1])
    lon2, lat2 = math.radians(b[0]), math.radians(b[1])
    dlon = lon2 - lon1
    x = math.sin(dlon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def _turn_angle(a: list[float], b: list[float], c: list[float]) -> float:
    """Angle of the turn at point b, between segment a→b and b→c (0–180°)."""
    b1 = _bearing(a, b)
    b2 = _bearing(b, c)
    diff = abs(b2 - b1) % 360
    return diff if diff <= 180 else 360 - diff


def _dist_sq(a: list[float], b: list[float]) -> float:
    """Squared Euclidean distance (degrees²) — for comparisons only."""
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


def _haversine_m(a: list[float], b: list[float]) -> float:
    """Great-circle distance in metres between two [lon, lat] points."""
    R = 6_371_000
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    dlat = lat2 - lat1
    dlon = math.radians(b[0] - a[0])
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def _sort_stops_along_axis(stops: list[dict]) -> list[dict]:
    """Reorder stops by projection onto the axis of maximum spread.

    Fixes the case where the LLM outputs stops in arbitrary order, causing
    the rendered line to zigzag back and forth.
    """
    if len(stops) <= 2:
        return stops

    # Find the most distant pair to define the principal axis
    max_d = 0.0
    p0, p1 = stops[0]["coords"], stops[-1]["coords"]
    for i in range(len(stops)):
        for j in range(i + 1, len(stops)):
            d = _dist_sq(stops[i]["coords"], stops[j]["coords"])
            if d > max_d:
                max_d = d
                p0 = stops[i]["coords"]
                p1 = stops[j]["coords"]

    dx = p1[0] - p0[0]
    dy = p1[1] - p0[1]
    length_sq = dx * dx + dy * dy
    if length_sq == 0:
        return stops

    def proj(c: list[float]) -> float:
        return ((c[0] - p0[0]) * dx + (c[1] - p0[1]) * dy) / length_sq

    return sorted(stops, key=lambda s: proj(s["coords"]))


def _fix_route_geometry(route: dict) -> dict:
    """Fix route geometry:
    1. Sort stops along the principal axis (fixes arbitrary LLM ordering)
    2. Remove stops that cause turns > 75° (zig-zag elimination)
    3. Remove duplicate stops closer than 200 m
    Terminal stops are never removed in step 2.
    """
    stops = list(route.get("stops", []))
    if len(stops) < 2:
        return route

    # Step 1: sort along principal axis to fix arbitrary ordering
    stops = _sort_stops_along_axis(stops)

    # Step 2: remove stops causing turns > 75°
    if len(stops) >= 3:
        changed = True
        while changed:
            changed = False
            i = 1
            while i < len(stops) - 1:
                angle = _turn_angle(
                    stops[i - 1]["coords"],
                    stops[i]["coords"],
                    stops[i + 1]["coords"],
                )
                if angle > 75:
                    stops.pop(i)
                    changed = True
                else:
                    i += 1

    # Step 3: remove duplicates closer than 200 m
    if stops:
        deduped = [stops[0]]
        for s in stops[1:]:
            if _haversine_m(deduped[-1]["coords"], s["coords"]) > 200:
                deduped.append(s)
        stops = deduped

    return {**route, "stops": stops}


async def _densify_route(route: dict, min_gap_m: float = 600.0, max_stops: int = 18) -> dict:
    """Fill gaps > min_gap_m metres by querying for real Namma Metro stops near midpoints.

    Runs up to 4 passes until no gap exceeds min_gap_m or max_stops is reached.
    Stops are sorted along the axis after each pass to maintain linear order.
    """
    from .data_tools import get_stops_near_point

    stops = list(route.get("stops", []))

    for _pass in range(4):
        if len(stops) >= max_stops:
            break
        new_stops = [stops[0]]
        inserted = False
        for i in range(1, len(stops)):
            prev = new_stops[-1]
            curr = stops[i]
            gap_m = _haversine_m(prev["coords"], curr["coords"])
            if gap_m > min_gap_m and len(new_stops) < max_stops:
                mid_lon = (prev["coords"][0] + curr["coords"][0]) / 2
                mid_lat = (prev["coords"][1] + curr["coords"][1]) / 2
                try:
                    nearby = await get_stops_near_point(mid_lon, mid_lat, 400)
                except Exception:
                    nearby = []
                if nearby:
                    existing_names = {s["name"] for s in stops}
                    candidates = [s for s in nearby if s["name"] not in existing_names]
                    if candidates:
                        best = candidates[0]  # highest ridership first
                        new_stops.append({"name": best["name"], "coords": best["coords"]})
                        inserted = True
            new_stops.append(curr)
        stops = new_stops
        if not inserted:
            break

    # Re-sort after insertions to maintain linear order
    stops = _sort_stops_along_axis(stops)
    return {**route, "stops": stops}


def _extract_route(text: str) -> dict | None:
    m = re.search(r"```route\s*(.*?)```", text, re.DOTALL)
    if not m:
        return None
    try:
        route = json.loads(m.group(1).strip())
        return _fix_route_geometry(route)
    except json.JSONDecodeError:
        return None


def _extract_quote(text: str) -> str | None:
    m = re.search(r"```quote\s*(.*?)```", text, re.DOTALL)
    if not m:
        return None
    raw = m.group(1).strip()
    # Truncate to first sentence — quotes must be one punchy line
    for punct in ("!", ".", "?"):
        idx = raw.find(punct)
        if 0 < idx < len(raw) - 1:
            raw = raw[: idx + 1]
            break
    return raw.strip()


def _strip_blocks(text: str) -> str:
    """Remove route and quote code blocks from display text."""
    return re.sub(r"```(?:route|quote)\s*.*?```", "", text, flags=re.DOTALL).strip()


# ── Stream one agent turn — yields (sse_chunk, accumulated_text) in real time ──

async def _turn(agent: dict, thread_id: str, prompt: str):
    yield _sse({"type": "agent_start", "agent": agent["name"], "role": agent["role"], "color": agent["color"]}), ""
    full = ""
    async for chunk in stream_message(thread_id, prompt, model=agent["model"], max_tokens=agent["max_tokens"]):
        full += chunk
        yield _sse({"type": "agent_text", "agent": agent["name"], "text": chunk}), full
    quote = _extract_quote(full)
    if quote:
        yield _sse({"type": "agent_quote", "agent": agent["name"], "text": quote}), full
    yield _sse({"type": "agent_end", "agent": agent["name"]}), full


async def _turn_with_tools(agent: dict, thread_id: str, prompt: str):
    """Like _turn but uses tool-calling; falls back to plain stream on any error."""
    yield _sse({"type": "agent_start", "agent": agent["name"], "role": agent["role"], "color": agent["color"]}), ""
    full = ""
    tool_failed = False

    try:
        async for item in stream_message_with_tools(
            thread_id,
            prompt,
            tools=TRANSIT_TOOLS,
            tool_executor=_execute_tool,
            model=agent["model"],
            max_tokens=agent["max_tokens"],
            system_prompt=agent["system"],  # critical: preserve persona when OpenRouter created the thread
        ):
            if isinstance(item, ToolCallEvent):
                yield _sse({
                    "type": "tool_call",
                    "tool": item.name,
                    "agent": agent["name"],
                    "call_id": item.call_id,
                    "input": item.input,
                    "result": item.result,
                }), full
            else:
                full += item
                yield _sse({"type": "agent_text", "agent": agent["name"], "text": item}), full
    except Exception:
        tool_failed = True

    if tool_failed or not full.strip():
        # Fall back to regular (non-tool) stream
        full = ""
        async for chunk in stream_message(thread_id, prompt, model=agent["model"], max_tokens=agent["max_tokens"]):
            full += chunk
            yield _sse({"type": "agent_text", "agent": agent["name"], "text": chunk}), full

    quote = _extract_quote(full)
    if quote:
        yield _sse({"type": "agent_quote", "agent": agent["name"], "text": quote}), full
    yield _sse({"type": "agent_end", "agent": agent["name"]}), full


# ── Council orchestration ──────────────────────────────────────────────────────

async def run_council(
    neighbourhoods: list[str],
    stations: list[str],
    line_type: str | None,
    extra_context: str | None,
    existing_lines: list[dict] | None = None,
) -> AsyncIterator[str]:

    yield _sse({"type": "status", "text": "Fetching transit data…"})
    try:
        data_brief, stops, neighbourhood_centroids = await build_data_brief(neighbourhoods, stations)
    except Exception as exc:
        yield _sse({"type": "status", "text": f"Data fetch failed: {exc}. Continuing without transit data."})
        data_brief, stops, neighbourhood_centroids = "No transit data available.", [], {}

    yield _sse({"type": "status", "text": f"{len(stops)} stops found. Assembling council…"})

    # Create sessions (in parallel for speed)
    try:
        async def _make_session(ag: dict) -> tuple[str, str]:
            aid = await create_assistant(ag["name"], ag["system"])
            tid = await create_thread(aid)
            return ag["key"], tid

        results = await asyncio.gather(*[_make_session(ag) for ag in AGENTS])
        sessions: dict[str, str] = dict(results)
    except Exception as exc:
        yield _sse({"type": "status", "text": f"Council setup failed: {exc}"})
        yield _sse({"type": "done"})
        return

    yield _sse({"type": "status", "text": "Council ready — deliberation begins."})

    # Shared brief (concise)
    type_str = f"REQUIRED MODE: {line_type}. " if line_type else "REQUIRED MODE: subway. All routes must use type \"subway\". "

    # Build hard geographic targets: neighbourhood centroids give agents precise coordinates
    if neighbourhood_centroids:
        geo_lines = "\n".join(
            f"  - {name}: lon {lon:.4f}, lat {lat:.4f}"
            for name, (lon, lat) in neighbourhood_centroids.items()
        )
        geo_constraint = (
            f"\n\n## MANDATORY GEOGRAPHIC TARGETS\n"
            f"The route MUST pass through or directly serve each of these locations. "
            f"Place at least one stop within 500 m of each centroid coordinate:\n"
            f"{geo_lines}"
        )
    else:
        geo_constraint = ""

    brief = (
        f"# Planning Brief\n"
        f"Serve: {', '.join(neighbourhoods) or 'Bangalore'}. "
        f"Connect: {', '.join(stations) or 'None specified'}. "
        f"{type_str}"
        f"{geo_constraint}\n\n"
        f"## Stop demand data\n{data_brief}"
    )
    if existing_lines:
        by_route: dict[str, list[str]] = {}
        for s in existing_lines:
            by_route.setdefault(s["route"], []).append(
                f"{s['name']} ({s['coords'][0]:.4f}, {s['coords'][1]:.4f})"
            )
        lines_text = "\n".join(
            f"  {route}: {', '.join(stops)}" for route, stops in by_route.items()
        )
        brief += (
            f"\n\n## Existing transit lines & stops (coords shown for transfer detection)\n{lines_text}\n"
            "\nMANDATORY TRANSFER RULE: Go through EVERY existing stop listed above one by one. "
            "If any existing stop's coordinates place it within ~400 m of your route corridor, "
            "you MUST include a stop named '<ExistingStation> Transfer' at that exact location. "
            "400 m ≈ 0.004 degrees of latitude or longitude. "
            "Missing an obvious transfer is a critical planning error."
        )
    if extra_context:
        brief += f"\n\nExtra context: {extra_context}"

    def ag(key: str) -> dict:
        return next(a for a in AGENTS if a["key"] == key)

    try:
        # ── R1: Planner A initial proposal ────────────────────────────────────
        full_a = ""
        async for sse_chunk, full_a in _turn_with_tools(ag("planner_a"), sessions["planner_a"],
            brief + "\n\nPropose 6–20 stations. Use your spatial tools to find real stops near the MANDATORY GEOGRAPHIC TARGETS. "
            "Call search_stops_near_point around each target centroid, then snap_to_nearest_stop for each final stop. "
            "Name each station by nearest intersection, one sentence justification each. Output route block with real coordinates from tool results."):
            yield sse_chunk
        route_a = _extract_route(full_a)
        if route_a: yield _sse({"type": "route_update", "route": route_a, "round": 1})

        # ── R2: Planner B — independent alternative route ─────────────────────
        # Determine Alex's axis so Jordan can be forced perpendicular
        alex_prose = _strip_blocks(full_a)
        if route_a and len(route_a.get("stops", [])) >= 2:
            a_stops = route_a["stops"]
            lon_span = abs(a_stops[-1]["coords"][0] - a_stops[0]["coords"][0])
            lat_span = abs(a_stops[-1]["coords"][1] - a_stops[0]["coords"][1])
            if lon_span > lat_span:
                alex_axis = "East–West"
                jordan_axis = "North–South (your route must run roughly perpendicular, changing latitude far more than longitude)"
            else:
                alex_axis = "North–South"
                jordan_axis = "East–West (your route must run roughly perpendicular, changing longitude far more than latitude)"
        else:
            alex_axis = "unknown"
            jordan_axis = "the opposite axis — choose the direction Alex did NOT take"

        full_b = ""
        async for sse_chunk, full_b in _turn_with_tools(ag("planner_b"), sessions["planner_b"],
            brief + f"\n\n## Alex's Analysis (prose only — do NOT copy Alex's stops or corridors)\n{alex_prose}\n\n"
            f"Alex's route runs {alex_axis}. YOUR route MUST run {jordan_axis}. "
            "Pick termini that Alex did NOT use — opposite ends of the city on your axis. "
            "Use your spatial tools to discover real stops along your chosen corridor. "
            "Do not reuse any of Alex's station names or coordinates. "
            "Output YOUR route block with real coordinates from tool results."):
            yield sse_chunk
        route_b = _extract_route(full_b)
        if route_b: yield _sse({"type": "route_update", "route": route_b, "round": 2})
        current = route_b or route_a

        # ── R3 + R4 in parallel ────────────────────────────────────────────────
        full_n = ""
        full_pr = ""
        para_queue: asyncio.Queue[str | None] = asyncio.Queue()

        async def _run_nimby() -> None:
            nonlocal full_n
            alex_stops = [s["name"] for s in (route_a or {}).get("stops", [])]
            jordan_stops = [s["name"] for s in (route_b or {}).get("stops", [])]
            async for sse_chunk, full_n in _turn(
                ag("nimby"), sessions["nimby"],
                f"Two competing subway proposals are on the table:\n"
                f"**Alex's route** ({alex_axis} corridor): {', '.join(alex_stops) or '(none)'}\n"
                f"**Jordan's route** ({jordan_axis.split('(')[0].strip()} corridor): {', '.join(jordan_stops) or '(none)'}\n"
                f"Affected neighbourhoods: {', '.join(neighbourhoods) or 'Bengaluru'}.\n\n"
                "Use your format exactly. Pick 3 disruptive stations (one from each proposal, one shared if possible). "
                "One bullet per station. End with your quote block."
            ):
                await para_queue.put(sse_chunk)
            await para_queue.put(None)

        async def _run_pr() -> None:
            nonlocal full_pr
            alex_summary = _strip_blocks(full_a)[:500]
            jordan_summary = _strip_blocks(full_b)[:500]
            async for sse_chunk, full_pr in _turn(
                ag("pr"), sessions["pr"],
                f"Two proposals:\n"
                f"**Alex ({alex_axis}):** {alex_summary}…\n\n"
                f"**Jordan ({jordan_axis.split('(')[0].strip()}):** {jordan_summary}…\n\n"
                "Score 3 SPECIFIC stations from DIFFERENT proposals (not all from the same route) on Displacement/Noise/Gentrification/EnvJustice. "
                "Give each proposal its own PR assessment. Overall PR score /40. Highest-impact swap recommendation."
            ):
                await para_queue.put(sse_chunk)
            await para_queue.put(None)

        tasks = [asyncio.create_task(_run_nimby()), asyncio.create_task(_run_pr())]
        pending = 2
        while pending > 0:
            item = await para_queue.get()
            if item is None:
                pending -= 1
            else:
                yield item
        await asyncio.gather(*tasks)

        # ── R5: Joint rebuttal ─────────────────────────────────────────────────
        full_reb = ""
        async for sse_chunk, full_reb in _turn_with_tools(ag("rebuttal"), sessions["rebuttal"],
            brief + f"\n\n**Alex:** {full_a}\n**Jordan:** {full_b}\n**Margaret:** {full_n}\n**Devon:** {full_pr}\n\n"
            "Issue joint rebuttal. Defend or replace the 1–2 most contested stations. "
            "Use spatial tools to verify any replacement stop coordinates. "
            "The final route MUST still pass through the MANDATORY GEOGRAPHIC TARGETS in the brief. Output compromise route block with real coordinates."):
            yield sse_chunk
        route_reb = _extract_route(full_reb)
        if route_reb: yield _sse({"type": "route_update", "route": route_reb, "round": 5})

        # ── R6: Commission final ───────────────────────────────────────────────
        full_com = ""
        async for sse_chunk, full_com in _turn(ag("commission"), sessions["commission"],
            brief + f"\n\n**Alex:** {full_a}\n**Jordan:** {full_b}\n**Margaret:** {full_n}\n"
            f"**Devon:** {full_pr}\n**Rebuttal:** {full_reb}\n\n"
            "Rule on each contested station. Commit to mitigations. Revised PR score. "
            "The final route MUST pass through the MANDATORY GEOGRAPHIC TARGETS in the brief. Output final route block."):
            yield sse_chunk

        route_final = _extract_route(full_com) or route_reb or current
        if route_final:
            # Densify: fill gaps > 600 m with real nearby transit stops
            try:
                route_final = await _densify_route(route_final)
            except Exception:
                pass  # keep unfilled route on error

            # Extract PR score /40 from PR agent or commission text
            pr_score: int | None = None
            for src in (full_com, full_pr):
                m = re.search(r"(?:PR Nightmare Score|score)[^\d]*(\d+)\s*/\s*40", src, re.IGNORECASE)
                if m:
                    pr_score = int(m.group(1))
                    break
            payload: dict = {"type": "route_final", "route": route_final}
            if pr_score is not None:
                payload["pr_score"] = pr_score
            yield _sse(payload)

    except Exception as exc:
        yield _sse({"type": "status", "text": f"Council error: {exc}"})

    yield _sse({"type": "done"})
