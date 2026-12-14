import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = path => readFile(new URL(path,import.meta.url),'utf8');
const [shell,style,consoleCode,network,shared] = await Promise.all([
  './client/index.html','./client/style.css','./client/console.js','./client/network.js','./src/stations.js'
].map(read));
const script=consoleCode.replace('/* SHARED */',shared.replaceAll('export const ','const '))+'\n'+network;
const html=shell.replace('/* STYLES */',()=>style).replace('/* GAME */',()=>script);
await mkdir(new URL('./public/',import.meta.url),{recursive:true});
await writeFile(new URL('./public/index.html',import.meta.url),html);
