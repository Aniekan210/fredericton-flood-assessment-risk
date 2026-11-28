const {test}=require('node:test');
const assert=require('node:assert/strict');
const {responseOptions,defaultResponseSetup,buildResponseLocations}=require('../lib/assessment-ui/response-setup.ts');
const {buildAssessmentInput}=require('../lib/geodata/assessment-input.ts');
const {assessFlood}=require('../lib/assessment-engine/flood.ts');
const {assessInfrastructure}=require('../lib/assessment-engine/infrastructure.ts');
const {assessCommunities}=require('../lib/assessment-engine/communities.ts');
const {planResponse}=require('../lib/assessment-engine/strategies.ts');
const fixture=require('./fixtures/feasibleInput.json');
function data(){ const d=structuredClone(fixture); for(const f of d.infrastructure.features) Object.assign(f.properties,{id:f.id,candidateShelter:f.properties.type==='shelter',candidateSupplyFacility:f.properties.type==='food_distribution'});return d; }
const keys=['evacuationVehicles','rescueTeams','medicalTeams','ambulances','foodSupplies','waterLitres'];
test('default sites use real fixture nodes and separate stock from teams',()=>{
 const d=data(), s=defaultResponseSetup(d,d.scenario.waterSurfaceElevationMetres), x=buildResponseLocations(d,s,d.scenario);
 assert.equal(s.stagingId,'H1');assert.equal(s.supplyId,'F1');assert.equal(s.shelters.S1,100);
 assert.deepEqual(x.resourceLocations.map(r=>r.nodeId),['N6','N7']);
 assert.equal(x.resourceLocations[0].foodSupplies,0);assert.equal(x.resourceLocations[1].foodSupplies,100);
 for(const k of keys) assert.equal(x.resourceLocations.reduce((n,r)=>n+r[k],0),d.scenario[k]);
 const input=buildAssessmentInput(d,{...d.scenario,resourceLocations:x.resourceLocations},x.shelters,x.supplies);
 assert.equal(input.infrastructure.features.find(f=>f.id==='F1').properties.type,'food_distribution');
 const flood=assessFlood(input);const plan=planResponse(input,assessCommunities(input,flood),assessInfrastructure(input,flood));
 assert.ok(plan.evacuation.some(a=>a.destinationId==='S1' && a.peopleToEvacuate>0 && a.routeGeometry));
 assert.ok(plan.supplies.some(a=>a.distributionFacilityId==='F1' && a.foodAllocatedMeals>0));
});
test('zero disables mapped shelters; unselected school retains original type',()=>{
 const d=data();const school=structuredClone(d.infrastructure.features.find(f=>f.id==='S1'));school.id='school';Object.assign(school.properties,{id:'school',type:'school',candidateShelter:true});d.infrastructure.features.push(school);
 const setup=defaultResponseSetup(d,5);setup.shelters={S1:0,school:0};
 const x=buildResponseLocations(d,setup,d.scenario);const input=buildAssessmentInput(d,{...d.scenario,resourceLocations:x.resourceLocations},x.shelters,x.supplies);
 assert.equal(input.infrastructure.features.find(f=>f.id==='S1').properties.capacity,0);assert.equal(input.infrastructure.features.find(f=>f.id==='school').properties.type,'school');
 assert.deepEqual(input.scenario.shelterCapacityOverrides,[{facilityId:'S1',capacity:0}]);
});
test('without mapped facilities no fictitious shelter or supply site is created; staging stock counted once',()=>{
 const d=data();d.infrastructure.features=[];const setup=defaultResponseSetup(d,5);const x=buildResponseLocations(d,setup,d.scenario);
 assert.deepEqual(x.shelters,{});assert.deepEqual(x.supplies,[]);assert.equal(x.resourceLocations.length,1);assert.equal(x.resourceLocations[0].foodSupplies,d.scenario.foodSupplies);assert.ok(d.roads.nodes.some(n=>n.id===x.resourceLocations[0].nodeId));
 d.roads.nodes=[];d.roads.segments=[];assert.deepEqual(responseOptions(d),{staging:[],shelters:[],supplies:[]});assert.deepEqual(buildResponseLocations(d,defaultResponseSetup(d,5),d.scenario).resourceLocations,[]);
});
test('invalid capacity rejected, selections from another region are not used',()=>{
 const d=data();const setup=defaultResponseSetup(d,5);setup.shelters.S1=-1;assert.throws(()=>buildResponseLocations(d,setup,d.scenario),/capacities/);
 const x=buildResponseLocations(d,{shelters:{wrong:100},stagingId:'wrong',supplyId:'wrong'},d.scenario);assert.deepEqual(x.resourceLocations,[]);assert.equal(x.shelters.S1,0);
});
