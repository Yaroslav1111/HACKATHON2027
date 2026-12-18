// Power in kW. Each step represents five minutes.
function simulate(rooms, solar, drop, motion, smart = true) {
  const state = rooms.map(room => ({...room, heat:false}))
  const frames = []
  let grid = 0, energy = 0, cold = 0
  for (let t = 0; t < 120; t += 5) {
    const pv = t < drop ? 10 : solar
    let load = 2 // other building demand
    const queue = []
    for (const r of state) {
      r.active = r.lessons.some(([a,b]) => a <= t && t < b)
      r.next = r.lessons.find(([a]) => a > t)?.[0] ?? Infinity
      const moving = motion.includes(r.id)
      r.light = moving || (r.active && (smart || t % 15 !== 10))
      if (r.light) load += 0.1
      if (r.active && r.temp < 20) cold += 5
      const needsHeat = r.temp < (r.heat ? 22 : 21)
      r.heat = needsHeat && (smart ? r.active : r.lessons.some(([a,b]) => a <= t && t < b+30))
      r.mode = r.heat ? (r.active ? 'Class' : 'Left on') : 'Off'
      if (r.heat) load += 1.5
      if (smart && !r.active && needsHeat && r.next - t <= 30) queue.push(r)
    }
    queue.sort((a,b) => a.next-b.next || a.temp-b.temp)
    for (const r of queue) {
      if (pv + 1e-8 < load + 1.5) break
      r.heat = true
      r.mode = 'Solar preheat'
      load += 1.5
    }
    grid += Math.max(0, load-pv)/12
    energy += load/12
    frames.push({t,pv,load,grid,energy,cold,rooms:state.map(r => ({...r}))})
    for (const r of state) {
      r.temp = Math.min(22, r.temp + (r.heat ? 0.85 : 0) - (r.temp-12)*0.015)
    }
  }
  return frames
}
if (typeof module !== 'undefined') module.exports = simulate
