const assert = require('node:assert/strict')
const simulate = require('./model')
const {execFileSync} = require('node:child_process')
const rooms = JSON.parse(execFileSync('python', ['-c',
  'from app import timetable; import json; print(json.dumps(timetable()))']))
const sunny = simulate(rooms,10,15,[])
const cloudy = simulate(rooms,2,15,[])
assert.equal(sunny[3].rooms[1].mode,'Solar preheat')
assert.equal(cloudy[3].rooms[1].heat,false)
assert.equal(cloudy[3].rooms[0].heat,true)
assert.equal(sunny[8].rooms[0].light,true)
assert.equal(sunny[9].rooms[0].light,false)
assert.equal(simulate(rooms,10,15,['A101'])[9].rooms[0].light,true)
for (const frame of [...sunny,...cloudy]) {
  if (frame.rooms.some(r=>r.mode==='Solar preheat')) assert.ok(frame.load<=frame.pv+1e-8)
  assert.ok(frame.rooms.every(r=>r.temp<=22))
}
for (const pv of [10,2]) {
  for (const smart of [false,true]) {
    const run = simulate(rooms,pv,15,[],smart)
    const {grid,energy,cold} = run.at(-1)
    console.log({pv,smart,grid,energy,cold,A102:run[6].rooms[1].temp})
  }
}
