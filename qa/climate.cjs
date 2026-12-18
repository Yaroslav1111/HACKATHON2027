// Climate, window lockout and maintenance flow. Called by browser.cjs with a fresh database.
const assert=require('node:assert/strict')

module.exports=async function climate(page,url){
  const by=action=>page.locator('[data-action="'+action+'"]').first()
  const explain=()=>page.innerText('.detail .explain')
  const room=id=>page.locator('.room[data-id="'+id+'"]')
  const field=name=>page.locator('#editForm [name="'+name+'"]')
  const simulated=()=>page.waitForResponse(r=>r.url().endsWith('/api/simulate'))
  const step=async n=>Promise.all([simulated(),page.click('[data-n="'+n+'"]')])
  const select=async id=>{
    await room(id).click()
    await page.waitForSelector('.room[aria-pressed=true][data-id="'+id+'"]')
  }
  async function weather(preset){
    await by('weather').click()
    await page.waitForSelector('#editForm[data-op=weather]')
    await page.click('[data-action=forecast][data-preset="'+preset+'"]')
    await Promise.all([simulated(),page.click('#editForm [type=submit]')])
    await page.waitForSelector('#editForm',{state:'hidden'})
  }
  async function reset(){
    await Promise.all([simulated(),by('reset').click()])
    await page.waitForFunction(()=>document.querySelector('#clock').value==='09:15')
  }

  await page.goto(url)
  await page.waitForSelector('.plan')

  // A positive window contact stops the AC at once; closing it restores control.
  await select('A102')
  assert.match(await page.innerText('.detail .stateList'),/Heating/)
  await Promise.all([simulated(),page.click('.pane[data-id=A102][data-pane="1"]')])
  await page.waitForSelector('.pane.opened[data-id=A102][data-pane="1"]')
  assert.match(await explain(),/Window open/)
  assert.equal(await room('A102').locator('.device.enabled').count(),0)
  await Promise.all([simulated(),page.click('.pane[data-id=A102][data-pane="1"]')])
  await page.waitForSelector('.pane[data-id=A102][data-pane="1"]:not(.opened)')
  await page.waitForFunction(()=>document.querySelector('.detail .stateList').innerText.includes('Heating'))
  console.log('PASS window contact lockout and recovery')

  // Outdoor weather selects heating, a pause band or cooling.
  await weather(3)
  await page.waitForSelector('.climate.cool')
  await page.waitForFunction(()=>document.querySelector('.detail .stateList').innerText.includes('Cooling'))
  await weather(2)
  await page.waitForSelector('.climate.pause')
  assert.match(await explain(),/Automatic AC paused/)
  await page.click('a[href="#energy"]')
  await page.waitForSelector('.weatherImpact')
  await page.click('a[href="#map"]')
  await page.waitForSelector('.plan')
  await reset()
  await page.waitForSelector('.climate.heat')
  console.log('PASS heating, cooling and weather pause')

  // Weak heating is stopped after the configured period and opens one ticket.
  await select('A102')
  await by('sensors').click()
  await page.waitForSelector('#editForm[data-op=sensors]')
  await Promise.all([simulated(),page.click('#editForm [data-action=fault]')])
  await step(10)
  assert.match(await explain(),/Checking/)
  await step(10)
  await page.waitForFunction(()=>document.querySelector('.detail .explain').innerText.includes('AC stopped'))
  await page.waitForSelector('.roomSlot.stalled .room[data-id=A102]')
  await page.waitForSelector('#ticketAlert:not([hidden])')
  await page.click('a[href="#maintenance"]')
  await page.waitForSelector('.ticket')
  assert.equal(await page.locator('.ticket').count(),1)
  assert.match(await page.innerText('.ticket'),/Heating ineffective/)
  assert.equal(await page.locator('.ticket [data-action=resolve]').count(),0,'active signal cannot be resolved')
  await page.click('.ticket [data-action=work]')
  await field('technician').fill('Shift technician')
  await page.click('#editForm [type=submit]')
  await page.waitForSelector('#editForm',{state:'hidden'})
  assert.match(await page.innerText('.ticket'),/In progress/)
  assert.match(await page.innerText('.ticket'),/Shift technician/)
  console.log('PASS stalled heating cut-off and ticket assignment')

  // Rules are validated by the server and saved with the timetable revision.
  await by('rules').click()
  await field('heatBelow').fill('30')
  await field('coolAt').fill('25')
  await page.click('#editForm [type=submit]')
  await page.waitForSelector('#formError:not([hidden])')
  await field('heatBelow').fill('18')
  await field('coolAt').fill('27')
  await field('limit').fill('4.5')
  await page.click('#editForm [type=submit]')
  await page.waitForSelector('#editForm',{state:'hidden'})
  assert.match(await page.innerText('.policyNote'),/4\.50/)
  const plan=await page.evaluate(()=>fetch('/api/plan').then(r=>r.json()))
  assert.equal(plan.rules.heatBelow,18)
  assert.equal(plan.rules.coolAt,27)
  console.log('PASS rule validation and persistence')

  // A test load above the limit opens a separate power ticket.
  await page.click('a[href="#map"]')
  await page.waitForSelector('.plan')
  await by('sensors').click()
  await field('extra').fill('6')
  await Promise.all([simulated(),page.click('#editForm [type=submit]')])
  await page.waitForSelector('.plan')
  await page.click('a[href="#maintenance"]')
  await page.waitForFunction(()=>document.querySelectorAll('.ticket').length===2)
  assert.match(await page.innerText('.maintenance'),/High power draw/)
  const tickets=await page.evaluate(()=>fetch('/api/tickets').then(r=>r.json()))
  assert.deepEqual(tickets.map(t=>t.kind).sort(),['heating','power'])
  console.log('PASS power threshold ticket')

  // Reset starts a clean simulated run, including the demo inbox.
  await page.click('a[href="#map"]')
  await page.waitForSelector('.plan')
  await reset()
  const cleared=await page.evaluate(()=>fetch('/api/tickets').then(r=>r.json()))
  assert.deepEqual(cleared,[])
  console.log('PASS reset clears demo tickets')
}
