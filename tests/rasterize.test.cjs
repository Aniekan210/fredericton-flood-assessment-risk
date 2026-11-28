const {test}=require('node:test');const assert=require('node:assert/strict');
const {rasterizeProjectedPolygons}=require('../lib/geodata/rasterize.ts');
const grid={origin:{x:0,y:80},cellSize:20,rows:4,columns:4};
const square=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2],[x1,y1]];
test('mask follows north-to-south row order and cell centres',()=>{
  assert.deepEqual(rasterizeProjectedPolygons([[square(20,40,60,80)]],grid),[[false,true,true,false],[false,true,true,false],[false,false,false,false],[false,false,false,false]]);
});
test('polygon hole is excluded and separate polygons are unioned',()=>{
  const p=[square(0,0,80,80),square(20,20,60,60)];
  const mask=rasterizeProjectedPolygons([p,[square(20,40,40,60)]],grid);
  assert.deepEqual(mask,[[true,true,true,true],[true,true,false,true],[true,false,false,true],[true,true,true,true]]);
});
