import type { ScenarioParameters } from '../types/assessment';
import { geography } from './geography';
// Demonstration assumptions only. Actual resources must be supplied by the user.
export const initialScenario: Omit<ScenarioParameters, 'waterSurfaceElevationMetres'> = {
    waterSurfaceVerticalDatum: geography.terrain.verticalDatum,
    floodDurationHours: null,
    evacuationTimeMinutes: 60,
    responseDurationHours: 24,
    evacuationVehicles: 0,
    capacityPerVehicle: 0,
    loadingTimeMinutes: 5,
    unloadingTimeMinutes: 5,
    rescueTeams: 0,
    medicalTeams: 0,
    ambulances: 0,
    foodSupplies: 0,
    waterLitres: 0,
    waterPerPersonPerDayLitres: 3,
    mealsPerPersonPerDay: 3,
    resourceLocations: [],
};
