const {test}=require('node:test');
const assert=require('node:assert/strict');
const {QueryCache,CACHE_TTL_MS}=require('../lib/geodata/cache.ts');
test('eight-hour TTL and reuse; expiration refreshes data', async()=>{
  let now=0,calls=0; const c=new QueryCache(8,100,CACHE_TTL_MS,()=>now);
  const load=async()=>++calls;
  assert.equal(CACHE_TTL_MS,28800000);
  assert.equal((await c.get('a',load)).cache,'MISS');
  now=CACHE_TTL_MS-1;
  assert.equal((await c.get('a',load)).value,1);
  now++;
  assert.equal((await c.get('a',load)).value,2);
});
test('concurrent requests share work and failed loads are not cached',async()=>{
  const c=new QueryCache(); let calls=0;
  const load=async()=>{calls++;return 42;};
  const [a,b]=await Promise.all([c.get('a',load),c.get('a',load)]);
  assert.equal(calls,1);assert.equal(a.cache,'MISS');assert.equal(b.cache,'SHARED');
  await assert.rejects(c.get('b',async()=>{throw Error('failed')}));
  assert.equal((await c.get('b',load)).cache,'MISS');
});
test('bounded cache evicts least recently used query',async()=>{
  const c=new QueryCache(2,10); const load=async()=>1;
  await c.get('a',load);await c.get('b',load);await c.get('a',load);await c.get('c',load);
  assert.equal((await c.get('a',load)).cache,'HIT');assert.equal((await c.get('b',load)).cache,'MISS');
});
