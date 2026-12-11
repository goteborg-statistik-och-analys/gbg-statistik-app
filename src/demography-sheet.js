import {attachSeriesInteraction} from './series-chart.js';
import {escapeXML as esc} from './core.js';
import {forecastCSV} from './forecast-exports.js';
import {animateChartEntrance} from './chart-animation.js';

const root = 'data/goteborg-jamforelse/';
const scbTable=id=>'https://statistikdatabasen2.scb.se/sv/table/'+id;
const flowTables={source:scbTable('TAB6481'),historic:scbTable('TAB5169')};
const indicators = [
  {id:'population', title:'Folkmängd', unit:'invånare', decimals:0,
    method:'SCB:s publicerade folkmängd den 31 december respektive år.',
    source:'https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__BE__BE0101__BE0101A/BefolkningCKM/'},
  {id:'growthRate',title:'Årlig befolkningsförändring',unit:'procent',decimals:2,
    method:'Publicerad folkökning i procent av föregående års folkmängd.',
    source:'https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__BE__BE0101__BE0101A/BefolkningCKM/'},
  {id:'birthRate',title:'Födelsenetto',unit:'per 1 000 invånare',decimals:2,
    method:'Antal födda minus antal döda, per 1 000 av medelfolkmängden, beräknad från folkmängden vid årets början och slut.',...flowTables},
  {id:'fertility',title:'Summerad fruktsamhet',unit:'barn per kvinna',decimals:2,
    method:'Antal barn en kvinna i genomsnitt skulle föda om årets fruktsamhet i varje ålder gällde under hela hennes fertila period. Kommuner utan publicerat värde ingår inte i median eller placering.',source:scbTable('TAB4805')},
  {id:'migration', title:'Inrikes flyttnetto', unit:'per 1 000 invånare', decimals:2,
    method:'Antal inflyttningar från andra kommuner minus antal utflyttningar till andra kommuner, per 1 000 invånare i medelfolkmängden.',
    source:'https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__BE__BE0101__BE0101J/Flyttningar97CKM/'},
  {id:'internationalRate',title:'Utrikes flyttnetto',unit:'per 1 000 invånare',decimals:2,
    method:'Antal invandringar minus antal utvandringar, per 1 000 av medelfolkmängden, beräknad från folkmängden vid årets början och slut.',...flowTables},
  {id:'meanAge',title:'Medelålder',unit:'år',decimals:1,
    method:'SCB:s publicerade medelålder för hela befolkningen.',source:scbTable('TAB637')}
].map(item=>({...item,currentNote:'SCB använder CKM från 2025.'}));

const householdSource = 'https://www.statistikdatabasen.scb.se/goto/sv/ssd/HushallT10';
const stockSource = 'https://www.statistikdatabasen.scb.se/goto/sv/ssd/BO0104T04';
const koladaSource = id => 'https://api.kolada.se/v3/kpi/' + id;
const householdIndicators = [
  {id:'singleHouseholds',title:'Andel ensamstående hushåll'},
  {id:'coupleHouseholds',title:'Andel sammanboende hushåll'}
].map(item=>({
  ...item,unit:'procent',decimals:1,source:householdSource+'CKM',historic:householdSource,
  method:'Antal hushåll av typen, med eller utan barn, som andel av SCB:s publicerade total för samtliga hushåll i kommunen den 31 december.',
  currentNote:'SCB använder CKM för hushållsstatistiken från 2025.'
}));
const housingIndicators = [
  ...householdIndicators,
  {id:'crowdedHousing',title:'Trångboddhet i flerbostadshus enligt norm 2',unit:'procent',decimals:1,
    source:koladaSource('N07907'),sourceName:'SCB via Kolada (N07907)',
    method:'Andel boende i flerbostadshus, exklusive specialbostäder, som bor fler än två personer per rum när kök och vardagsrum räknas bort. Ensamboende räknas som ej trångbodda.'},
  {id:'smallHouseShare',title:'Andel småhus i bostadsbeståndet',unit:'procent',decimals:1,source:stockSource,
    method:'Antal bostäder i småhus som andel av hela bostadsbeståndet den 31 december. Hela beståndet omfattar även specialbostäder.'},
  {id:'rentalShare',title:'Andel hyresrätter i bostadsbeståndet',unit:'procent',decimals:1,source:stockSource,
    method:'Antal bostäder med upplåtelseformen hyresrätt som andel av hela bostadsbeståndet den 31 december. Nämnaren omfattar även bostäder med okänd upplåtelseform.'}
];

