// Run after build:main. Each case has a fresh process so the OS peak belongs to one workload.
// The latency here covers drawing, compositing damage and producing preview pixels, excluding DOM display.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDocument, documentBytes, initialLayer, paintLayer } from '../dist/shared/pixelImage/model.js';
import { plane, readPixel, storageBytes, withAlpha } from '../dist/shared/pixelImage/surface.js';
import { compose, flatten, previewPixels } from '../dist/shared/pixelImage/compose.js';
import { Stroke, defaultPaint } from '../dist/shared/pixelImage/paint.js';
import { decodeDocument, encodeDocument } from '../dist/main/services/pixelImage/document.js';

const round = value => Number(value.toFixed(3));
const mib = bytes => round(bytes / (1024 * 1024));
const timed = fn => {
  const before = performance.now();
  const result = fn();
  return [result,round(performance.now() - before)];
};
function exercise(width,height,count,mode,limit,filename) {
  const free = mode === 'rgba';
  const base = createDocument({ width, height, mode, outputProfile:free ? 'direct' : 'indexed16' }, 'Ink');
  const color = i => free ? withAlpha(base.palette[i]) : i;
  const brushes = Array.from({length:count},(_,i) => ({
    ...paintLayer('Ink ' + i, plane(width,height,free ? 4 : 1,color(i + 1)),free ? plane(width,height,1,i + 1) : undefined),
    mask:plane(width,height,1,i%2 === 0 ? 255 : 168),
  }));
  const group = { ...initialLayer('Group'), kind:'group', children:brushes, mask:plane(width,height,1,255) };
  const layers = [group];
  // Decode the actual file so even a uniform plane occupies its real block storage.
  fs.writeFileSync(filename,encodeDocument({ ...base, layers }));
  const [doc,openMs] = timed(() => decodeDocument(fs.readFileSync(filename),base.assetId));
  const target = {id:brushes.at(-1).id};
  const paint = { ...defaultPaint, primary:color(14), primaryBinding:free ? 14 : undefined };
  const top = document => document.layers[0].children.at(-1).pixels;
  const samples = [];
  const gesture = new Stroke(doc,target,paint);
  for (let x=0; x<width; x++) {
    const start = performance.now();
    gesture.add({x,y:1});
    const current = gesture.preview();
    for (const rect of gesture.takeRegions()) {
      const part = compose(current,rect);
      const flattened = previewPixels(flatten(current,{},part),false);
      assert.equal(flattened.length,4);
    }
    samples.push(performance.now() - start);
  }
  const drawn = gesture.finish();
  for (let x=0; x<width; x++) assert.equal(readPixel(top(drawn),x,1),paint.primary,'Gap in the stroke');
  samples.sort((a,b)=>a-b);
  const p95 = round(samples[Math.ceil(.95*samples.length)-1]);
  if (width===240 && count===8) assert.ok(p95<=16.7,'1 px pencil update took ' + p95 + ' ms at p95');
  let current = drawn;
  const history = [];
  let maxHeap = 0, maxArrays = 0;
  const measure = () => {
    const memory = process.memoryUsage();
    maxHeap = Math.max(maxHeap,memory.heapUsed);
    maxArrays = Math.max(maxArrays,memory.arrayBuffers);
  };
  measure();
  const [,historyMs] = timed(() => {
    for (let i=0;i<500;i++) {
      const stroke = new Stroke(current,target,paint);
      const point = {x:i%width,y:2+Math.floor(i/width)};
      stroke.add(point);
      if (history.length===limit) history.shift();
      history.push(current);
      const next = stroke.finish();
      assert.notEqual(top(next),top(current));
      assert.equal(top(next).blocks.at(-1),top(current).blocks.at(-1));
      current = next;
      if (i%25===0) measure();
    }
  });
  assert.equal(history.length,limit);
  measure();
  const [,saveMs] = timed(() => fs.writeFileSync(filename,encodeDocument(current)));
  measure();
  const [frame,composeMs] = timed(() => compose(current));
  assert.equal(frame.rgba.length,4*width*height);
  measure();
  const [filled,fillMs] = timed(() => {
    const fill = new Stroke(doc,target,paint);
    fill.fill({x:0,y:0});
    return fill.finish();
  });
  assert.equal(readPixel(top(filled),width-1,height-1),paint.primary);
  measure();
  assert.equal(history.length,limit);
  const size = storageBytes(width,height,1);
  return { size:width+'x'+height, layers:count, mode, limit, p95, openMs, saveMs, fillMs, composeMs, historyMs,
    documentMiB:mib(documentBytes(layers)), maskMiB:mib(size*(count+1)), bindingMiB:mib(free?size*count:0),
    compositeMiB:mib(frame.rgba.length+frame.indices.length), heapMiB:mib(maxHeap), buffersMiB:maxArrays ? mib(maxArrays) : null,
    peakMiB:mib(process.resourceUsage().maxRSS*1024) };
}

if (process.argv[2]==='--case') {
  const [, , , width,height,count,mode,limit] = process.argv;
  const work = fs.mkdtempSync(path.join(os.tmpdir(),'gba-image-perf-'));
  try {
    console.log(JSON.stringify(exercise(+width,+height,+count,mode,+limit,path.join(work,'test.gbaimage'))));
  } finally { fs.rmSync(work,{recursive:true,force:true}); }
} else {
  const report = { platform:process.platform, arch:process.arch, node:process.versions.node,
    electron:process.versions.electron, cpu:os.cpus()[0].model.trim(), ramMiB:mib(os.totalmem()), results:[] };
  const quick = process.argv.includes('--quick');
  const output = process.argv.find(arg => arg.startsWith('--report='))?.slice(9);
  console.log(JSON.stringify({...report,results:undefined}));
  for (const [w,h] of quick ? [[240,160]] : [[240,160],[512,512],[2048,2048]]) {
    for (const count of [1,8]) for (const mode of ['indexed16','rgba']) for (const limit of [1,50,500]) {
      const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--case',w,h,count,mode,limit].map(String),
        {windowsHide:true,encoding:'utf8'});
      assert.equal(result.status,0,result.stderr || String(result.error));
      const row=JSON.parse(result.stdout);
      report.results.push(row);
      if (output) fs.writeFileSync(output, JSON.stringify(report,null,2));
      console.log(JSON.stringify(row));
    }
  }
  console.log('Drawing performance passed in ' + report.results.length + ' isolated cases on ' + report.platform + ' ' + report.arch);
}
