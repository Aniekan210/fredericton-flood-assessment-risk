const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildAssessmentInput}=require('../lib/geodata/assessment-input.ts');
const {initialScenario}=require('../config/scenario.ts');
const data={terrain:{verticalDatum:'CGVD2013'},rivers:{cells:[{row:0,col:0}]},infrastructure:{type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[-66,46]},properties:{id:'school-1',type:'school',candidateShelter:true,capacity:null}},{type:'Feature',geometry:{type:'Point',coordinates:[-66,46]},properties:{id:'store-1',type:'commercial',candidateSupplyFacility:true}}]}};
const scenario={...initialScenario,waterSurfaceElevationMetres:7};
test('scenario designation does not mutate cached geographical data',()=>{
  const input=buildAssessmentInput(data,scenario,{'school-1':100},['store-1']);
  assert.equal(input.infrastructure.features[0].properties.type,'shelter');
  assert.equal(input.infrastructure.features[0].properties.capacity,100);
  assert.equal(input.infrastructure.features[1].properties.type,'food_distribution');
  assert.equal(data.infrastructure.features[0].properties.type,'school');
  assert.equal(data.infrastructure.features[0].properties.capacity,null);
});
test('reject invalid water datum, invalid resources and empty river seeds',()=>{
  assert.throws(()=>buildAssessmentInput(data,{...scenario,waterSurfaceVerticalDatum:'other'}),/datums/);
  assert.throws(()=>buildAssessmentInput(data,{...scenario,evacuationVehicles:1,capacityPerVehicle:0}),/capacity/);
  assert.throws(()=>buildAssessmentInput(data,{...scenario,rescueTeams:-1}),/Invalid/);
  assert.throws(()=>buildAssessmentInput({...data,rivers:{cells:[]}},scenario),/river/);
});
