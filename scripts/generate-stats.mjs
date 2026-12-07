import { mkdir, writeFile } from 'node:fs/promises';

const owner = process.env.GITHUB_REPOSITORY_OWNER || 'Daneisra';
const token = process.env.GITHUB_TOKEN;
const api = 'https://api.github.com';
const themes = {
  "dark": {
    "bg": "#101317",
    "fg": "#f0f3f6",
    "muted": "#a1aab7",
    "accent": "#f17474",
    "line": "#30363d",
    "track": "#242b33"
  },
  "light": {
    "bg": "#ffffff",
    "fg": "#24292f",
    "muted": "#57606a",
    "accent": "#a3212a",
    "line": "#d0d7de",
    "track": "#eaeef2"
  }
};
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fmt = n => n == null ? '—' : new Intl.NumberFormat('fr-FR').format(n).replace(/\u202f/g, ' ');
const colors = {'JavaScript':'#d6b84a','TypeScript':'#3178c6','Python':'#488ac5','HTML':'#e36a4a','CSS':'#9973ca','Shell':'#75a64f','PowerShell':'#5391fe','C#':'#599747','Other':'#8b949e','Autres':'#8b949e'};

async function get(path) {
  const headers = { Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28', 'User-Agent':'Daneisra-profile' };
  let res = await fetch(api + path, { headers: {...headers, ...(token ? {Authorization:'Bearer '+token} : {})}, signal:AbortSignal.timeout(20000) });
  if (token && [403,404].includes(res.status)) res = await fetch(api + path, {headers, signal:AbortSignal.timeout(20000)});
  if (!res.ok) throw new Error('GitHub API '+res.status+' for '+path);
  return res.json();
}
async function contributions() {
  if (!token) return null;
  try {
    const res = await fetch(api+'/graphql', {method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','User-Agent':'Daneisra-profile'},body:JSON.stringify({query:'query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions}}}}',variables:{login:owner}}),signal:AbortSignal.timeout(20000)});
    if (!res.ok) return null;
    const data = await res.json();
    if (data.errors) return null;
    return data.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions ?? null;
  } catch { return null; }
}

const user = await get('/users/'+encodeURIComponent(owner));
const repos = [];
for (let page=1; ; page++) {
  const batch = await get('/users/'+encodeURIComponent(owner)+'/repos?type=owner&per_page=100&page='+page);
  repos.push(...batch.filter(r => r.private === false && r.owner.login.toLowerCase() === owner.toLowerCase()));
  if (batch.length < 100) break;
}
const totals = new Map();
for (const repo of repos.filter(r => !r.fork && r.name.toLowerCase() !== owner.toLowerCase() && r.size > 0)) {
  const langs = await get('/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo.name)+'/languages');
  for (const [lang, bytes] of Object.entries(langs)) totals.set(lang,(totals.get(lang)||0)+bytes);
}
const ranked = [...totals].sort((a,b)=>b[1]-a[1]);
const sum = ranked.reduce((s,x)=>s+x[1],0);
const top = ranked.slice(0,5);
if (ranked.length>5) top.push(['Autres',ranked.slice(5).reduce((s,x)=>s+x[1],0)]);
const count = await contributions();
const date = new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date());

function render(t) {
  const metrics = [['Dépôts publics',repos.length],['Étoiles reçues',repos.reduce((s,r)=>s+r.stargazers_count,0)],['Abonnés',user.followers],['Contributions (12 mois)',count]];
  const numbers = metrics.map(([label,value],i)=>{
    const x=28+(i%2)*190, y=88+Math.floor(i/2)*91;
    return '<text x="'+x+'" y="'+y+'" font-size="13" fill="'+t.muted+'">'+escape(label)+'</text><text x="'+x+'" y="'+(y+38)+'" font-size="36" font-weight="600" fill="'+(i===3?t.accent:t.fg)+'">'+fmt(value)+'</text>';
  }).join('');
  const languages = top.map(([lang,bytes],i)=>{
    const y=85+i*29, p=bytes/sum*100, color=colors[lang]||t.accent;
    return '<text x="438" y="'+y+'" font-size="14" fill="'+t.fg+'">'+escape(lang)+'</text><rect x="565" y="'+(y-10)+'" width="194" height="8" rx="4" fill="'+t.track+'"/><rect x="565" y="'+(y-10)+'" width="'+(194*p/100).toFixed(2)+'" height="8" rx="4" fill="'+color+'"/><text x="832" y="'+y+'" font-size="13" fill="'+t.muted+'" text-anchor="end">'+p.toFixed(1).replace('.',',')+' %</text>';
  }).join('') || '<text x="438" y="92" fill="'+t.muted+'" font-size="14">Aucun langage détecté</text>';
  const footer='Données publiques GitHub · Langages par octets, hors forks et dépôt de profil · '+date;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="860" height="300" viewBox="0 0 860 300" role="img" aria-labelledby="title"><title id="title">Statistiques GitHub et langages</title><rect x=".5" y=".5" width="859" height="299" rx="12" fill="'+t.bg+'" stroke="'+t.line+'"/><g font-family="system-ui,Segoe UI,sans-serif"><text x="28" y="37" font-size="15" font-weight="600" letter-spacing="1.5" fill="'+t.accent+'">ACTIVITÉ</text><text x="438" y="37" font-size="15" font-weight="600" letter-spacing="1.5" fill="'+t.accent+'">LANGAGES</text><path d="M28 52H832M408 68V250M28 260H832" stroke="'+t.line+'"/>'+numbers+languages+'<text x="430" y="282" text-anchor="middle" font-size="11" fill="'+t.muted+'">'+escape(footer+(count===null?' · — : indisponible':''))+'</text></g></svg>\n';
}
await mkdir('assets',{recursive:true});
for (const [mode,theme] of Object.entries(themes)) await writeFile('assets/stats-'+mode+'.svg',render(theme));
console.log('Generated public statistics for '+owner+' ('+repos.length+' repositories).');
