/*
 * Darwin's Drones | local Node CLI feasibility check
 * Run outside the web root with Node 24, for example on o2switch via SSH or cron:
 * /opt/alt/alt-nodejs24/root/usr/bin/node drone-runner-check.cjs
 *
 * No dependencies, network, player data, filesystem writes, or official map.
 * This is a synthetic workload. It tests Wasm memory and dot products, plus
 * a JavaScript GRU driver, flat corridor sensors and simple flight integration.
 * It does not test PHP, native Rust execution, game accuracy or hosting policy.
 */
'use strict';

// Use the very same workload in Node and in a locally generated browser page.
function benchmark() {
  const start = performance.now();
  // WebAssembly f32 dot product of two vectors in one 16 MiB linear memory.
  // Three arguments are byte offsets A, B and positive element count.
  const body = [
    1,1,0x7d, // one local f32
    0x03,0x40, // loop
    0x20,3, 0x20,0,0x2a,2,0, 0x20,1,0x2a,2,0, 0x94,0x92,0x21,3,
    0x20,0,0x41,4,0x6a,0x21,0, 0x20,1,0x41,4,0x6a,0x21,1,
    0x20,2,0x41,1,0x6b,0x22,2,0x0d,0,0x0b,0x20,3,0x0b
  ];
  const wasm = Uint8Array.from([
    0,97,115,109,1,0,0,0,
    1,8,1,0x60,3,0x7f,0x7f,0x7f,1,0x7d,
    3,2,1,0, 5,4,1,0,0x80,2,
    7,13,2,3,100,111,116,0,0,3,109,101,109,2,0,
    10,body.length+2,1,body.length,...body
  ]);
  const {dot,mem} = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
  const m = new Float32Array(mem.buffer);
  m.set([1,2,3,4,5,6]);
  if (dot(0,12,3) !== 32) throw new Error('Wasm dot product failed');
  let seed=12345;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  // Offsets below 256 are scratch space. Network weights stay fixed across runs.
  let cursor=256;
  function layer(n,k) {
    const pos=cursor;
    for(let i=0;i<k*(n+1);i++) m[cursor++]=(random()-0.5)*0.4;
    return (input,j)=>{
      const row=pos+j*(n+1);
      return dot(input*4,row*4,n)+m[row+n];
    };
  }
  const dense=layer(32,24), gate=layer(40,32), candidate=layer(40,16);
  const hidden=layer(16,12), out=layer(12,2);
  const sigmoid=x=>1/(1+Math.exp(-x));
  function pilot(){
    for(let i=0;i<24;i++) m[32+i]=Math.tanh(dense(0,i));
    // The dense activations and previous 16 hidden units occupy slots 32..71.
    for(let i=0;i<32;i++) m[72+i]=sigmoid(gate(32,i));
    m.copyWithin(104,32,56);
    for(let i=0;i<16;i++) m[128+i]=m[72+i]*m[56+i];
    for(let i=0;i<16;i++){
      const z=m[88+i];
      m[56+i]=z*m[56+i]+(1-z)*Math.tanh(candidate(104,i));
    }
    for(let i=0;i<12;i++) m[144+i]=Math.tanh(hidden(56,i));
    m[29]=sigmoid(out(144,0));
    m[30]=sigmoid(out(144,1));
  }
  function trial(){
    m.fill(0,0,256);
    let x=0,y=3,vx=0,vy=0,theta=0,w=0,left=0,right=0,contacts=0;
    const dt=1/120;
    for(let tick=0;tick<14400;tick++){
      if(tick%4===0){
        for(let j=0;j<22;j++){
          const s=Math.sin(theta+(j<16?j*Math.PI/8:(j-18.5)*0.2));
          const distance=s===0?Infinity:(s>0?6-y:-y)/s;
          m[j]=Math.min(1,distance/(j<16?10:30));
        }
        m[22]=vx/10; m[23]=vy/10; m[24]=Math.sin(theta); m[25]=Math.cos(theta);
        m[26]=w/10; m[27]=Math.tanh((20-x)/20); m[28]=(3-y)/6; m[31]=1;
        pilot();
      }
      left+=(20*m[29]-left)*dt/0.08; right+=(20*m[30]-right)*dt/0.08;
      w+=((right-left)*3-0.8*w)*dt; theta+=w*dt;
      vx+=(-Math.sin(theta)*(left+right)/2-0.2*vx)*dt;
      vy+=(Math.cos(theta)*(left+right)/2-9.81-0.2*vy)*dt;
      x+=vx*dt; y+=vy*dt;
      // Keep the entire 120 s workload even after a collision.
      if(y<0||y>6){y=Math.max(0,Math.min(6,y));vy*=-0.2;contacts++;}
    }
    if (!Number.isFinite(x+y+w+theta)) throw new Error('Non-finite state');
    return [x,y,vx,vy,theta,w,contacts];
  }
  const runs=[];
  let reference;
  for(let i=0;i<6;i++){
    const t=performance.now(), result=trial();
    runs.push(+(performance.now()-t).toFixed(2));
    if(i===0) reference=result;
    else if (!result.every((value, j) => Object.is(value, reference[j]))) {
      throw new Error('Different final states across repeated runs');
    }
  }
  const warm=runs.slice(1).sort((a,b)=>a-b);
  return {
    status: 'PASS',
    workload: 'synthetic-v1',
    wasmMemoryMiB: mem.buffer.byteLength / 1048576,
    simulatedSecondsPerRun: 120,
    physicsStepsPerRun: 14400,
    decisionsPerRun: 3600,
    sensorRaysPerRun: 79200,
    firstRunMs: runs[0],
    medianOfFiveWarmRunsMs: warm[2],
    allRunsMs: runs,
    totalCheckMsExcludingNodeStartup: +(performance.now() - start).toFixed(2),
    finalState: {x: reference[0], y: reference[1], vx: reference[2],
                 vy: reference[3], theta: reference[4], angularVelocity: reference[5], contacts: reference[6]},
    repeatable: true
  };
}

if (process.argv[2] === '--browser-html') {
  // The generated page is local and self-contained. No HTTP server required.
  console.log(`<!doctype html><meta charset="utf-8"><title>Drone runner check</title>
<h1>Phase 0 browser check</h1><pre id="result">Running…</pre>
<script>
const output = document.getElementById('result');
try {
  const result = (${benchmark.toString()})();
  output.textContent = JSON.stringify(result, null, 2);
} catch (error) {
  output.textContent = 'FAIL ' + error.message;
}
</script>`);
} else {
  const startCPU = process.cpuUsage();
  const result = benchmark();
  const cpu = process.cpuUsage(startCPU);
  console.log(JSON.stringify({
    ...result,
    node: process.version,
    cpuMsForSixRuns: (cpu.user + cpu.system) / 1000,
    peakProcessRSSMiB: process.resourceUsage().maxRSS / 1024
  }, null, 2));
}
