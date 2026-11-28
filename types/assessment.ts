import type { FeatureCollection, Geometry, Polygon, MultiPolygon } from 'geojson';
import type { GridCell, TerrainData } from './terrain';
export type RoadNode = {
    id: string;
    latitude: number;
    longitude: number;
};
export type RoadSegment = {
    id: string;
    osmWayId: string | null;
    startNodeId: string;
    endNodeId: string;
    geometry: { type: 'LineString'; coordinates: [number, number][] }; 
    lengthMetres: number;
    speedLimitKmh: number | null;
    roadType: string;
    oneWay: boolean | null;
    isBridge: boolean;
    isTunnel: boolean;
    deckElevationMetres: number | null;
    gridCells: GridCell[];
};
export type RoadNetwork = {
    nodes: RoadNode[];
    segments: RoadSegment[];
};
export type Community = {
    id: string;
    name: string;
    population: number | null;
    boundary: Polygon | MultiPolygon;
    populationReferenceYear: number;
    totalAreaSqMetres: number;
    vulnerability: {
        elderlyPopulation: number | null;
        childPopulation: number | null;
        limitedMobilityPopulation: number | null;
    };
    gridCells: (GridCell & {
        coverageFraction: number;
    })[];
    accessNodeIds: string[];
};
export type InfrastructureType = 'residential' | 'commercial' | 'hospital' | 'clinic' | 'shelter' | 'fire_station' | 'police_station' | 'water_treatment' | 'food_distribution' | 'school' | 'other';
export type InfrastructureProperties = {
    id: string;
    name: string;
    type: InfrastructureType;
    material: string | null;
    capacity: number | null;
    capacityUnit: string | null;
    serviceArea: Polygon | MultiPolygon | null;
    operationalStatus: string | null;
    gridCells: GridCell[];
    accessNodeIds: string[];
    isBuilding: boolean;
    candidateShelter: boolean;
    candidateSupplyFacility: boolean;
};
export type Infrastructure = Omit<FeatureCollection<Exclude<Geometry, { type: 'GeometryCollection' }>, InfrastructureProperties>, 'features'> & { features: (FeatureCollection<Exclude<Geometry, { type: 'GeometryCollection' }>, InfrastructureProperties>['features'][number] & { id: string })[] };
export type ResourceLocation = {
    id: string;
    nodeId: string;
    evacuationVehicles: number;
    rescueTeams: number;
    medicalTeams: number;
    ambulances: number;
    foodSupplies: number;
    waterLitres: number;
};
export type ScenarioParameters = {
    waterSurfaceElevationMetres: number;
    waterSurfaceVerticalDatum: string;
    floodDurationHours: number | null;
    evacuationTimeMinutes: number;
    responseDurationHours: number;
    evacuationVehicles: number;
    capacityPerVehicle: number;
    loadingTimeMinutes: number;
    unloadingTimeMinutes: number;
    rescueTeams: number;
    medicalTeams: number;
    ambulances: number;
    foodSupplies: number;
    waterLitres: number;
    waterPerPersonPerDayLitres: number;
    mealsPerPersonPerDay: number;
    resourceLocations: ResourceLocation[];
};
export type GeographicalData = TerrainData & {
    rivers: {
        geometry: FeatureCollection;
        cells: GridCell[];
    };
    roads: RoadNetwork;
    communities: Community[];
    infrastructure: Infrastructure;
};
export type AssessmentInput = GeographicalData & {
    scenario: ScenarioParameters & { shelterCapacityOverrides: { facilityId: string; capacity: number | null }[] };
};
export type DataWarning = {
    code: string;
    severity: 'warning';
    module: 'data';
    featureIds: string[];
    message: string;
};
export type GeodataResponse = {
    data: GeographicalData;
    warnings: DataWarning[];
    cache: Record<string, string>;
};
export type Priority = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
export type ResponseStatus = 'FEASIBLE' | 'PARTIAL' | 'INFEASIBLE' | 'CONDITIONAL' | 'UNKNOWN' | 'NOT_REQUIRED';
export type ResponseAction = {
    id: string;
    communityId: string;
    routeId: string | null;
    routeGeometry: Geometry | null;
    priority: Priority;
    status: ResponseStatus;
    reason: string;
};
export type EvacuationAction = ResponseAction & {
    destinationId: string | null;
    peopleRequiringEvacuation: number | null;
    peopleToEvacuate: number | null;
    peopleRemaining: number | null;
    vehiclesAllocated: number;
    estimatedTimeMinutes: number | null;
};
export type RescueAction = ResponseAction & {
    deploymentLocationId: string | null;
    targetGeometry: Geometry | null;
    peopleAtRisk: number | null;
    rescueTeamsAllocated: number;
    requiredCapability: string | null;
};
export type MedicalAction = ResponseAction & {
    hospitalId: string | null;
    medicalTeamsAllocated: number;
    ambulancesAllocated: number;
};
export type SupplyAction = ResponseAction & {
    deploymentLocationId?: string | null;
    distributionFacilityId: string | null;
    foodRequiredMeals: number | null;
    foodAllocatedMeals: number;
    waterRequiredLitres: number | null;
    waterAllocatedLitres: number;
    unmetFoodMeals: number | null;
    unmetWaterLitres: number | null;
};
export type ResponsePlan = {
    evacuation: EvacuationAction[];
    rescue: RescueAction[];
    medical: MedicalAction[];
    supplies: SupplyAction[];
    resourceUtilization: Record<string, unknown>;
    unmetNeeds: Record<string, unknown>;
};
export type AlternativePlan = ResponsePlan & {
    id: string;
    name: string;
    summary: Record<string, unknown>;
};
export type FloodSeverity = 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
export type FloodCell = GridCell & { depthMetres: number; severity: FloodSeverity; insideSelectedRegion: boolean };
export type GridMetadata = Omit<TerrainData['terrain'], 'elevations'>;
export type InfrastructureStatus = 'DIRECTLY_AFFECTED' | 'INDIRECTLY_AFFECTED' | 'AVAILABLE' | 'UNKNOWN';
export type ImpactRecord = { id: string; status?: InfrastructureStatus; geometry?: Geometry; maximumFloodDepthMetres?: number | null; insideSelectedRegion?: boolean; reason?: string; passable?: boolean | null };
export type FailedAssessment = { status: 'FAILED'; errors: string[]; warnings: unknown[]; assumptions: unknown[] };
// Preview and worker share the successful result envelope. Worker failures are separate.
export type AssessmentOutput = {
    metadata: {
        schemaVersion: string;
        assessmentId: string;
        executionTimeMs: number;
    };
    status: 'PARTIAL' | 'PREVIEW';
    summary: {
        affectedAreaSqMetres: number | null;
        affectedAreaPercentage: number | null;
        populationAtRisk: number | null;
        affectedBuildings: number | null;
        affectedCriticalFacilities: number | null;
        blockedRoadSegments: number | null;
        maximumFloodDepthMetres: number | null;
    };
    floodAssessment: {
        affectedAreas: FeatureCollection | null;
        floodedCells?: FloodCell[];
        floodDepthGrid: (number | null)[][];
        floodSeverityGrid: FloodSeverity[][];
        affectedCommunities: unknown[];
        gridMetadata: GridMetadata;
    };
    infrastructureAssessment: {
        buildings?: ImpactRecord[];
        roads?: ImpactRecord[];
        availableFacilities?: ImpactRecord[];
        affectedBuildings: unknown[];
        affectedFacilities: unknown[];
        blockedRoads: unknown[];
        indirectlyAffectedInfrastructure: unknown[];
        uncertainInfrastructure: unknown[];
    };
    emergencyResponse: ResponsePlan & {
        alternatives: AlternativePlan[];
        id?: string;
        name?: string;
        summary?: Record<string, unknown>;
    };
    warnings: {
        code: string;
        severity: string;
        module: string;
        featureIds: string[];
        message: string;
    }[];
    assumptions: unknown[];
    errors: unknown[];
};
