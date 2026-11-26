const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  radar:'<circle cx="12" cy="12" r="9"/><path d="M12 8a4 4 0 1 0 4 4m-4 0 7-7"/><circle cx="12" cy="12" r="1"/>',
  bookmark:'<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4z"/>',
  archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8m-10 4h6"/>',
  tools:'<path d="m14 6 4 4m-2-6 4 4L8 20l-5 1 1-5L16 4zM4 4l5 5m6 6 5 5m-2-6 3 3M4 7l3-3"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  book:'<path d="M12 6c-2-2-6-3-9-2v15c3-1 7 0 9 2 2-2 6-3 9-2V4c-3-1-7 0-9 2v15"/>',
  sparkles:'<path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM5 15l.8 2.2L8 18l-2.2.8L5 21l-.8-2.2L2 18l2.2-.8zm14-2 1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  chevronRight:'<path d="m9 18 6-6-6-6"/>',arrowRight:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  arrowUpRight:'<path d="M7 17 17 7M7 7h10v10"/>',plus:'<path d="M12 5v14M5 12h14"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>',
  file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 13h8m-8 4h6"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2z"/>',
  camera:'<path d="M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  check:'<path d="m5 12 5 5L20 7"/>',shield:'<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
  activity:'<path d="M3 12h4l3-7 4 14 3-7h4"/>'
};
const icon = name => '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] || icons.file) + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (query,base=document) => base.querySelector(query);
const view = $('#view');
const dialog = $('#dialog');
const nav = [
  ['overview','Overview','grid'],['domains','Domain Scanner','radar'],['watch','Watchlist','bookmark'],
  ['archive','Snapshot Archive','archive'],['studio','Studio','tools'],['published','Publications','globe'],['guide','Methodology','book']
];
const defaults = {reports:{}, watch:{}, projects:{}, published:{}};
function restoreState() {
  try { return {...defaults,...JSON.parse(localStorage.getItem('aiwebback:v1') || '{}')}; } catch { return {...defaults}; }
}
const state = restoreState();
let config = {rewrite:false,publish:false}, toastTimer, filter = {query:'',status:'all'}, chosenPage = {}, openDialog = '';
const scans = new Map();
const recoveries = new Set();
const edits = new Map();

