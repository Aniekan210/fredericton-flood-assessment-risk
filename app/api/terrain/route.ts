import { NextResponse } from 'next/server';
import { bbox } from '@turf/turf';
import type { RegionSelection } from '../../../types/geography';
import { getTerrainData, TerrainLimitError } from '../../../lib/geodata/elevation';
export const maxDuration=60;

export async function POST(req:Request) {
  let selection:RegionSelection, cellSize:number, bufferMetres:number;
  try {
    const data=await req.json();
    selection=data.selection; cellSize=data.cellSize??20; bufferMetres=data.bufferMetres??1000;
    if(!['city','custom'].includes(selection?.mode)||selection?.geometry?.type!=='FeatureCollection'||!selection.geometry.features.length||selection.geometry.features.some(f=>!['Polygon','MultiPolygon'].includes(f.geometry?.type))) throw new Error('Invalid polygon selection.');
    const [west,south,east,north]=bbox(selection.geometry,{recompute:true});
    if(![west,south,east,north].every(Number.isFinite)||west>=east||south>=north||west< -67.5||east> -65.8||south<45.4||north>46.5) throw new Error('Selection must be within the Fredericton region.');
    if(![10,20,30].includes(cellSize)||!Number.isInteger(bufferMetres)||bufferMetres<0||bufferMetres>2000) throw new Error('Invalid grid resolution or buffer.');
    selection={...selection,selectedBounds:{west,south,east,north}};
  } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:'Invalid input.'},{status:400}); }
  try {
    return NextResponse.json(await getTerrainData(selection,cellSize,bufferMetres),{headers:{'Cache-Control':'no-store'}});
  } catch(error) {
    const message=error instanceof Error?error.message:'Terrain retrieval failed.';
    console.error('Terrain:',error);
    return NextResponse.json({error:message},{status:error instanceof TerrainLimitError?422:502});
  }
}
