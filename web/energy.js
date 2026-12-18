import {tr,icon,esc,unit,kwh,hm,num,dayOptions,dayName,button} from './ui.js'
import {weatherSwitch,summary} from './map.js'
import {weatherPanel} from './weather.js'
import {help} from './help.js'

function chart(f,habit) {
  const col=habit?4:3
  const limit=Math.max(5,Math.ceil(Math.max(...f.chart.flatMap(r=>[r[1],r[2],r[col]]))/5)*5)
  const x=t=>t/1440*900
  const y=v=>220-210*v/limit
  function points(i) {
    return f.chart.map(row=>x(row[0])+','+y(row[i])).join(' ')+' 900,'+y(f.chart.at(-1)[i])
  }
  return `<section class="panel plot">
    <div class="plotTitle"><h2>${tr('Мощность за сутки','Daily power')} · ${unit()}${help('chart')}</h2>
      <div class="legend">
        <span class="solarLine">${tr('Солнце','Solar')}</span>
        <span class="demandLine">Sunshift</span>
        <span class="baselineLine">${habit?tr('Забытый кондиционер','Forgotten AC'):tr('Аккуратный таймер','Careful timer')}</span>
      </div>
    </div>
    <div class="graph">
      <div class="ticks">${[3,2,1,0].map(n=>`<span>${num(n*limit/3,1)}</span>`).join('')}</div>
      <svg aria-label="${tr('График солнечной выработки и потребления за сутки','Solar generation and load over the day')}" role="img" viewBox="0 0 900 225" preserveAspectRatio="none">
        ${[10,80,150,220].map(py=>`<path d="M0 ${py}h900" stroke="#dfe7e4" stroke-width="1"/>`).join('')}
        <polygon points="0,220 ${points(1)} 900,220" fill="#fceec3" opacity=".75"/>
        ${[1,col,2].map(i=>`<polyline points="${points(i)}" fill="none" stroke="${['','#c78508','#007861','#6d7b96','#6d7b96'][i]}" stroke-width="${i===2?3:2}" ${i>2?'stroke-dasharray="5 4"':''} vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`).join('')}
      </svg>
      <div class="xAxis">${['00','06','12','18','24'].map(h=>`<span>${h}:00</span>`).join('')}</div>
    </div>
  </section>`
}