const samples = [
  {domain:'fieldnotes.example',label:'Field Notes',category:'Nature and fieldwork',icon:'compass',color:'',status:'inactive',score:92,count:126,year:'2018',demo:true},
  {domain:'repairmanual.example',label:'Repair Handbook',category:'Practical guides',icon:'tools',color:'sand',status:'parked',score:86,count:84,year:'2020',demo:true},
  {domain:'cityatlas.example',label:'City Atlas',category:'Local history',icon:'globe',color:'blue',status:'pending',score:74,count:51,year:'2016',demo:true},
  {domain:'pixelhandbook.example',label:'Pixel Art Archive',category:'Graphics and tools',icon:'layers',color:'purple',status:'inactive',score:68,count:32,year:'2019',demo:true}
];
const demoPages = [
  {path:'/',title:'Field Notes',ts:'20180914093000',original:'',blocks:[
    {tag:'h1',text:'Field Notes'},{tag:'p',text:'A short guide to documenting what you see outdoors. These methods work with everyday materials and require no special equipment.'},
    {tag:'h2',text:'How to start observing'},{tag:'p',text:'Record the date, location, weather, and approximate time. Include details about the surroundings so you can revisit your notes and verify what you observed.'},
    {tag:'h2',text:'Fieldwork resources'},{tag:'p',text:'The Field Journal includes a short template for walks, expeditions, and repeat visits to the same site.'}
  ]},
  {path:'/journal',title:'Field Journal',ts:'20180914100000',original:'',blocks:[
    {tag:'h1',text:'Field Journal'},{tag:'p',text:'Record features that will help you identify the species later. For plants, note leaf shape, leaf arrangement, and habitat.'},
    {tag:'h2',text:'Journal fields'},{tag:'pre',text:'Date and time\nLocation\nWeather conditions\nSubject\nIdentifying features'}
  ]}
];
const demoProject = {id:'demo',domain:'fieldnotes.example',name:'Field Notes',demo:true,pages:demoPages};
const statuses = {
  inactive:['Unreachable','red'],parked:['Parked','amber'],pending:['Expiry watch','amber'],
  active:['Active','green'],missing:['Homepage missing','red'],redirect:['Redirect','blue'],unknown:['Unknown',''],potential:['No RDAP record','blue']
};
const dnsLabels = {resolved:'Records found',nxdomain:'NXDOMAIN',no_records:'No A, AAAA, or NS records',unavailable:'No response'};
const rdapLabels = {registered:'Registered',pending:'Transitional status',not_found:'Record not found',unsupported:'Registry lookup unavailable',unavailable:'No response'};
const httpLabels = {active:'Page responds',redirect:'Redirect',parked:'Parking detected',missing:'Page missing',blocked:'Access restricted',error:'Server error',unavailable:'No response',unchecked:'No public IP'};
const scoreLabels = [['root','Homepage',25],['paths','Pages found',45],['recency','Snapshot recency',20],['consistency','Nested sections',10]];
const dateFormatter = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/Moscow'});
const day = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date); };
const archiveDateFormatter = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'});
const archiveDay = value => {
  if (!value || !/^\d{14}$/.test(value)) return '—';
  const date = new Date(value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+'T00:00:00Z');
  return Number.isNaN(date.getTime()) ? '—' : archiveDateFormatter.format(date);
};
const pageCount = count => count + (count === 1 ? ' page' : ' pages');
const archiveLink = (ts,original) => 'https://web.archive.org/web/' + ts + '/' + original;
const calendarLink = domain => 'https://web.archive.org/web/*/' + encodeURI(domain) + '/*';
const pathOf = value => {try {return new URL(value).pathname;} catch {return '/';}};
const pill = (label,color='') => '<span class="pill '+color+'"><i></i>'+esc(label)+'</span>';
const button = (text,action,options={}) => '<button type="button" class="button button-'+(options.theme || 'light')+'" data-action="'+action+'" '+(options.attrs || '')+'>'+(options.icon ? icon(options.icon) : '')+esc(text)+'</button>';
const external = (label,url,theme='light') => '<a class="button button-'+theme+'" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+icon('arrowUpRight')+'</a>';
const panelHead = (title,sub='',right='') => '<header class="panel-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>'+right+'</header>';
const empty = (name,title,sub,action='') => '<div class="empty"><span>'+icon(name)+'</span><strong>'+esc(title)+'</strong><p>'+esc(sub)+'</p>'+action+'</div>';
const intro = (kicker,title,sub,right='') => '<div class="intro"><div><div class="kicker"><i class="live-dot"></i>'+esc(kicker)+'</div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+right+'</div>';
const routeLink = (title,hash,theme='light',ico='') => '<a class="button button-'+theme+'" href="#'+hash+'">'+(ico?icon(ico):'')+esc(title)+'</a>';
const domainRoute = domain => 'domain/' + encodeURIComponent(domain);
const studioRoute = id => 'studio/' + encodeURIComponent(id);
const statusOf = report => {
  if (report.http.status === 'active') return 'active';
  if (report.http.status === 'parked') return 'parked';
  if (report.http.status === 'redirect') return 'redirect';
  if (report.rdap.status === 'pending') return 'pending';
  if (report.rdap.status === 'not_found' && report.dns.status === 'nxdomain') return 'potential';
  if (report.dns.status === 'nxdomain' || report.http.status === 'unavailable') return 'inactive';
  if (report.http.status === 'missing') return 'missing';
  return 'unknown';
};
function actualRows() {
  return Object.values(state.reports).map(report=>({domain:report.domain,category:'Live scan',icon:'globe',color:'',status:statusOf(report),score:report.score?.total,count:report.archive.pages.length,year:report.archive.pages[0]?.ts.slice(0,4),report}));
}
function save() {
  try { localStorage.setItem('aiwebback:v1',JSON.stringify(state)); return true; }
  catch { notify('Browser storage is full. Changes will be available until you reload.'); return false; }
}
function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toast.classList.remove('visible'),3900);
}
async function api(path,input) {
  const response = await fetch('/api/'+path,input === undefined ? {} : {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
  const result = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(result.error || 'The service is temporarily unavailable.');
  return result;
}
function route() {
  const [section,argument=''] = location.hash.slice(1).split('/');
  try { return [section || 'overview',decodeURIComponent(argument)]; } catch { return ['overview','']; }
}
function to(hash) {
  if (location.hash === '#'+hash) render(); else location.hash = hash;
}

function artwork() {
  return '<div class="hero-art" aria-hidden="true"><svg viewBox="0 0 520 242" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="orbit" x1="0" x2="1"><stop offset="0%" stop-color="#88ab7a" stop-opacity="0"/><stop offset="60%" stop-color="#aed58b"/><stop offset="100%" stop-color="#d5fb9c"/></linearGradient><radialGradient id="glow"><stop offset="0%" stop-color="#83ba5b" stop-opacity=".28"/><stop offset="100%" stop-color="#83ba5b" stop-opacity="0"/></radialGradient><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line y2="5" stroke="#c4ee95" stroke-width="1" opacity=".2"/></pattern></defs><circle cx="344" cy="119" r="126" fill="url(#glow)"/><g class="graphic-orbit"><ellipse cx="344" cy="119" rx="106" ry="106"/><ellipse cx="344" cy="119" rx="87" ry="87" stroke-dasharray="2 4"/><ellipse cx="344" cy="119" rx="61" ry="87"/><ellipse cx="344" cy="119" rx="30" ry="87"/><ellipse cx="344" cy="119" rx="87" ry="63"/><ellipse cx="344" cy="119" rx="87" ry="31"/><path d="M238 119h212M344 13v212"/></g><path d="M234 161c34 38 173 24 240-29 38-31 30-63-15-73" fill="none" stroke="url(#orbit)" stroke-width="1.3"/><path d="M193 160c45 30 137 34 233-10 34-16 68-45 75-64" fill="none" stroke="#9ec386" stroke-opacity=".5" stroke-dasharray="2 4"/><circle cx="260" cy="172" r="3" fill="#a9d48a"/><circle cx="459" cy="59" r="3" fill="#b2db95"/><circle cx="474" cy="132" r="4" fill="#d0fa92"/><circle cx="474" cy="132" r="8" fill="none" stroke="#c1e99a" opacity=".45"/><path d="M181 63h50l16 17m222 79 13 13h19M217 193h63l18-16" stroke="#9dbb96" opacity=".68" fill="none"/><text x="181" y="56" class="graphic-text">CAPTURE / 01</text><text x="380" y="188" class="graphic-highlight">REBUILD / READY</text><text x="213" y="208" class="graphic-text">WEB MEMORY</text><g transform="translate(292 77)"><rect x="6" y="7" width="105" height="76" rx="8" fill="#142f24" stroke="#6e996b" opacity=".82"/><rect width="105" height="76" rx="8" fill="#244633" stroke="#bcdf9a"/><path d="M0 18h105" stroke="#9db88f" opacity=".65"/><circle cx="10" cy="9" r="1.7" fill="#c9f58f"/><circle cx="17" cy="9" r="1.7" fill="#a0bd91"/><circle cx="24" cy="9" r="1.7" fill="#7f9a77"/><rect x="11" y="28" width="33" height="34" rx="3" fill="url(#hatch)" stroke="#84ad75" opacity=".8"/><path d="M54 31h37M54 39h26M54 47h37M54 55h19M54 63h32" stroke="#a1bd92" stroke-opacity=".8" stroke-linecap="round"/></g><path d="M327 127h-22m0 0 6-6m-6 6 6 6" stroke="#d1fc82" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg></div>';
}

function table(rows,foot='') {
  if (!rows.length) return empty('search','No matching domains','Change the filter or run a scan.');
  return '<div class="table-wrap"><table><thead><tr><th>Domain</th><th>Status</th><th>Recovery score</th><th>Pages</th><th aria-label="Open"></th></tr></thead><tbody>'+
  rows.map(row=>'<tr><td><a class="domain-button" href="#'+domainRoute(row.domain)+'"><span class="domain-logo '+row.color+'">'+icon(row.icon)+'</span><span>'+esc(row.domain)+'<small>'+esc(row.category)+'</small></span></a></td><td>'+pill(...statuses[row.status])+'</td><td class="score-cell">'+(row.score ?? '—')+(row.score == null ? '' : ' <span>/ 100</span>')+'</td><td>'+(row.count || '—')+'</td><td><a class="row-arrow" href="#'+domainRoute(row.domain)+'" aria-label="Open '+esc(row.domain)+'">'+icon('arrowRight')+'</a></td></tr>').join('')+
  '</tbody></table></div>'+(foot?'<div class="table-footer">'+esc(foot)+'</div>':'');
}

function overview() {
  const rows = actualRows();
  const activeProjects = Object.values(state.projects);
  const metrics = [
    ['Domains scanned',rows.length,'DNS, RDAP, and HTTP results','radar',''],
    ['On watchlist',Object.keys(state.watch).length,'Domains to recheck','bookmark','sand'],
    ['In the studio',activeProjects.length,'Restoration drafts','tools','blue'],
    ['Published',Object.keys(state.published).length,'Restored projects','send','purple']
  ];
  const steps = [['Find a domain','DNS, HTTP, and registration','domains'],['Assess the archive','Snapshots and page coverage','archive'],['Restore','Import and edit','studio'],['Publish','Private link or ZIP','published']];
  return intro('Restoration workspace','Web Restoration Studio','Find a useful site, check its history, and rebuild it for the web.','<span class="date-chip">'+icon('calendar')+day(new Date())+'</span>')+
    '<section class="hero"><div class="hero-copy"><div class="hero-label"><i class="live-dot"></i> Digital preservation</div><h2>Bring useful websites<br><span>back online.</span></h2><p>Check a domain, find its pages in the Wayback Machine, and restore the material worth keeping.</p><div class="hero-buttons">'+button('Scan a domain','new-scan',{theme:'lime',icon:'radar'})+routeLink('Explore a demo',studioRoute('demo'),'quiet','arrowUpRight')+'</div></div>'+artwork()+'</section>'+
    '<section class="metrics" aria-label="Workspace metrics">'+metrics.map(([title,value,note,ico,color])=>'<article class="metric"><div class="metric-head"><span>'+title+'</span><span class="metric-icon '+color+'">'+icon(ico)+'</span></div><div class="metric-number">'+value+'</div><p class="metric-note">'+note+'</p></article>').join('')+'</section>'+
    '<div class="dashboard-grid"><section class="panel">'+panelHead(rows.length?'Scanned domains':'Example candidates',rows.length?'Recent scans in your workspace':'Demo data', '<a class="panel-link" href="#domains">All domains '+icon('arrowRight')+'</a>')+table(rows.length?rows.slice(-4).reverse():samples,rows.length?'The recovery score reflects the Wayback pages found in the scan.':'These examples show what a domain scan looks like.')+'</section>'+
    '<section class="panel">'+panelHead('Restoration workflow','Four steps from discovery to publication')+'<ol class="steps">'+steps.map(([title,sub,href],i)=>'<li><span class="step-no">0'+(i+1)+'</span><span class="step-text"><strong>'+title+'</strong><small>'+sub+'</small></span><a href="#'+href+'" aria-label="'+title+'">'+icon('chevronRight')+'</a></li>').join('')+'</ol></section></div>';
}

function filteredRows() {
  return [...actualRows().reverse(),...samples].filter(item=>(filter.status === 'all'||(filter.status === 'demo' ? item.demo : item.status === filter.status))&&[item.domain,item.category,item.label].join(' ').toLowerCase().includes(filter.query.toLowerCase()));
}
function domains() {
  return intro('Discovery','Domain Scanner','Scan domains individually or in batches and compare their live status with archive coverage.',button('New scan','new-scan',{theme:'dark',icon:'plus'}))+
  '<section class="panel">'+panelHead('Domain candidates','Your scans and demo domains')+
  '<div class="toolbar"><input type="search" id="domain-filter" placeholder="Filter by domain" aria-label="Filter by domain" value="'+esc(filter.query)+'"><select id="status-filter" aria-label="Status"><option value="all">All statuses</option>'+Object.entries(statuses).map(([key,[label]])=>'<option value="'+key+'" '+(filter.status===key?'selected':'')+'>'+label+'</option>').join('')+'<option value="demo" '+(filter.status==='demo'?'selected':'')+'>Demo only</option></select></div><div id="domain-table">'+table(filteredRows())+'</div></section>';
}
function captureList(report) {
  const captures = report.archive.pages;
  const domain = report.domain;
  const project = Object.values(state.projects).find(item=>item.domain === domain);
  return (report.archive.partial ? '<p class="status-line warning">Wayback returned partial results. Check the calendar for more pages and dates.</p>' : '')+
    (captures.length ? '<ul class="capture-list">'+captures.map(({original,ts},i)=>'<li class="capture"><div><strong>'+esc(pathOf(original))+'</strong><small>'+archiveDay(ts)+' · '+esc(new URL(original).hostname)+'</small></div><div class="capture-actions"><a class="icon-button" href="'+esc(archiveLink(ts,original))+'" target="_blank" rel="noopener noreferrer" aria-label="Open snapshot">'+icon('arrowUpRight')+'</a>'+button(project?.pages.some(page=>page.path===pathOf(original))?'Reimport':'Restore','recover',{attrs:'data-domain="'+esc(domain)+'" data-index="'+i+'"'})+'</div></li>').join('')+'</ul>' : '<p class="status-line warning">'+(report.archive.status==='empty'?'Wayback returned no HTML snapshots for this domain.':'Wayback could not complete the lookup. You can enter a snapshot URL manually.')+'</p>');
}
function demoDomain(sample) {
  return intro('Demo domain',sample.domain,sample.category,routeLink('Back to domains','domains'))+
  '<div class="layout-two"><section class="panel">'+panelHead(sample.label,'Example restoration candidate',pill('Demo','demo'))+'<div class="panel-body stack"><div class="fact-grid"><div class="fact"><small>Status</small>'+pill(...statuses[sample.status])+'</div><div class="fact"><small>Recovery score</small><strong>'+sample.score+' / 100</strong></div><div class="fact"><small>Example pages</small><strong>'+sample.count+'</strong></div><div class="fact"><small>Snapshot year</small><strong>'+sample.year+'</strong></div></div><p class="inline-note">These figures are illustrative. Open the Field Notes demo to try editing and exporting a restored site.</p>'+routeLink('Open demo project',studioRoute('demo'),'dark','tools')+'</div></section></div>';
}
function detail(domain) {
  const report = state.reports[domain];
  const sample = samples.find(item=>item.domain===domain);
  if (!report) return sample ? demoDomain(sample) : '<section class="panel">'+empty('radar','Scan not found','Run a new scan to get started.',button('New scan','new-scan',{theme:'dark',icon:'plus'}))+'</section>';
  const watching = Boolean(state.watch[domain]);
  const project = Object.values(state.projects).find(item=>item.domain===domain);
  const facts = [
    ['DNS',dnsLabels[report.dns.status],report.dns.ip.slice(0,3).join(', ') || report.dns.ns.slice(0,2).join(', ')],
    ['HTTP',httpLabels[report.http.status], [report.http.code,report.http.title].filter(Boolean).join(' · ')],
    ['RDAP',rdapLabels[report.rdap.status],report.rdap.expires ? 'Registration expires '+day(report.rdap.expires) : report.rdap.flags?.join(', ')],
    ['Wayback',report.archive.pages.length ? pageCount(report.archive.pages.length)+' in sample' : report.archive.status==='empty'?'No snapshots found':'No response','']
  ];
  return intro('Domain report',domain,'Last scanned '+day(report.checkedAt),button('Rescan','new-scan',{theme:'dark',icon:'radar',attrs:'data-domain="'+esc(domain)+'"'}))+
  '<div class="layout-two"><div class="stack"><section class="panel">'+panelHead('Domain status','Registration and site activity',pill(...statuses[statusOf(report)]))+'<div class="panel-body stack"><div class="fact-grid">'+facts.map(([label,value,note])=>'<div class="fact"><small>'+label+'</small><strong>'+esc(value)+'</strong>'+(note?'<p>'+esc(note)+'</p>':'')+'</div>').join('')+'</div><div class="card-actions">'+button(watching?'Remove from watchlist':'Add to watchlist','watch-toggle',{icon:'bookmark',attrs:'data-domain="'+esc(domain)+'"'})+external('ICANN Lookup','https://lookup.icann.org/en/lookup?name='+encodeURIComponent(domain))+(project?routeLink('Open project',studioRoute(project.id),'light','tools'):'')+'</div><p class="inline-note">Use RDAP and DNS to assess the domain, then check registration availability with a registrar.</p></div></section>'+
  '<section class="panel">'+panelHead('Wayback snapshots','Up to 40 archived URLs in the sample',external('Calendar',calendarLink(domain)))+'<div class="panel-body stack">'+captureList(report)+button('Enter a snapshot URL','manual-capture',{icon:'plus',attrs:'data-domain="'+esc(domain)+'"'})+'</div></section></div>'+
  '<section class="panel">'+panelHead('Recovery potential','Archive coverage score')+'<div class="panel-body stack">'+(report.score?'<div class="metric-number">'+report.score.total+' <small>/ 100</small></div><ul class="score-list">'+scoreLabels.map(([key,label,max])=>'<li><span>'+label+'</span><strong>'+report.score[key]+' / '+max+'</strong></li>').join('')+'</ul>':'<p class="inline-note">A score will appear when snapshots are available.</p>')+'<p class="inline-note">The score uses the pages Wayback returns. It covers archive recoverability only.</p>'+routeLink('See methodology','guide')+'</div></section></div>';
}

function watchView() {
  const entries = Object.entries(state.watch);
  return intro('Domain tracking','Watchlist','Save domains, track registration decisions, and recheck their status.',button('New scan','new-scan',{theme:'dark',icon:'plus'}))+
  (entries.length ? '<div class="domains-grid">'+entries.map(([domain,item])=>{
    const report = state.reports[domain];
    return '<section class="panel project-card"><div class="card-top"><h2>'+esc(domain)+'</h2>'+(report?pill(...statuses[statusOf(report)]):'')+'</div><p>Added '+day(item.added)+(report?' · checked '+day(report.checkedAt):'')+'</p><div><label class="form-label" for="watch-'+esc(domain)+'">Registration decision</label><select id="watch-'+esc(domain)+'" data-watch="'+esc(domain)+'">'+[['watch','Watching'],['check','Checking with registrar'],['owned','Registered by me'],['pass','On hold']].map(([key,label])=>'<option value="'+key+'" '+(item.stage===key?'selected':'')+'>'+label+'</option>').join('')+'</select></div><div class="card-actions">'+routeLink('View report',domainRoute(domain))+button('Rescan','new-scan',{attrs:'data-domain="'+esc(domain)+'"'})+button('Remove','watch-toggle',{theme:'ghost',attrs:'data-domain="'+esc(domain)+'"'})+'</div></section>';
  }).join('')+'</div>' : '<section class="panel">'+empty('bookmark','Your watchlist is empty','After scanning a domain, add it from its report.',routeLink('Go to Domain Scanner','domains','dark','radar'))+'</section>');
}

function archiveView() {
  const reports = Object.values(state.reports).filter(item=>item.archive.pages.length);
  return intro('Archive discovery','Snapshot Archive','Browse Wayback results or import a specific snapshot by URL.',button('Import snapshot','manual-capture',{theme:'dark',icon:'plus'}))+
  (reports.length ? '<div class="project-grid">'+reports.reverse().map(report=>'<section class="panel project-card"><div class="card-top"><h2>'+esc(report.domain)+'</h2>'+pill(pageCount(report.archive.pages.length),'green')+'</div><p>Last scanned '+day(report.checkedAt)+'</p><div class="card-actions">'+routeLink('View snapshots',domainRoute(report.domain))+external('Wayback',calendarLink(report.domain))+'</div></section>').join('')+'</div>' : '<section class="panel">'+empty('archive','No snapshots found yet','Scan a domain or enter a Wayback snapshot URL.',button('Scan a domain','new-scan',{theme:'dark',icon:'radar'}))+'</section>');
}

function studioList() {
  const projects = [...Object.values(state.projects).reverse(),demoProject];
  return intro('Restoration','Studio','Edit restored pages, compare them with the source, and rebuild the site.',button('New draft','manual-draft',{theme:'dark',icon:'plus'}))+
    '<div class="project-grid">'+projects.map(project=>'<section class="panel project-card"><div class="card-top"><h2>'+esc(project.name)+'</h2>'+(project.demo?pill('Demo','demo'):pill(pageCount(project.pages.length),'green'))+'</div><p>'+esc(project.domain)+(project.demo?' · Demo project':' · Updated '+day(project.updated))+'</p><div class="card-actions">'+routeLink('Open project',studioRoute(project.id),project.demo?'light':'dark','tools')+'</div></section>').join('')+'</div>';
}
function blocksToText(blocks) {
  return blocks.map(({tag,text})=>{
    if (tag[0] === 'h') return '#'.repeat(Number(tag[1]))+' '+text;
    if (tag === 'li') return '- '+text;
    if (tag === 'blockquote') return '> '+text;
    if (tag === 'pre') return '```\n'+text+'\n```';
    return text;
  }).join('\n\n');
}
function textToBlocks(text) {
  const blocks = [];
  const parts = text.trim().split(/(^```[^\n]*\n[\s\S]*?^\s*```[^\S\r\n]*$)/m);
  for (const part of parts) {
    if (part.startsWith('```')) {
      const code = part.replace(/^```[^\n]*\n/,'').replace(/\n[\t ]*```[\t ]*$/,'');
      if (code.trim()) blocks.push({tag:'pre',text:code});
      continue;
    }
    for (const paragraph of part.trim().split(/\n\s*\n/).filter(Boolean)) {
      if (paragraph.split('\n').every(line=>/^[-*] /.test(line))) {
        blocks.push(...paragraph.split('\n').map(line=>({tag:'li',text:line.slice(2)})));
        continue;
      }
      const heading = paragraph.match(/^(#{1,4}) (.+)$/);
      if (heading) blocks.push({tag:'h'+heading[1].length,text:heading[2]});
      else if (/^> /.test(paragraph)) blocks.push({tag:'blockquote',text:paragraph.replace(/^> /gm,'')});
      else blocks.push({tag:'p',text:paragraph});
    }
  }
  if (!blocks.length || blocks.length > 90 || blocks.some(block=>block.text.length > 3500)) throw new Error('Add text. Each page supports up to 90 blocks of 3,500 characters each.');
  return blocks;
}
function projectFor(id) { return id === 'demo' ? demoProject : Object.hasOwn(state.projects,id) ? state.projects[id] : undefined; }
function editingKey(id,path) { return id+'|'+path; }
function editFor(project,page) {
  return edits.get(editingKey(project.id,page.path)) || {title:page.title,text:blocksToText(page.blocks.filter(block=>block.tag !== 'h1'))};
}
function currentPage(project) {
  return project.pages.find(page=>page.path === chosenPage[project.id]) || project.pages[0];
}
function pageHTML(page,links=[],demo=false) {
  const archive = page.original && page.ts ? archiveLink(page.ts,page.original) : '';
  const nav = links.map(([name,url])=>'<a href="'+esc(url)+'">'+esc(name)+'</a>').join('');
  const articles = page.blocks.filter(block=>block.tag!=='h1').map(({tag,text})=>{
    const valid = ['h2','h3','h4','p','pre','blockquote'].includes(tag) ? tag : 'p';
    return '<'+valid+'>'+esc(tag==='li'?'• '+text:text)+'</'+valid+'>';
  }).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(page.title)+'</title><style>body{background:#f4f5ef;color:#203329;margin:0;font:15px/1.65 system-ui,sans-serif}header,main,footer{padding:21px max(7vw,17px)}header{background:#19372b;color:#f5faef}main{max-width:740px;margin:auto;min-height:51vh}h1{font-size:clamp(33px,7vw,62px);line-height:1.03;letter-spacing:-.055em;margin:8px 0 20px}h2{font-size:1.28em;margin-top:1.2em}a{color:inherit}nav{display:flex;gap:16px;flex-wrap:wrap;margin-top:7px}footer{background:#e4eadd}pre{overflow:auto;background:#e7ebe2;padding:12px}small{letter-spacing:.12em;text-transform:uppercase}p{white-space:pre-line}blockquote{border-left:3px solid #9cae94;padding-left:12px;margin-left:0}</style></head><body><header><small>'+(demo?'Demo restoration':'Restored from the archive')+'</small><nav>'+nav+'</nav></header><main><h1>'+esc(page.title)+'</h1>'+articles+'</main><footer>Restored with AiWebBack.space'+(archive?' · <a href="'+esc(archive)+'" rel="noopener noreferrer">Archived source</a>':'')+'</footer></body></html>';
}
function studioDetail(id) {
  const project = projectFor(id);
  if (!project) return studioList();
  const page = currentPage(project);
  const edit = editFor(project,page);
  const demo = project.demo;
  const record = state.published[id];
  const source = page.original && page.ts ? external('View original',archiveLink(page.ts,page.original)) : '';
  return intro(demo?'Demo project':'Restoration project',project.name,project.domain+' · '+pageCount(project.pages.length),routeLink('All projects','studio'))+
    '<section class="panel sub-panel stack" style="margin-top:0;margin-bottom:12px"><div class="card-top"><div class="project-pages" role="group" aria-label="Project pages">'+project.pages.map(item=>'<button type="button" class="tab" data-action="select-page" data-path="'+esc(item.path)+'" aria-selected="'+(item.path===page.path)+'" title="'+esc(item.title)+'">'+esc(item.path === '/' ? 'Home' : item.path)+'</button>').join('')+'</div><div class="card-actions">'+(!demo?button('Add page','manual-draft',{icon:'plus',attrs:'data-project="'+esc(id)+'"'}):'')+button('Download ZIP','export',{icon:'download',attrs:'data-id="'+esc(id)+'"'})+(!demo?button(record?'Update publication':'Publish','publish',{theme:'dark',icon:'send',attrs:'data-id="'+esc(id)+'"'}):'')+'</div></div>'+
    '<div class="meta-line">'+(demo?pill('Demo','demo'):pill(record?'Published version available':'Draft',record?'green':'blue'))+' <span>Path <span class="mono">'+esc(page.path)+'</span></span>'+(page.ts?'<span>· Snapshot '+archiveDay(page.ts)+'</span>':'')+(record?'<a class="link" href="'+esc(record.url)+'" target="_blank" rel="noopener noreferrer">Open publication</a>':'')+'</div></section>'+
    '<div class="layout-two"><section class="panel">'+panelHead('Editor','Headings, paragraphs, lists, quotes, and code blocks',source)+'<div class="panel-body"><form class="editor" id="editor"><label for="page-title" class="form-label">Title</label><input type="text" id="page-title" required maxlength="180" value="'+esc(edit.title)+'"><label for="page-text" class="form-label">Page text</label><textarea id="page-text" required spellcheck="true" aria-describedby="markdown-note">'+esc(edit.text)+'</textarea><span class="form-note" id="markdown-note">Use # for headings, a hyphen for list items, and &gt; for quotes.</span><div class="editor-tools"><button class="button button-dark" type="submit">'+icon('check')+' '+(demo?'Apply to demo':'Save page')+'</button>'+button('AI editing','rewrite',{icon:'sparkles'})+(page.baseline?button('Snapshot text','baseline',{icon:'archive'}):'')+'</div><div id="edit-status" class="form-note" aria-live="polite"></div></form></div></section>'+
    '<section class="panel">'+panelHead('Preview','Restored page layout')+'<div class="panel-body"><iframe class="preview-frame" id="preview-frame" title="Restored page preview" sandbox referrerpolicy="no-referrer"></iframe></div></section></div>';
}
function preview() {
  const [section,id] = route();
  if (section !== 'studio' || !id) return;
  const project = projectFor(id), frame = $('#preview-frame');
  if (!project || !frame) return;
  const page = currentPage(project), draft = editFor(project,page);
  try { frame.srcdoc = pageHTML({...page,title:draft.title || page.title,blocks:textToBlocks(draft.text)},[],project.demo); }
  catch { frame.srcdoc = pageHTML(page,[],project.demo); }
}
function publishedView() {
  const records = Object.entries(state.published);
  return intro('Ready to share','Publications','Open private publications or download HTML for your own hosting.')+
    (records.length ? '<div class="project-grid">'+records.reverse().map(([id,item])=>'<section class="panel project-card"><div class="card-top"><h2>'+esc(item.name)+'</h2>'+pill('Published','green')+'</div><p>'+esc(item.domain)+' · '+day(item.date)+'</p><div class="card-actions">'+external('Open',item.url,'dark')+routeLink('Project',studioRoute(id))+button('Unpublish','unpublish',{theme:'danger',attrs:'data-id="'+esc(id)+'"'})+'</div></section>').join('')+'</div>' : '<section class="panel">'+empty('send','No publications yet','Save your pages, review the result, and select Publish.',routeLink('Go to Studio','studio','dark','tools'))+'</section>');
}
function guide() {
  const sections = [
    ['1. Domain status',[
      'DNS checks public addresses and name servers. HTTP tests the homepage for errors, redirects, and signs of domain parking.',
      'IANA identifies the registry to query via RDAP. If DNS returns NXDOMAIN and there is no RDAP record, check with a registrar. Transitional statuses can change.',
      'Use the watchlist to record your decision and rescan a domain manually.'
    ]],
    ['2. Archive recoverability',[
      'The homepage is worth up to 25 points, unique paths up to 45, recent snapshots up to 20, and nested sections up to 10.',
      'Wayback returns a sample of HTML pages. When the index is unavailable, the scanner uses the nearest homepage snapshot if one is available. Coverage depends on the archive response.'
    ]],
    ['3. Restoration and editing',[
      'The importer extracts text, headings, lists, and code. The new layout includes navigation and a link to the archived source.',
      'Set OPENROUTER_API_KEY and OPENROUTER_MODEL on the server to enable AI editing. Review and save the edited draft to apply it.'
    ]],
    ['4. Publishing',[
      'Confirm that you have permission to use the material before publishing. This browser stores your drafts and scan history.',
      'The published site has a private workspace link. To host it on your own domain, download and extract the ZIP, then upload the files to your static host.'
    ]]
  ];
  return intro('How it works','Methodology','How the scanner checks domains and calculates the recovery score.')+
    '<div class="project-grid">'+sections.map(([title,items])=>'<section class="panel">'+panelHead(title)+'<div class="panel-body"><ul class="rules">'+items.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul></div></section>').join('')+'</div>';
}
const views = {overview,domains,watch:watchView,archive:archiveView,published:publishedView,guide,domain:detail};
function render() {
  const [section,arg] = route();
  const current = section === 'domain' ? 'domains' : section;
  const item = nav.find(([key])=>key===current) || nav[0];
  $('#crumb').textContent = item[1];
  $('#nav').innerHTML = nav.map(([key,label,ico])=>'<a class="nav-link" href="#'+key+'" '+(key===item[0]?'aria-current="page"':'')+'>'+icon(ico)+label+'</a>').join('');
  view.innerHTML = section === 'studio' ? (arg ? studioDetail(arg) : studioList()) : (Object.hasOwn(views,section) ? views[section] : overview)(arg);
  preview();
}
function showDialog(type,title,subtitle,body) {
  openDialog = type;
  $('#dialog-content').innerHTML = '<header class="dialog-header"><div><h2 id="dialog-title">'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><button type="button" class="icon-button" data-action="close-dialog" aria-label="Close">'+icon('x')+'</button></header>'+body;
  if (!dialog.open) dialog.showModal();
}
function closeDialog() {
  openDialog = '';
  if (dialog.open) dialog.close();
}
dialog.addEventListener('close',()=>{if(!dialog.open) openDialog='';});
function scanDialog(domain='') {
  showDialog('scan','New domain scan','Check DNS, registration, HTTP, and Wayback snapshot availability.',
    '<form id="scan-form"><label class="form-label" for="scan-input">Domains or URLs</label><textarea class="field" id="scan-input" name="domains" required placeholder="example.org" maxlength="1800">'+esc(domain)+'</textarea><small class="form-note">Enter up to eight domains, separated by spaces, commas, or line breaks.</small><div class="dialog-actions"><button class="button button-dark" type="submit">'+icon('radar')+' Run scan</button></div><div id="scan-results" class="dialog-results" aria-live="polite"></div></form>');
  $('#scan-input').focus();
}
function captureDialog(domain='') {
  showDialog('capture','Import a Wayback snapshot','Paste a specific snapshot URL. The restored page will be added to the project for that domain.',
    '<form id="capture-form" data-domain="'+esc(domain)+'"><label class="form-label" for="capture-input">Snapshot URL</label><input type="text" id="capture-input" placeholder="https://web.archive.org/web/20180914100000/https://example.org/" required maxlength="1000"><details class="import-option"><summary>Paste saved HTML</summary><label class="form-label" for="capture-html">Snapshot HTML</label><textarea id="capture-html" maxlength="300000" placeholder="&lt;html&gt;…&lt;/html&gt;"></textarea><small class="form-note">The snapshot URL is kept as the source. Scripts and external code are stripped.</small></details><div class="dialog-results" id="capture-result" aria-live="polite"></div><div class="dialog-actions"><button class="button button-dark" type="submit">'+icon('archive')+' Restore</button></div></form>');
  $('#capture-input').focus();
}
function draftDialog(id='',domain='') {
  const project = projectFor(id);
  showDialog('draft',project?'Add page':'New draft','Enter the page URL and paste the text you want to restore.',
    '<form id="draft-form" class="stack" data-id="'+esc(id)+'"><div><label class="form-label" for="draft-url">Original page URL</label><input type="text" id="draft-url" placeholder="https://example.org/guide" value="'+esc(domain?'https://'+domain+'/':'')+'" required maxlength="500"></div><div><label class="form-label" for="draft-title">Title</label><input type="text" id="draft-title" required maxlength="180"></div><div><label class="form-label" for="draft-text">Page text</label><textarea id="draft-text" required maxlength="26000"></textarea></div><div id="draft-result" aria-live="polite"></div><div class="dialog-actions"><button class="button button-dark" type="submit">'+icon('check')+' Create page</button></div></form>');
}
function publishDialog(id) {
  const project = state.projects[id];
  if (!project) return;
  showDialog('publish','Publish project','Publish the saved pages to a private link in your AiWebBack workspace.',
    '<form id="publish-form" data-id="'+esc(id)+'"><label class="check-label"><input type="checkbox" required>I have permission to publish this material and have checked it for personal information that should remain private.</label><div id="publish-result" aria-live="polite"></div><div class="dialog-actions"><button class="button button-dark" type="submit">'+icon('send')+' Publish</button></div></form>');
}
function addPage(domain,page,id='') {
  const project = (id && state.projects[id]) || Object.values(state.projects).find(item=>item.domain===domain) || {id:domain.replace(/[^a-z0-9]+/g,'-').slice(0,65)+'-'+crypto.randomUUID().slice(0,8),name:page.path==='/'?page.title:domain,domain,pages:[]};
  if (project.domain !== domain) throw new Error('Enter a page from '+project.domain+'.');
  const index = project.pages.findIndex(item=>item.path===page.path);
  const nextPage = {...page,baseline:page.ts ? {title:page.title,blocks:page.blocks} : undefined};
  if (index >= 0) {
    if (!window.confirm('Replace the saved text for '+page.path+'?')) return '';
    project.pages[index] = nextPage;
    edits.delete(editingKey(project.id,page.path));
  } else {
    if (project.pages.length >= 40) throw new Error('A project can contain up to 40 pages.');
    project.pages.push(nextPage);
  }
  if (page.path === '/') project.name = page.title;
  project.updated = new Date().toISOString();
  chosenPage[project.id] = page.path;
  state.projects[project.id] = project;
  save();
  return project.id;
}
async function recoverPage(domain,original,ts,html = '') {
  const key = [domain,original,ts].join('|');
  if (recoveries.has(key)) throw new Error('This snapshot is already loading.');
  recoveries.add(key);
  try {
    const {page} = await api('recover',{domain,original,ts,...(html ? {html} : {})});
    return addPage(domain,page);
  } finally { recoveries.delete(key); }
}
function keepEditor() {
  const [,id] = route(), project = projectFor(id);
  const title = $('#page-title'), area = $('#page-text');
  if (!project || !title || !area) return;
  const page = currentPage(project);
  edits.set(editingKey(id,page.path),{title:title.value,text:area.value});
}
function saveEditor() {
  const [,id] = route(), project = projectFor(id);
  if (!project) return;
  const page = currentPage(project);
  keepEditor();
  const draft = editFor(project,page), title = draft.title.trim();
  if (!title || title.length > 180) throw new Error('Enter a title of up to 180 characters.');
  const blocks = textToBlocks(draft.text);
  if (project.demo) { preview(); return; }
  page.title = title;
  page.blocks = blocks;
  if (page.path === '/') project.name = title;
  project.updated = new Date().toISOString();
  edits.delete(editingKey(id,page.path));
  save();
  preview();
}
const zipEncode = new TextEncoder();
const crcTable = Uint32Array.from({length:256},(_,value)=>{
  let crc=value;
  for(let bit=0;bit<8;bit++) crc=crc&1 ? 0xedb88320^(crc>>>1) : crc>>>1;
  return crc>>>0;
});
function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
function makeZip(files) {
  const data=[],directory=[];
  let offset=0,total=0;
  for (const [path,content] of files) {
    const name=zipEncode.encode(path), bytes=zipEncode.encode(content), crc=crc32(bytes);
    const header=new DataView(new ArrayBuffer(30)), central=new DataView(new ArrayBuffer(46));
    const date = 33;
    header.setUint32(0,0x04034b50,true);header.setUint16(4,20,true);header.setUint16(6,0x800,true);header.setUint16(12,date,true);header.setUint32(14,crc,true);header.setUint32(18,bytes.length,true);header.setUint32(22,bytes.length,true);header.setUint16(26,name.length,true);
    central.setUint32(0,0x02014b50,true);central.setUint16(4,20,true);central.setUint16(6,20,true);central.setUint16(8,0x800,true);central.setUint16(14,date,true);central.setUint32(16,crc,true);central.setUint32(20,bytes.length,true);central.setUint32(24,bytes.length,true);central.setUint16(28,name.length,true);central.setUint32(42,offset,true);
    data.push(header.buffer,name,bytes);
    directory.push(central.buffer,name);
    offset+=30+name.length+bytes.length;
    total+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,total,true);end.setUint32(16,offset,true);
  return new Blob([...data,...directory,end.buffer],{type:'application/zip'});
}
function exportProject(id) {
  const project = projectFor(id);
  if (!project) return;
  keepEditor();
  const pages = project.pages.map(page=>{
    const draft=edits.get(editingKey(id,page.path));
    return draft?{...page,title:draft.title.trim()||page.title,blocks:textToBlocks(draft.text)}:page;
  });
  const home=pages.find(page=>page.path==='/')||pages[0];
  const names=pages.map((page,index)=>[page,page===home?'index.html':'page-'+(index+1)+'.html']);
  const navigation=names.map(([page,name])=>[page===home?'Home':page.title,name]);
  const files=names.map(([page,name])=>[name,pageHTML(page,navigation,project.demo)]);
  files.push(['sources.json',JSON.stringify(names.map(([page,file])=>({file,original:page.original,timestamp:page.ts,originalPath:page.path})),null,2)]);
  const url=URL.createObjectURL(makeZip(files));
  const anchor=document.createElement('a');anchor.href=url;anchor.download=(project.demo?'fieldnotes-demo':project.id)+'.zip';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
  notify('Your ZIP includes the HTML pages and source list.');
}

function parseDomain(input) {
  const url = new URL(input.includes('://')?input:'https://'+input);
  url.hostname = url.hostname.replace(/\.$/,'');
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.port || !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z](?:[a-z\d-]{0,61}[a-z\d])$/i.test(url.hostname)) throw new Error('Enter a valid public domain.');
  return url;
}
function rowMessage(message,type='') { return '<div class="status-line '+type+'">'+esc(message)+'</div>'; }
async function scanForm(form) {
  const container = $('#scan-results',form), submit = $('button[type=submit]',form);
  const inputs = [...new Set($('#scan-input',form).value.trim().split(/[\s,;]+/).filter(Boolean))];
  if (!inputs.length || inputs.length>8) {
    container.innerHTML = rowMessage('Enter between one and eight domains.','error');
    return;
  }
  const items = new Map(inputs.map(input=>[input,{state:'waiting',value:'Queued'}]));
  const paint = () => { container.innerHTML = [...items].map(([input,{state,value,domain}])=>'<div class="status-line '+(state==='error'?'error':'')+'">'+(state==='pending'?'<span class="progress-dot"></span>':'')+'<strong>'+esc(input)+'</strong> · '+esc(value)+(domain?'<a class="link" href="#'+domainRoute(domain)+'" data-close-scan>Open</a>':'')+'</div>').join(''); };
  submit.disabled=true;
  paint();
  for (let index=0;index<inputs.length;index+=2) {
    await Promise.all(inputs.slice(index,index+2).map(async input=>{
      items.set(input,{state:'pending',value:'Checking sources'});
      paint();
      try {
        const url = parseDomain(input);
        const key = url.hostname;
        if (!scans.has(key)) scans.set(key,api('scan',{domain:key}).finally(()=>scans.delete(key)));
        const result = await scans.get(key);
        delete state.reports[result.domain];
        state.reports[result.domain]=result;
        save();
        items.set(input,{state:'done',value:statuses[statusOf(result)][0],domain:result.domain});
      } catch (error) { items.set(input,{state:'error',value:error.message}); }
      paint();
    }));
  }
  submit.disabled=false;
  if (['overview','domains','domain','archive','watch'].includes(route()[0])) render();
  if (!dialog.open || openDialog !== 'scan') notify('Domain scan complete.');
}
async function captureForm(form) {
  const result = $('#capture-result',form);
  const submit = $('button[type=submit]',form);
  const value = $('#capture-input',form).value.trim();
  const match = value.match(/^https?:\/\/web\.archive\.org\/web\/(\d{14})(?:[a-z]{2}_)?\/(https?:\/\/.*)$/i);
  if (!match) { result.innerHTML=rowMessage('Enter the full snapshot URL with its 14-digit timestamp.','error'); return; }
  submit.disabled=true;
  result.innerHTML='<div class="status-line"><span class="progress-dot"></span>Loading snapshot</div>';
  let domain = form.dataset.domain;
  try {
    domain ||= parseDomain(match[2]).hostname;
    const id = await recoverPage(domain,match[2],match[1],$('#capture-html',form).value.trim());
    if (id) {
      if (form.isConnected) { closeDialog(); to(studioRoute(id)); }
      else notify('Snapshot added to the studio.');
    } else result.innerHTML=rowMessage('The existing page was kept.');
  } catch (error) {
    result.innerHTML=rowMessage(error.message,'error')+(domain ? button('Paste text manually','manual-draft',{attrs:'data-domain="'+esc(domain)+'"'}) : '');
  } finally { submit.disabled=false; }
}
function draftForm(form) {
  const result = $('#draft-result',form);
  try {
    const url = parseDomain($('#draft-url',form).value.trim());
    const title = $('#draft-title',form).value.trim();
    if (!title) throw new Error('Enter a page title.');
    const page = {path:url.pathname,title,blocks:textToBlocks($('#draft-text',form).value),original:url.origin+url.pathname+url.search,ts:''};
    const id = addPage(url.hostname,page,form.dataset.id);
    if (id) { closeDialog(); to(studioRoute(id)); }
  } catch (error) { result.innerHTML=rowMessage(error.message,'error'); }
}
async function publishForm(form) {
  const result = $('#publish-result',form), submit=$('button[type=submit]',form);
  const project = state.projects[form.dataset.id];
  if (!project) return;
  submit.disabled=true;
  result.innerHTML='<div class="status-line"><span class="progress-dot"></span>Publishing the saved version</div>';
  try {
    const {url} = await api('publish',{slug:project.id,confirmed:true,pages:project.pages.map(({path,title,blocks,original,ts})=>({path,title,blocks,original,ts}))});
    state.published[project.id] = {url,domain:project.domain,name:project.name,date:new Date().toISOString()};
    save();
    if (form.isConnected) closeDialog();
    if (route()[0]==='studio' || route()[0]==='published') render();
    notify('Project published in your private workspace.');
  } catch (error) { result.innerHTML=rowMessage(error.message,'error'); }
  finally { submit.disabled=false; }
}
async function rewriteDraft(control) {
  const area = $('#page-text'), status = $('#edit-status');
  if (!area || !status) return;
  if (!config.rewrite) {
    status.textContent='Set OPENROUTER_API_KEY and OPENROUTER_MODEL to enable AI editing.';
    return;
  }
  if (!area.value.trim()) {status.textContent='Add some text to edit.';return;}
  control.disabled=true;
  status.textContent='Editing draft…';
  const original = area.value;
  try {
    const {text}=await api('rewrite',{text:original});
    if (!area.isConnected || area.value !== original) {notify('The draft changed during editing. Run AI editing again.');return;}
    area.value=text;
    keepEditor();preview();
    status.textContent='The revised text is in the editor. Compare it with the source, then save it.';
  } catch (error) {status.textContent=error.message;}
  finally {control.disabled=false;}
}
async function clickAction(event,control) {
  const {action,domain,id,path,index,project:projectId} = control.dataset;
  switch (action) {
    case 'close-dialog': closeDialog(); break;
    case 'new-scan': scanDialog(domain); break;
    case 'manual-capture': captureDialog(domain); break;
    case 'manual-draft': draftDialog(projectId,domain || projectFor(projectId)?.domain); break;
    case 'watch-toggle':
      if (state.watch[domain]) {delete state.watch[domain];notify('Domain removed from the watchlist.');}
      else {state.watch[domain]={added:new Date().toISOString(),stage:'watch'};notify('Domain added to the watchlist.');}
      save();render();
      break;
    case 'recover': {
      const capture=state.reports[domain]?.archive.pages[Number(index)];
      if (!capture) return;
      const originalLabel=control.textContent;
      control.textContent='Importing…';control.disabled=true;
      try {
        const id=await recoverPage(domain,capture.original,capture.ts);
        if (id && route()[0]==='domain' && route()[1]===domain) to(studioRoute(id));
        else if (id) notify('Page added to the project.');
      } catch (error) {notify(error.message);}
      finally {control.textContent=originalLabel;control.disabled=false;}
      break;
    }
    case 'select-page':
      keepEditor();
      chosenPage[route()[1]]=path;
      render();
      break;
    case 'export':
      try {exportProject(id);} catch (error) {notify(error.message);}
      break;
    case 'publish':
      if (!config.publish) {notify('Publishing storage is unavailable. You can still download a ZIP.');return;}
      try {saveEditor();publishDialog(id);} catch (error) {notify(error.message);}
      break;
    case 'unpublish':
      if (!state.published[id] || !window.confirm('Unpublish this project?')) return;
      control.disabled=true;
      try {
        await api('publish',{slug:id,remove:true});
        delete state.published[id];save();render();notify('Project unpublished.');
      } catch (error) {notify(error.message);}
      finally {control.disabled=false;}
      break;
    case 'rewrite': await rewriteDraft(control); break;
    case 'baseline': {
      const p=projectFor(route()[1]), page=p&&currentPage(p);
      if (!page?.baseline) return;
      showDialog('baseline','Archived snapshot text',page.baseline.title,'<textarea class="field" readonly rows="12" aria-label="Source text">'+esc(blocksToText(page.baseline.blocks))+'</textarea>');
      break;
    }
  }
}
function closeMenu() {
  $('#sidebar').classList.remove('open');
  $('#menu').setAttribute('aria-expanded','false');
}
document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');
  if (control) {event.preventDefault();void clickAction(event,control);}
  if (event.target.closest('[data-close-scan]')) closeDialog();
  if (event.target.closest('.nav-link')) closeMenu();
  if (event.target===dialog) closeDialog();
});
document.addEventListener('submit',event=>{
  const form=event.target;
  if (!['scan-form','capture-form','draft-form','publish-form','editor'].includes(form.id)) return;
  event.preventDefault();
  if (form.id==='scan-form') void scanForm(form);
  if (form.id==='capture-form') void captureForm(form);
  if (form.id==='draft-form') draftForm(form);
  if (form.id==='publish-form') void publishForm(form);
  if (form.id==='editor') {
    try {saveEditor();$('#edit-status').textContent=route()[1]==='demo'?'Changes applied to the demo.':'Page saved.';}
    catch(error){$('#edit-status').textContent=error.message;}
  }
});
let previewTimer;
document.addEventListener('input',event=>{
  if (event.target.id==='domain-filter') {filter.query=event.target.value;$('#domain-table').innerHTML=table(filteredRows());}
  if (event.target.id==='page-text' || event.target.id==='page-title') {keepEditor();clearTimeout(previewTimer);previewTimer=setTimeout(preview,160);}
});
document.addEventListener('change',event=>{
  if (event.target.id==='status-filter') {filter.status=event.target.value;$('#domain-table').innerHTML=table(filteredRows());}
  const domain=event.target.dataset.watch;
  if (domain && state.watch[domain]) {state.watch[domain].stage=event.target.value;save();notify('Registration decision saved.');}
});
$('#menu').addEventListener('click',()=>{
  const expanded=$('#sidebar').classList.toggle('open');
  $('#menu').setAttribute('aria-expanded',String(expanded));
});
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);});
for (const item of document.querySelectorAll('[data-icon]')) item.innerHTML=icon(item.dataset.icon);
render();
api('config').then(result=>{config=result;}).catch(()=>{});
