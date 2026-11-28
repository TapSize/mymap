import JSZip from 'jszip';
import {validateManifest,safePath} from './project-database.js';
export async function readLibraryZIP(file){
 const zip=await JSZip.loadAsync(file);let total=0;
 const read=async path=>{const entry=zip.file(safePath(path));if(!entry)throw Error('Missing database file: '+path);if(entry._data?.uncompressedSize>800*1024*1024)throw Error('File exceeds 800 MB');const blob=await entry.async('blob');total+=blob.size;if(total>1500*1024*1024)throw Error('Library exceeds browser memory limit');return new File([blob],path.split('/').at(-1));};
 const meta=zip.file('project.json');if(!meta||meta._data?.uncompressedSize>8*1024*1024)throw Error('Invalid library manifest');
 const manifest=validateManifest(JSON.parse(await meta.async('string'))),entries=new Map();
 for(const item of [...manifest.files,...manifest.icons]){entries.set(item.path,await read(item.path));if(item.restorePath)entries.set(item.restorePath,await read(item.restorePath));}
 return {manifest,entries};
}

