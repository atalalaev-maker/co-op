// The downloadable edition injects its server's HTTPS origin here.
const backend = "";
const storageKey = 'cell-emergency-classroom-v1';
const sliderValues = new Map();
const roomStatus = new Map();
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
function attach(id, token = '') {
  clearTimeout(reconnectTimer);
  socket?.close();
  room=id;
  resumeToken=token;
  wanted=true;
  const url = new URL(`/api/room/${id}`,backend||location.origin);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const next = new WebSocket(url);
  socket=next;
  if (!state?.game) renderLobby();
  status(token?'Reconnecting to your station…':'Connecting…');
  next.addEventListener('open',()=>{
    if (socket===next) send({type:'join',token});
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
      reconnectTimer=setTimeout(()=>attach(room,resumeToken),1500);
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
  refreshRooms();
}
function renderRoomList() {
  for (const button of $('room-list').children) {
    const info=roomStatus.get(button.dataset.room);
    button.disabled=Boolean(socket)||info?.available===false;
    let detail='Join room';
    if (info) {
      detail=info.phase==='finished'?'Mission ended':info.available?(info.phase==='playing'?'In progress':`${info.count} of 5 players`):'Full';
    }
    button.querySelector('span').textContent=detail;
  }
}
async function refreshRooms() {
  if (state || document.hidden) return;
  try {
    const response=await fetch(new URL('/api/rooms',backend||location.origin),{cache:'no-store'});
    if (!response.ok) return;
    const {rooms}=await response.json();
    for (const info of rooms) roomStatus.set(info.id,info);
    renderRoomList();
  } catch { /* Players can still select a room if the list request fails. */ }
}
function renderLobby() {
  const inRoom=Boolean(state);
  $('join-panel').hidden=inRoom;
  $('room-panel').hidden=!inRoom;
  if (!inRoom) return renderRoomList();
  const {seats,station,mode}=state;
  const joined=seats.filter(seat=>seat.connected).length;
  $('room-number').textContent=`Room ${room}`;
  $('room-identity').textContent=`You are Player ${station+1} · ${stations[station].name}. ${joined} of 5 players connected.`;
  $('mode-picker').hidden=station!==0;
  $('room-mode').disabled=socket?.readyState!==WebSocket.OPEN;
  $('room-mode').value=mode;
  $('lobby-instructions').textContent=`${mode==='emergency'?'Emergency':'Training'} starts automatically when the room fills.`;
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
  $('game-room').textContent=game?`Room ${room}`:'';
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
$('room-list').innerHTML=roomIds.map(id=>`<button class="switch room-choice" data-room="${id}"><strong>Room ${id}</strong><span>Join room</span></button>`).join('');
$('room-list').addEventListener('click',event=>{
  const button=event.target.closest('button[data-room]');
  if (button && !button.disabled) attach(button.dataset.room);
});
$('room-mode').addEventListener('change',()=>send({type:'mode',mode:$('room-mode').value}));
$('help').addEventListener('click',()=>$('guide').showModal());
$('leave').addEventListener('click',()=>{
  send({type:'leave'});
  roomStatus.delete(room);
  leave();
});
$('brand-icon').innerHTML=icon('cell');
paintCell();
paintIcons();
render();
setInterval(metrics,250);
setInterval(refreshRooms,15000);
document.addEventListener('visibilitychange',refreshRooms);
const saved=readSession();
if (saved?.token && roomIds.includes(saved.room)) attach(saved.room,saved.token);
else refreshRooms();
