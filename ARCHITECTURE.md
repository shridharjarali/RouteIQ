# Transit Planner - Architecture & Component Breakdown

## 🏗️ Overall Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Main Entry Point                          │
│         web/src/app/map/page.tsx (MapPage)                 │
│                     ↓                                        │
│            Renders <TransitMap /> Component                 │
└─────────────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────────┐
│         TransitMap.tsx (Main Orchestrator)                  │
│         - Initializes Mapbox                               │
│         - Manages all state                                │
│         - Loads transit data & GeoJSON                     │
│         - Renders sub-components                           │
└─────────────────────────────────────────────────────────────┘
         ↓                  ↓                  ↓
    ┌────┴────┐        ┌────┴────┐        ┌────┴────┐
    │ Map UI  │        │ Panels  │        │  Chat   │
    │ Overlays│        │ Modals  │        │ Asst.   │
    └─────────┘        └─────────┘        └─────────┘
```

---

## 📁 File Structure & Responsibilities

### Core Files

| File | Responsibility |
|------|-----------------|
| **web/src/app/map/page.tsx** | Entry point - renders TransitMap |
| **web/src/app/_components/TransitMap.tsx** | 🔴 MAIN FILE - Orchestrates entire app, manages state, loads data, renders all UI |
| **web/src/app/map/transit-data.ts** | 🟡 DATA FILE - Hardcoded transit line data (ROUTES, BUS_ROUTES, GO_TRAIN_ROUTES) |
| **web/src/app/_components/map/geo.ts** | Geometry utilities - converts stops to GeoJSON, rendering helpers |
| **web/src/app/map/geo-utils.ts** | Geographic calculations - haversine distance, population analysis |

### UI Components (Sub-components in TransitMap)

| Component | Purpose | File Location |
|-----------|---------|----------------|
| **RoutePanel** | Sidebar showing transit lines list, edit routes | `.../map/RoutePanel.tsx` |
| **StationPopup** | Click on stop → show station details, trips | `.../map/StationPopup.tsx` |
| **NewLineModal** | Dialog for creating new transit lines | `.../map/NewLineModal.tsx` |
| **NeighbourhoodPanel** | Info panel showing area demographics | `.../map/NeighbourhoodPanel.tsx` |
| **GeneratedRoutePanel** | Shows AI-generated transit proposals | `.../map/GeneratedRoutePanel.tsx` |
| **ExperimentalPanel** | Advanced features & experimental tools | `.../map/ExperimentalPanel.tsx` |
| **GameMode** | Interactive game/simulation mode | `.../map/GameMode.tsx` |
| **ChangelogModal** | History/changelog of changes | `.../map/ChangelogModal.tsx` |
| **FeedbackModal** | User feedback submission | `.../map/FeedbackModal.tsx` |
| **ChatPanel** | AI Council agents & chat interface | `.../ChatPanel.tsx` |
| **TransitAssistant** | AI assistant integration | `.../map/TransitAssistant.tsx` |
| **TimetableView** | Service schedule display | `.../map/TimetableView.tsx` |

---

## 🟡 STATIC DATA (Hardcoded)

These are baked into the code and don't change without code modification:

### Transit Lines & Stops
- **File:** `web/src/app/map/transit-data.ts`
- **Data:** Subway lines, streetcars, buses with:
  - Station names & coordinates
  - Line colors & IDs
  - Service descriptions
  - Service patterns (hours, frequency)
- **Examples:**
  ```typescript
  Purple Line
  - Coordinates: [77.5725, 12.9760] → [77.7490, 12.9960]
  - Color: #7b61ff (purple)
  - Frequency: Every 2-5 min
  - Type: metro
  ```

### Neighborhood Boundaries
- **File:** `web/public/Neighbourhoods - 4326.geojson`
- **Data:** Bangalore neighborhood polygons (static GeoJSON)

### Configuration
- **Mapbox Token:** From `.env` (NEXT_PUBLIC_MAPBOX_TOKEN)
- **Default Center:** Bengaluru coordinates [77.5946, 12.9716]

---

## 🟢 DYNAMIC DATA (Changes in Application)

These are calculated/modified during runtime:

### User-Created Routes
- Custom transit lines drawn by users
- Stored in React state (not persisted by default)
- Can be exported as GTFS format

### Selected Items
- Currently selected route (for highlighting)
- Selected stop (for popup display)
- Hovered route/stop IDs
- Generated AI route proposals

### UI State
- Show/hide heatmap toggle
- Traffic overlay visibility
- View mode (birds eye, street level, underground)
- Draw mode (normal, select, boundary)
- Panel visibility states

### Calculated Data
- Station populations (computed from coordinates)
- Travel times for routes
- Cost estimates
- AI-generated route statistics

---

## 🔵 DATABASE DATA (External Sources)

Data loaded from external APIs/databases:

### Population Data
- **Source:** Calculated from census/GeoJSON
- **Loaded in:** `TransitMap.tsx` (useEffect)
- **Updated:** Once on app load
- **Used for:** Heatmap visualization, planning recommendations

### Traffic Data
- **Source:** External traffic API (optional)
- **Loaded on:** User toggles traffic layer
- **Used for:** Traffic visualization overlay

### OpenRouter AI Data
- **Source:** OpenRouter.io API (OPENROUTER_API_KEY)
- **Used for:** AI council agents, route generation
- **Accessed via:** `ChatPanel.tsx`

### Elevation/Terrain
- **Source:** Mapbox terrain layer
- **Used for:** 3D visualization of underground sections

---

## 🔄 Data Flow

### 1. **App Initialization**
```
Browser loads → map/page.tsx 
  → TransitMap.tsx mounted
    → useEffect fires
      → Mapbox initialized
      → ROUTES imported from transit-data.ts
      → Population data loaded
      → GeoJSON layers created
      → Map layers rendered
