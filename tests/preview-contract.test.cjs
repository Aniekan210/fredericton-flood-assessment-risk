const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPreviewOutput } = require('../lib/assessment-ui/preview.ts');
const { presentResponse, impactIds } = require('../lib/assessment-ui/presentation.ts');
const { initialScenario } = require('../config/scenario.ts');
const transform = (x,y) => [x/100000, y/100000];
const polygon = {type:'Polygon',coordinates:[[[0,0],[0,0.001],[0.001,0.001],[0.001,0],[0,0]]]};
function fixture() {
  const rows = 5, columns = 5;
  const cells = Array.from({length:25},(_,i)=>({row:Math.floor(i/5),col:i%5}));
  return {
    terrain:{rows,columns,cellSize:20,origin:{x:0,y:100},crs:'EPSG:2953',verticalDatum:'CGVD2013',noDataValue:null,elevations:Array.from({length:rows},()=>Array(columns).fill(4))},
    region:{selectedCellMask:Array.from({length:rows},()=>Array(columns).fill(true))},
    rivers:{cells:[{row:2,col:2}]},
    roads:{segments:[{id:'road:1',geometry:{type:'LineString',coordinates:[[0,0],[0.001,0]]},gridCells:[{row:2,col:2}]}]},
    communities:[{id:'community:1',name:'Sample community',population:100,boundary:polygon,totalAreaSqMetres:10000,gridCells:cells.map(c=>({...c,coverageFraction:1}))}],
    infrastructure:{type:'FeatureCollection',features:[{type:'Feature',id:'building:1',geometry:{type:'Point',coordinates:[0,0]},properties:{id:'building:1',type:'residential',isBuilding:true,gridCells:[{row:1,col:1}]}}]},
    scenario:{...initialScenario,waterSurfaceElevationMetres:7},
  };
}
test('preview returns full agreed output contract without modifying input',()=>{
  const input=fixture(); const before=JSON.stringify(input);
  const out=createPreviewOutput(input,transform);
  assert.equal(JSON.stringify(input),before);
  assert.equal(out.status,'PREVIEW');
  assert.equal(out.metadata.schemaVersion,'1.0');
  assert.equal(out.floodAssessment.floodDepthGrid.length,input.terrain.rows);
  assert.ok(out.floodAssessment.floodDepthGrid.every(row=>row.length===input.terrain.columns));
  assert.equal(out.floodAssessment.floodDepthGrid[2][2],0,'existing river cell is not new flooded land');
  assert.equal(out.summary.affectedAreaSqMetres,24*400);
  assert.deepEqual(Object.keys(out.emergencyResponse).sort(),['evacuation','rescue','medical','supplies','alternatives','resourceUtilization','unmetNeeds'].sort());
  assert.equal(out.emergencyResponse.alternatives.length,2);
  assert.ok(out.warnings.some(w=>w.code==='PREVIEW_ONLY'));
  assert.equal(out.emergencyResponse.evacuation[0].status,'CONDITIONAL');
});
test('report references correspond exactly to map features',()=>{
  const input=fixture(); const output=createPreviewOutput(input,transform);
  const result=presentResponse(output.emergencyResponse,input);
  const byId=new Map(result.features.features.map(f=>[f.id,f]));
  for(const s of result.sections) for(const action of s.actions) for(const ref of action.references){
    assert.equal(byId.get(ref.id).properties.label,ref.label);
    assert.deepEqual(byId.get(ref.id).geometry,ref.geometry);
  }
  assert.equal(result.sections.length,4);
});
test('impact reference adapter recognizes original IDs',()=>{
  assert.deepEqual([...impactIds(['a',{featureId:'b'},{roadSegmentId:'c'},{properties:{id:'d'}}])],['a','b','c','d']);
});
test('unknown terrain and out-of-selection cells are not assigned preview depths',()=>{
  const input=fixture(); input.terrain.elevations[0][0]=null; input.region.selectedCellMask[0][1]=false;
  const out=createPreviewOutput(input,transform);
  assert.equal(out.floodAssessment.floodDepthGrid[0][0],null);
  assert.equal(out.floodAssessment.floodDepthGrid[0][1],0);
});
