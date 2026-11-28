import type { AssessmentInput } from '../../types/assessment';
import type { AssessmentSession } from './session';
import type { RegionSelection } from '../../types/geography';
import { readWorkerOutput } from './worker-output';

/** Real engine test output supplied by the teammate, with artificial input geography. */
export async function openEngineExample(): Promise<AssessmentSession> {
    const [inputFile, outputFile] = await Promise.all([
        import('../../tests/fixtures/feasibleInput.json'),
        import('../../tests/fixtures/feasibleOutput.json'),
    ]);
    const input = structuredClone(inputFile.default) as unknown as AssessmentInput;
    for (const feature of input.infrastructure.features) {
        feature.properties.id = feature.id;
        feature.properties.isBuilding = ['Polygon', 'MultiPolygon'].includes(feature.geometry.type);
        feature.properties.candidateShelter = feature.properties.type === 'shelter';
        feature.properties.candidateSupplyFacility = feature.properties.type === 'food_distribution';
    }
    const output = readWorkerOutput(outputFile.default, input);
    const b = input.region.selectedBounds;
    const selection: RegionSelection = {
        mode: 'custom', selectedBounds: b,
        geometry: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[b.west,b.south],[b.east,b.south],[b.east,b.north],[b.west,b.north],[b.west,b.south]]] } }] },
    };
    return { selection, input, output, mode: 'preview', dataKind: 'engine-fixture', dataWarnings: [{ code: 'ENGINE_TEST_FIXTURE', severity: 'warning', module: 'data', featureIds: [], message: 'Partner-provided engine test results on synthetic geography; not a live assessment or the current selection.' }] };
}
