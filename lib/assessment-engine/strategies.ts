import type { AssessmentInput, Resource } from "./types";
import type { CommunityResult } from "./communities";
import type { InfrastructureResult } from "./infrastructure";
import { createRouter } from './routing';
const keys: Resource[] = ['evacuationVehicles', 'rescueTeams', 'medicalTeams', 'ambulances', 'foodSupplies', 'waterLitres'];
const amount = (v: any) => Number.isFinite(v) && v >= 0 ? v : 0;
const routeFields = (r: any) => ({ routeId: r?.id ?? null, routeGeometry: r?.geometry ?? null });
const rank: Record<string, number> = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, UNKNOWN: 0, NONE: 0 };
const priority = (c: any) => c.severity === 'NONE' ? 'LOW' : c.severity;
const usable = (f: any) => f.status === 'AVAILABLE' && !['closed', 'offline', 'non_operational', 'unavailable', 'damaged'].includes(String(f.operationalStatus).toLowerCase());
export function planResponse(input: AssessmentInput, communities: CommunityResult, infrastructure: InfrastructureResult) {
    const s = input.scenario, route = createRouter(input, infrastructure);
    const facilities = infrastructure.buildings.filter(usable);
    const affected = communities.affectedCommunities;
    function strategy(id: string) {
        const evacuation: any[] = [], rescue: any[] = [], medical: any[] = [], supplies: any[] = [];
        const depots: any[] = (s.resourceLocations ?? []).map(d => ({ ...d, ...Object.fromEntries(keys.map(k => [k, amount(d[k])])) }));
        // Cap mapped stock by global totals; unmapped stock is not deployable.
        for (const k of keys) {
            let left = amount(s[k]);
            for (const d of depots) {
                d[k] = Math.min(left, d[k]);
                left -= d[k];
            }
        }
        const capacity = new Map(facilities.filter(f => f.type === 'shelter' && f.capacityUnit === 'people' && Number.isFinite(f.capacity)).map(f => [f.id, amount(f.capacity)]));
        const order = [...affected].sort((a, b) => id === 'HIGHEST_RISK_FIRST' ? (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0) || (b.populationAtRisk ?? 0) - (a.populationAtRisk ?? 0) : (b.populationAtRisk ?? 0) - (a.populationAtRisk ?? 0));
        for (const c of order) {
            const need = c.populationAtRisk, p = priority(c), access = c.accessNodeIds;
            let remaining = need;
            // Each vehicle makes at most one trip, including depot-to-community travel.
            const options = [];
            for (const f of facilities.filter(f => capacity.has(f.id)))
                for (const d of depots) {
                    const out = route([d.nodeId], access);
                    if (!out)
                        continue;
                    const onward = route([out.end], f.accessNodeIds);
                    if (!onward)
                        continue;
                    const time = out.minutes + onward.minutes + amount(s.loadingTimeMinutes) + amount(s.unloadingTimeMinutes);
                    if (time <= amount(s.evacuationTimeMinutes))
                        options.push({ f, d, onward, time });
                }
            options.sort((a, b) => a.time - b.time);
            for (const { f, d, onward, time } of options) {
                if (!(remaining !== null && remaining > 0) || !(s.capacityPerVehicle !== null && s.capacityPerVehicle >= 1))
                    break;
                const people = Math.min(remaining, capacity.get(f.id)!, Math.floor(d.evacuationVehicles) * Math.floor(s.capacityPerVehicle));
                if (!(people > 0))
                    continue;
                const vehicles = Math.ceil(people / Math.floor(s.capacityPerVehicle));
                d.evacuationVehicles -= vehicles;
                capacity.set(f.id, capacity.get(f.id)! - people);
                remaining -= people;
                evacuation.push({ id: `evac:${c.id}:${f.id}:${d.id}`, communityId: c.id, destinationId: f.id, ...routeFields(onward), peopleRequiringEvacuation: need, peopleToEvacuate: people, peopleRemaining: remaining, vehiclesAllocated: vehicles, estimatedTimeMinutes: time, priority: p, status: remaining ? 'PARTIAL' : 'CONDITIONAL', reason: 'One trip per vehicle; facility operation and route safety require verification' });
            }
            if (!evacuation.some(a => a.communityId === c.id))
                evacuation.push({ id: `evac:${c.id}`, communityId: c.id, destinationId: null, ...routeFields(null), peopleRequiringEvacuation: need, peopleToEvacuate: 0, peopleRemaining: remaining, vehiclesAllocated: 0, estimatedTimeMinutes: null, priority: p, status: need === null ? 'UNKNOWN' : need === 0 ? 'NOT_REQUIRED' : 'INFEASIBLE', reason: 'No mapped feasible vehicle, shelter and route combination' });
            const reachable = depots.map(d => ({ d, r: route([d.nodeId], access) })).filter(x => x.r && x.r.minutes <= amount(s.responseDurationHours) * 60).sort((a, b) => a.r.minutes - b.r.minutes);
            const rr = reachable.find(x => x.d.rescueTeams >= 1);
            const isolated = !reachable.length;
            let teams = 0;
            if (remaining !== null && remaining > 0 && rr) {
                rr.d.rescueTeams--;
                teams = 1;
            }
            rescue.push({ id: `rescue:${c.id}`, communityId: c.id, deploymentLocationId: teams ? rr!.d.id : null, targetGeometry: c.geometry, ...routeFields(teams ? rr!.r : null), peopleAtRisk: remaining, rescueTeamsAllocated: teams, requiredCapability: isolated ? 'Specialist water/air access assessment' : 'Ground rescue assessment', priority: p, status: remaining === null ? 'UNKNOWN' : remaining === 0 ? 'NOT_REQUIRED' : teams ? 'CONDITIONAL' : 'INFEASIBLE', reason: isolated ? 'No reachable ground deployment; specialist capability not confirmed' : 'Rescue throughput unknown; team assignment is not a rescue count' });
            let med: any = null;
            for (const x of reachable) {
                if (x.d.medicalTeams < 1 && x.d.ambulances < 1)
                    continue;
                for (const h of facilities.filter(f => ['hospital', 'clinic'].includes(f.type))) {
                    const r = route([x.r.end], h.accessNodeIds);
                    if (r && x.r.minutes + r.minutes <= amount(s.responseDurationHours) * 60 && (!med || x.r.minutes + r.minutes < med.time))
                        med = { ...x, h, route: r, time: x.r.minutes + r.minutes };
                }
            }
            const mt = need !== null && need > 0 && med && med.d.medicalTeams >= 1 ? 1 : 0, amb = need !== null && need > 0 && med && med.d.ambulances >= 1 ? 1 : 0;
            if (mt)
                med.d.medicalTeams--;
            if (amb)
                med.d.ambulances--;
            medical.push({ id: `medical:${c.id}`, communityId: c.id, hospitalId: med?.h.id ?? null, ...routeFields(med?.route), medicalTeamsAllocated: mt, ambulancesAllocated: amb, priority: p, status: need === null ? 'UNKNOWN' : need === 0 ? 'NOT_REQUIRED' : mt || amb ? 'CONDITIONAL' : 'INFEASIBLE', reason: 'Potential medical support only; injury counts and hospital acceptance unverified' });
            const days = amount(s.responseDurationHours) / 24;
            const food = need === null || !Number.isFinite(s.mealsPerPersonPerDay) ? null : Math.ceil(need * days * amount(s.mealsPerPersonPerDay));
            const water = need === null || !Number.isFinite(s.waterPerPersonPerDayLitres) ? null : need * days * amount(s.waterPerPersonPerDayLitres);
            // Supplies are for remaining residents; evacuated residents need shelter support separately.
            const rf = need === null || food === null ? null : Math.ceil((remaining ?? 0) * days * amount(s.mealsPerPersonPerDay));
            const rw = need === null || water === null ? null : (remaining ?? 0) * days * amount(s.waterPerPersonPerDayLitres);
            const depot = reachable.find(x => x.d.foodSupplies > 0 || x.d.waterLitres > 0);
            const fa = depot && rf !== null ? Math.min(rf, depot.d.foodSupplies) : 0, wa = depot && rw !== null ? Math.min(rw, depot.d.waterLitres) : 0;
            if (depot) {
                depot.d.foodSupplies -= fa;
                depot.d.waterLitres -= wa;
            }
            supplies.push({ id: `supplies:${c.id}`, communityId: c.id, distributionFacilityId: facilities.find(f => f.type === 'food_distribution' && f.accessNodeIds.includes(depot?.d.nodeId))?.id ?? null, deploymentLocationId: depot?.d.id ?? null, ...routeFields(depot?.r), foodRequiredMeals: rf, foodAllocatedMeals: fa, waterRequiredLitres: rw, waterAllocatedLitres: wa, unmetFoodMeals: rf === null ? null : rf - fa, unmetWaterLitres: rw === null ? null : rw - wa, priority: p, status: rf === null || rw === null ? 'UNKNOWN' : rf === 0 && rw === 0 ? 'NOT_REQUIRED' : fa === rf && wa === rw ? 'CONDITIONAL' : fa || wa ? 'PARTIAL' : 'INFEASIBLE', reason: 'Stock reservation only; delivery transport and shelter supplies not verified' });
        }
        const resourceUtilization = Object.fromEntries(keys.map(k => { const available = Number.isFinite(s[k]) ? s[k] : null; const mapped = (s.resourceLocations ?? []).reduce((a, d) => a + amount(d[k]), 0); const allocated = Math.min(amount(s[k]), mapped) - depots.reduce((a, d) => a + d[k], 0); return [k, { available, allocated, remaining: available === null ? null : available - allocated }]; }));
        const sum = (arr: any[], k: string) => arr.some(a => a[k] === null) ? null : arr.reduce((a, b) => a + b[k], 0);
        const evacuated = sum(evacuation, 'peopleToEvacuate');
        const unmetNeeds = { peopleRemaining: sum(rescue, 'peopleAtRisk'), foodMeals: sum(supplies, 'unmetFoodMeals'), waterLitres: sum(supplies, 'unmetWaterLitres') };
        return { id, name: id === 'MAXIMUM_COVERAGE' ? 'Coverage-first heuristic' : 'Highest risk first', evacuation, rescue, medical, supplies, resourceUtilization, unmetNeeds, summary: { peopleEvacuated: evacuated, ...unmetNeeds } };
    }
    const alternatives = ['MAXIMUM_COVERAGE', 'HIGHEST_RISK_FIRST'].map(strategy);
    return { ...alternatives[1], alternatives };
}