const bas = 'https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__AM__AM0210__';
const statusSource = bas + 'AM0210D/ArRegArbStatus/';
const incomeSource = bas + 'AM0210D/ArRegArbStatFAT12/';
const commuteSource = bas + 'AM0210F/ArRegPend1/';
const youthSource = 'https://www.mucf.se/rapporter-och-statistik/statistik-om-unga-som-varken-arbetar-eller-studerar';
const youthMethod = 'Andel unga som under kalenderåret haft högst ett prisbasbelopp i arbetsinkomst och varken haft studiemedel, varit registrerade i utbildning eller läst mer än 60 timmar SFI. Gränspendlare exkluderas. Från 2023 innehåller uppgifterna en liten statistisk osäkerhet för att skydda enskilda personer.';
const labourIndicators = [
  {id:'employment',title:'Sysselsättningsgrad',age:'20–64 år',source:statusSource,method:'Andel sysselsatta bland folkbokförda i åldersgruppen.'},
  {id:'anchored',title:'Andel förankrade på arbetsmarknaden',age:'20–64 år',source:incomeSource,method:'Antal med arbetsrelaterad inkomst på minst 3 inkomstbasbelopp dividerat med alla folkbokförda i åldersgruppen.'},
  {id:'unemployment',title:'Arbetslöshet enligt BAS',age:'20–64 år',source:statusSource,method:'Andel arbetslösa av arbetskraften i åldersgruppen.'},
  {id:'youth16',title:'Unga som varken arbetar eller studerar',age:'16–24 år',source:youthSource,method:youthMethod+' N02797.'},
  {id:'inbound',title:'Andel inpendlare',age:'15–74 år',source:commuteSource,method:'Inpendlare dividerat med summan av alla som arbetar i kommunen.'},
  {id:'outbound',title:'Andel utpendlare',age:'15–74 år',source:commuteSource,method:'Utpendlare dividerat med summan av alla sysselsatta som bor i kommunen.'}
].map(item=>({...item,unit:'procent',decimals:1}));

const adultEducationSource='https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__UF__UF0506__UF0506B/Utbildning/';
const educationPopulation='Andel av alla folkbokförda invånare 25–64 år den 31 december. Nämnaren inkluderar invånare med okänd utbildningsnivå.';
const educationIndicators = [
  {id:'postsecondary',title:'Eftergymnasial utbildning',age:'25–64 år',source:adultEducationSource,
    method:educationPopulation+' Täljaren omfattar kortare och längre eftergymnasiala utbildningar samt forskarutbildning.'},
  {id:'presecondary',title:'Högst förgymnasial utbildning',age:'25–64 år',source:adultEducationSource,
    method:educationPopulation+' Täljaren omfattar förgymnasial utbildning kortare än nio år samt nio eller tio år.'},
  {id:'vocationalEligibility',title:'Behöriga till gymnasiets yrkesprogram',age:'Årskurs 9, hemkommun',
    source:'https://api.kolada.se/v3/kpi/N15428',sourceName:'SCB och Skolverket via Kolada',
    periodLabel:year=>(year-1)+'/'+String(year).slice(-2),
    method:'Andel elever i årskurs 9 som är behöriga till ett yrkesprogram, bland elever som fått eller skulle ha fått betyg i minst ett ämne. Elever vid internationella skolor och elever med okänd folkbokföringsadress är exkluderade.'},
  {id:'graduationFourYears',title:'Gymnasieexamen inom fyra år',age:'Gymnasiets nybörjare, hemkommun',
    source:'https://api.kolada.se/v3/kpi/N17461',sourceName:'SCB via Kolada',
    method:'Andel av gymnasiets nybörjare fyra år före det redovisade året som tagit examen inom fyra år. Introduktionsprogram ingår. Elever utan svenskt personnummer vid utbildningens början är exkluderade. IB är exkluderat i hela den visade serien (från 2021).'}
].map(item=>({...item,unit:'procent',decimals:1}));

