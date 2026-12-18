const aedes=require('aedes')()
const net=require('node:net')
const readline=require('node:readline')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const broker=net.createServer(aedes.handle)
async function main(){
  broker.listen(0,'127.0.0.1')
  await once(broker,'listening')
  const ui=process.argv.includes('--ui')
  const child=spawn('python',['mqtt_check.py'],{
    env:{...process.env,TEST_MQTT_PORT:String(broker.address().port),TEST_LIVE_UI:ui?'1':''},
    stdio:['pipe','pipe','inherit'],windowsHide:true
  })
  const exited=once(child,'exit')
  const lines=readline.createInterface(child.stdout)
  let browser,seen=false
  try{
    for await (const line of lines) {
      console.log(line)
      if(!line.startsWith('http://127.0.0.1:')) continue
      browser=await require('playwright-core').chromium.launch({channel:'chrome',headless:true})
      const page=await browser.newPage({viewport:{width:1350,height:820}})
      page.setDefaultTimeout(5500)
      await page.goto(line+'/?lang=en')
      await page.waitForFunction(()=>document.querySelector('.detail')?.innerText.includes('20.2'))
      const detail=await page.innerText('.detail')
      assert.match(detail,/AC remote/)
      assert.match(detail,/Meter/)
      assert.match(detail,/0.62/)
      assert.match(detail,/Command/)
      assert.match(detail,/49%/)
      assert.match(await page.innerText('.outdoor'),/65%/)
      assert.equal(await page.locator('.pane.readonly').count(),2)
      assert.equal(await page.locator('#time,[data-action=motion],[data-action=weather],[data-action=window]').count(),0)
      await page.screenshot({path:'test-results/live.png',fullPage:true})
      await page.click('a[href="#schedule"]')
      await page.click('[data-action=editLesson]')
      await page.fill('[name=title]','Test edit')
      await page.click('[type=submit]')
      await page.waitForFunction(()=>document.querySelector('.records')?.innerText.includes('Test edit'))
      await page.click('a[href="#map"]')
      await page.waitForSelector('.room.manual')
      seen=true
      console.log('PASS real broker → browser → edit → refreshed live map')
      child.stdin.end('done\n')
    }
    const [code]=await exited
    assert.equal(code,0)
    if(ui) assert.ok(seen)
  }finally{
    if(child.exitCode===null) child.kill()
    await browser?.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  aedes.close()
  broker.close()
})
