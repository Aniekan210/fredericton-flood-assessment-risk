import { pointOnFeature } from '@turf/turf';
import type { Feature, Point, Polygon } from 'geojson';
import type { AssessmentInput, GeographicalData, InfrastructureProperties, ScenarioParameters } from '../../types/assessment';
import type { RegionSelection } from '../../types/geography';
import type { TerrainGrid, GridCell } from '../../types/terrain';
import { geographicBounds, project, unproject } from '../geodata/coordinates';
import { rasterizeSelectedRegion } from '../geodata/grid';
import { buildAssessmentInput } from '../geodata/assessment-input';
import { geography } from '../../config/geography';
import { createPreviewOutput } from './preview';
import type { AssessmentSession } from './session';

// A small artificial grid for UI testing when a provider is unavailable. Never submitted to the worker.
export function syntheticPreview(selection: RegionSelection, scenario: ScenarioParameters, cellSize: number): AssessmentSession {
  const [lon,lat] = pointOnFeature(selection.geometry).geometry.coordinates;
  const [x,y] = project(lon,lat);
  const size = 11;
  const terrain: TerrainGrid = { rows:size, columns:size, cellSize, origin:{x:x-5.5*cellSize,y:y+5.5*cellSize}, crs:geography.terrain.crs, verticalDatum:geography.terrain.verticalDatum, noDataValue:null, elevations:Array.from({length:size},(_,r)=>Array.from({length:size},(_,c)=>4+Math.abs(r-5)*0.7+c*0.1)) };
  const allCells: GridCell[] = terrain.elevations.flatMap((row,r)=>row.map((_,c)=>({row:r,col:c})));
  const mask = rasterizeSelectedRegion(selection.geometry,terrain);
  const selectedCells = allCells.filter(c=>mask[c.row][c.col]);
  const centerCell = selectedCells.find(c=>c.row===5&&c.col===5) ?? selectedCells[0] ?? {row:5,col:5};
  if (!selectedCells.length) mask[centerCell.row][centerCell.col]=true;
  const xy = (col:number,row:number) => unproject(terrain.origin.x+col*cellSize,terrain.origin.y-row*cellSize);
  const cellPoint = (c:GridCell) => xy(c.col+0.5,c.row+0.5);
  const polygon: Polygon = {type:'Polygon',coordinates:[[xy(0,0),xy(0,size),xy(size,size),xy(size,0),xy(0,0)]]};
  const a = {row:0,col:1}, b = {row:0,col:9};
  const nodes = [a,b].map((c,i)=>{const [longitude,latitude]=cellPoint(c);return {id:`synthetic:node:${i}`,longitude,latitude};});
  const asset = (id:string,type:InfrastructureProperties['type'],c:GridCell,name:string,capacity:number|null): (Feature<Point,InfrastructureProperties> & { id: string }) => ({type:'Feature',id,geometry:{type:'Point',coordinates:cellPoint(c)},properties:{id,name,type,material:null,capacity,capacityUnit:capacity==null?null:'people',serviceArea:null,operationalStatus:null,gridCells:[c],accessNodeIds:[nodes[0].id],isBuilding:true,candidateShelter:type==='shelter',candidateSupplyFacility:type==='food_distribution'}});
  const riverCells = allCells.filter(c=>c.row===centerCell.row);
  const bounds=geographicBounds({minX:terrain.origin.x,minY:terrain.origin.y-size*cellSize,maxX:terrain.origin.x+size*cellSize,maxY:terrain.origin.y});
  const data:GeographicalData = {
    terrain,region:{selectedBounds:bounds,processingBounds:bounds,bufferMetres:0,selectedCellMask:mask},
    rivers:{geometry:{type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:[xy(0,centerCell.row+0.5),xy(size,centerCell.row+0.5)]},properties:{id:'synthetic:river'}}]},cells:riverCells},
    roads:{nodes,segments:[{id:'synthetic:road',osmWayId:'synthetic',startNodeId:nodes[0].id,endNodeId:nodes[1].id,geometry:{type:'LineString',coordinates:[cellPoint(a),cellPoint(b)]},lengthMetres:8*cellSize,speedLimitKmh:30,roadType:'residential',oneWay:false,isBridge:false,isTunnel:false,deckElevationMetres:null,gridCells:allCells.filter(c=>c.row===0&&c.col>=1&&c.col<=9)}]},
    communities:[{id:'synthetic:community',name:'Sample community',population:240,boundary:polygon,populationReferenceYear:2021,totalAreaSqMetres:size*size*cellSize*cellSize,vulnerability:{elderlyPopulation:null,childPopulation:null,limitedMobilityPopulation:null},gridCells:allCells.map(c=>({...c,coverageFraction:1})),accessNodeIds:[nodes[0].id]}],
    infrastructure:{type:'FeatureCollection',features:[asset('synthetic:shelter','shelter',a,'Sample shelter',100),asset('synthetic:hospital','hospital',b,'Sample hospital',null),asset('synthetic:food','food_distribution',{row:9,col:1},'Sample supply site',null),asset('synthetic:building','residential',centerCell,'Sample building',null)]},
    metadata:{schemaVersion:'1.0',sources:[]},
  };
  const input:AssessmentInput=buildAssessmentInput(data,{...scenario,resourceLocations:[]});
  return {selection,input,output:createPreviewOutput(input,unproject),mode:'preview',dataKind:'synthetic',dataWarnings:[{code:'SYNTHETIC_FIXTURE',severity:'warning',module:'data',featureIds:[],message:'This 11 × 11 synthetic sample does not cover the entire selected area. No live infrastructure, population or elevation data was used.'}]};
}
