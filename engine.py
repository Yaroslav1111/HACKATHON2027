"""Shared allocation policy for simulated and measured classroom states."""
from copy import deepcopy


def allocate(rooms, t, solar, base=2, smart=True):
    queue = []
    load = base
    for r in rooms:
        active = any(a <= t < b for a, b in r["lessons"])
        soon = min((a for a, _ in r["lessons"] if a > t), default=None)
        light = r.get("motion", False) or (active and (smart or t % 15 != 10))
        needs = r["temp"] < (22 if r.get("heat") else 21)
        enabled = active if smart else any(a <= t < b+30 for a, b in r["lessons"])
        heat = needs and enabled
        r.update(active=active, light=light, heat=heat, next=soon,
                 mode=("Class" if active else "Left on") if heat else "Off")
        load += light * 0.1 + heat * 1.5
        if smart and not active and needs and soon is not None and soon-t <= 30:
            queue.append(r)
    for r in sorted(queue, key=lambda x: (x["next"], x["temp"])):
        if load + 1.5 > solar + 1e-8:
            break
        r.update(heat=True, mode="Solar preheat")
        load += 1.5
    return load


def simulate(rooms, solar=10, motion=(), smart=True):
    state = deepcopy(rooms)
    for r in state:
        r["motion"] = r["id"] in motion
    grid = energy = cold = 0
    frames = []
    for t in range(0, 120, 5):
        pv = 10 if t < 15 else solar
        load = allocate(state, t, pv, smart=smart)
        grid += max(0, load-pv)/12
        energy += load/12
        cold += 5*sum(r["active"] and r["temp"] < 20 for r in state)
        frames.append(dict(t=t, pv=pv, load=load, grid=round(grid, 6),
                           energy=round(energy, 6), cold=cold, rooms=deepcopy(state)))
        for r in state:
            r["temp"] = min(22, r["temp"] + 0.85*r["heat"] - (r["temp"]-12)*0.015)
    return frames
