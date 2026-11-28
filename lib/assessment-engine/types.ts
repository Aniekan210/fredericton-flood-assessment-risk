export type Cell = {
    row: number;
    col: number;
};
export type Geometry = {
    type: string;
    coordinates: unknown;
};
export type Severity = 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';
export type Resource = 'evacuationVehicles' | 'rescueTeams' | 'medicalTeams' | 'ambulances' | 'foodSupplies' | 'waterLitres';
export type Stock = Record<Resource, number | null>;
export interface Community {
    id: string;
    name: string;
    population: number | null;
    boundary: Geometry;
    vulnerability?: Record<string, number | null>;
    gridCells: (Cell & {
        coverageFraction: number;
    })[];
    accessNodeIds: string[];
    totalAreaSqMetres: number | null;
}
export interface Road {
    id: string;
    startNodeId: string;
    endNodeId: string;
    lengthMetres: number;
    speedLimitKmh: number | null;
    oneWay: boolean | null;
    isBridge: boolean;
    isTunnel: boolean;
    deckElevationMetres: number | null;
    geometry: {
        type: string;
        coordinates: number[][];
    };
    gridCells: Cell[];
}
export interface Facility {
    name: string;
    type: string;
    material?: string | null;
    capacity?: number | null;
    capacityUnit?: string | null;
    operationalStatus?: string | null;
    accessNodeIds: string[];
    gridCells: Cell[];
}
export interface AssessmentInput {
    metadata: {
        schemaVersion: string;
        sources: unknown[];
    };
    region: {
        selectedCellMask: boolean[][];
        [key: string]: unknown;
    };
    terrain: {
        rows: number;
        columns: number;
        elevations: (number | null)[][];
        cellSize: number;
        origin: {
            x: number;
            y: number;
        };
        crs: string;
        verticalDatum: string;
        noDataValue: number | null;
    };
    rivers: {
        cells: Cell[];
        geometry: unknown;
    };
    roads: {
        nodes: {
            id: string;
            latitude: number;
            longitude: number;
        }[];
        segments: Road[];
    } | null;
    communities: Community[] | null;
    infrastructure: {
        type: string;
        features: {
            id: string;
            type: string;
            geometry: Geometry;
            properties: Facility;
        }[];
    } | null;
    scenario: Stock & {
        waterSurfaceElevationMetres: number;
        waterSurfaceVerticalDatum: string;
        floodDurationHours: number | null;
        evacuationTimeMinutes: number | null;
        responseDurationHours: number | null;
        capacityPerVehicle: number | null;
        loadingTimeMinutes: number | null;
        unloadingTimeMinutes: number | null;
        waterPerPersonPerDayLitres: number | null;
        mealsPerPersonPerDay: number | null;
        resourceLocations: (Stock & {
            id: string;
            nodeId: string;
        })[];
        shelterCapacityOverrides: {
            facilityId: string;
            capacity: number | null;
        }[];
    };
}
export interface Warning {
    code: string;
    severity: string;
    module: string;
    featureIds: string[];
    message: string;
}