export function energyPage(s) {
  const f=s.frame
  const title=`<div class="pageHead"><h1>${tr('Энергия','Energy')}${help('energy')}</h1>
    <div class="tools weatherTools">${weatherPanel(s)}${s.plan.live?`<b>${dayName(f.day)}, ${hm(f.minute)}</b>`:
      `<label class="selectDay">${icon('calendar')}<select id="day" aria-label="${tr('День недели','Weekday')}">${dayOptions(s.day)}</select></label>${weatherSwitch(s)}`}
    </div></div>`
  if (s.plan.live) {
    return title+summary(s)+`<section class="panel impact"><h2>${tr('Показания устройств','Device readings')}</h2>
      ${f.rooms.map(r=>`<div class="meterLine"><strong>${esc(r.id)}</strong>
        <span>${!r.online?tr('Нет связи','Offline'):r.kwSource==='meter'?tr('Счётчик','Meter'):r.kwSource==='estimate'?tr('По номиналу','Rated estimate'):tr('Нет данных','Unknown')}</span>
        <b>${num(r.kw,3)} ${unit()}</b></div>`).join('')}
      <p>${tr('Сумма включает фоновую нагрузку здания. При отсутствии показаний общий расход не выводится.','Totals include the building base load. Missing readings suppress totals.')}</p></section>`
  }
  const m=f.impact
  const habit=s.baseline!=='timer'
  const [baseGrid,baseEnergy,baseCold]=habit?[m.habitGrid,m.habitEnergy,m.habitCold]:[m.baseGrid,m.baseEnergy,m.baseCold]
  const building=f.base*24
  const rows=[
    [tr('Из сети','Grid import'),baseGrid,m.grid,kwh()],
    [tr('Общий расход','Total electricity'),baseEnergy,m.energy,kwh()],
    [tr('Кондиционеры и свет аудиторий','Classroom AC and lights'),baseEnergy-building,m.energy-building,kwh()],
    [f.climate==='cool'?tr('Занятия при температуре выше 26 °C','Classes above 26 °C'):
      tr('Занятия при температуре ниже 20 °C','Classes below 20 °C'),baseCold,m.cold,tr('ауд.·мин','room-min')]
  ]
  const switcher=`<div class="segment baselineSwitch" role="group" aria-label="${tr('С чем сравнивать','Compare with')}">
    ${button('baselineHabit',tr('Забытый кондиционер','Forgotten AC'),'','',`aria-pressed="${habit}"`)}
    ${button('baselineTimer',tr('Аккуратный таймер','Careful timer'),'','',`aria-pressed="${!habit}"`)}</div>`
  const story=habit?tr(`Как обычно бывает сейчас: студенты включают кондиционер на первой паре, и он работает весь день, пока в ${hm(f.cleaners)} его не выключат уборщики. Одну аудиторию из ${f.missedEvery} уборщики пропускают, и там он работает всю ночь.`,
      `What usually happens today: students switch the AC on in the first class and it runs all day until the cleaners switch it off at ${hm(f.cleaners)}. The cleaners miss one room in ${f.missedEvery}, and there it runs all night.`):
    tr('Лучший случай без системы: кондиционер включают в начале пары и выключают через 30 минут после неё.','Best case without Sunshift: the AC starts at class time and is switched off 30 minutes after it.')
  return title+chart(f,habit)+`<section class="panel impact">
    <div class="plotTitle"><h2>${tr('Сравнение за сутки','Full-day comparison')}${help('compare')}</h2><span>${tr('Расчётная выработка','Estimated generation')} · ${num(m.solar,2)} ${kwh()}</span></div>
    <div class="baselineRow">${switcher}<p>${story}${f.scripted?.length?' '+tr(`Открытое при запуске окно в ${f.scripted.join(', ')} — демонстрация проверки окна, в сравнение оно не входит.`,`The window open at start in ${f.scripted.join(', ')} only demonstrates the open-window check and is left out of this comparison.`):''}</p></div>
    <div class="compare head"><span>${tr('Показатель','Measure')}</span><span>${habit?tr('Забытый кондиционер','Forgotten AC'):tr('Аккуратный таймер','Careful timer')}</span><span>Sunshift</span><span>${tr('Разница','Change')}</span></div>
    ${rows.map(([title,base,newValue,unit],index)=>{
      const d=index===3?0:2
      const diff=Number((newValue-base).toFixed(d))
      return `<div class="compare"><span>${title} · ${unit}</span><span>${num(base,d)}</span><b>${num(newValue,d)}</b><strong class="${diff<0?'positive':diff>0?'increase':''}">${diff>0?'+':''}${num(diff,d)}</strong></div>`
    }).join('')}
    ${f.climate==='pause'?`<div class="weatherImpact">${tr('Эффект паузы по погоде','Weather pause effect')} · <b>${num(m.weatherDelta,2)} ${kwh()}</b>
       ${tr('экономии за сутки относительно того же расписания с включённым автозапуском. Это отдельное сравнение.','saved versus the same schedule with automatic AC enabled. This is a separate comparison.')}</div>`:''}
    <details><summary>${tr('Расход по помещениям и допущения модели','Room energy and model assumptions')}</summary>
      ${Object.entries(m.rooms).map(([room,n])=>`<div class="meterLine"><b>${esc(room)}</b><span>${num(n,2)} ${kwh()}</span></div>`).join('')}
      <p>${tr('Все данные демонстрационные. Фоновая нагрузка здания составляет 2 кВт. При полной облачности остаётся 22% ясной выработки. Начало облачности можно задать в настройках погоды. Импорт из сети рассчитывается каждую минуту без зачёта экспорта. График показывает срезы каждые 15 минут.',
       'All data is simulated. Building base load is 2 kW. Full cloud cover leaves 22% of clear-sky output. Set the start time in the weather editor. Imports are calculated every minute without export credits. The chart samples every 15 minutes.')}</p>
      <p>${tr('Sunshift готовит аудиторию за 30 минут до занятия. Если солнечной мощности хватает на все включённые устройства, цель подготовки меняется на один градус в сторону нагрева или охлаждения. После пары кондиционер отключается, если не началась следующая подготовка.',
       'Sunshift starts 30 minutes early. When solar covers all enabled devices at rated load, the target shifts by one extra degree of heating or cooling. AC stops at the end of class unless another class or preparation window follows.')}</p>
      <p>${tr('В модели при влажности от 55 до 100% доля мощности охлаждения на осушение растёт от 0 до 25%. С открытым окном температура приближается к уличной на 6% разницы в минуту, с двумя окнами на 11,5%. Коэффициенты выбраны для демонстрации.',
       'In this model, 0 to 25% of cooling capacity removes moisture as outdoor humidity rises from 55 to 100%. Each minute, one open window closes 6% of the indoor-outdoor temperature gap and two close 11.5%. These are illustrative assumptions.')}</p>
      <p>${tr(`«Забытый кондиционер»: кондиционер включается на первой паре в аудитории и работает до обхода уборщиков в ${hm(f.cleaners)}. Каждую ${f.missedEvery}-ю аудиторию уборщики пропускают, и кондиционер работает до полуночи и дальше. Ночь до первой пары не учитывается, поэтому оценка осторожная.`,
       `"Forgotten AC": the AC starts with the first class in a room and runs until the cleaners' round at ${hm(f.cleaners)}. Every ${f.missedEvery}th room is missed and runs until midnight and beyond. The night before the first class is not counted, so the estimate is conservative.`)}</p>
      <p>${tr('«Аккуратный таймер»: кондиционер без системы включают в начале пары и оставляют на 30 минут после неё. Вручную включённый кондиционер остаётся работать до выключения или следующей пары. Без движения свет гаснет на 5 минут каждые 15 минут занятия. Минуты вне комфортной температуры во время занятий суммируются по аудиториям.',
       '"Careful timer": the AC starts at class time and stays on for 30 minutes afterwards. Manual AC stays on until switched off or taken over by the next class. Without movement the lights go out for 5 of every 15 class minutes. Minutes outside the selected comfort threshold are summed across classrooms.')}</p>
    </details></section>`
}
