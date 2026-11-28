# Fredericton Flood Risk Assessment

An interactive, scenario-based flood risk and emergency response planning prototype for Fredericton, New Brunswick. Originally developed for the 2026 Fredericton Engineering Competition (FEC) programming case.

The application combines terrain, infrastructure, road networks and census data to estimate potential river flooding and evaluate emergency response options under configurable resource constraints. It is designed to support exploration and comparison of scenarios, not to forecast real-time floods or issue operational evacuation instructions.

## Features

- Select the entire municipality or an adjustable rectangular region clipped to the municipal boundary.
- Retrieve elevation, road, river, building, facility and population datasets for the region and its surrounding processing buffer.
- Configure water surface elevation, evacuation timing, vehicles, response teams, ambulances, food and water.
- Load emergency locations **before** running an assessment. Review candidate shelters and capacities, team staging points and supply stockpiles; the form provides editable example values.
- Estimate river-connected inundation, affected land, population exposure, infrastructure exposure and road passability.
- Compare coverage-first and highest-risk-first response strategies using available resources and the assessed road network.
- Inspect map layers, response routes and labelled report references, and export assessment data.
- Open a clearly labelled synthetic engine example when exploring the interface without querying external providers.

## Getting started

Prerequisites: Node.js 20.9 or newer (Node.js 22 recommended), npm and internet access for live geographic data.

```bash
git clone https://github.com/Aniekan210/fredericton-flood-assessment-risk.git
cd fredericton-flood-assessment-risk
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). No database or API key is required by the default configuration. To build and serve the production application:

```bash
npx tsc --noEmit
npm run build
npm start
```

Optional configuration: `OSM_USER_AGENT` can override the default Overpass request user agent. For public deployments, review the providers' usage policies and use appropriate contact information and infrastructure for the expected traffic.

## Usage

1. Choose a region close to a mapped river. Start with a small area for quicker retrieval.
2. Set the scenario conditions. The default water surface elevation is 7 m CGVD2013 (absolute elevation, not river gauge stage), with a 12-hour illustrative flood duration and 24-hour response horizon. The flood model is static; the duration is not a hydrodynamic simulation.
3. Click **Load emergency locations**. The application retrieves and preprocesses data without running the assessment engine.
4. Review the suggested response staging point, stockpile and evacuation destinations. Edit shelter capacities (zero excludes a site) or choose alternative mapped locations. Hospitals and clinics are evaluated by the engine automatically.
5. Click **Run assessment**. The same geographical data is reused while its cache is valid. Changing the region, resolution or buffer requires loading the new geography.
6. Review the flood, infrastructure and emergency response results. Return to Setup to compare different water levels or resource quantities.

### Example assumptions

| Parameter | Default |
| --- | ---: |
| Water elevation | 7 m CGVD2013 |
| Flood duration | 12 h |
| Response duration | 24 h |
| Evacuation time | 120 min |
| Evacuation vehicles | 12 |
| People per vehicle | 40 |
| Loading / unloading | 10 min each |
| Rescue / medical teams / ambulances | 6 / 4 / 4 |
| Food / drinking water | 3,000 meals / 3,000 L |
| Daily meals / water per person | 3 meals / 3 L |
| Terrain resolution / buffer | 20 m / 1,000 m |

Candidate sites are derived from mapped features with nearby road access. Example assignments prefer sites with known terrain elevations above the configured water surface. Up to three such shelter candidates receive an assumed capacity of 100 people each; otherwise the first mapped candidate receives that assumption. A mapped road point may be offered as a hypothetical staging point when no suitable facility category is mapped. These are scenario inputs, **not verified capacities, designated emergency facilities or safe operating locations**. The engine still evaluates route and destination feasibility. Where no separate supply site is chosen, food and water are staged with the response resources (if a staging point exists).

## Architecture

```mermaid
flowchart TD
    UI[Region and scenario setup] --> API[Geodata API]
    API --> DEM[GeoNB terrain]
    API --> OSM[OpenStreetMap / Overpass]
    API --> Census[2021 Census]
    DEM --> Geo[Geospatial preprocessing]
    OSM --> Geo
    Census --> Geo
    Geo --> Setup[Candidate emergency locations]
    Setup --> Input[AssessmentInput]
    Input --> Engine[Assessment Web Worker]
    Engine --> Flood[Flood connectivity]
    Flood --> Impact[Community and infrastructure impact]
    Impact --> Response[Routing and resource allocation]
    Response --> Output[AssessmentOutput]
    Output --> Report[Interactive maps and report]
