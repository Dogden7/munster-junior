import {createHash} from 'node:crypto';
const DAY=86400000;
const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
const daystamp=d=>d.toISOString().slice(0,10).replace(/-/g,'');
const escapeText=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'');
function fold(line){const rows=[];let current='';for(const ch of line){if(Buffer.byteLength(current+ch)>75){rows.push(current);current=' '+ch}else current+=ch}rows.push(current);return rows.join('\r\n ' ).replace(/\r\n  /g,'\r\n ')}
export function calendarEvent(params,now=new Date()){
 const title=(params.get('title')||'').trim(),venue=(params.get('venue')||'').trim(),raw=params.get('start')||'';
 if(!title||title.length>140||venue.length>140||raw.length>40)throw Error('Invalid event details');
 const allDay=/^\d{4}-\d{2}-\d{2}$/.test(raw);
 const reminder=params.get('reminder')||'none';
 if(!['none','15','30','60','1440'].includes(reminder))throw Error('Invalid reminder');
 if(!allDay&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(raw))throw Error('Invalid start time');
 const start=new Date(raw);
 if(!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==raw.slice(0,10))throw Error('Invalid start date');
 const end=new Date(start.getTime()+(allDay?DAY:2*3600000));
 const uid=createHash('sha256').update(JSON.stringify([title,raw,venue])).digest('hex').slice(0,32)+'@munster-rugby-hub';
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Munster Rugby Supporter Hub//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp(now),
 allDay?'DTSTART;VALUE=DATE:'+daystamp(start):'DTSTART:'+stamp(start),
 allDay?'DTEND;VALUE=DATE:'+daystamp(end):'DTEND:'+stamp(end),
 'SUMMARY:'+escapeText(title+(allDay?' (kick-off TBC)':'')),'LOCATION:'+escapeText(venue),
 'DESCRIPTION:'+escapeText(allDay?'Kick-off time not confirmed. Check the official match centre before travelling.':'Check the official match centre before travelling.'),
 ...(!allDay&&reminder!=='none'?['BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT'+reminder+'M','DESCRIPTION:'+escapeText(title+' kicks off soon'),'END:VALARM']:[]),
 'END:VEVENT','END:VCALENDAR'];
 return lines.map(fold).join('\r\n')+'\r\n';
}

export {stamp,daystamp,fold,escapeText};