const incomeSourceTable='https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__HE__HE0110__HE0110F/TabVX1DispInkN/';
const incomePopulation='Gäller personer i helårshushåll, där de vuxna var folkbokförda i Sverige vid både årets början och slut.';
const economyIndicators = [
  {id:'medianIncome',title:'Disponibel inkomst per konsumtionsenhet, median',unit:'tusen kronor',decimals:1,source:incomeSourceTable,
    method:'Median bland personer. Varje person tilldelas sitt hushålls disponibla inkomst efter skatt och transfereringar, inklusive kapitalvinster och justerad för hushållets storlek och sammansättning. Beloppen anges i fasta priser. '+incomePopulation},
  {id:'lowIncome',title:'Låg ekonomisk standard',unit:'procent',decimals:1,source:incomeSourceTable,
    method:'Andel personer vars disponibla inkomst per konsumtionsenhet inklusive kapitalvinster är lägre än 60 procent av rikets median. '+incomePopulation},
  {id:'socialAssistance',title:'Invånare med ekonomiskt bistånd',unit:'procent',decimals:1,
    source:'https://sdb.socialstyrelsen.se/if_ekb/val.aspx',sourceName:'Socialstyrelsen',
    method:'Andel av befolkningen som någon gång under året fick ekonomiskt bistånd. Vuxna mottagare och barn i biståndshushåll ingår. Socialstyrelsens publicerade andel används och utebliven kommunrapportering visas som saknat värde.'}
];
const lifeSource='https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__BE__BE0101__BE0101I/Medellivsl/';
const lifeMethod='Återstående medellivslängd vid födseln beräknad från dödligheten i en överlappande femårsperiod. Små kommuners värden kan variera kraftigt när få dödsfall inträffar i unga åldrar.';
const lifePeriod=year=>(year-4)+'–'+year;
const healthIndicators = [
  {id:'lifeWomen',title:'Medellivslängd vid födseln, kvinnor',unit:'år',decimals:2,source:lifeSource,periodLabel:lifePeriod,method:lifeMethod},
  {id:'lifeMen',title:'Medellivslängd vid födseln, män',unit:'år',decimals:2,source:lifeSource,periodLabel:lifePeriod,method:lifeMethod},
  {id:'sicknessDays',title:'Ohälsotal',age:'16–64 år',unit:'nettodagar per försäkrad',decimals:1,
    source:'https://www.forsakringskassan.se/statistik-och-analys/statistikdatabas#!/sjuk/ohm-ohalsotal/SJPohttal',
    sourceName:'Försäkringskassan',
    method:'Utbetalda nettodagar med sjukpenning, arbetsskadesjukpenning, rehabiliteringspenning, sjukersättning och aktivitetsersättning under tolv månader per skattad försäkrad. December används för varje år så att alla värden avser ett helt kalenderår.'}
];

function indicatorSourceName(indicator){
  return indicator.sourceName ?? (indicator.source===youthSource ? 'MUCF via Kolada' : 'SCB');
}
function setupInfoDialog(id,measures){
  const infoDialog=document.getElementById(id);
  const definitions=infoDialog.querySelector('dl');
  for(const indicator of measures){
    const term=document.createElement('dt');
    term.textContent=indicator.title+' · '+(indicator.age ?? indicator.unit);
    const definition=document.createElement('dd');
    const link=document.createElement('a');
    link.href=indicator.source;
    link.textContent=indicator.sourceName ?? (indicator.source===youthSource ? 'MUCF:s UVAS-statistik' : 'SCB:s statistiktabell');
    definition.append(indicator.method+' ',link);
    definitions.append(term,definition);
  }
  document.querySelector('[aria-controls="'+id+'"]').addEventListener('click',()=>infoDialog.showModal());
}
setupInfoDialog('demography-info',indicators);
setupInfoDialog('housing-info',housingIndicators);
setupInfoDialog('labour-info',labourIndicators);
setupInfoDialog('education-info',educationIndicators);
setupInfoDialog('economy-info',economyIndicators);
setupInfoDialog('health-info',healthIndicators);

