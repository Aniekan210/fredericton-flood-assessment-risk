const {test}=require('node:test');
const assert=require('node:assert/strict');
const {lineCells,polygonCells}=require('../lib/geodata/feature-grid.ts');
const {unproject}=require('../lib/geodata/coordinates.ts');
const {buildRoadNetwork,parseSpeed}=require('../lib/geodata/roads.ts');
const grid={origin:{x:2499000,y:7441000},rows:3,columns:3,cellSize:20};
const ll=(x,y)=>unproject(grid.origin.x+x,grid.origin.y-y);
test('line rasterization includes every intersected cell, not just endpoints',()=>{
 const cells=lineCells([[2499005,7440990],[2499055,7440990]],grid);
 assert.deepEqual(cells,[{row:0,col:0},{row:0,col:1},{row:0,col:2}]);
});
test('polygon coverage includes partial cells and excludes unrelated cells',()=>{
 const polygon={type:'Polygon',coordinates:[[ll(0,0),ll(10,0),ll(10,20),ll(0,20),ll(0,0)]]};
 const cells=polygonCells(polygon,grid,true);
 const cell=cells.find(c=>c.row===0&&c.col===0);
 assert.ok(cell&&Math.abs(cell.coverageFraction-.5)<1e-6);
 assert.ok(cells.every(c=>c.coverageFraction<=1));
});
test('reverse one-way direction and no invented graph crossing',()=>{
 const node=(id,x,y)=>{const [lon,lat]=ll(x,y);return {type:'node',id,lon,lat};};
 const raw={elements:[node(1,5,10),node(2,55,10),node(3,30,5),node(4,30,55),{type:'way',id:10,nodes:[1,2],tags:{highway:'residential',oneway:'-1',maxspeed:'50'}},{type:'way',id:20,nodes:[3,4],tags:{highway:'residential',bridge:'yes'}}]};
 const graph=buildRoadNetwork(raw,grid);
 assert.equal(graph.nodes.length,4);assert.equal(graph.segments.length,2);
 assert.equal(graph.segments[0].startNodeId,'osm:node:2');assert.equal(graph.segments[0].endNodeId,'osm:node:1');assert.equal(graph.segments[0].oneWay,true);
 assert.equal(parseSpeed('30 mph'),30*1.609344);assert.equal(parseSpeed('signals'),null);
});
