import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root,'MANIFEST.json'),'utf8'));
const failures=[];
for(const entry of manifest.files){
  const resolved=path.resolve(root,entry.path);
  if(!resolved.startsWith(root+path.sep)){failures.push(`${entry.path}: unsafe path`);continue;}
  try{
    const bytes=await readFile(resolved), info=await stat(resolved);
    if(info.size!==entry.bytes) failures.push(`${entry.path}: size differs`);
    if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)failures.push(`${entry.path}: checksum differs`);
  }catch(e){failures.push(`${entry.path}: ${e.code??e.message}`);}
}
console.log(JSON.stringify({status:failures.length?'failed':'passed', checkedFiles:manifest.files.length,manifestEdition:manifest.handoffEdition,failures,scope:'Verifies listed baseline files. Runtime installs and new development files are not treated as failures.'},null,2));
if(failures.length)process.exitCode=1;
