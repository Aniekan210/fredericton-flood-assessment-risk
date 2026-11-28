import type { AssessmentInput, GeographicalData, ScenarioParameters } from '../../types/assessment';
export function buildAssessmentInput(data: GeographicalData, scenario: ScenarioParameters, shelterCapacities: Record<string, number> = {}, supplyFacilityIds: string[] = []): AssessmentInput {
    if (!Number.isFinite(scenario.waterSurfaceElevationMetres))
        throw new Error('Enter a valid water surface elevation.');
    if (scenario.waterSurfaceVerticalDatum !== data.terrain.verticalDatum)
        throw new Error('Water and terrain vertical datums must match.');
    if (!data.rivers.cells.length)
        throw new Error('No river starting cells in the processing area. Select an area near a mapped river or increase the buffer.');
    for (const [name, value] of Object.entries(scenario)) {
        if (typeof value === 'number' && (!Number.isFinite(value) || (name !== 'waterSurfaceElevationMetres' && value < 0)))
            throw new Error(`Invalid scenario value: ${name}`);
    }
    const counts = ['evacuationVehicles', 'capacityPerVehicle', 'rescueTeams', 'medicalTeams', 'ambulances', 'foodSupplies'] as const;
    if (counts.some(k => !Number.isInteger(scenario[k])))
        throw new Error('Vehicles, teams, meals and vehicle capacity must be whole numbers.');
    if (scenario.responseDurationHours <= 0 || scenario.waterPerPersonPerDayLitres <= 0 || scenario.mealsPerPersonPerDay <= 0)
        throw new Error('Response duration and daily supply requirements must be positive.');
    if (scenario.evacuationVehicles > 0 && scenario.capacityPerVehicle <= 0)
        throw new Error('Enter a positive vehicle capacity.');
    const infrastructure = { ...data.infrastructure, features: data.infrastructure.features.map(feature => {
            feature = { ...feature, id: feature.properties.id, properties: { ...feature.properties, name: feature.properties.name ?? feature.properties.id } };
            const capacity = shelterCapacities[feature.properties.id];
            if (capacity === undefined || (capacity === 0 && feature.properties.type !== 'shelter')) {
                if (!supplyFacilityIds.includes(feature.properties.id))
                    return feature;
                if (!feature.properties.candidateSupplyFacility && feature.properties.type !== 'food_distribution')
                    throw new Error('Invalid scenario supply facility.');
                return { ...feature, properties: { ...feature.properties, type: 'food_distribution' as const, operationalStatus: null } };
            }
            if ((!feature.properties.candidateShelter && feature.properties.type !== 'shelter') || !Number.isInteger(capacity) || capacity < 0)
                throw new Error('Invalid scenario shelter capacity.');
            // A user-designated scenario shelter is not a verified operational shelter.
            return { ...feature, properties: { ...feature.properties, type: 'shelter' as const, capacity, capacityUnit: 'people', operationalStatus: null } };
        }) };
    return { ...data, infrastructure, scenario: { ...scenario, shelterCapacityOverrides: Object.entries(shelterCapacities).filter(([facilityId, capacity]) => capacity > 0 || infrastructure.features.some(f => f.id === facilityId && f.properties.type === 'shelter')).map(([facilityId, capacity]) => ({ facilityId, capacity })) } };
}
