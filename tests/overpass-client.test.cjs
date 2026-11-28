const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createOverpassClient } = require('../lib/geodata/overpass-client.ts');
const options = { endpoints: ['https://first.test', 'https://second.test', 'https://third.test'], userAgent: 'FloodAssessment/1.0', timeoutMs: 1000, cooldownMs: 30000 };
const success = () => Response.json({ elements: [{ type: 'node', id: 1, lat: 45, lon: -66 }] });

test('406 and 429 fall back to an independent provider with identified requests', async () => {
    const calls = [];
    const client = createOverpassClient(options, async (url, init) => {
        calls.push(url);
        assert.equal(init.headers['User-Agent'], options.userAgent);
        assert.equal(init.headers.Accept, 'application/json');
        assert.equal(init.body.get('data'), 'query');
        return calls.length === 1 ? new Response('', { status: 406 }) : calls.length === 2 ? new Response('', { status: 429 }) : success();
    });
    const result = await client.query('query');
    assert.deepEqual(calls, options.endpoints);
    assert.equal(result.endpoint, options.endpoints[2]);
    assert.equal(result.raw.elements.length, 1);
});

test('Retry-After cooldown is honored, then the provider becomes available again', async () => {
    let time = 0, firstCalls = 0;
    const client = createOverpassClient(options, async url => {
        if (url === options.endpoints[0] && ++firstCalls === 1) return new Response('', { status: 429, headers: { 'Retry-After': '60' } });
        return success();
    }, () => time);
    assert.equal((await client.query('a')).endpoint, options.endpoints[1]);
    time = 59000;
    assert.equal((await client.query('b')).endpoint, options.endpoints[1]);
    assert.equal(firstCalls, 1);
    time = 60000;
    assert.equal((await client.query('c')).endpoint, options.endpoints[0]);
});

test('partial JSON and network failures are rejected, never used as real data', async () => {
    const client = createOverpassClient(options, async url => {
        if (url === options.endpoints[0]) return Response.json({ elements: [], remark: 'runtime error: timeout' });
        if (url === options.endpoints[1]) throw new Error('network unavailable');
        return new Response('not json');
    });
    await assert.rejects(client.query('a'), /runtime error: timeout.*network unavailable/);
});

test('distinct requests are serialized even if initiated together', async () => {
    let active = 0, max = 0;
    const client = createOverpassClient(options, async () => {
        active++; max = Math.max(max, active);
        await new Promise(r => setTimeout(r, 5));
        active--; return success();
    });
    await Promise.all([client.query('a'), client.query('b'), client.query('c')]);
    assert.equal(max, 1);
});