const fmt = (n, digits) => n.toLocaleString('sv-SE', {maximumFractionDigits:digits});
const pointDetails=document.querySelector('#point-details');
function showPointDetails(point,rows,indicator,year){
  const {title,age,unit,decimals,source}=indicator;
  pointDetails.querySelector('caption').textContent=[title,age,year].filter(Boolean).join(' · ');
  pointDetails.querySelector('thead th:last-child').textContent='Värde ('+unit+')';
  const body=pointDetails.querySelector('tbody');
  body.replaceChildren(...point.indices.map(index=>{
    const row=rows[index];
    const tr=document.createElement('tr');
    const name=document.createElement('th');
    name.scope='row';
    name.textContent=row.name;
    tr.append(name);
    tr.insertCell().textContent=fmt(row.value,decimals);
    return tr;
  }));
  const link=pointDetails.querySelector('a');
  link.href=source;
  link.textContent=indicatorSourceName(indicator);
  pointDetails.scrollTop=0;
  pointDetails.showModal();
}
async function load(file){
  const res = await fetch(root + file);
  if(!res.ok) throw Error('Underlag saknas');
  return res.json();
}
function sparkline(values, description, firstYear){
  const min=Math.min(...values), span=Math.max(...values)-min;
  const points=values.map((value,i)=>{
    const x=3+100*i/(values.length-1);
    const y=span ? 26-22*(value-min)/span : 15;
    return {x,y};
  });
  const line=points.map(({x,y})=>x+','+y).join(' ');
  const dots=points.map(({x,y},i)=>`<circle data-series="0" data-year="${firstYear+i}" cx="${x}" cy="${y}" r="3" opacity="0" fill="#008391"/>`).join('');
  return `<svg viewBox="0 0 106 30" data-left="3" data-right="103" data-top="0" data-bottom="30" role="group" aria-label="${esc(description)}. Bläddra med piltangenterna."><polyline points="${line}" fill="none" stroke="#008391" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg><span class="trend-tooltip" aria-hidden="true"></span>`;
}
function render(indicator, records, exportRows, history, selectedCode){
  const {id,title,unit,method,source,decimals} = indicator;
  const firstYear=history.series[0].year, lastYear=history.series.at(-1).year;
  const periodLabel=indicator.periodLabel ?? (year=>year);
  const currentPeriod=periodLabel(lastYear);
  const trendPeriod=periodLabel(firstYear)+(indicator.periodLabel ? ' till ' : '–')+currentPeriod;
  const exportTitle=indicator.age ? title+' · '+indicator.age : title;
  const rows = records.filter(r=>Number.isFinite(r[id])).map(r=>({...r,value:r[id]})).sort((a,b)=>b.value-a.value || a.name.localeCompare(b.name,'sv'));
  rows.forEach((row,i)=>{row.rank = i && row.value===rows[i-1].value ? rows[i-1].rank : i+1;});
  const city = rows.find(r=>r.code==='1480');
  const selected=rows.find(row=>row.code===selectedCode);
  const ascending = rows.map(r=>r.value).reverse();
  function quantile(p){
    const i=(ascending.length-1)*p, lo=Math.floor(i);
    return ascending[lo]+(ascending[Math.ceil(i)]-ascending[lo])*(i-lo);
  }
  const min=ascending[0], max=ascending.at(-1), median=quantile(0.5);
  const x = value=>16+568*(value-min)/(max-min);
  const baseline = 44;
  const label = row=>row.name+' · '+fmt(row.value,decimals)+' '+unit+' · plats '+row.rank;
  // Gruppera i diagramkoordinater så att samma regel fungerar med båda enheterna.
  const bins=new Map();
  rows.forEach((row,index)=>{
    if(row===city || row===selected)return;
    const bin=Math.floor((x(row.value)-16)/14);
    if(!bins.has(bin))bins.set(bin,[]);
    bins.get(bin).push(index);
  });
  const groups=Array.from(bins.values(),indices=>{
    const first=rows[indices[0]], last=rows[indices.at(-1)];
    const count=indices.length;
    return {
      indices,
      cx:indices.reduce((sum,i)=>sum+x(rows[i].value),0)/count,
      cy:baseline,
      radius:Math.min(8,3+Math.log2(count)),
      text:count===1 ? label(first) : count+' kommuner · '+fmt(last.value,decimals)+' till '+fmt(first.value,decimals)+' '+unit
    };
  });
  const marks=groups.map(group=>
    `<circle data-point="${group.indices[0]}" cx="${group.cx}" cy="${group.cy}" r="${group.radius}" fill="#9aa8ae" role="img" aria-label="${esc(group.text)}"/>`
  ).join('');
  const diamondY=selected && Math.abs(x(city.value)-x(selected.value))<25 ? baseline-24 : baseline;
  const cityIndex=rows.indexOf(city), selectedIndex=rows.indexOf(selected);
  const individualPoint=(index,cy)=>({indices:[index],cx:x(rows[index].value),cy,radius:9,text:label(rows[index])});
  const cityPoint=individualPoint(cityIndex,baseline);
  const selectedPoint=selected ? individualPoint(selectedIndex,diamondY) : null;
  const points=[...groups,cityPoint];
  if(selectedPoint)points.push(selectedPoint);
  points.sort((a,b)=>a.cx-b.cx);
  const pointsByIndex=new Map(points.map(point=>[String(point.indices[0]),point]));
  const diamond=selectedPoint ? `<path class="comparison-marker" data-point="${selectedIndex}" transform="translate(${selectedPoint.cx} ${diamondY})" d="M0 -12L12 0 0 12 -12 0Z" stroke="white" stroke-width="1.5" role="img" aria-label="${esc(label(selected))}"/>` : '';
  const summary='Göteborg '+fmt(city.value,decimals)+' '+unit+' · Kommunmedian '+fmt(median,Math.max(1,decimals))+' · Plats '+city.rank+' av '+rows.length;
  const plot = '<rect x="'+x(quantile(.25))+'" y="27" width="'+(x(quantile(.75))-x(quantile(.25)))+'" height="34" fill="#e1e9ed"/><path d="M16 44h568" stroke="#a3afb4"/>'+
    (min<0 && max>0 ? '<path d="M'+x(0)+' 24v43" stroke="#718188" stroke-dasharray="3 3"/><text x="'+x(0)+'" y="99" text-anchor="middle">0</text>' : '')+
    '<g data-series="kommuner">'+marks+'</g><path d="M'+x(median)+' 19v50" stroke="#1f1f1f" stroke-width="2" pointer-events="none"/>'+
    `<circle class="gothenburg-marker" data-point="${cityIndex}" cx="${cityPoint.cx}" cy="${baseline}" r="9" stroke-width="4" fill="white" role="img" aria-label="${esc(cityPoint.text)}"/>`+
    diamond+'<text font-size="13" x="10" y="99">'+fmt(min,decimals)+'</text><text font-size="13" x="590" y="99" text-anchor="end">'+fmt(max,decimals)+'</text>';
  const currentMethod=indicator.currentNote ? method+' '+indicator.currentNote : method;
  for(const row of rows){
    exportRows.push([currentPeriod,exportTitle,row.code,row.name,row.value,unit,row.rank,median,source,currentMethod]);
  }
  for(const row of records.filter(r=>r[id]===null)){
    exportRows.push([currentPeriod,exportTitle,row.code,row.name,null,unit,null,median,source,'Publicerat värde saknas. '+method]);
  }
  const trend=history.series.map(row=>row[id]);
  if(trend.length!==lastYear-firstYear+1 || trend.at(-1)!==city.value || trend.some((v,i)=>!Number.isFinite(v)||history.series[i].year!==firstYear+i))throw Error('Ogiltig Göteborgsserie');
  const description='Göteborg · '+title+' · '+unit+' · '+trend.map((v,i)=>periodLabel(firstYear+i)+': '+fmt(v,decimals)).join(', ');
  history.series.slice(0,-1).forEach((row,i)=>{
    const historicalSource=id==='migration' ? history.migrationHistory : indicator.historic ?? source.replace('BefolkningCKM','BefolkningNy');
    const note=method;
    exportRows.push([periodLabel(row.year),exportTitle,city.code,city.name,trend[i],unit,null,null,historicalSource,note]);
  });
  const card=document.createElement('section');
  card.id=id;card.className='comparison-panel';
  card.classList.add('indicator-row');
  card.innerHTML=`
    <div class="indicator-grid">
      <div class="indicator-name">${title}<small>${indicator.age ? indicator.age+' · ' : ''}${unit} · ${currentPeriod}</small></div>
      <div class="indicator-value"><small>Göteborg</small>${fmt(city.value,decimals)}</div>
      <div class="indicator-trend"><small>Utveckling i Göteborg · ${trendPeriod}</small>${sparkline(trend,description,firstYear)}</div>
      <div class="indicator-value"><small>Kommunmedian</small>${fmt(median,Math.max(1,decimals))}</div>
      <div class="indicator-plot comparison-chart"><svg viewBox="0 0 600 104" data-left="10" data-right="590" tabindex="0" role="group" aria-label="${esc(title+'. '+summary+(selectedPoint ? '. '+selectedPoint.text : ''))}" aria-describedby="indicator-plot-hint" font-size="17">${plot}</svg><output class="comparison-readout" aria-live="polite"></output></div>
      <div class="indicator-rank"><small>Placering</small><strong>${city.rank}</strong> av ${rows.length}</div>
    </div>
`;
  if(selectedCode && !selected){
    const missing=document.createElement('small');
    missing.textContent=records.find(r=>r.code===selectedCode).name+' · Uppgift saknas';
    card.querySelector('.indicator-plot').append(missing);
  }
  const trendCell=card.querySelector('.indicator-trend');
  const trendRows=history.series.map(({year},i)=>({year,value:trend[i]}));
  attachSeriesInteraction(trendCell,[{name:title,isDefaultName:true,rows:trendRows}],unit,{
    formatValue:value=>fmt(value,decimals),labelForRow:row=>String(periodLabel(row.year)),
    tooltipElement:trendCell.querySelector('.trend-tooltip')
  });
  const svg=card.querySelector('.comparison-chart svg'), readout=card.querySelector('.comparison-readout');
  const initialPoint=selectedPoint ?? cityPoint;
  let active=initialPoint;
  function show(point){
    active=point;
    readout.textContent=point.text;
    svg.querySelector('[data-active]')?.remove();
    const highlight=document.createElementNS(svg.namespaceURI,'circle');
    for(const [k,v] of Object.entries({cx:point.cx,cy:point.cy,r:point.radius+2,stroke:'#1f1f1f',fill:'none','pointer-events':'none','data-active':''}))highlight.setAttribute(k,v);
    svg.append(highlight);
  }
  function reset(){
    if(pointDetails.open)return;
    active=initialPoint;
    readout.textContent='';
    svg.querySelector('[data-active]')?.remove();
  }
  svg.addEventListener('pointerleave',reset);
  for(const chart of [svg,trendCell.querySelector('svg')]){
    chart.addEventListener('pointerdown',()=>chart.classList.add('pointer-focus'));
    chart.addEventListener('keydown',()=>chart.classList.remove('pointer-focus'));
    chart.addEventListener('blur',()=>chart.classList.remove('pointer-focus'));
  }
  svg.addEventListener('blur',reset);
  svg.addEventListener('focus',()=>show(active));
  function pointFromEvent(event){
    return pointsByIndex.get(event.target.closest('[data-point]')?.dataset.point);
  }
  svg.addEventListener('pointerover',event=>{
    const point=pointFromEvent(event);
    if(point)show(point);
  });
  svg.addEventListener('click',event=>{
    const point=pointFromEvent(event);
    if(!point)return;
    svg.focus({preventScroll:true});
    show(point);
    showPointDetails(point,rows,indicator,currentPeriod);
  });
  svg.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();
      showPointDetails(active,rows,indicator,currentPeriod);
    }else if(event.key==='ArrowLeft' || event.key==='ArrowRight'){
      event.preventDefault();
      const direction=event.key==='ArrowRight' ? 1 : -1;
      const next=Math.max(0,Math.min(points.length-1,points.indexOf(active)+direction));
      show(points[next]);
    }
  });
  return card;
}
function setupPicker(records,onSelect){
  const button=document.querySelector('#compare-city');
  const panel=document.querySelector('#city-picker');
  const input=panel.querySelector('input');
  const list=panel.querySelector('select');
  const clear=document.querySelector('#clear-city');
  const choices=records.filter(row=>row.code!=='1480').sort((a,b)=>a.name.localeCompare(b.name,'sv'));
  function filter(){
    const term=input.value.trim().toLocaleLowerCase('sv');
    const matches=choices.filter(row=>row.name.toLocaleLowerCase('sv').includes(term));
    list.replaceChildren(...matches.map(row=>new Option(row.name,row.code)));
    list.selectedIndex=matches.length ? 0 : -1;
    panel.querySelector('button').disabled=!matches.length;
    panel.querySelector('output').textContent=matches.length ? '' : 'Ingen kommun matchar sökningen.';
  }
  function choose(code){
    const row=choices.find(item=>item.code===code);
    button.querySelector('span').textContent=row?.name ?? 'Jämför med kommun';
    button.classList.toggle('has-city',Boolean(row));
    clear.hidden=!row;
    if(panel.matches(':popover-open'))panel.hidePopover();
    onSelect(row?.code);
    button.classList.toggle('focus-restored',Boolean(row));
    button.focus({preventScroll:true});
  }
  // Textfält kan få :focus-visible även vid musklick.
  const controls=button.closest('.municipality-control');
  button.addEventListener('blur',()=>button.classList.remove('focus-restored'));
  controls.addEventListener('pointerdown',()=>controls.classList.add('pointer-focus'));
  controls.addEventListener('keydown',()=>controls.classList.remove('pointer-focus'));
  panel.addEventListener('toggle',event=>{
    if(event.newState==='open'){input.value='';filter();input.focus();}
  });
  input.addEventListener('input',filter);
  input.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown' && list.options.length){event.preventDefault();list.focus();}
  });
  panel.addEventListener('submit',event=>{event.preventDefault();if(list.value)choose(list.value);});
  list.addEventListener('click',event=>{if(event.target.tagName==='OPTION')choose(list.value);});
  list.addEventListener('keydown',event=>{if(event.key==='Enter' && list.value){event.preventDefault();choose(list.value);}});
  clear.addEventListener('click',()=>choose());
  button.disabled=false;
}
async function start(){
  const target=document.querySelector('#demography');
  const [context,migration,history,extra]=await Promise.all([load('context-90332dca8f43.json'),load('domestic-net-2025.json'),load('goteborg-trend-2016-2025.json'),load('demography-additions-2025.json')]);
  history.series=history.series.map(r=>({...r,...extra.history[r.year],migration:2000*r.net/(r.previous+r.population)}));
  const records=context.ranking.map(r=>{
    const net=migration.net[r.code];
    if(!Number.isInteger(net)||!(r.population>0 && r.populationPrevious>0))throw Error('Ogiltigt kommunvärde');
    const values=extra.current[r.code];
    for(const key of ['growthRate','birthRate','fertility','internationalRate','meanAge']){if(!Number.isFinite(values[key]) && !(key==='fertility' && values[key]===null))throw Error('Ogiltigt indikatorvärde');}
    return {...r,...values,migration:2000*net/(r.population+r.populationPrevious)};
  });
  if(context.year!==2025 || migration.year!==2025 || new Set(records.map(r=>r.code)).size!==290 || records.length!==290)throw Error('Fel jämförelseunderlag');
  const exportRows = [['År','Indikator','Kommunkod','Kommun','Värde','Enhet','Placering','Kommunmedian','Källa','Metod']];
  let selectedMunicipality;
  const drawAdditionalSections=[];
  function draw(selectedCode){
    selectedMunicipality=selectedCode;
    drawAdditionalSections.forEach(drawSection=>drawSection(selectedCode));
    exportRows.length=1;
    target.replaceChildren(...indicators.map(indicator=>render(indicator,records,exportRows,history,selectedCode)));
  }
  draw();
  setupPicker(records,draw);
  target.removeAttribute('aria-live');
  target.querySelectorAll('.comparison-chart svg').forEach(animateChartEntrance);
  setupDownload('demography','Demografi',exportRows,'-2025');
  await Promise.all([
    setupSection('housing','Hushåll och boende','housing.json',housingIndicators,exportRows[0]),
    setupSection('labour','Arbetsmarknad','labour-market.json',labourIndicators,exportRows[0]),
    setupSection('education','Utbildning','education.json',educationIndicators,['År eller läsår',...exportRows[0].slice(1)]),
    setupSection('economy','Ekonomi','economy.json',economyIndicators,exportRows[0]),
    setupSection('health','Hälsa','health.json',healthIndicators,['År eller period',...exportRows[0].slice(1)])
  ]);
  async function setupSection(id,title,file,measures,header){
    const section=document.getElementById(id);
    try{
      const {current,history}=await load(file);
      const sectionRecords=records.map(row=>({...row,...current[row.code]}));
      const sectionExport=[header];
      const measureSeries=measures.map(indicator=>Object.entries(history)
        .filter(([,row])=>Number.isFinite(row[indicator.id]))
        .map(([year,row])=>({...row,year:Number(year)})));
      function drawSection(selectedCode){
        sectionExport.length=1;
        const cards=measures.map((indicator,i)=>render(indicator,sectionRecords,sectionExport,{series:measureSeries[i]},selectedCode));
        section.replaceChildren(...cards);
      }
      drawSection(selectedMunicipality);
      drawAdditionalSections.push(drawSection);
      section.removeAttribute('aria-live');
      section.querySelectorAll('.comparison-chart svg').forEach(animateChartEntrance);
      setupDownload(id,title,sectionExport,'');
    }catch{section.textContent=title+' kunde inte läsas. Ladda om sidan för att försöka igen.';}
  }
}
function setupDownload(id,title,exportRows,suffix){
  const trigger=document.querySelector('#download-'+id);
  trigger.disabled=false;
  const formats=document.querySelector('#'+id+'-formats');
  formats.addEventListener('click',async event=>{
    const format=event.target.closest('button')?.value;
    if(!format)return;
    formats.hidePopover();
    trigger.focus();
    const status=document.querySelector('#'+id+'-download-status');
    status.textContent='';
    try{
      let blob;
      if(format==='csv'){
        blob=new Blob([forecastCSV(exportRows)],{type:'text/csv;charset=utf-8'});
      }else{
        const XLSX=await import('../vendor/xlsx.mjs');
        const book=XLSX.utils.book_new();
        const sheet=XLSX.utils.aoa_to_sheet(exportRows);
        sheet['!cols']=[8,22,12,22,16,20,12,16,50,80].map(wch=>({wch}));
        sheet['!autofilter']={ref:sheet['!ref']};
        XLSX.utils.book_append_sheet(book,sheet,title);
        blob=new Blob([XLSX.write(book,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      }
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='goteborg-i-jamforelse-'+title.toLowerCase()+suffix+'.'+format;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }catch{status.textContent='Filen kunde inte skapas. Försök igen.';}
  });
}
start().catch(()=>{document.querySelector('#demography').textContent='Statistiken kunde inte läsas. Ladda om sidan för att försöka igen.';});
