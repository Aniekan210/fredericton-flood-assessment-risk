import type { ScenarioParameters } from '../types/assessment';
import { geography } from './geography';
// Demonstration assumptions only. Actual resources must be supplied by the user.
export const initialScenario: Omit<ScenarioParameters, 'waterSurfaceElevationMetres'> = {
    waterSurfaceVerticalDatum: geography.terrain.verticalDatum,
    floodDurationHours: null,
    evacuationTimeMinutes: 120,
    responseDurationHours: 24,
    evacuationVehicles: 12,
    capacityPerVehicle: 40,
    loadingTimeMinutes: 10,
    unloadingTimeMinutes: 10,
    rescueTeams: 6,
    medicalTeams: 4,
    ambulances: 4,
    foodSupplies: 3000,
    waterLitres: 3000,
    waterPerPersonPerDayLitres: 3,
    mealsPerPersonPerDay: 3,
    resourceLocations: [],
};

// Illustrative scenario, not a measured river level or a municipal inventory.
export const initialWaterElevationMetres = 7;