```

### 2. **User Interaction**
```
User clicks stop 
  → onClick handler
    → setSelectedStop(stopId)
    → <StationPopup /> renders
    → Fetches station details
    → Shows popup with info
```

### 3. **Creating New Line**
```
User draws line
  → MapboxDraw captures geometry
  → NewLineModal captures details
  → Creates new Route object
  → Updates routes array
  → Re-renders map layers
```

### 4. **AI Route Generation**
```
User requests AI suggestion
  → ChatPanel.tsx initiates
    → Calls API endpoint
    → OpenRouter AI processes
    → Generates route JSON
    → SetGeneratedRoute updates (dynamic state)
    → GeneratedRoutePanel displays result
```

---

## 📊 State Management in TransitMap

Key state variables:

```typescript
// Selected items
const [selectedRoute, setSelectedRoute] = useState<Route | null>(null);
const [selectedStop, setSelectedStop] = useState<string | null>(null);
const [hoveredId, setHoveredId] = useState<string | null>(null);

// Generated content
const [generatedRoute, setGeneratedRoute] = useState<GeneratedRoute | null>(null);

// Visibility toggles
const [showHeatmap, setShowHeatmap] = useState(false);
const [showTraffic, setShowTraffic] = useState(false);
const [isBirdsEye, setIsBirdsEye] = useState(false);

// Loaded data
const [populationGeoJSON, setPopulationGeoJSON] = useState<GeoJSON.FeatureCollection | null>(null);
const [trafficGeoJSON, setTrafficGeoJSON] = useState<GeoJSON.FeatureCollection | null>(null);
const [mapLoaded, setMapLoaded] = useState(false);

// Drawing/editing
const [drawMode, setDrawMode] = useState<DrawMode>("normal");

