import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { validateWorld, compileWorld, field, unit, treeAt } from '../project/src/world.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = (await readdir(path.join(root, 'examples'))).filter(n => n.endsWith('.planet.json')).sort();
assert.equal(names.length, 3, 'Expected the three documented example worlds');
const results = [];
for (const name of names) {
  const bytes = await readFile(path.join(root, 'examples', name));
  assert.ok(bytes.length <= 1500000, 'Example exceeds the UI import limit');
  const parsed = JSON.parse(bytes.toString('utf8'));
  const validated = validateWorld(parsed);
  assert.deepEqual(validated, validateWorld(JSON.parse(JSON.stringify(validated))));
  const a = compileWorld(validated), b = compileWorld(validateWorld(JSON.parse(JSON.stringify(validated))));
  for (const d of [[0,0,1], [1,0,0], [0,1,0], unit(.45,.25,.83)]) assert.deepEqual(field(a,d), field(b,d));
  for (let x=8190;x<8194;x++) for(let y=8190;y<8194;y++) assert.deepEqual(treeAt(a,4,x,y),treeAt(b,4,x,y));
  results.push({ file:name, bytes:bytes.length, seed:validated.seed, generated:validated.generated, dabs:validated.strokes.length, runtimeValidation:'passed', roundTrip:'passed' });
}
console.log(JSON.stringify({status:'passed', examples:results, scope:'Runtime validation and CPU determinism only; not a JSON Schema or browser test.'},null,2));
