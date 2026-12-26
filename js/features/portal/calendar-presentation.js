/* Shared display metadata and public response links. No personal access credentials. */
(function(g){
 'use strict';
 const types=[['general','Allgemeine Probe','#326A9B'],['special','Sonderprobe','#82559C'],['lesson','Unterricht','#39765A'],['committee','Ausschusssitzung','#96652E'],['other','Weitere Termine','#566773'],['info','Kalenderinformation','#66717A'],['birthday','Geburtstag','#AF526F']].map(([id,label,color])=>({id,label,color}));
 const defaults=()=>Object.fromEntries(types.map(t=>[t.id,t.color]));
 function validate(colors){if(!colors||typeof colors!=='object'||Array.isArray(colors)||Object.keys(colors).length!==types.length||types.some(t=>!/^#[0-9a-f]{6}$/i.test(colors[t.id]||'')))throw Error('Bitte für jede Terminart eine gültige Farbe wählen.');return Object.fromEntries(types.map(t=>[t.id,colors[t.id].toUpperCase()]));}
 function key(e){return e.kind==='birthday'?'birthday':e.kind==='info'?'info':e.kind!=='probe'||['Fitness','Veranstaltung'].includes(e.attendanceType)?'other':e.attendanceType==='Unterricht'?'lesson':e.attendanceType==='Ausschuss Sitzung'?'committee':e.attendanceType==='Allgemeine Probe'?'general':e.attendanceType==='Sonderprobe'?'special':e.sessionType==='Probe'?'general':'special';}
 function style(e,colors=defaults()){
  const color=/^#[0-9a-f]{6}$/i.test(e.googleColor||'')?e.googleColor:colors[key(e)]||defaults()[key(e)],v=color.slice(1).match(/../g).map(s=>parseInt(s,16)),hex=values=>'#'+values.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
  return {accent:e.googleColor?color.toUpperCase():hex(v.map(n=>Math.min(n,175))),background:hex(v.map(n=>255*.9+n*.1)),text:'#18344C',label:['Fitness','Veranstaltung'].includes(e.attendanceType)?e.attendanceType:types.find(t=>t.id===key(e)).label};
 }
 // The annual plan has its own palette, independent of appointment type and Google.
 // Wasser uses an sRGB approximation of RAL 3000 (Feuerrot).
 const yearGroups=[['wasser','Abt. Wasser','#A72920'],['or','OR','#86552F'],['seg','SEG','#1769AD'],['abc','ABC','#278046'],['fitness','Fitness','#F5CA30'],['birthday','Geburtstag','#AF526F']].map(([id,label,color])=>({id,label,color}));
 function yearGroupKeys(names){
  const found=new Set();
  for(const name of names||[]){
   const word=String(name).toLocaleLowerCase('de-DE').trim().match(/^(ortschaftsrat|or|seg|abc|fitness)(?:$|[\s(/-])/);
   found.add(word?(word[1]==='ortschaftsrat'?'or':word[1]):'wasser');
  }
  return yearGroups.filter(group=>group.id!=='birthday'&&found.has(group.id)).map(group=>group.id);
 }
 const validYearColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
 // The full group name and the calendar abbreviation share one legend entry.
 const yearGroupLabel=name=>/^(?:or|ortschaftsrat)$/i.test(String(name).trim())?'OR':name;
 // Only fixed, already visible palette keys are returned independently of events.
 // No configured group names, member IDs or membership information are exported.
 function yearLegendColors(groups,annualPlan=false){
  const colors={};for(const base of yearGroups.filter(group=>group.id!=='birthday')){
   const configured=groups.filter(group=>base.id==='wasser'?group.general===true:yearGroupKeys([group.name])[0]===base.id),matches=configured.filter(group=>group.enabled);
   const visible=annualPlan?matches.filter(g.PortalGroups.yearPlanVisible):matches;
   if(annualPlan&&((matches.length&&!visible.length)||(!matches.length&&configured.length&&configured.every(group=>!g.PortalGroups.yearPlanVisible(group))))){colors[base.id]=null;continue;}
   const distinct=[...new Set(visible.map(group=>yearGroupDesign(group).color))];
   if(distinct.length===1)colors[base.id]=distinct[0];
  }return colors;
 }
 function configuredYearGroups(overrides){return yearGroups.map(group=>group.id!=='birthday'&&validYearColor(overrides?.[group.id])?{...group,color:overrides[group.id].toUpperCase()}:group);}
 function yearGroupStyles(keys,birthday=false,custom,overrides){
  if(birthday)return [yearGroups.at(-1)];
  if(Array.isArray(custom)){
   const safe=custom.filter(group=>group&&validYearColor(group.color)&&typeof group.label==='string'&&group.label.trim()&&group.label.length<=80&&!/[\x00-\x1f<>]/.test(group.label)).map(group=>({label:yearGroupLabel(group.label),color:group.color.toUpperCase(),...(yearGroups.some(base=>base.id===group.paletteKey&&base.id!=='birthday')?{paletteKey:group.paletteKey}:{})}));
   if(safe.length)return [...new Map(safe.map(group=>[group.label+'|'+group.color,group])).values()];
  }
  const palette=configuredYearGroups(overrides),found=palette.filter(group=>group.id!=='birthday'&&Array.isArray(keys)&&keys.includes(group.id));
  return found.length?found:[palette[0]];
 }
 function yearGroupDesign(group){
  const base=yearGroupStyles(yearGroupKeys([group.name]))[0],customColor=validYearColor(group.yearColor),abbreviation=typeof group.yearAbbreviation==='string'&&group.yearAbbreviation.trim()&&group.yearAbbreviation.length<=16&&!/[\x00-\x1f\x7f<>]/.test(group.yearAbbreviation)?group.yearAbbreviation.trim():null;
  if(!customColor&&!abbreviation)return base;
  const label=yearGroupLabel(abbreviation||(customColor?group.name:base.label));
  return {label,color:customColor?group.yearColor.toUpperCase():base.color,...(label!==base.label&&(base.id!=='wasser'||group.general===true)?{paletteKey:base.id}:{})};
 }
 function yearGroupColors(groups){
  return [...new Map(groups.map(yearGroupDesign).map(({label,color,paletteKey})=>[label+'|'+color,{label,color,...(paletteKey?{paletteKey}:{})}])).values()];
 }
 function yearLegendStyles(events,includeBirthdays=true,overrides){
  const actual=new Map(),covered=new Set();
  for(const event of events)for(const group of yearGroupStyles(event.yearGroups,event.birthday||event.kind==='birthday',event.yearGroupColors,overrides)){
   if(!includeBirthdays&&(event.birthday||event.kind==='birthday'))continue;
   if(group.paletteKey)covered.add(group.paletteKey);
   if(!actual.has(group.label))actual.set(group.label,new Map());
   actual.get(group.label).set(group.color,group);
  }
  const defaults=configuredYearGroups(overrides).filter(group=>(includeBirthdays||group.id!=='birthday')&&overrides?.[group.id]!==null);
  return [...defaults.flatMap(group=>{const used=actual.get(group.label);actual.delete(group.label);return used?[...used.values()]:covered.has(group.id)?[]:[group];}),...[...actual.values()].flatMap(colors=>[...colors.values()])];
 }
 function plain(value,max=4000){
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return String(value||'').replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,'').replace(/<\s*(?:br|\/p|\/div|\/li)\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(all,k)=>{if(k[0]!=='#')return entities[k.toLowerCase()]||all;const n=parseInt(k.slice(k[1]?.toLowerCase()==='x'?2:1),k[1]?.toLowerCase()==='x'?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').replace(/\r\n?/g,'\n').trim().slice(0,max);
 }
 // Optional, explicit Google description controls. Never infer control values from prose.
 function instructions(value){
  const fields={},issues=[],note=[];
  for(const line of plain(value).split('\n')){
   const match=/^\s*(Terminart|Gruppen?|Kleidung|Freigabe|Mindestteilnahme)\s*:\s*(.*?)\s*$/i.exec(line);
   if(!match){note.push(line);continue;}
   const key=/^gruppe/i.test(match[1])?'group':({terminart:'type',kleidung:'clothing',freigabe:'release',mindestteilnahme:'minimumParticipation'})[match[1].toLocaleLowerCase('de')];
   if(Object.hasOwn(fields,key))issues.push('Die Angabe '+match[1]+' ist mehrfach vorhanden.');
   fields[key]=match[2];if(!match[2])issues.push('Die Angabe '+match[1]+' ist leer.');
  }
  const names={'fitness':'Fitness','probe':'Allgemeine Probe','allgemeine probe':'Allgemeine Probe','sonderprobe':'Sonderprobe','unterricht':'Unterricht','ausschusssitzung':'Ausschuss Sitzung','ausschuss sitzung':'Ausschuss Sitzung','veranstaltung':'Veranstaltung','weitere termine':'other','sonstiges':'other','information':'info','info':'info'};
  if(fields.type!==undefined){const type=names[fields.type.toLocaleLowerCase('de')];if(!type)issues.push('Unbekannte Terminart: '+fields.type);fields.type=type||null;}
  if(fields.clothing?.length>120)issues.push('Kleidung darf höchstens 120 Zeichen enthalten.');
  if(fields.release!==undefined){const word=fields.release.toLocaleLowerCase('de');if(!['ja','nein'].includes(word))issues.push('Freigabe muss Ja oder Nein sein.');fields.release=word==='ja';}
  if(fields.minimumParticipation!==undefined){
   const value=fields.minimumParticipation,minimum=Number(value),valid=/^\d{1,3}$/.test(value)&&minimum>=1&&minimum<=500;
   if(!valid)issues.push('Mindestteilnahme muss eine ganze Zahl von 1 bis 500 sein.');
   fields.minimumParticipation=valid?minimum:null;
  }
  return {fields,issues,note:note.join('\n').trim()};
 }
 function responseLink(id){if(!/^[A-Za-z0-9_-]{43}$/.test(id||''))throw Error('Ungültiger Kalendertermin.');return 'https://ffw-wasser.github.io/home/termin.html?event='+id;}
 function withResponseLink(description,id){
  const url=responseLink(id),text=String(description||'');
  if(text.split(url).slice(1).some(rest=>!rest||/^[\s<>"']/.test(rest)))return text;
  // Prefix only. Google notes, HTML and add-on suffix markers stay byte-for-byte intact.
  const next=(/<[^>]+>/.test(text)?'<p>H₂O-Rückmeldung: <a href="'+url+'">Zu- oder absagen in H₂O</a></p>':'H₂O-Rückmeldung: '+url+'\n\n')+text;
  if(next.length>4000)throw Error('Die Google-Beschreibung ist für den zusätzlichen Rückmeldelink zu lang. Bitte dort zuerst Platz schaffen.');
  return next;
 }
 function reminderResult(result){
  let text=result.accepted+' Handy-Mitteilungen angenommen · '+result.failed+' fehlgeschlagen'+(result.remaining?' · Versand bitte fortsetzen.':'.');
  const labels={ios:'iPhone-App',android:'Android-App',web:'Web-App'},reasons={NotConfigured:'Mitteilungsdienst nicht eingerichtet',AuthorizationFailed:'Anmeldung beim Push-Dienst fehlgeschlagen',TimeoutError:'Zeitüberschreitung',AbortError:'Zeitüberschreitung',unknown:'Unbekannter Verbindungsfehler'};
  for(const failure of Array.isArray(result.failures)?result.failures:[]){
   if(!labels[failure.transport]||!Number.isSafeInteger(failure.count)||failure.count<1)continue;
   const code=failure.reason||failure.error,detail=[Number.isInteger(failure.httpStatus)?'HTTP '+failure.httpStatus:'',code?(reasons[code]||code):''].filter(Boolean).join(' · ');
   text+=' '+labels[failure.transport]+': '+(detail||'Versand fehlgeschlagen')+' ('+failure.count+' '+(failure.count===1?'Gerät':'Geräte')+').';
  }
  return text;
 }
 const staffingRoles={
  GF:['Gruppenführer','Gruppenführer'],
  Maschinist:['Maschinist','Maschinisten'],
  TF:['Truppführer','Truppführer'],
  Melder:['Melder','Melder'],
  AGT:['Atemschutzgeräteträger','Atemschutzgeräteträger']
 };
 const tacticalPostLabels={
  Reserve:['Reserve','Reserve'],
  ATF:['Angriffstruppführer','Angriffstruppführer'],
  ATM:['Angriffstruppmann','Angriffstruppleute'],
  WTF:['Wassertruppführer','Wassertruppführer'],
  WTM:['Wassertruppmann','Wassertruppleute'],
  STF:['Schlauchtruppführer','Schlauchtruppführer'],
  STM:['Schlauchtruppmann','Schlauchtruppleute']
 };
 function crewRoleLabel(role,count=1){return (staffingRoles[role]||tacticalPostLabels[role])[count===1?0:1];}
 function crewAssignmentParts({role,requirement,vehicle,withoutBreathing}){
  return {
   role:crewRoleLabel(role)+(requirement?' ('+crewRoleLabel(requirement)+')':''),
   vehicle,
   withoutBreathing:withoutBreathing??(['ATF','ATM','WTF','WTM'].includes(role)&&requirement!=='AGT')
  };
 }
 function crewAssignmentLabel(assignment){
  const {role,vehicle,withoutBreathing}=crewAssignmentParts(assignment);
  return role+(vehicle?' am '+vehicle:'')+(withoutBreathing?' · ohne Atemschutz':'');
 }
 function ownRoleText(event){
  return event.status==='yes'&&event.participation?.ownRole?'Für dich vorgesehen · '+crewAssignmentLabel(event.participation.ownRole):'';
 }
 function staffingText({confirmed,minimum,goal}){
  const shortage=level=>{
   const roles=level.missing.map(({role,count})=>count+' '+crewRoleLabel(role,count));
   const roleCount=level.missing.reduce((sum,{count})=>sum+count,0);
   const additional=Math.max(0,level.shortfall-roleCount);
   if(additional)roles.push(additional+(roleCount?' weitere':'')+(additional===1?' Zusage':' Zusagen'));
   const verb=roleCount+additional===1?'fehlt':'fehlen';
   return verb+' noch '+roles.join(', ');
  };
  const count=confirmed+(confirmed===1?' Zusage':' Zusagen');
  if(!minimum.ready)return count+' · '+(goal?'Für die Staffel ':'Es ')+shortage(minimum);
  if(goal&&!goal.ready)return 'Staffel möglich · Für die Gruppe '+shortage(goal);
  return (goal?'Gruppe möglich':'Mindestbesetzung erreicht')+' · Weitere Zusagen willkommen';
 }
 function participationText(participation,requestReply=false){
  if(!participation)return '';
  if(participation.minimum)return staffingText(participation);
  const {confirmed,required,maximum,state}=participation;
  const label={pending:'Findet nur bei genügend Zusagen statt',ready:'Mindestzahl erreicht',confirmed:'Findet statt',cancelled:'Fällt aus'}[state];
  if(!label)return '';
  const count=confirmed+(confirmed===1?' Zusage':' Zusagen')+' · mindestens '+required+' nötig';
  if(maximum&&(state==='pending'||state==='ready')&&confirmed>=maximum)return 'Ausgebucht · '+confirmed+' von '+maximum+' Plätzen belegt';
  const free=maximum&&['pending','ready'].includes(state)?' · '+(maximum-confirmed)+(maximum-confirmed===1?' Platz frei':' Plätze frei'):'';
  const invitation=requestReply&&state==='ready'?' · Bitte gib noch deine Rückmeldung ab.':'';
  return label+' · '+count+free+invitation;
 }
 function widgetEvents(events,now=Date.now()){
  const upcoming=events.filter(event=>event.end>now&&event.participation?.state!=='cancelled').sort((a,b)=>a.start-b.start);
  const first=upcoming[0];
  const preferred=first?.canReply===false&&upcoming.find(event=>event.canReply===true&&event.start<first.end&&event.end>first.start);
  return (preferred?[preferred,...upcoming.filter(event=>event!==preferred)]:upcoming).slice(0,3);
 }
 g.CalendarPresentation={staffingRoles,crewRoleLabel,crewAssignmentParts,crewAssignmentLabel,ownRoleText,widgetEvents,participationText,reminderResult,responseLink,withResponseLink,types,defaults,validate,key,style,yearGroups,yearGroupKeys,yearGroupStyles,yearGroupDesign,yearGroupColors,yearLegendColors,yearLegendStyles,plain,instructions,isInfo:title=>/^\s*INFO\s*:/i.test(String(title||''))};
})(globalThis);