// Modal states
const [councilOpen, setCouncilOpen] = useState(false);
```

---

## 🎯 Main File Breakdown

### **TransitMap.tsx** (2000+ lines)
✅ **THE MAIN FILE** - Everything flows through here

**What it does:**
1. Initializes Mapbox GL
2. Creates map layers for each route type
3. Manages all UI state
4. Handles user interactions (click, hover, draw)
5. Loads and processes GeoJSON data
6. Renders all sub-components conditionally
7. Exports routes as GTFS
8. Saves shareable URLs (compressed)

**Key sections:**
- Lines 1-150: Imports & state setup
- Lines 200-400: useEffect hooks (map init, data loading)
- Lines 450-800: Event handlers
- Lines 850-1200: Map layer creation
- Lines 1200-1500: Render function with all sub-components

---

## 📦 Component Hierarchy

```
⬜ TransitMap (root)
  │
  ├─ 🗺️ Mapbox Canvas (map container)
  │   ├─ Route layers (subway, bus, streetcar)
  │   ├─ Stop markers (GeoJSON features)
  │   ├─ Heatmap overlay (population)
  │   ├─ Traffic overlay (optional)
  │   └─ Draw controls (MapboxDraw)
  │
  ├─ 📍 RoutePanel (left sidebar)
  │   └─ List of all lines + edit options
  │
  ├─ 🏘️ NeighbourhoodPanel (info panel)
  │   └─ Area demographics + connectivity
  │
  ├─ 📝 StationPopup (click popup)
  │   └─ Stop details + trip schedules
  │
  ├─ ➕ NewLineModal (dialog)
  │   └─ Form to create new route
  │
  ├─ 🤖 ChatPanel (AI council)
  │   └─ Multiple agent columns
  │       └─ Route proposals + analysis
  │
  ├─ 🎮 GameMode (optional view)
  │   └─ Interactive simulation
  │
  └─ 📋 Various modals
      ├─ ChangelogModal
      ├─ FeedbackModal
      └─ ExperimentalPanel
```

---

## 🔑 Key Concepts

### Routes vs Stops
- **Route** = A complete transit line (e.g., "Purple Line")
  - Contains: name, color, type (subway/bus/etc), list of stops
  
- **Stop** = Individual station on a route
  - Contains: name, coordinates [lng, lat]

### GeoJSON Layers
- Each route type gets a GeoJSON layer rendered on Mapbox
- Stops are rendered as GeoJSON Point features
- Users can draw new routes using MapboxDraw

### Shape vs Stops
- **Stops**: Discrete points [lat, lng]
- **Shape**: Optional line geometry with curves (for smooth rendering between stops)

---

## 🌐 External Services

| Service | Purpose | Config |
|---------|---------|--------|
| **Mapbox** | Map rendering & interaction | `NEXT_PUBLIC_MAPBOX_TOKEN` |
| **OpenRouter.io** | AI route generation | `OPENROUTER_API_KEY` |
| **Supabase** | Optional database | `SUPABASE_URL`, `SUPABASE_KEY` |
| **Auth0** | Authentication | `AUTH_*` env vars |
| **ElevenLabs** | Text-to-speech | `ELEVENLABS_KEY` (optional) |

---

## 📊 Data Summary

| Aspect | Type | Source | Persistence |
|--------|------|--------|-------------|
| Transit lines | Static | `transit-data.ts` | Code |
| Station names/coords | Static | `transit-data.ts` | Code |
| Neighborhoods | Static | GeoJSON file | File |
| User-drawn routes | Dynamic | User input | React state (temp) |
| Population data | Dynamic | API/GeoJSON | Memory |
| Selected items | Dynamic | User interaction | React state |
| AI suggestions | Dynamic | OpenRouter API | React state |
| Map view state | Dynamic | User interaction | React state |

---

## 🚀 Quick Start for Understanding Code

**If you need to modify something:**

1. **Want to change a transit line?** → Edit `web/src/app/map/transit-data.ts`
2. **Want to add UI element?** → Create component in `web/src/app/_components/map/`, import in `TransitMap.tsx`
3. **Want to change how lines render?** → Modify `TransitMap.tsx` useEffect hooks (line layer creation)
4. **Want to add new data source?** → Load in `TransitMap.tsx` useEffect, add to state
5. **Want to change behavior on click?** → Edit event handlers in `TransitMap.tsx` (around line 500-700)

---

**Last Updated:** 2026-04-12
