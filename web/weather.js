import {tr,icon,button,iconButton,hm,minute,num,unit,kwh} from './ui.js'
import {help} from './help.js'

const presets=()=>[
  [tr('Холодно','Cold'),8,60,10],
  [tr('Прохладно','Cool'),19,62,40],
  [tr('Комфортно','Mild'),25,50,10],
  [tr('Жарко','Hot'),29,55,0],
  [tr('Влажная жара','Humid heat'),29,90,0]
]
export const defaultWeather={weather:'sun',outdoor:12,humidity:55,clouds:0,cloudStart:555}
export function climateLabel(mode){
  return {heat:tr('Обогрев','Heating'),cool:tr('Охлаждение','Cooling'),pause:tr('Пауза','AC paused'),unknown:tr('По комнате','Indoor fallback')}[mode]
}
const value=n=>num(n,Number.isInteger(n)?0:1)
export function weatherPanel(s){
  const f=s.frame
  const title=tr('Погода на улице','Outdoor weather')
  const temperature=`${value(f.outdoor)} °C`
  const humidity=`${value(f.humidity)}%`
  const cloud=f.clouds==null?'':` · ${tr('Облачность','Cloud cover')} ${value(f.clouds)}%`
  const content=`<span class="weatherLabel">${tr('На улице','Outside')}</span><span class="outsideTemp">${icon('temp')}<b>${temperature}</b></span>
    <span class="outsideRH">${icon('drop')}${humidity}</span>
    <span class="climate ${f.climate}">${climateLabel(f.climate)}</span>`
  const description=`${title} · ${temperature} · ${tr('Влажность','Humidity')} ${humidity}${cloud} · ${climateLabel(f.climate)}`
  if(s.plan.live)return `<span class="outdoor" title="${description}">${content}</span>`
  return button('weather',`<span class="srOnly">${title}. </span>`+content+icon('edit'),'','outdoor',`title="${description}" aria-haspopup="dialog"`)
}

function slider(name,label,ic,current,min,max,step,suffix){
  return `<div class="weatherField">
    <label for="${name}">${icon(ic)}${label}</label>
    <div><input id="${name}" name="${name}" type="number" min="${min}" max="${max}" step="${step}" value="${current}" required>${suffix}</div>
    <input type="range" data-pair="${name}" min="${min}" max="${max}" step="${step}" value="${current}" aria-label="${label} · ${suffix}">
  </div>`
}
export function weatherDialog(s){
  return `<form id="editForm" data-op="weather">
    <div class="dialogTitle"><h2 id="dialogTitle">${tr('Погода на улице','Outdoor weather')}${help('weather')}</h2>${iconButton('close',tr('Закрыть','Close'),'close')}</div>
    <div class="weatherPresets">${presets().map(([name,t],i)=>button('forecast',`${name}<b>${t} °C</b>`,'','',`data-preset="${i}"`)).join('')}</div>
    ${slider('outdoor',tr('Температура воздуха','Air temperature'),'temp',s.outdoor,-50,60,0.1,'°C')}
    ${slider('humidity',tr('Влажность воздуха','Relative humidity'),'drop',s.humidity,0,100,1,'%')}
    ${slider('clouds',tr('Облачность','Cloud cover'),'cloud',s.clouds,0,100,1,'%')}
    <div class="cloudStart"><label for="cloudStart">${tr('Облачность с','Clouds from')}</label>
      <input type="time" id="cloudStart" name="cloudStart" value="${hm(s.cloudStart)}" required>
      ${button('allDay',tr('Весь день','All day'),'','link')}</div>
    <small>${tr('Температура и влажность заданы на сутки. Они влияют на режим кондиционера и расход при охлаждении.','Temperature and humidity apply all day. They affect AC mode and cooling demand.')}</small>
    <div id="forecast" aria-live="polite">${forecast(s.frame)}</div>
    <div id="formError" role="alert" hidden></div>
    <div class="dialogActions">${button('defaultWeather',tr('Сбросить','Reset'),'reset')}
      <button class="primary" type="submit">${tr('Применить','Apply weather')}</button></div>
  </form>`
}
function forecast(f) {
  return `<div class="forecastTop"><strong>${climateLabel(f.climate)}</strong>
    <span>${tr('Прогноз на','Preview at')} ${hm(f.minute)}</span></div>
    <div class="forecastGrid">
      <div>${tr('Солнце','Solar')}<b>${num(f.solar,2)} ${unit()}</b></div>
      <div>${tr('Из сети','Grid import')}<b>${num(f.grid,2)} ${unit()}</b></div>
      <div>${tr('За сутки','Daily load')}<b>${num(f.impact.energy,2)} ${kwh()}</b></div>
    </div>`
}
export function weatherData(form){
  const {outdoor,humidity,clouds,cloudStart}=form.elements
  return {outdoor:Number(outdoor.value),humidity:Number(humidity.value),clouds:Number(clouds.value),
    weather:Number(clouds.value)>0?'cloud':'sun',cloudStart:minute(cloudStart.value)}
}

export function bindWeather(form,simulate){
  let timer,request=0
  function update(){
    clearTimeout(timer)
    const id=++request
    const data=weatherData(form)
    const box=form.querySelector('#forecast')
    box.setAttribute('aria-busy','true')
    for(const range of form.querySelectorAll('[data-pair]')){
      range.value=form.elements[range.dataset.pair].value
    }
    form.querySelectorAll('[data-preset]').forEach(b=>{
      const [,t,h,c]=presets()[b.dataset.preset]
      b.setAttribute('aria-pressed',t===data.outdoor && h===data.humidity && c===data.clouds && data.cloudStart===0)
    })
    if(!form.checkValidity())return
    timer=setTimeout(async()=>{
      if(!form.closest('dialog')?.open)return
      try{
        const f=await simulate(data)
        if(id===request)box.innerHTML=forecast(f)
      }catch{
        if(id===request)box.textContent=tr('Прогноз пока недоступен','Forecast currently unavailable')
      }finally{if(id===request)box.setAttribute('aria-busy','false')}
    },135)
  }
  form.addEventListener('input',e=>{
    if(e.target.dataset.pair)form.elements[e.target.dataset.pair].value=e.target.value
    update()
  })
  form.addEventListener('click',e=>{
    const el=e.target.closest('[data-action]')
    if(!el)return
    const action=el.dataset.action
    if(action==='allDay')form.elements.cloudStart.value='00:00'
    else if(action==='forecast'||action==='defaultWeather'){
      const [,t,h,c]=presets()[el.dataset.preset]||[]
      const data=action==='forecast'?{outdoor:t,humidity:h,clouds:c,cloudStart:0}:defaultWeather
      for(const key of ['outdoor','humidity','clouds'])form.elements[key].value=data[key]
      form.elements.cloudStart.value=hm(data.cloudStart)
    }else return
    update()
  })
  update()
}
