import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { bacteria } from '../src/stations.js';

function findCallouts(game,now) {
  return Array.from({length:5},(_,station)=>game.view(station,now).incoming.map(alert=>({station,...alert}))).flat();
}

test('all 25 tasks resolve through cross-station callouts after saving and restoring',()=>{
  const config={seed:4037,mode:'training',start:100000};
  let now=config.start;
  let game=createGame(config);
  assert.equal(findCallouts(game,now).length,5);
  const callerCounts=Array(5).fill(0);
  for(let step=0;step<150 && game.view(0,now).status==='active';step++) {
    const calls=findCallouts(game,now);
    assert.ok(calls.every(call=>call.station!==call.owner));
    const call=calls[step%calls.length];
    const view=game.view(call.owner,now);
    const control=view.controls.find(task=>task.name===call.name);
    assert.ok(!control.done);
    assert.equal('target' in control,false);
    const act=(command,value)=>assert.ok(game.act(call.owner,control.id,command,value,now));
    const number=()=>Number(call.instruction.match(/\d+/)[0]);
    const previous=game.view(0,now).score;
    switch (control.type) {
      case 'range':
        if (control.water) act('direction',call.instruction.match(/ADD|REMOVE/)[0]);
        act('apply',number()); break;
      case 'choice': act('choice',control.options.find(option=>call.instruction.includes(option))); break;
      case 'count': case 'action': act('press'); break;
      case 'cycle':
        act('toggle',control.phase==='start'?'ON':'OFF');
        if (control.phase==='start') now+=2600;
        break;
      case 'release':
        act('transport',control.phase==='start'?'PLAY':'PAUSE');
        if (control.phase==='start') now+=3000;
        break;
      case 'package': act('package',call.instruction.match(/1/g).length); break;
      case 'ship': act('ship'); break;
      case 'capture': {
        const target=bacteria.indexOf(call.instruction.match(/B-\d\d/)[0]);
        for (let i=control.index;i!==target;i=(i+1)%bacteria.length) act('target',1);
        act('capture'); break;
      }
      default: assert.fail(control.type);
    }
    game.tick(now);
    if (game.view(0,now).score>previous) callerCounts[call.station]++;
    game=createGame(config,structuredClone(game.snapshot()));
  }
  assert.deepEqual(callerCounts,[5,5,5,5,5]);
  assert.equal(game.view(0,now).status,'won');
});

test('an emergency uses server time and rejects unsupported controls',()=>{
  const now=1000;
  const game=createGame({seed:99,mode:'emergency',start:now});
  assert.equal(game.act(0,0,'press',0,now),false);
  assert.equal(game.view(0,now).score,0);
  assert.equal(game.wakeAt(),now+45000);
  game.tick(now+45000);
  assert.equal(game.view(0,now+45000).health,4);
  game.tick(now+225000);
  assert.equal(game.view(0,now+225000).status,'lost');
});
