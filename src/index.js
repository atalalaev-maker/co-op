import { DurableObject } from 'cloudflare:workers';
import { createGame } from './game.js';
import { singleFileZip } from './zip.js';
import { roomIds, stations } from './stations.js';

const roomLifetime = 2*60*60*1000;
const reconnectWindow = 30000;
const roomSize = stations.length;
const validMode = mode => mode==='training' || mode==='emergency';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname==='/api/health') return Response.json({game:'Cell Emergency', multiplayer:true});
    if (url.pathname==='/downloads/cell-emergency-itch.zip' && request.method==='GET') {
      const page = await env.ASSETS.fetch(new Request(new URL('/',url)));
      if (!page.ok) return new Response('Game export is unavailable.',{status:503});
      const html = (await page.text()).replace('const backend = "";',`const backend = ${JSON.stringify(url.origin)};`);
      return new Response(singleFileZip('index.html',html),{headers:{
        'Content-Type':'application/zip',
        'Content-Disposition':'attachment; filename="cell-emergency-multiplayer-itch.zip"',
        'Cache-Control':'no-store'
      }});
    }
    if (url.pathname==='/api/rooms' && request.method==='GET') {
      const rooms = await Promise.all(roomIds.map(async id=>{
        const info = await env.ROOMS.getByName(`classroom-${id}`).fetch('https://room.internal/status');
        return {id,...await info.json()};
      }));
      return Response.json({rooms},{headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}});
    }
    const match = url.pathname.match(/^\/api\/room\/([1-8])$/);
    if (match) {
      if (request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response('WebSocket required.',{status:426});
      return env.ROOMS.getByName(`classroom-${match[1]}`).fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not found.',{status:404});
    return env.ASSETS.fetch(request);
  }
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx,env);
    this.pending = Promise.resolve();
    ctx.blockConcurrencyWhile(async()=>{
      this.room = await ctx.storage.get('room');
      if (this.room?.gameConfig) this.game=createGame(this.room.gameConfig,this.room.game);
    });
  }

  serialize(work) {
    const result = this.pending.then(work);
    this.pending = result.catch(()=>{});
    return result;
  }

  sockets() {
    return this.ctx.getWebSockets().filter(socket=>socket.readyState===WebSocket.OPEN);
  }

  fetch(request) {
    return this.serialize(async()=>{
      if (new URL(request.url).pathname==='/status') {
        await this.clearExpired();
        const count = this.players().length;
        const held = this.room?.seats.filter(seat=>seat?.reservedUntil>Date.now()).length??0;
        const phase = this.game ? (this.game.view(0,Date.now()).status==='active'?'playing':'finished') : 'waiting';
        return Response.json({count,available:phase!=='finished' && count+held<roomSize,phase});
      }
      return this.connect();
    });
  }

  async connect() {
    if (this.sockets().length>=roomSize*2) return new Response('Too many connections.',{status:429});
    const {0:client,1:server} = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const joinBy = Date.now()+15000;
    server.serializeAttachment({joinBy});
    await this.schedule(joinBy);
    return new Response(null,{status:101,webSocket:client});
  }

  async schedule(latest=Infinity) {
    const alarm = await this.ctx.storage.getAlarm();
    const pending = this.sockets().map(socket=>socket.deserializeAttachment()?.joinBy??Infinity);
    const now = Date.now();
    const holds = this.room?.seats.filter(seat=>seat?.reservedUntil>now).map(seat=>seat.reservedUntil)??[];
    const when = Math.min(latest,alarm??Infinity,this.room?.expires??Infinity,this.game?.wakeAt()??Infinity,...pending,...holds);
    if (when!==alarm && Number.isFinite(when)) await this.ctx.storage.setAlarm(Math.max(Date.now(),when));
  }

  send(socket,message) {
    if (socket.readyState!==WebSocket.OPEN) return;
    try { socket.send(JSON.stringify(message)); }
    catch { socket.close(1011,'Please reconnect.'); }
  }

  reject(socket,message) {
    this.send(socket,{type:'error',message});
    socket.close(1008,message);
  }

  players(excluded) {
    return this.sockets().filter(socket=>socket!==excluded && socket.deserializeAttachment()?.station!==undefined);
  }

  broadcast(excluded) {
    if (!this.room) return;
    const now = Date.now();
    const listeners = this.players(excluded);
    const connected = new Set(listeners.map(socket=>socket.deserializeAttachment().station));
    const seats = this.room.seats.map((_,index)=>({connected:connected.has(index)}));
    for (const socket of listeners) {
      const {station} = socket.deserializeAttachment();
      this.send(socket,{type:'state',station,seats,mode:this.room.mode,round:this.room.round,game:this.game?.view(station,now)});
    }
  }

  async save() {
    if (!this.room) return;
    this.room.game = this.game?.snapshot()??null;
    await this.ctx.storage.put('room',this.room);
    await this.schedule();
  }

  async join(socket, message) {
    const now = Date.now();
    await this.clearExpired(now);
    const online = new Set(this.players().map(peer=>peer.deserializeAttachment().station));
    const token = typeof message.token==='string' ? message.token : '';
    let station;
    if (token) {
      station = this.room?.seats.findIndex((seat,index)=>seat?.token===token && (online.has(index)||seat.reservedUntil>now))??-1;
      if (station===-1) return this.reject(socket,'Your previous seat expired. Choose a room to rejoin.');
    } else {
      if (this.game && this.game.view(0,now).status!=='active') return this.reject(socket,'This room has finished. Choose another room.');
      this.room ??= {seats:Array(roomSize).fill(null),mode:'training',round:0,gameConfig:null,expires:now+roomLifetime};
      station = this.room.seats.findIndex((seat,index)=>!online.has(index) && (!seat || seat.reservedUntil<=now));
      if (station===-1) return this.reject(socket,'All five stations are claimed.');
      this.room.seats[station]={token:crypto.randomUUID(),reservedUntil:0};
    }
    const seat = this.room.seats[station];
    for (const peer of this.players(socket)) {
      if (peer.deserializeAttachment().station===station) {
        peer.serializeAttachment(null);
        this.reject(peer,'This station was opened in another tab.');
      }
    }
    seat.reservedUntil=0;
    socket.serializeAttachment({station,token:seat.token});
    this.room.expires=now+roomLifetime;
    if (this.game) this.game.tick(now);
    else if (this.players().length===roomSize) {
      this.room.gameConfig={seed:crypto.getRandomValues(new Uint32Array(1))[0],mode:this.room.mode,start:now};
      this.room.round++;
      this.game=createGame(this.room.gameConfig);
    }
    await this.save();
    this.send(socket,{type:'joined',station,token:seat.token});
    this.broadcast();
  }

  webSocketMessage(socket, raw) {
    return this.serialize(async()=>{
      if (typeof raw!=='string' || raw.length>512) return this.reject(socket,'Invalid message.');
      let message;
      try { message=JSON.parse(raw); } catch { return this.reject(socket,'Invalid message.'); }
      if (!message || typeof message!=='object' || Array.isArray(message)) return this.reject(socket,'Invalid message.');
      const identity = socket.deserializeAttachment();
      if (identity?.station===undefined) {
        if (message.type!=='join') return this.reject(socket,'Join a room first.');
        return this.join(socket,message);
      }
      const {station,token} = identity;
      const seat = this.room?.seats[station];
      const now = Date.now();
      if (seat?.token!==token || this.room.expires<=now) return this.reject(socket,'Session expired. Choose a room to rejoin.');
      if (message.type==='leave') {
        await this.releaseSeat(socket,true);
        socket.close(1000,'Left room.');
        return;
      }
      let changed = this.game?.tick(now);
      if (message.type==='mode' && station===0 && !this.game && validMode(message.mode)) {
        this.room.mode=message.mode;
        changed=true;
      } else if (message.type==='action' && this.game && message.round===this.room.round) {
        changed=this.game.act(station,message.control,message.command,message.value,now)||changed;
      }
      if (changed) {
        this.room.expires=now+roomLifetime;
        await this.save();
        this.broadcast();
      }
    });
  }

  webSocketClose(socket) { return this.serialize(()=>this.releaseSeat(socket,false)); }
  webSocketError(socket) { return this.serialize(()=>this.releaseSeat(socket,false)); }

  async releaseSeat(socket, left) {
    const identity = socket.deserializeAttachment();
    if (identity?.station===undefined || !this.room) return;
    const {station,token} = identity;
    socket.serializeAttachment(null);
    const seat = this.room.seats[station];
    if (seat?.token!==token) return;
    if (left) this.room.seats[station]=null;
    else seat.reservedUntil=Date.now()+reconnectWindow;
    if (await this.clearExpired()) return;
    await this.save();
    this.broadcast(socket);
  }

  async clearExpired(now = Date.now()) {
    if (!this.room) return false;
    const expired = this.room.expires<=now;
    const held = this.room.seats.some(seat=>seat?.reservedUntil>now);
    if (!expired && (this.players().length>0 || held)) return false;
    const players = this.players();
    this.room=null;
    this.game=null;
    await this.ctx.storage.delete('room');
    for (const socket of players) {
      socket.serializeAttachment(null);
      this.reject(socket,'Room expired. Choose a room to rejoin.');
    }
    return true;
  }

  alarm() {
    return this.serialize(async()=>{
      const now = Date.now();
      for (const socket of this.sockets()) {
        const identity = socket.deserializeAttachment();
        if (!(identity?.station>=0) && (identity?.joinBy??0)<=now) this.reject(socket,'Join timed out.');
      }
      await this.clearExpired(now);
      if (this.game?.tick(now)) {
        await this.save();
        this.broadcast();
      }
      await this.schedule();
    });
  }
}
