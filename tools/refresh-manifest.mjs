/** Refresh checksums deliberately after preparing a new handoff release. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ignoredDirs=new Set(['node_modules','.git','__pycache__']);
const files=[];
async function walk(dir){
  const entries=await readdir(dir,{withFileTypes:true});
  for(const entry of entries){
    if(entry.isSymbolicLink())throw new Error('Symlinks are not supported in handoff packages');
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()){if(!ignoredDirs.has(entry.name))await walk(full);continue;}
    const rel=path.relative(root,full).split(path.sep).join('/');
    if(rel==='MANIFEST.json'||entry.name==='.DS_Store')continue;
    const bytes=await readFile(full);
    files.push({path:rel,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
}
await walk(root);files.sort((a,b)=>a.path.localeCompare(b.path,'en'));
const manifest={formatVersion:4,project:'Living Planet',gameBaselineVersion:'0.5.0',handoffEdition:5,preparedDate:'2026-12-15',hashAlgorithm:'sha256',scope:'All listed package files; MANIFEST.json excludes itself. Installed dependencies, Git metadata and temporary QA artifacts are excluded.',files};
await writeFile(path.join(root,'MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({files:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0),manifest:'MANIFEST.json'},null,2));
