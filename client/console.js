/* SHARED */
'use strict';
const $ = id => document.getElementById(id);
const icons = {
  cell:'M2 12C2 4 22 4 22 12S2 20 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM6 10h.01M18 14h.01',
  dna:'M5 22C5 12 19 12 19 2M19 22C19 12 5 12 5 2M6 4h12M9 8h6M9 16h6M6 20h12',
  mrna:'M3 19C5 7 17 17 21 5M6 14l3 5M11 12l2 5M16 11l2 4',
  alarm:'M5 19h14v3H5zM7 19v-6a5 5 0 0 1 10 0v6M12 2v3M3 7l2 2M21 7l-2 2',
  signal:'M12 14l-3 7h6zM9.5 11a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0ZM7 6a7 7 0 0 0 0 10M17 6a7 7 0 0 1 0 10M3.5 3a11 11 0 0 0 0 16M20.5 3a11 11 0 0 1 0 16',
  bolt:'M13 2 4 14h7l-1 8 10-13h-7z',
  leaf:'M4 20c1-8 9-9 13-14M5 16C2 8 10 4 21 3c0 11-7 17-15 14',
  drop:'M12 2c-2 4-7 9-7 13a7 7 0 0 0 14 0c0-4-5-9-7-13Z',
  box:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  ship:'M2 6h13v11H2zM15 10h4l3 4v3h-7M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  shield:'M12 2c3 2 7 3 9 3 0 9-3 14-9 17-6-3-9-8-9-17 2 0 6-1 9-3ZM12 6v11',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  patch:'M7 20a4 4 0 0 1-6-6L14 1a4 4 0 0 1 6 6ZM7 8l6 6M5 14h.01M8 16h.01M14 5h.01M17 7h.01',
  gate:'M8 5h3v14H8zM13 5h3v14h-3zM1 12h5m-2-2 2 2-2 2M23 12h-5m2-2-2 2 2 2',
  scan:'M4 10a6 6 0 1 0 12 0 6 6 0 0 0-12 0Zm10.5 4.5L21 21',
  virus:'M6 12a6 6 0 1 0 12 0 6 6 0 0 0-12 0ZM12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3m-8 8-3 3m5-9h.01m4 3h.01m-4 1h.01',
  protein:'M4 15a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM10 8a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM16 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM14 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM6 15l6-7 6-3m-6 3 4 9',
  recycle:'M7 7l3-4a2 2 0 0 1 3 0l4 6m0-4v4h-4m6 3 3 5a2 2 0 0 1-2 3h-6m3-3-3 3 3 3M10 20H4a2 2 0 0 1-2-3l4-6m-4 1 4-1 1 4',
  bacteria:'M3 14a5 5 0 0 0 7 7L21 10a5 5 0 0 0-7-7zM5 12l-2-2m6-2L7 6m7-3-2-2m1 18 2 2m3-7 2 2m1-7 2 2M7 16h.01m5-4h.01m5-5h.01',
  toxin:'M12 3 2 21h20ZM12 9v5m0 3v.1',
  check:'M5 12l4 4L19 6'
};
function icon(name) {
  return `<canvas class="glyph" data-icon="${name}" width="52" height="52" aria-hidden="true"></canvas>`;
}
function paintIcons() {
  document.querySelectorAll('canvas[data-icon]').forEach(canvas => {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,52,52);
    ctx.setTransform(2,0,0,2,2,2);
    ctx.strokeStyle = getComputedStyle(canvas).color;
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(icons[canvas.dataset.icon]));
    ctx.resetTransform();
  });
}
function control(task, enabled) {
  const dis = enabled ? '' : ' disabled';
  const button = (label, verb, value = '', css = 'primary', extra = '') => `<button class="${css}" data-action="${verb}" data-value="${value}" data-focus="${verb}-${value}"${dis}${extra}>${label}</button>`;
  const pair = (options, verb, selected) => options.map(option => button(option,verb,option,'switch',` aria-pressed="${selected===option}"`)).join('');
  switch(task.type) {
    case 'range': {
      const water = task.water ? `<div class="control water-control" role="group" aria-label="Water direction">${pair(['ADD','REMOVE'],'direction',task.selectedDirection)}</div>` : '';
      const marks = Array.from({length:task.max},(_,i)=>`<span${task.value===i+1?' class="selected"':''}>${i+1}</span>`).join('');
      return `${water}<div class="range-box"><input type="range" data-focus="range" aria-label="${task.name} quantity" min="1" max="${task.max}" step="1" value="${task.value}"${dis}><div class="marks" aria-hidden="true">${marks}</div></div>${button('APPLY','apply')}`;
    }
    case 'choice': return `<select aria-label="${task.name==='Bring in nutrients'?'Nutrient':'mRNA destination'}" data-focus="choice"${dis}><option value="" disabled${task.value?'':' selected'}>${task.name==='Bring in nutrients'?'NUTRIENTS':'DESTINATION'}</option>${task.options.map(v=>`<option${v===task.value?' selected':''}>${v}</option>`).join('')}</select>`;
    case 'cycle': return `<div role="group" aria-label="${task.verb}">${pair(['ON','OFF'],'toggle',task.value)}</div>`;
    case 'release': return `<div role="group" aria-label="Glucose release">${pair(['PLAY','PAUSE'],'transport',task.phase==='start'||task.phase==='done'?'PAUSE':'PLAY')}</div>`;
    case 'package': return packages.map((label,i)=>button(label,'package',String(i+1),'option',` aria-label="${label} package"`)).join('');
    case 'capture': return `<div class="stepper">${button('◀','target','-1','switch',' aria-label="Previous bacterium"')}<span class="target" aria-live="polite">${bacteria[task.index]}</span>${button('▶','target','1','switch',' aria-label="Next bacterium"')}</div>${button('CAPTURE','capture')}`;
    case 'ship': return button('SHIP','ship');
    default: return button(task.scan ? `${icon('scan')} SCAN` : task.button,'press','',`primary${task.red?' red':''}`);
  }
}
function paintCell() {
  const ctx=$('cell').getContext('2d');
  ctx.scale(2,2);
  const line=(path,color,width=1)=>{
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.stroke(new Path2D(path));
  };
  const dot=(x,y,r,color)=>{
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=color;
    ctx.fill();
  };
  for(let x=14;x<460;x+=12) for(let y=13;y<170;y+=12) dot(x,y,.75,'#65738455');
  const cell=new Path2D('M72 83C77 39 150 22 230 20C319 17 386 42 391 82C397 124 330 151 244 153C158 156 66 137 72 83Z');
  const gradient=ctx.createRadialGradient(221,87,9,221,87,154);
  gradient.addColorStop(0,'#2c344b');
  gradient.addColorStop(1,'#172a33');
  ctx.fillStyle=gradient;
  ctx.fill(cell);
  ctx.shadowColor='#56f9ef60';
  ctx.shadowBlur=14;
  ctx.strokeStyle='#7ef3ed';
  ctx.lineWidth=1.6;
  ctx.stroke(cell);
  ctx.shadowBlur=0;
  line('M80 84C86 46 154 30 230 28C307 25 378 48 383 84C388 120 326 143 244 145C169 149 76 129 80 84Z','#70d7cf56');
  dot(229,85,42,'#625082');
  dot(229,85,38,'#312846');
  line('M229 43a42 42 0 1 0 0 84a42 42 0 1 0 0-84Z','#c6a9ff',1.45);
  ctx.save();
  ctx.translate(229,85);
  ctx.rotate(-.53);
  line('M-25 -9Q-14 -12 0 0T25 9M-25 9Q-14 12 0 0T25 -9M-20 -9v18m6-16v14m7-11v8M7-4v8m7-11v14m6-16v18','#e5d4ff',1.5);
  ctx.restore();
  for (const [x,y,angle] of [[132,67,-.38],[321,110,-.28]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    const mito=new Path2D('M-22-12h44a12 12 0 0 1 0 24h-44a12 12 0 0 1 0-24Z');
    ctx.fillStyle='#504336';
    ctx.fill(mito);
    line('M-22-12h44a12 12 0 0 1 0 24h-44a12 12 0 0 1 0-24Z','#ffd580',1.4);
    line('M-26 3q4-14 8 0t8 0t8 0t8 0t8 0t8 0t8 0','#ffd580',1.35);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(320,56);
  ctx.rotate(.18);
  for(let i=0;i<4;i++) line(`M${-25+i*3} ${i*5-5}q${25-i*3} 12 ${50-i*6} 0`,'#9bbdff',2.2);
  ctx.restore();
  const particles=[[109,107],[116,113],[123,105],[129,116],[152,99],[158,108],[168,102],[163,115],[178,48],[183,54],[174,58],[273,43],[279,47],[283,39],[280,128],[271,130],[361,76],[355,82],[364,86],[344,130],[348,125],[155,125]];
  particles.forEach(([x,y],i)=>dot(x,y,i%3===0?2.45:1.55,i%3===0?'#62f2e5':'#829db7'));
  line('M18 45h63l20 12M356 59l21-22h64M374 122l16 16h52','#6d8398',.8);
  dot(101,57,1.8,'#ffd580');
  dot(356,59,1.8,'#9bbdff');
  dot(374,122,1.8,'#54f4f2');
  ctx.fillStyle='#b9ccdb';
  ctx.font='9px monospace';
  ctx.fillText('MITOCHONDRION',18,39);
  ctx.fillText('GOLGI',411,31);
  ctx.fillText('MEMBRANE',398,151);
}