```

The frontend and geographic processing pipeline are separated from the TypeScript assessment engine. The engine receives structured data through the `AssessmentInput` contract and returns results through the `AssessmentOutput` envelope. Browser Web Worker execution separates the assessment computation from the main UI thread.

### Geospatial processing

- Municipal boundary clipping, a configurable surrounding buffer and a selected-cell mask distinguish the analysis domain from the region reported to the user.
- GeoJSON uses WGS84 longitude and latitude; the elevation grid uses EPSG:2953 projected coordinates in metres and CGVD2013 heights.
- The default 20 m grid reduces cell count by approximately 400 times relative to a 1 m grid over the same aligned extent. This is a cell-count comparison, not a measured speedup.
- OpenStreetMap node IDs define road graph connectivity. Road directions, approximate speeds and intersected terrain cells are retained.
- Census polygons are mapped to terrain-cell coverage fractions. Facility access nodes are approximated using proximity to the road graph.
- External requests run concurrently, and matching geographical queries are cached for up to eight hours. Runtime caches may be lost when server instances restart.

### Assessment algorithms

1. **Flood propagation:** Four-neighbour breadth-first traversal from mapped river cells through terrain at or below the configured water surface. Depth is computed from the difference between water and ground elevations. Existing river cells are excluded from affected land totals.
2. **Infrastructure and population:** Intersect modelled flood cells with roads, buildings and census polygons. Estimate exposed population using affected area fractions, assuming uniform population distribution. Classify exposed and uncertain infrastructure; exclude unsafe or uncertain roads from routing.
3. **Emergency response:** Dijkstra shortest paths over the remaining directed road graph, weighted by estimated travel time. Resource allocation heuristics compare two community-priority strategies. Each starts with the same initial resource inventory, and resources are capped by their configured totals. Evacuation vehicles make at most one trip in the model. Food and water stock is reserved rather than treated as confirmed delivery.

### Why origins and destinations matter

Quantities alone do not identify the source of a response. `scenario.resourceLocations` associates resources with mapped road-node IDs. `scenario.shelterCapacityOverrides` designates shelter capacity, while infrastructure features provide destinations such as shelters and healthcare facilities. The setup maps teams and vehicles to the response staging node and food/water to the selected stockpile node, without duplicating stock. The engine selects routes and allocations; it may still report infeasible actions if roads are blocked, facilities are unavailable, no mapped sites exist or resource/time limits prevent service.

## Repository structure

```text
app/                      Next.js pages and geographic API routes
components/map/           Region selector, scenario setup and results map
config/                   Geography and scenario defaults
lib/geodata/              Provider adapters and spatial preprocessing
lib/assessment-ui/        Setup, engine integration and report presentation
lib/assessment-engine/    Flood, infrastructure, routing and allocation logic
types/                   Shared TypeScript contracts
tests/                   Unit tests and synthetic fixtures
```

## Technology stack

Next.js, React, TypeScript, Tailwind CSS, Leaflet, React Leaflet, Leaflet Draw, Turf.js, Proj4js, GeoTIFF.js, polygon-clipping and osmtogeojson.

## Testing

Run the Node test suite using the project's TypeScript loader:

```bash
node -r ./tests/register.cjs --test tests/*.test.cjs
```

Focused setup and contract tests:

```bash
node -r ./tests/register.cjs --test tests/response-setup.test.cjs tests/assessment-input.test.cjs tests/partner-feasible.test.cjs
```

Standalone engine test (requires `tsx`, which `npx` can download):

```bash
npx tsx lib/assessment-engine/testResponse.ts
```

Synthetic fixtures exercise algorithm and integration behavior; they are not observations of real flooding. Live provider retrieval and the production browser worker should also be tested separately. A successful build is not validation of the disaster model.

## Limitations

- Static, uniform water surface model; no rainfall, discharge, flow velocity, breach evolution or time-dependent hydrodynamics.
- Grid resolution, limited buffer, incomplete mapping and missing elevations can alter results. Small barriers may be missed.
- Census population is from 2021 and distributed uniformly within census polygons; it is not a count of current residents at specific locations.
- Exposure is not proof of structural damage. Building materials, bridge deck heights, facility operation and actual capacities are often unknown.
- Roads and facility access are approximate. Turn restrictions, traffic, evacuation throughput and real-time road conditions are not fully modelled.
- Source-site elevation is a heuristic for example selection. Resource staging is associated with road nodes; the model does not independently certify staging facilities, supplies, vehicles or staff availability.
- Emergency allocations are heuristic and conditional. No routes or destinations are guaranteed to be safe. A missing route is an informative model outcome, not something to replace with fabricated data.
- External providers can time out, rate limit or change their data. Synthetic examples are explicitly separated from live-data assessments.

**Not for operational emergency use.** Follow official evacuation instructions and qualified emergency management guidance.

## Data sources and attribution

| Source | Use |
| --- | --- |
| [City of Fredericton open data](https://www.fredericton.ca/about-fredericton/open-data-portal-0) · [Municipal Boundary service](https://services2.arcgis.com/iLWAxhpxafhOza2U/ArcGIS/rest/services/Municipal_Boundary/FeatureServer/0) | Municipal boundary |
| [GeoNB LiDAR DEM](https://www.gnb.ca/en/campaign/geonb/data-catalogue/lidar-dem.html) · [Bare-earth ImageServer](https://geonb.snb.ca/image/rest/services/Elevation/DEM_Raw_MNE_Brut/ImageServer) | Elevation and terrain grid |
| [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) | Roads, rivers, buildings, candidate facilities and map tiles |
| [Statistics Canada, 2021 Census, table 98-10-0015-02](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810001502) · [Esri-hosted dissemination-area layer](https://services.arcgis.com/wjcPoefzjpzCgffS/arcgis/rest/services/Canadian_Population_and_Dwelling_Counts_2021/FeatureServer/3) | Census areas and population counts |

OpenStreetMap data is available under the ODbL; map attribution must remain visible. Review each provider's licensing and usage requirements before redistributing data or operating a public service. Source endpoints and retrieval metadata are maintained in `config/geography.ts` and assessment inputs.

Software and format references: [GeoJSON RFC 7946](https://www.rfc-editor.org/rfc/rfc7946.html), [Next.js](https://nextjs.org/docs), [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/docs/), [Tailwind CSS](https://tailwindcss.com/docs), [Leaflet](https://leafletjs.com/reference.html), [React Leaflet](https://react-leaflet.js.org/), [Leaflet Draw](https://leaflet.github.io/Leaflet.draw/docs/leaflet-draw-latest.html), [Turf.js](https://turfjs.org/), [Proj4js](https://proj4js.org/), [GeoTIFF.js](https://geotiffjs.github.io/), [polygon-clipping](https://github.com/mfogel/polygon-clipping), [osmtogeojson](https://github.com/tyrasd/osmtogeojson), and [MDN Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API).

## Acknowledgements

Developed by the FEC programming team as a competition prototype. The competition-provided programming case informed the assessment stages and resource-constrained emergency planning objectives. The team-authored assessment engine and geospatial application were integrated with AI-assisted development and documentation (ChatGPT/OpenAI).
