// Deployment profile: change this file to target another supported jurisdiction.
// The DEM adapter expects an ArcGIS ImageServer with metre-based heights.
export const geography = {
    name: 'Fredericton',
    centre: [45.9636, -66.6431] as [
        number,
        number
    ],
    zoom: 12,
    bounds: { west: -67.5, south: 45.4, east: -65.8, north: 46.5 },
    boundary: {
        endpoint: 'https://services2.arcgis.com/iLWAxhpxafhOza2U/ArcGIS/rest/services/Municipal_Boundary/FeatureServer/0/query',
        where: '1=1',
    },
    terrain: {
        endpoint: 'https://geonb.snb.ca/image/rest/services/Elevation/DEM_Raw_MNE_Brut/ImageServer',
        provider: 'Service New Brunswick (GeoNB)',
        crs: 'EPSG:2953',
        wkid: 2953,
        acceptedWkids: [2953, 2036],
        projection: '+proj=sterea +lat_0=46.5 +lon_0=-66.5 +k=0.999912 +x_0=2500000 +y_0=7500000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
        verticalDatum: 'CGVD2013',
        resolutions: [10, 20, 30],
        defaultResolution: 20,
        maxCells: 1500000,
        maxRows: 4100,
        maxColumns: 15000,
    },
    overpass: {
        endpoints: [
            'https://overpass.private.coffee/api/interpreter',
            'https://ovp.dresel.systems/api-na/interpreter',
            'https://overpass-api.de/api/interpreter',
        ],
        userAgent: 'FrederictonFloodAssessment/1.0 (UNB student flood-risk prototype)',
        timeoutMs: 65000,
        cooldownMs: 30000,
    },
    population: {
        endpoint: 'https://services.arcgis.com/wjcPoefzjpzCgffS/arcgis/rest/services/Canadian_Population_and_Dwelling_Counts_2021/FeatureServer/3/query',
        provider: 'Statistics Canada 2021 Census via Esri-hosted layer',
        idField: 'DAUID', populationField: 'Population2021', objectIdField: 'OBJECTID', referenceYear: 2021,
        where: '1=1', pageSize: 1000, maxPages: 20,
    },
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    cacheHours: 8,
    defaultBufferMetres: 1000,
    maxBufferMetres: 2000,
    maxAccessDistanceMetres: 250,
};
