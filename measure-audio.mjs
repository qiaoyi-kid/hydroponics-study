import {readFileSync,writeFileSync} from 'node:fs';
import {conditions} from './src/statistics.mjs';
const durations={};
for(const condition of conditions) {
  const b=readFileSync(new URL('./public/audio/'+condition+'.m4a',import.meta.url));
  const at=b.indexOf(Buffer.from('mvhd'));
  if(at<0) throw new Error('No duration');
  durations[condition]=b.readUInt32BE(at+20)/b.readUInt32BE(at+16);
}
writeFileSync(new URL('./durations.json',import.meta.url),JSON.stringify(durations,null,2));
console.log(durations);
