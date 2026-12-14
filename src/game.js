import { stations, bacteria, packages, operationTime, totalTasks, emergencyTime } from './stations.js';

// A saved seed regenerates the same task templates and queues after hibernation.
function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const noun = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const action = (name, iconName, button, event, extra = {}) => ({name, icon:iconName, type:'action', button, event, ...extra});
const quantity = (name, iconName, max, total, event, instruction, extra = {}) => ({name, icon:iconName, type:'range', max, remaining:total, event, instruction, value:1, ...extra});
const choice = (name, iconName, options, target, event, instruction) => ({name, icon:iconName, type:'choice', options, target, event, instruction, value:''});
const counted = (name, iconName, button, count, event, instruction) => action(name, iconName, button, event, {type:'count', count, remaining:count, instruction});
const cycle = (name, iconName, verb, event, running, ready, process) => ({name, icon:iconName, type:'cycle', verb, event, running, ready, process, phase:'start', value:'OFF'});
function createTasks(random, virusFound) {
  const pick = max => 1 + Math.floor(random() * max);
  const proteinCount = pick(5);
  const direction = random() < .5 ? 'ADD' : 'REMOVE';
  const resource = random() < .5 ? 'GLUCOSE' : 'AMINO ACIDS';
  return [
    [choice('Deliver mRNA to ribosome','mrna',['RIBOSOME','LYSOSOME','NUCLEUS'],'RIBOSOME','An mRNA copy is ready to be translated.','Select RIBOSOME as its destination.'),
     action('Copy DNA','dna','COPY DNA','The cell is preparing to divide.'),
     quantity('Repair DNA','dna',3,pick(3),n=>`${noun(n,'DNA section is','DNA sections are')} damaged.`, n=>`Set the repair slider to ${n}.`),
     action('Release cell alarm','alarm','RELEASE CELL ALARM','A virus is active inside the cell.',{red:true}),
     quantity('Attract immune cells','signal',4,pick(4),n=>`Immune support level ${n} is needed.`,n=>`Set the signal to ${n}.`)],
    [quantity('Make energy','bolt',4,pick(4),n=>`The cell needs ${noun(n,'energy unit','energy units')}.`,n=>`Set energy production to ${n}.`),
     choice('Bring in nutrients','leaf',['GLUCOSE','AMINO ACIDS'],resource,`The cell needs ${resource}.`,`Select ${resource} in the nutrient selector.`),
     quantity('Balance water','drop',4,pick(4),n=>`The cell needs to ${direction} ${noun(n,'water unit','water units')}.`,n=>`Choose ${direction}, then set the slider to ${n}.`,{direction, selectedDirection:''}),
     cycle('Store extra glucose','box','STORE','Extra glucose is available to store.','Glucose storage is filling.','Glucose storage is full.','STORAGE'),
     {name:'Release stored glucose',icon:'ship',type:'release',phase:'start',energy:0,target:pick(4)}],
    [quantity('Pump out waste','trash',4,pick(7),n=>`${noun(n,'waste unit has','waste units have')} built up.`,n=>`Set the waste slider to ${n}.`),
     counted('Patch membrane','patch','PATCH',pick(3),n=>`${noun(n,'membrane tear needs','membrane tears need')} repair.`,'Press PATCH once per tear.'),
     cycle('Close channel','gate','CLOSE CHANNEL','An unwanted particle is entering through a channel.','The channel is closed while the particle passes.','A needed substance must enter through the channel.','CHANNEL'),
     action('Detect virus','scan','SCAN','An unidentified particle is near the membrane.',{scan:true,result:virusFound?'VIRUS DETECTED':'NO VIRUS FOUND'}),
     cycle('Block virus entry','shield','BLOCK VIRUS ENTRY','A virus is trying to attach to the cell.','Entry is blocked while the threat passes.','The virus threat is gone.','BARRIER')],
    [quantity('Build protein','protein',3,proteinCount,n=>`The cell needs ${noun(n,'protein','proteins')}. Each batch is limited to 3.`,n=>`Set the protein slider to ${n}.`,{protein:true}),
     {name:'Package protein',icon:'box',type:'package',max:3},
     action('Ship protein','ship','SHIP','A packed protein parcel is ready.',{type:'ship'}),
     counted('Recycle old cell parts','recycle','RECYCLE',pick(3),n=>`${noun(n,'worn-out cell part is','worn-out cell parts are')} tagged.`,'Press RECYCLE once per part.'),
     cycle('Break down large molecule','protein','BREAK DOWN','A large molecule has reached the lysosome.','The lysosome is breaking down the molecule.','Breakdown is complete.','BREAKDOWN')],
    [counted('Destroy viral instructions','virus','DESTROY',pick(3),n=>`${noun(n,'viral instruction packet is','viral instruction packets are')} inside the cell.`,'Press DESTROY once per packet.'),
     quantity('Remove infected part','cell',4,pick(7),n=>`${noun(n,'infected cell part is','infected cell parts are')} marked.`,n=>`Set the removal slider to ${n}.`),
     {name:'Capture bacterium',icon:'bacteria',type:'capture',target:bacteria[pick(bacteria.length)-1],index:0},
     cycle('Digest bacterium','bacteria','DIGEST','The captured bacterium is in the lysosome.','The lysosome is digesting the bacterium.','Digestion is complete.','DIGESTION'),
     quantity('Clear bacterial toxins','toxin',4,pick(7),n=>`${noun(n,'toxin unit remains','toxin units remain')} in the cell.`,n=>`Set the toxin slider to ${n}.`)]
  ];
}
const prerequisites = new Map([
  ['Release stored glucose','Store extra glucose'],
  ['Package protein','Build protein'],
  ['Ship protein','Package protein'],
  ['Digest bacterium','Capture bacterium']
]);
function shuffleAlerts(tasks, random) {
  const remaining = new Set(tasks);
  const scheduled = new Set();
  const queue = [];
  while (remaining.size) {
    const available = [...remaining].filter(task => {
      const required = prerequisites.get(task.name);
      return !required || scheduled.has(required);
    });
    const next = available[Math.floor(random()*available.length)];
    remaining.delete(next);
    scheduled.add(next.name);
    queue.push(next);
  }
  return queue;
}
function shuffle(items, random) {
  for (let i=items.length-1;i>0;i--) {
    const j = Math.floor(random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
function routeAlerts(queues, random) {
  const circle = shuffle(stations.map((_,i)=>i), random);
  const shifts = circle.slice(1).map((_,i)=>i+1);
  shifts.push(shifts[Math.floor(random()*shifts.length)]);
  shuffle(shifts, random);
  circle.forEach((owner,i)=>{
    queues[owner].forEach((task,step)=>{
      task.recipient = circle[(i+shifts[step])%circle.length];
    });
  });
}

export function createGame({seed, mode, start}, saved) {
  const random = randomFrom(seed);
  const tasks = createTasks(random,(seed & 1)===0);
  const queues = tasks.map(list=>shuffleAlerts(list,random));
  routeAlerts(queues,random);
  const mission = {mode, start, positions:[0,0,0,0,0], feedback:Array(5).fill(null), relayFeedback:Array(5).fill(null), proteins:0, parcels:[], glucose:0, captured:null, score:0, health:5, status:'active', ...saved?.mission, queues};
  if (saved) tasks.forEach((list,station)=>list.forEach((task,id)=>Object.assign(task,saved.tasks[station][id])));

  const current = (owner) => mission.queues[owner][mission.positions[owner]];
  const targetAmount = task => Math.min(task.remaining,task.max);
  function brief(task) {
    switch(task.type) {
      case 'range': {
        const target = targetAmount(task);
        return {event:task.event(task.protein ? task.remaining : target), instruction:task.instruction(target), detail:task.remaining>task.max && `${target} this batch · ${task.remaining-target} after this batch`};
      }
      case 'choice': return {event:task.event, instruction:task.instruction};
      case 'count': return {event:task.event(task.remaining),instruction:task.instruction,detail:`${task.count-task.remaining} / ${task.count} processed`};
      case 'action': return {event:task.event,instruction:task.scan?'Press the magnifier to scan it.':`Press ${task.button} once.`};
      case 'package': {
        const target = Math.min(mission.proteins,3);
        return {event:`${noun(mission.proteins,'protein is','proteins are')} ready to pack.`,instruction:`Choose package ${packages[target-1]}.`,detail:mission.proteins>3 && `3 this batch · ${mission.proteins-3} after this batch`};
      }
      case 'ship': return {event:`${noun(mission.parcels.length,'packed protein parcel is','packed protein parcels are')} ready.`,instruction:'Press SHIP once per parcel.'};
      case 'capture': return {event:`Bacterium ${task.target} is near the cell boundary.`,instruction:`Use the arrows to select ${task.target}, then press CAPTURE.`};
      case 'cycle': {
        if (task.phase === 'running') return {event:task.running,instruction:`Keep ${task.verb} ON until the process is ready.`,detail:`${task.process} IN PROGRESS`};
        if (task.phase === 'ready') return {event:task.ready,instruction:`Switch ${task.verb} to OFF.`,detail:`${task.process} READY`};
        return {event:task.name === 'Digest bacterium' && mission.captured ? `Captured bacterium ${mission.captured} is in the lysosome.` : task.event,instruction:`Switch ${task.verb} to ON.`};
      }
      case 'release': {
        const detail = `ENERGY ${task.energy} / ${task.target}`;
        if (task.phase === 'ready') return {event:'The energy target has been reached.',instruction:'Press PAUSE to stop releasing glucose.',detail};
        if (task.phase === 'running') return {event:'Stored glucose is being released.',instruction:`Press PAUSE when energy reaches ${task.target} units.`,detail};
        return {event:'Energy demand is high and stored glucose is available.',instruction:`Press PLAY to release it. Press PAUSE at ${task.target} energy units.`,detail};
      }
    }
  }

  function feedback(station,tone,message) {
    mission.feedback[station] = {tone,message};
  }
  function wrong(station,task, reason = brief(task).event, instruction = brief(task).instruction) {
    task.response = `Not yet — ${reason} ${instruction}`;
    feedback(station,'wrong','Not yet — ask the player who called out the alert to repeat the instructions.');
  }
  function completed(station,task,now,detail = '') {
    const message = `Correct — ${task.name} complete.${detail?' '+detail:''}`;
    feedback(station,'correct',message);
    mission.relayFeedback[task.recipient] = message;
    mission.positions[station]++;
    mission.score++;
    if (mission.score===totalTasks) {
      mission.status='won';
      mission.end=now;
    }
  }
  function partial(station,message) {
    feedback(station,'',message);
  }
  function process(station,task,value,now) {
    delete task.response;
    switch(task.type) {
      case 'range': {
        const target = targetAmount(task);
        if (value!==target || (task.direction && task.selectedDirection!==task.direction)) return wrong(station,task);
        task.remaining -= target;
        if (task.protein) mission.proteins += target;
        if (task.remaining===0) return completed(station,task,now);
        return partial(station,`Batch of ${target} complete. ${task.remaining} remaining.`);
      }
      case 'choice': return value===task.target ? completed(station,task,now) : wrong(station,task);
      case 'count':
        task.remaining--;
        return task.remaining===0 ? completed(station,task,now) : partial(station,`${task.count-task.remaining} of ${task.count} processed. ${task.remaining} remaining.`);
      case 'action': return completed(station,task,now,task.result);
      case 'package': {
        const target = Math.min(mission.proteins,3);
        if (value!==target) return wrong(station,task);
        mission.proteins -= target;
        mission.parcels.push(target);
        return mission.proteins===0 ? completed(station,task,now) : partial(station,`Batch of ${target} packed. ${mission.proteins} remaining.`);
      }
      case 'ship':
        if (!mission.parcels.length) return feedback(station,'wrong','PACKAGE PROTEIN FIRST');
        mission.parcels.shift();
        return mission.parcels.length===0 ? completed(station,task,now) : partial(station,`Parcel shipped. ${mission.parcels.length} remaining.`);
      case 'capture':
        if (bacteria[task.index]!==task.target) return wrong(station,task);
        mission.captured = task.target;
        return completed(station,task,now);
      case 'cycle':
        if (task.phase==='start' && value==='ON') {
          task.value='ON';
          task.phase='running';
          task.readyAt=now+operationTime;
          return partial(station,`${task.process} IN PROGRESS`);
        }
        if (task.phase==='ready' && value==='OFF') {
          task.value='OFF';
          if (task.verb==='STORE') mission.glucose=4;
          if (task.verb==='DIGEST') mission.captured=null;
          return completed(station,task,now);
        }
        return wrong(station,task);
      case 'release':
        if (task.phase==='start' && value==='PLAY') {
          task.phase='running';
          task.nextUnitAt=now+750;
          return partial(station,'Glucose release started.');
        }
        if (task.phase==='ready' && value==='PAUSE') {
          task.phase='done';
          return completed(station,task,now);
        }
        if (task.phase==='running' && value==='PAUSE') {
          task.phase='start';
          return wrong(station,task,`Energy is ${task.energy} of ${task.target}.`,`Press PLAY to resume, then PAUSE at ${task.target} energy units.`);
        }
        return wrong(station,task);
    }
  }
  function tick(now) {
    if (mission.status!=='active') return false;
    let updated = false;
    if (mission.mode==='emergency') {
      const health = Math.max(0,5-Math.floor((now-mission.start)/45000));
      updated = health!==mission.health;
      mission.health = health;
      if (!mission.health) {
        mission.status='lost';
        mission.end=now;
        return true;
      }
    }
    stations.forEach((_,i)=>{
      const task = current(i);
      if (!task || task.phase!=='running') return;
      let changed = false;
      if (task.type==='cycle' && now>=task.readyAt) {
        task.phase='ready';
        changed=true;
      }
      if (task.type==='release' && now>=task.nextUnitAt) {
        const units = Math.min(task.target-task.energy,mission.glucose,1+Math.floor((now-task.nextUnitAt)/750));
        task.energy += units;
        mission.glucose -= units;
        task.nextUnitAt += units*750;
        if (task.energy===task.target) task.phase='ready';
        changed=units>0;
      }
      if (changed) {
        delete task.response;
        updated = true;
      }
    });
    return updated;
  }

  function act(station, id, command, value, now) {
    tick(now);
    if (mission.status!=='active') return false;
    if (!Number.isInteger(id)) return false;
    const task = tasks[station]?.[id];
    if (!task || queues[station].indexOf(task)<mission.positions[station]) return false;
    switch (command) {
      case 'direction':
        if (!task.direction || !['ADD','REMOVE'].includes(value)) return false;
        task.selectedDirection=value;
        return true;
      case 'target':
        if (task.type!=='capture' || ![-1,1].includes(value)) return false;
        task.index=(task.index+value+bacteria.length)%bacteria.length;
        return true;
      case 'apply':
        if (task.type!=='range' || !Number.isInteger(value) || value<1 || value>task.max) return false;
        task.value=value;
        break;
      case 'choice':
        if (task.type!=='choice' || !task.options.includes(value)) return false;
        task.value=value;
        break;
      case 'toggle':
        if (task.type!=='cycle' || !['ON','OFF'].includes(value)) return false;
        break;
      case 'transport':
        if (task.type!=='release' || !['PLAY','PAUSE'].includes(value)) return false;
        break;
      case 'package':
        if (task.type!=='package' || ![1,2,3].includes(value)) return false;
        break;
      case 'ship':
        if (task.type!=='ship') return false;
        if (!mission.parcels.length) {
          feedback(station,'wrong','PACKAGE PROTEIN FIRST');
          return true;
        }
        break;
      case 'capture':
        if (task.type!=='capture') return false;
        break;
      case 'press':
        if (!['action','count'].includes(task.type)) return false;
        break;
      default: return false;
    }
    const requested = current(station);
    if (task!==requested) {
      if (requested) wrong(station,requested,'The control used does not match the callout.');
    } else process(station,task,value,now);
    return true;
  }

  function view(station, now) {
    const {mode, score, health, status, positions, start, end} = mission;
    const incoming = status==='active' ? stations.flatMap((_,owner)=>{
      const task = current(owner);
      if (task?.recipient!==station) return [];
      return [{owner, name:task.name, ...brief(task), response:task.response}];
    }) : [];
    const controls = tasks[station].map((task,id)=>{
      const {name, icon, type, button, verb, options, max, value, selectedDirection, index, phase, scan, red} = task;
      return {id, name, icon, type, button, verb, options, max, value, selectedDirection, index, phase, scan, red,
        water:Boolean(task.direction), done:queues[station].indexOf(task)<positions[station]};
    });
    return {mode, score, health, status, positions, incoming, controls, feedback:mission.feedback[station], relay:mission.relayFeedback[station],
      remaining:mode==='emergency' ? Math.max(0,emergencyTime*1000-((end??now)-start)) : null};
  }

  function wakeAt() {
    if (mission.status!=='active') return Infinity;
    const operations = stations.map((_,owner)=>{
      const task = current(owner);
      return task?.phase==='running' ? (task.readyAt??task.nextUnitAt) : Infinity;
    });
    const health = mission.mode==='emergency' ? mission.start+(6-mission.health)*45000 : Infinity;
    return Math.min(health,...operations);
  }

  function snapshot() {
    const {queues:_, ...state} = mission;
    const serializable = task => Object.fromEntries(Object.entries(task).filter(([,value])=>typeof value!=='function'));
    return {mission:state, tasks:tasks.map(list=>list.map(serializable))};
  }
  return {act, tick, view, wakeAt, snapshot};
}
