// The downloadable edition injects its server's HTTPS origin here.
const backend = "";
const storageKey = 'cell-emergency-session-v1';
const codePattern = /^[A-F0-9]{10}$/;
const sliderValues = new Map();
let socket, room, state, resumeToken, reconnectTimer, wanted = false;
let countdownAt = 0;

function remember(value) {
  try {
    if (value) sessionStorage.setItem(storageKey,JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch { /* The game also works when iframe storage is disabled. */ }
}
function readSession() {
  try { return JSON.parse(sessionStorage.getItem(storageKey)); }
  catch { return null; }
}
function status(message) {
  $('network-status').textContent=message;
  $('network-status').hidden=!message;
  $('connection-warning')?.remove();
  if (!$('game').hidden && message) {
    const warning = document.createElement('p');
    warning.id='connection-warning';
    warning.className='dispatch-response';
    warning.setAttribute('role','status');
    warning.textContent=message;
    $('game').prepend(warning);
  }
}
function send(data) {
  if (socket?.readyState===WebSocket.OPEN) socket.send(JSON.stringify(data));
}
function attach(code, create = false, token = '') {
  clearTimeout(reconnectTimer);
  socket?.close();
  room=code;
  resumeToken=token;
  wanted=true;
  const url = new URL(`/api/room/${code}`,backend||location.origin);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const next = new WebSocket(url);
  socket=next;
  $('create-room').disabled=true;
  status(token?'Reconnecting to your station…':'Connecting…');
  next.addEventListener('open',()=>{
    if (socket===next) send({type:'join',create,token});
  });
  next.addEventListener('message',event=>{
    if (socket!==next) return;
    const data=JSON.parse(event.data);
    if (data.type==='joined') {
      resumeToken=data.token;
      remember({room,token:resumeToken});
      status('');
    } else if (data.type==='state') {
      if (state?.round!==data.round) sliderValues.clear();
      state=data;
      countdownAt=performance.now()+(data.game?.remaining??0);
      render();
    } else if (data.type==='error') {
      status(data.message);
    }
  });
  next.addEventListener('close',event=>{
    if (socket!==next) return;
    if (event.code===1008) {
      leave(event.reason || 'Could not join this room.');
    } else if (wanted && resumeToken) {
      render();
      status('Connection lost. Reconnecting…');
      reconnectTimer=setTimeout(()=>attach(room,false,resumeToken),1500);
    } else {
      leave('Could not reach the server. Try again.');
    }
  });
}
function leave(message = '') {
  wanted=false;
  clearTimeout(reconnectTimer);
  const previous = socket;
  socket=null;
  previous?.close();
  room=state=resumeToken=null;
  sliderValues.clear();
  remember(null);
  render();
  status(message);
}
function renderLobby() {
  const inRoom=Boolean(state);
  $('join-panel').hidden=inRoom;
  $('room-panel').hidden=!inRoom;
  $('create-room').disabled=Boolean(socket);
  if (!inRoom) return;
  const {seats,station}=state;
  const local=seats[station];
  const connected=socket?.readyState===WebSocket.OPEN;
  const ready=seats.filter(seat=>seat.ready).length;
  const joined=seats.filter(seat=>seat.connected).length;
  $('room-code').textContent=room;
  $('room-identity').textContent=`You are Player ${station+1} · ${stations[station].name}. ${joined} of 5 connected. ${ready} of 5 ready.`;
  $('ready').disabled=!connected;
  $('ready').textContent=local.ready?'Cancel ready':'Ready';
  $('ready').setAttribute('aria-pressed',String(local.ready));
  for (const id of ['start-training','start-emergency']) {
    $(id).hidden=station!==0;
    $(id).disabled=!connected||ready!==5;
  }
  $('lobby-instructions').textContent=station===0?'Share the room code. Start when all five players are ready.':'The room host starts the mission when all five players are ready.';
}
function renderAlert(game) {
  const alert=$('alert');
  let content;
  if (game.status!=='active') {
    const won=game.status==='won';
    content=`<div class="alert-kicker"><span><i></i> ${won?'MISSION COMPLETE':'MISSION ENDED'}</span></div><h2>${won?'Cell stabilized':'Cell health depleted'}</h2><p class="alert-end">${game.score} of 25 tasks completed.</p>`;
  } else {
    const {incoming}=game;
    content=`<div class="alert-kicker"><span><i></i> INCOMING ALERTS</span><span>${incoming.length} ACTIVE</span></div>${incoming.length?incoming.map(({owner,name,event,instruction,detail,response})=>`<article class="dispatch"><div class="alert-kicker">CALL OUT TO PLAYER ${owner+1} · ${stations[owner].name}</div><h2>${name}</h2><div class="alert-line"><span class="tag">EVENT</span><p>${event}</p></div><div class="alert-line"><span class="tag do">DO</span><p>${instruction}</p></div>${detail?`<div class="process">${detail}</div>`:''}${response?`<p class="dispatch-response">${response}</p>`:''}</article>`).join(''):'<p class="alert-end dispatch-empty">Listen for instructions from the other players.</p>'}`;
  }
  if (alert.innerHTML!==content) alert.innerHTML=content;
  const {feedback,relay}=game;
  const message=`<span class="eyebrow">CONTROL FEEDBACK</span><p class="${feedback?.tone||''}">${feedback?.message||'Listen for a callout before using a control.'}</p>${relay?`<div class="relay-feedback"><span class="eyebrow">LAST CALLOUT RESPONSE</span><p class="correct">${relay}</p></div>`:''}`;
  if ($('feedback').innerHTML!==message) $('feedback').innerHTML=message;
}
function metrics() {
  const game=state?.game;
  if (!game) return;
  const {health,score,status:missionStatus,mode,remaining}=game;
  const time=remaining===null?null:Math.ceil(Math.max(0,countdownAt-performance.now())/1000);
  $('time-label').textContent=mode==='emergency'?'EMERGENCY TIMER':'MISSION STATUS';
  $('mission-status').textContent=missionStatus==='won'?'STABILIZED':missionStatus==='lost'?'TIME EXPIRED':time===null?'TRAINING ACTIVE':`${Math.floor(time/60)}:${String(time%60).padStart(2,'0')} REMAINING`;
  $('mission-status').classList.toggle('danger',missionStatus==='lost'||(time!==null&&time<=45&&missionStatus==='active'));
  if ($('health').getAttribute('aria-valuenow')!==String(health)) {
    $('health').setAttribute('aria-valuenow',health);
    $('health').innerHTML=Array.from({length:5},(_,i)=>`<i class="${i<health?'filled':''}"></i>`).join('');
  }
  $('health-value').textContent=`${health} / 5`;
  $('score').textContent=`${score} / ${totalTasks}`;
  $('progress').setAttribute('aria-valuenow',score);
  $('progress').firstElementChild.style.width=`${100*score/totalTasks}%`;
}
let controlMarkup;
function render() {
  const game=state?.game;
  $('lobby').hidden=Boolean(game);
  $('game').hidden=!game;
  $('leave').hidden=!state;
  $('game-room').innerHTML=game?`Room ${room}${game.status!=='active'&&state.station===0?' <button class="utility" data-lobby>Return to lobby</button>':''}`:'';
  if (!game) {
    $('mode').textContent='MULTIPLAYER';
    renderLobby();
    return;
  }
  const {station,seats}=state;
  const local=stations[station];
  $('mode').textContent=game.mode==='training'?'TRAINING MODE':'EMERGENCY MODE';
  $('stations').innerHTML=stations.map((entry,i)=>`<div class="tab" style="--tab-color:${entry.color}" aria-current="${station===i}">${icon(entry.icon)}<span><small>PLAYER ${i+1} · ${seats[i].connected?'ONLINE':'OFFLINE'}</small><strong>${entry.name}</strong></span></div>`).join('');
  document.querySelector('.dashboard').style.setProperty('--accent',local.color);
  $('player-id').textContent=`PLAYER ${station+1}`;
  $('station-name').textContent=local.name;
  $('station-count').textContent=`${game.positions[station]} / 5 RESOLVED`;
  const markup=game.controls.map(task=>{
    const enabled=!task.done && game.status==='active' && socket?.readyState===WebSocket.OPEN;
    const display=task.type==='range' && sliderValues.has(task.id) ? {...task,value:sliderValues.get(task.id)} : task;
    return `<article class="row ${task.done?'done':enabled?'available':'pending'}"><div class="task-label"><div class="task-icon">${icon(task.done?'check':task.icon)}</div><div><h3>${task.name}</h3><div class="task-meta">${task.done?'COMPLETE':enabled?'AVAILABLE':'UNRESOLVED'}</div></div></div><div class="control" data-index="${task.id}">${control(display,enabled)}</div></article>`;
  }).join('');
  if (markup!==controlMarkup) {
    const focus=document.activeElement?.dataset.focus;
    const index=document.activeElement?.closest('[data-index]')?.dataset.index;
    $('controls').innerHTML=markup;
    controlMarkup=markup;
    if (focus) $('controls').querySelector(`[data-index="${index}"] [data-focus="${focus}"]:not(:disabled)`)?.focus({preventScroll:true});
  }
  renderAlert(game);
  metrics();
  paintIcons();
}

function submit(element,command,value) {
  if (!state?.game) return;
  const control=Number(element.closest('[data-index]').dataset.index);
  send({type:'action',round:state.round,control,command,value});
}
$('controls').addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const {action,value}=button.dataset;
  const amount=action==='apply'?Number(button.closest('.control').querySelector('input').value):value;
  submit(button,action,['target','package'].includes(action)?Number(amount):amount);
});
$('controls').addEventListener('change',event=>{
  if (event.target.tagName==='SELECT') submit(event.target,'choice',event.target.value);
});
$('controls').addEventListener('input',event=>{
  if (event.target.type!=='range') return;
  const value=Number(event.target.value);
  sliderValues.set(Number(event.target.closest('[data-index]').dataset.index),value);
  event.target.parentElement.querySelectorAll('.marks span').forEach((mark,i)=>mark.classList.toggle('selected',i+1===value));
});
$('create-room').addEventListener('click',()=>{
  const code=Array.from(crypto.getRandomValues(new Uint8Array(5)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
  attach(code,true);
});
$('join-room').addEventListener('submit',event=>{
  event.preventDefault();
  const code=$('room-input').value.trim().toUpperCase();
  if (!codePattern.test(code)) return status('Enter the 10-character room code.');
  attach(code);
});
$('copy-room').addEventListener('click',async()=>{
  try { await navigator.clipboard.writeText(room); status('Room code copied.'); }
  catch { status(`Share room code ${room}.`); }
});
$('ready').addEventListener('click',()=>send({type:'ready',ready:!state.seats[state.station].ready}));
$('start-training').addEventListener('click',()=>send({type:'start',mode:'training'}));
$('start-emergency').addEventListener('click',()=>send({type:'start',mode:'emergency'}));
$('game-room').addEventListener('click',event=>{if(event.target.closest('[data-lobby]')) send({type:'lobby'});});
$('help').addEventListener('click',()=>$('guide').showModal());
$('leave').addEventListener('click',()=>leave());
$('brand-icon').innerHTML=icon('cell');
paintCell();
paintIcons();
render();
setInterval(metrics,250);
const saved=readSession();
if (saved?.token && codePattern.test(saved.room)) attach(saved.room,false,saved.token);
