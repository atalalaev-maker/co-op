import { DurableObject } from 'cloudflare:workers';
import { createGame } from './game.js';
import { singleFileZip } from './zip.js';

const roomLifetime = 2*60*60*1000;
const roomSize = 5;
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
    const match = url.pathname.match(/^\/api\/room\/([A-F0-9]{10})$/);
    if (match) {
      if (request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response('WebSocket required.',{status:426});
      return env.ROOMS.getByName(match[1]).fetch(request);
    }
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

  fetch() { return this.serialize(()=>this.connect()); }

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
    const when = Math.min(latest,alarm??Infinity,this.room?.expires??Infinity,this.game?.wakeAt()??Infinity,...pending);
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
    const seats = this.room.seats.map((seat,index)=>({claimed:Boolean(seat),connected:connected.has(index),ready:Boolean(seat?.ready && connected.has(index))}));
    for (const socket of listeners) {
      const {station} = socket.deserializeAttachment();
      this.send(socket,{type:'state',station,seats,round:this.room.round,game:this.game?.view(station,now)});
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
    if (message.create===true && !this.room) {
      this.room = {seats:Array(roomSize).fill(null),round:0,gameConfig:null,expires:now+roomLifetime};
    } else if (!this.room || this.room.expires<=now) return this.reject(socket,'Room not found. Check the code or create a new room.');
    else if (message.create===true) return this.reject(socket,'Room code already in use. Create a new room.');

    let station = typeof message.token==='string' && message.token ? this.room.seats.findIndex(seat=>seat?.token===message.token) : -1;
    const reconnecting = station!==-1;
    if (!reconnecting) {
      if (this.game) return this.reject(socket,'Mission in progress. Existing players can reconnect.');
      const online = new Set(this.players().map(peer=>peer.deserializeAttachment().station));
      station = this.room.seats.findIndex((seat,index)=>!seat || (!online.has(index) && seat.reservedUntil<=now));
      if (station===-1) return this.reject(socket,'All five stations are claimed.');
      this.room.seats[station]={token:crypto.randomUUID(),ready:false,reservedUntil:0};
    }
    const seat = this.room.seats[station];
    for (const peer of this.players(socket)) {
      if (peer.deserializeAttachment().station===station) {
        peer.serializeAttachment(null);
        this.reject(peer,'This station was opened in another tab.');
      }
    }
    socket.serializeAttachment({station,token:seat.token});
    this.room.expires=now+roomLifetime;
    if (this.game) this.game.tick(now);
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
      if (seat?.token!==token || this.room.expires<=now) return this.reject(socket,'Session expired. Create a new room.');
      let changed = this.game?.tick(now);
      if (message.type==='ready' && !this.game && typeof message.ready==='boolean') {
        seat.ready=message.ready;
        changed=true;
      } else if (message.type==='start' && station===0 && !this.game && validMode(message.mode)) {
        if (this.players().length===roomSize && this.room.seats.every(player=>player?.ready)) {
          this.room.gameConfig={seed:crypto.getRandomValues(new Uint32Array(1))[0],mode:message.mode,start:now};
          this.room.round++;
          this.game=createGame(this.room.gameConfig);
          changed=true;
        } else this.send(socket,{type:'error',message:'All five players must be connected and ready.'});
      } else if (message.type==='lobby' && station===0 && this.game && this.game.view(station,now).status!=='active') {
        const online = new Set(this.players().map(peer=>peer.deserializeAttachment().station));
        this.room.seats=this.room.seats.map((player,index)=>online.has(index) ? {...player,ready:false} : null);
        this.room.gameConfig=null;
        this.game=null;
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

  webSocketClose(socket) { return this.disconnect(socket); }
  webSocketError(socket) { return this.disconnect(socket); }

  disconnect(socket) {
    return this.serialize(async()=>{
      const identity = socket.deserializeAttachment();
      if (identity?.station===undefined || !this.room) return;
      const {station,token} = identity;
      socket.serializeAttachment(null);
      const seat = this.room.seats[station];
      if (seat?.token===token && !this.game) {
        seat.ready=false;
        seat.reservedUntil=Date.now()+20000;
        // Joining seats never displaces a connected player.
        await this.save();
      }
      this.broadcast(socket);
    });
  }

  alarm() {
    return this.serialize(async()=>{
      const now = Date.now();
      for (const socket of this.sockets()) {
        const identity = socket.deserializeAttachment();
        if (!(identity?.station>=0) && (identity?.joinBy??0)<=now) this.reject(socket,'Join timed out.');
      }
      if (this.room && now>=this.room.expires) {
        this.room=null;
        this.game=null;
        await this.ctx.storage.delete('room');
        for (const socket of this.sockets()) this.reject(socket,'Room expired. Create a new room.');
        return;
      }
      if (this.game?.tick(now)) {
        await this.save();
        this.broadcast();
      }
      await this.schedule();
    });
  }
}
