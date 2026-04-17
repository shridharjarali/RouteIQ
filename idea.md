# HACKFEST - 2026

## Team Details
- Team Name: Codered
- College Name: KLE Technological University, Karnataka
- Track: Logistics

## Problem Statement
Enable transparent, data-driven transit planning by letting anyone visualize, draw, and debate transit routes on a live city map with real population and traffic data.

## Approach
- Visualize existing city transit lines and stops on a 3D-enabled Mapbox map.
- Draw planning boundaries or select neighbourhoods as constraints.
- View live population density and traffic overlays.
- Open neighbourhood insight cards with computed metrics and Street View.
- Create custom lines, add/move/delete stops, and undo edits.

## Use Cases
City planners, transit authorities, community advocates, and everyday citizens can collaboratively design, evaluate, and propose transit routes using real-time population and traffic data, making transit planning transparent and participatory.

## Architecture

### Core System Flow
User Browser (Next.js UI) -> Mapbox GL + Draw (Map and Edit) -> Next.js API Routes (Backend) -> PostgreSQL + PostGIS (Supabase) -> AI Agent (Backboard.io SSE Stream) -> Map re-renders live.

### External Data Sources and APIs
- Google Street View API
- Mapbox Tiles and Geocoding
- Population and Traffic Data
- GTFS Route and Stop Data

### Key Components
- 3D Landing: Three.js + React Three Fiber for an immersive entry page.
- Map Editor: Mapbox Draw for real-time line/stop creation and drag repositioning.
- Insight Cards: Neighbourhood overlays for population, traffic, and Street View context.

## Additional Information

### Expected Impact
- Reduce transit planning cycles from months to hours.
- Enable data-backed community participation in city decisions.
- Improve route coverage for underserved neighbourhoods.
- Make transit tradeoffs visible and understandable to nonexperts.

### Planned Features
- Ridership demand simulation and travel time estimation.
- Expand planning to streetcars, buses, and non-subway lines.
- Community proposal and public voting on transit ideas.
- Integration of housing growth and employment hub datasets.

### Future Roadmap
- Multi-city support.
- Open API for third-party urban planning tools.
- Collaboration features for team-based planning sessions.
- AI-generated route suggestions based on city growth data.




