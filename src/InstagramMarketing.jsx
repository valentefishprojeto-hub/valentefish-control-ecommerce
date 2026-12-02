import React,{useEffect,useState} from 'react';
import {CalendarDays,CheckCircle2,Clock3,Image,AtSign as Instagram,Layers,Pause,Play,Plus,RefreshCw,Save,ShieldCheck} from 'lucide-react';
import {api} from './commerce';
import {getSupabase} from './supabaseClient';
import {formats,priceBRL,slotsForDay} from '../shared/instagram-publishing';
import {arrivalPresets} from '../shared/instagram-arrivals';
import './instagram-marketing.css';

const endpoint='/api/marketing/instagram';
const dayNames=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const statusNames={queued:'Na fila',rendering:'Criando imagem',processing:'Processando na Meta',publishing:'Publicando',published:'Publicado',failed:'Falhou',uncertain:'Conferir no Instagram',skipped:'Não publicado'};
const blankTemplate=(id='animal')=>({name:arrivalPresets[id].label,config:{...arrivalPresets[id].config}});
const oldSeedNames=new Set(['Destaque marinho','Seleção de corais','Vitrine tropical']);
const blankSchedule=id=>({name:'Vitrine da semana',template_id:id||'',format:'feed',category:'',days:[1,3,5],hours:['10:00'],repeat_days:7,enabled:false});
const dateLabel=value=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
function Field({label,children}){return <label className="erp-field">{label}{children}</label>;}

export default function InstagramMarketing({notify}){
  const [data,setData]=useState(null),[error,setError]=useState(null),[busy,setBusy]=useState(false),[tab,setTab]=useState('models');
  const [template,setTemplate]=useState(blankTemplate),[schedule,setSchedule]=useState(()=>blankSchedule(''));
  const [format,setFormat]=useState('feed'),[productId,setProductId]=useState(''),[preview,setPreview]=useState(null);
  const [productSearch,setProductSearch]=useState('');
  const [useProductName,setUseProductName]=useState(true),[previewName,setPreviewName]=useState('');
  const [campaignPreview,setCampaignPreview]=useState(null);
  const [campaignFormat,setCampaignFormat]=useState('story');
  const [credentials,setCredentials]=useState({email:'',password:''});
  async function load(){
    try{const next=await api(endpoint,{timeoutMs:30000});setData(next);setError(null);return next;}
    catch(e){setError({message:e.message,status:e.status});return null;}
  }
  useEffect(()=>{let alive=true;api(endpoint,{timeoutMs:30000}).then(next=>{
    if(!alive) return;setData(next);setTemplate(blankTemplate());setSchedule(blankSchedule(''));setProductId(next.products[0]?.id||'');
  }).catch(e=>{if(alive) setError({message:e.message,status:e.status});});return()=>{alive=false;};},[]);
  const act=async(task,message)=>{setBusy(true);setError(null);try{await task();if(message) notify(message);}catch(e){setError({message:e.message||'Não foi possível concluir a operação',status:e.status});}finally{setBusy(false);}};
  const mutate=async body=>{const result=await api(endpoint,{method:'POST',body});await load();return result;};
  const changeConfig=(key,value)=>{setTemplate(old=>({...old,config:{...old.config,[key]:value}}));if(key==='mediaType') setProductId(data?.products.find(item=>value==='video'?item.video_url:item.image_url)?.id||'');setPreview(null);};
  const chooseTemplate=value=>{setTemplate({...value,config:{...value.config}});setProductId(data?.products.find(item=>value.config.mediaType==='video'?item.video_url:item.image_url)?.id||'');setPreview(null);};
  useEffect(()=>{
    if(!data||!productId||!template.config.arrivalTheme||tab!=='models') return;
    let active=true;
    const timer=setTimeout(()=>api(endpoint,{method:'POST',body:{action:'preview',...template,format,productId,...(!useProductName?{previewName:previewName.trim()}: {})},timeoutMs:45000})
      .then(result=>{if(active) setPreview(result)})
      .catch(failure=>{if(active) setError({message:failure.message||'Não foi possível gerar a prévia'})}),600);
    return()=>{active=false;clearTimeout(timer)};
  },[data,productId,format,template.id,template.config,tab,useProductName,previewName]);
  const login=event=>{event.preventDefault();act(async()=>{
    const {error:failure}=await getSupabase().auth.signInWithPassword(credentials);if(failure) throw new Error('Não foi possível entrar. Confira e-mail e senha.');
    setCredentials({email:'',password:''});const next=await load();if(next){setTemplate(blankTemplate());setSchedule(blankSchedule(''));setProductId(next.products[0]?.id||'');}
  });};
  if(!data) return <section className="ig-marketing"><div className="ig-welcome card"><span className="ig-kicker"><Instagram size={16}/> MARKETING AUTOMÁTICO</span><h2>Sua vitrine, também no Instagram.</h2><p>Fotos reais da loja. Modelos com sua marca. Publicações no horário que você escolher.</p><div className="ig-feature-row"><span><Layers size={18}/> Modelos personalizáveis</span><span><CalendarDays size={18}/> Agenda automática</span><span><ShieldCheck size={18}/> Controle de publicação</span></div></div>
    <div className="card ig-access"><ShieldCheck size={28}/><h3>{error?'Acesso administrativo':'Carregando seu estúdio…'}</h3>{error&&<p role="alert">{error.message}</p>}
      {error?.status===401&&<form onSubmit={login}><Field label="E-mail do administrador"><input type="email" autoComplete="username" required value={credentials.email} onChange={e=>setCredentials({...credentials,email:e.target.value})}/></Field><Field label="Senha"><input type="password" autoComplete="current-password" required value={credentials.password} onChange={e=>setCredentials({...credentials,password:e.target.value})}/></Field><button disabled={busy} type="submit">{busy?'Entrando…':'Entrar no estúdio'}</button></form>}
      {error&&<button className="erp-ghost" onClick={load}>Tentar novamente</button>}
    </div></section>;
  const ready=Object.values(data.readiness||{}).every(Boolean);
  const manualReady=['meta','storage','store','enabled'].every(key=>data.readiness?.[key]);
  const campaignStatus=data[`campaign_${campaignFormat}`];
  const nextSlots=data.schedules.filter(x=>x.enabled).flatMap(s=>Array.from({length:7},(_,i)=>{
    const day=new Date(Date.now()+i*86400000);return slotsForDay(s,day).filter(x=>x>Date.now()).map(time=>({time,name:s.name,format:s.format,id:s.id}));
  }).flat()).sort((a,b)=>a.time-b.time).slice(0,8);
  const selectedProduct=data.products.find(item=>item.id===productId);
  const scheduleTemplates=data.templates.filter(item=>!oldSeedNames.has(item.name)||(schedule.id&&item.id===schedule.template_id));
  const visibleProducts=data.products.filter(item=>(template.config.mediaType==='video'?item.video_url:item.image_url)&&item.name.toLocaleLowerCase('pt-BR').includes(productSearch.trim().toLocaleLowerCase('pt-BR')));
  return <section className="ig-marketing">
    <div className="ig-studio-bar"><div><span className="ig-kicker"><Instagram size={16}/> ESTÚDIO VALENTE FISH</span><h2>Seu catálogo vira conteúdo.</h2><p>Personalize uma vez. Publique no ritmo da sua loja.</p></div><button className={data.settings?.enabled?'erp-ghost':'ig-primary'} disabled={busy||!data.settings?.enabled&&!ready} onClick={()=>act(()=>mutate({action:'toggle',enabled:!data.settings?.enabled}),data.settings?.enabled?'Publicações pausadas':'Publicação automática ativada')}>{data.settings?.enabled?<Pause size={16}/>:<Play size={16}/>} {data.settings?.enabled?'Pausar publicações':'Ativar publicação automática'}</button></div>
    <div className="ig-overview"><article><small>Publicação automática</small><strong><i className={data.settings?.enabled?'on':''}/>{data.settings?.enabled?'Ativa':'Pausada'}</strong><span>{ready?'Credenciais configuradas':'Aguardando configuração'}</span></article><article><small>Modelos da marca</small><strong>{data.templates.length}</strong><span>Para feed e Stories</span></article><article><small>Programações ativas</small><strong>{data.schedules.filter(x=>x.enabled).length}</strong><span>Horário de Brasília</span></article><article><small>Última execução</small><strong className="ig-date">{data.settings?.last_runner_at?dateLabel(data.settings.last_runner_at):'Ainda não executou'}</strong><span>O agendador funciona mesmo com o ERP fechado</span></article></div>
    {!ready&&<div className="ig-notice" role="status"><ShieldCheck size={19}/><div><b>Prepare seus modelos enquanto finaliza a conexão.</b><p>Falta configurar: {Object.entries(data.readiness).filter(([,v])=>!v).map(([k])=>({meta:'conta Instagram',storage:'armazenamento das imagens',store:'endereço da loja',worker:'agendador',enabled:'liberação de publicação no servidor'}[k])).join(', ')}. Nenhum post será enviado até a ativação.</p></div></div>}
    {data.settings?.enabled&&(!data.settings.last_runner_at||Date.now()-new Date(data.settings.last_runner_at)>15*60000)&&<div className="ig-notice" role="alert">O agendador não executou nos últimos 15 minutos. Confira o GitHub Actions e o segredo CRON_SECRET antes dos próximos horários.</div>}
    {error&&<p role="alert" className="ig-notice">{error.message}</p>}
    <div className="card ig-preview">
      <div className="ig-section-title"><div><span className="ig-kicker">PUBLICAÇÃO MANUAL</span><h3>Venha conhecer nosso e-commerce</h3></div><span className="ig-dimension">{campaignFormat==='story'?'Story · 1080 × 1920':'Feed · 1080 × 1350'}</span></div>
      <p className="ig-help">Peça institucional simples, sem produto e sem preço. Este teste só pode ser publicado uma vez.</p>
      <Field label="Formato do teste"><select value={campaignFormat} onChange={e=>{setCampaignFormat(e.target.value);setCampaignPreview(null);}}><option value="story">Story</option><option value="feed">Feed</option></select></Field>
      {campaignPreview&&<><div className="ig-preview-stage"><img src={campaignPreview.image} alt="Prévia do post sobre o e-commerce"/></div>{campaignPreview.caption&&<p className="ig-caption">{campaignPreview.caption}</p>}</>}
      {campaignStatus?.status==='published'?<p role="status">Publicado no Instagram. ID: {campaignStatus.media_id}</p>:campaignStatus?.status==='uncertain'?<p role="alert">O envio não foi confirmado. Confira a conta no Instagram antes de qualquer nova tentativa.</p>:<div className="ig-form-grid">
        <button className="erp-ghost" disabled={busy} onClick={()=>act(async()=>setCampaignPreview(await api(endpoint,{method:'POST',body:{action:'campaign-preview',format:campaignFormat},timeoutMs:30000})))}><RefreshCw size={16}/> Gerar prévia</button>
        <button disabled={busy||!manualReady||!campaignPreview} onClick={()=>act(async()=>{
          const result=await api(endpoint,{method:'POST',body:{action:'campaign-publish',format:campaignFormat},timeoutMs:90000});
          await load();
          if(result.status==='published') notify('Post publicado no Instagram');
          else if(result.status==='processing') notify('Imagem em processamento na Meta. Clique em continuar depois.');
          else setError({message:result.error||'Confira o resultado no Instagram antes de tentar novamente'});
        })}><Instagram size={16}/> {campaignStatus?.status==='publishing'?'Continuar envio':`Publicar teste no ${campaignFormat==='story'?'Story':'feed'}`}</button>
      </div>}
      {!manualReady&&<p className="ig-help">O envio manual exige conta Meta, armazenamento, endereço da loja e liberação de publicação no servidor.</p>}
    </div>
    <div className="ig-tabs" role="tablist" aria-label="Marketing Instagram">{[['models',Layers,'Modelos'],['schedule',CalendarDays,'Programação'],['history',Clock3,'Histórico']].map(([id,Icon,label])=><button role="tab" aria-selected={tab===id} aria-controls={'ig-'+id} id={'ig-tab-'+id} key={id} onClick={()=>setTab(id)}><Icon size={17}/>{label}</button>)}</div>
    {tab==='models'&&<div role="tabpanel" id="ig-models" aria-labelledby="ig-tab-models">
      <p className="ig-help">Escolha Animal, Coral ou Produto geral. A prévia usa uma foto real do catálogo; salve o modelo para usá-lo na Programação.</p>
      <div className="ig-models">{Object.entries(arrivalPresets).map(([id,item])=><button type="button" key={id} onClick={()=>chooseTemplate(blankTemplate(id))} className={!template.id&&template.config.arrivalTheme===id?'selected':''}><span className={'ig-model-swatch ig-model-swatch-'+id}><b>{item.label}</b></span><span><b>{item.label}</b><small>{id==='animal'?'Peixes e outros animais':id==='coral'?'Peças e colônias':'Rações e equipamentos'}</small></span>{!template.id&&template.config.arrivalTheme===id&&<CheckCircle2 size={18}/>}</button>)}{data.templates.filter(item=>!oldSeedNames.has(item.name)).map(item=><button type="button" key={item.id} onClick={()=>chooseTemplate(item)} className={template.id===item.id?'selected':''}><span className={'ig-model-swatch ig-model-swatch-'+(item.config.arrivalTheme||'geral')}><b>{item.config.title}</b></span><span><b>{item.name}</b><small>Modelo salvo</small></span>{template.id===item.id&&<CheckCircle2 size={18}/>}</button>)}</div>
      <div className="ig-editor"><form className="card" onSubmit={e=>{e.preventDefault();act(async()=>{const saved=await mutate({action:'template',...template});setTemplate(old=>({...old,id:saved.id}));setSchedule(old=>old.id?old:{...old,template_id:saved.id});},'Modelo salvo');}}><div className="ig-section-title"><div><span className="ig-kicker">IDENTIDADE DO POST</span><h3>{template.id?'Editar modelo':'Criar modelo'}</h3></div><button type="button" className="erp-ghost" onClick={()=>chooseTemplate({...template,id:undefined,name:template.name+' · cópia'})}>Duplicar</button></div>
        <div className="ig-form-grid"><Field label="Nome do modelo"><input required maxLength={80} value={template.name} onChange={e=>setTemplate({...template,name:e.target.value})}/></Field><Field label="Visual"><select value={template.config.arrivalTheme||'animal'} onChange={e=>changeConfig('arrivalTheme',e.target.value)}>{Object.entries(arrivalPresets).map(([id,item])=><option key={id} value={id}>{item.label}</option>)}</select></Field></div>
        <Field label="Tipo de publicação"><select value={template.config.mediaType||'image'} onChange={e=>changeConfig('mediaType',e.target.value)}><option value="image">Imagem</option><option value="video">Vídeo sem som (Reel no Feed ou Story)</option></select></Field>
        <div className="ig-colors"><Field label="Cor de destaque"><span><input type="color" value={template.config.accent} onChange={e=>changeConfig('accent',e.target.value)}/><small>{template.config.accent}</small></span></Field>{template.config.arrivalTheme==='geral'&&<Field label="Fundo do Produto geral"><span><input type="color" value={template.config.background} onChange={e=>changeConfig('background',e.target.value)}/><small>{template.config.background}</small></span></Field>}</div>
        <Field label="Título da peça"><input maxLength={70} value={template.config.title} onChange={e=>changeConfig('title',e.target.value)}/></Field>
        <Field label="Logo (endereço da loja ou Supabase)"><input value={template.config.logoUrl} onChange={e=>changeConfig('logoUrl',e.target.value)} placeholder="/valente-fish-logo.png"/></Field>
        <Field label="Rodapé"><input maxLength={100} value={template.config.footer} onChange={e=>changeConfig('footer',e.target.value)}/></Field>
        <label className="ig-check"><input type="checkbox" checked={template.config.showPrice} onChange={e=>changeConfig('showPrice',e.target.checked)}/> Mostrar preço na imagem</label>
        <Field label="Legenda do feed"><textarea rows={5} maxLength={1500} value={template.config.caption} onChange={e=>changeConfig('caption',e.target.value)}/></Field><p className="ig-help">Use {'{nome}'}, {'{preco}'}, {'{categoria}'} e {'{link}'}. O sistema preenche com dados da loja. Stories usam apenas a imagem.</p>
        <Field label="Nome para {nome} na prévia"><input maxLength={80} value={useProductName?data.products.find(item=>item.id===productId)?.name||'':previewName} disabled={useProductName} onChange={e=>{setPreviewName(e.target.value);setPreview(null)}} placeholder="Digite o nome que aparecerá na prévia"/></Field>
        <label className="ig-check"><input type="checkbox" checked={useProductName} onChange={e=>{setUseProductName(e.target.checked);if(!e.target.checked) setPreviewName(data.products.find(item=>item.id===productId)?.name||'');setPreview(null)}}/> Completar com o nome do produto selecionado</label>
        <p className="ig-help">Este nome altera somente a prévia. Na programação, cada publicação usa o nome atualizado do produto no catálogo.</p>
        <button type="submit" disabled={busy}><Save size={16}/> {busy?'Salvando…':'Salvar modelo'}</button>
      </form><div className="card ig-preview"><div className="ig-section-title"><div><span className="ig-kicker">ANTES DE PUBLICAR</span><h3>Prévia da peça</h3></div><span className="ig-dimension">{formats[format].width} × {formats[format].height}</span></div>
        <Field label="Formato"><select value={format} onChange={e=>{setFormat(e.target.value);setPreview(null);}}>{Object.entries(formats).map(([id,f])=><option key={id} value={id}>{f.label}</option>)}</select></Field>
        <div className="ig-product-picker"><label htmlFor="ig-product-search">Produto de exemplo</label><input id="ig-product-search" type="search" placeholder="Buscar produto do catálogo" value={productSearch} onChange={e=>setProductSearch(e.target.value)}/>
          <div className="ig-product-list" role="radiogroup" aria-label="Produto de exemplo">{visibleProducts.map(item=><button type="button" role="radio" aria-checked={item.id===productId} className={'ig-product-example'+(item.id===productId?' selected':'')} key={item.id} onClick={()=>{setProductId(item.id);setPreview(null);}}>{item.image_url?<img src={item.image_url} alt="" loading="lazy"/>:<span className="ig-video-icon">Vídeo</span>}<span><b>{item.name}</b><strong>{priceBRL(item.price_cents)}</strong>{item.video_url&&<small>Vídeo disponível</small>}</span></button>)}</div>
          {!visibleProducts.length&&<p className="ig-help">{template.config.mediaType==='video'?'Nenhum produto com vídeo cadastrado. Envie um vídeo no cadastro do produto.':data.products.length?'Nenhum produto encontrado.':'Nenhum produto com foto e estoque disponível para a prévia.'}</p>}
        </div>
        <div className="ig-preview-stage">{preview?.videoUrl?<video src={preview.videoUrl} muted playsInline controls loop aria-label="Prévia do vídeo sem áudio"/>:preview?.image?<img src={preview.image} alt="Prévia exata da imagem gerada para publicação"/>:<div className={'ig-preview-placeholder ig-preview-wait ig-model-swatch-'+(template.config.arrivalTheme||'geral')} style={{aspectRatio:`${formats[format].width}/${formats[format].height}`}}>{selectedProduct?.image_url&&<img className="ig-preview-product" src={selectedProduct.image_url} alt=""/>}<p>{selectedProduct?'Gerando prévia real…':'Escolha um produto para visualizar.'}</p></div>}</div>
        {template.config.mediaType==='video'&&<p className="ig-help">A prévia reproduz o arquivo original sem som. Antes de enviar, o servidor cria uma cópia MP4 com áudio silencioso. No Feed, o Instagram publica como Reel.</p>}
        <button className="erp-ghost" disabled={busy||!productId} onClick={()=>act(async()=>setPreview(await api(endpoint,{method:'POST',body:{action:'preview',...template,format,productId,...(!useProductName?{previewName:previewName.trim()}: {})}})))}><RefreshCw size={16}/> {busy?'Gerando…':'Gerar prévia real'}</button>
        {preview&&format==='feed'&&<p className="ig-caption">{preview.caption}</p>}<p className="ig-help">A prévia não publica no Instagram. Preço e disponibilidade são conferidos novamente no envio.</p>
      </div></div>
    </div>}
    {tab==='schedule'&&<div className="ig-editor" role="tabpanel" id="ig-schedule" aria-labelledby="ig-tab-schedule"><div><form className="card" onSubmit={e=>{e.preventDefault();act(async()=>{const saved=await mutate({action:'schedule',...schedule});setSchedule(old=>({...old,id:saved.id}));},'Programação salva');}}><div className="ig-section-title"><h3>{schedule.id?'Editar programação':'Nova programação'}</h3><button type="button" className="erp-ghost" onClick={()=>setSchedule(blankSchedule(scheduleTemplates[0]?.id))}><Plus size={16}/> Nova</button></div>
      <Field label="Nome"><input required maxLength={80} value={schedule.name} onChange={e=>setSchedule({...schedule,name:e.target.value})}/></Field><div className="ig-form-grid"><Field label="Modelo"><select required value={schedule.template_id} onChange={e=>setSchedule({...schedule,template_id:e.target.value})}><option value="">Salve um dos novos modelos primeiro</option>{scheduleTemplates.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field><Field label="Formato"><select value={schedule.format} onChange={e=>setSchedule({...schedule,format:e.target.value})}><option value="feed">Feed</option><option value="story">Story</option></select></Field></div>
      <Field label="Produtos participantes"><select value={schedule.category||''} onChange={e=>setSchedule({...schedule,category:e.target.value})}><option value="">Todas as categorias</option>{data.categories.map(x=><option key={x.slug} value={x.slug}>{x.name}</option>)}</select></Field>
      <fieldset className="ig-days"><legend>Dias da semana</legend>{dayNames.map((name,day)=><label key={day}><input type="checkbox" checked={schedule.days.includes(day)} onChange={e=>setSchedule({...schedule,days:e.target.checked?[...schedule.days,day]:schedule.days.filter(x=>x!==day)})}/><span>{name}</span></label>)}</fieldset>
      <Field label="Horários de Brasília (separados por vírgula)"><input required value={schedule.hours.join(',')} placeholder="10:00,18:00" onChange={e=>setSchedule({...schedule,hours:e.target.value.split(',').map(x=>x.trim())})}/></Field><Field label="Não repetir o mesmo produto por (dias)"><input type="number" min={1} max={90} value={schedule.repeat_days} onChange={e=>setSchedule({...schedule,repeat_days:Number(e.target.value)})}/></Field>
      <label className="ig-check"><input type="checkbox" checked={schedule.enabled} onChange={e=>setSchedule({...schedule,enabled:e.target.checked})}/> Habilitar esta programação</label><p className="ig-help">A publicação geral também precisa estar ativa. Somente produtos com foto e estoque participam.</p><button disabled={busy} type="submit"><Save size={16}/> Salvar programação</button></form>
      <div className="card ig-schedules"><h3>Suas programações</h3>{data.schedules.length?data.schedules.map(s=><button key={s.id} onClick={()=>setSchedule({...s,hours:[...s.hours],days:[...s.days]})}><span><b>{s.name}</b><small>{s.format==='story'?'Story':'Feed'} · {s.hours.join(' / ')} · {s.days.map(d=>dayNames[d]).join(', ')}</small></span><span className={'erp-status '+(s.enabled?'ok':'')}>{s.enabled?'Habilitada':'Pausada'}</span></button>):<p>Nenhuma programação criada ainda.</p>}</div>
    </div><div className="card"><span className="ig-kicker">PRÓXIMOS 7 DIAS</span><h3>Calendário de publicação</h3><p className="ig-help">Horários previstos. A seleção do produto acontece no envio, conforme estoque e intervalo de repetição.</p>{nextSlots.length?nextSlots.map(x=><div className="ig-calendar-item" key={x.id+x.time.toISOString()}><span><CalendarDays size={20}/>{dateLabel(x.time)}</span><div><b>{x.name}</b><small>{x.format==='story'?'Story':'Feed'}{!data.settings.enabled?' · publicação geral pausada':''}</small></div></div>):<div className="ig-empty"><CalendarDays size={36}/><p>Habilite uma programação para ver os próximos horários.</p></div>}</div></div>}
    {tab==='history'&&<div className="card" role="tabpanel" id="ig-history" aria-labelledby="ig-tab-history"><div className="ig-section-title"><div><h3>Histórico de publicações</h3><p className="ig-help">Últimas 50 execuções. Entregas incertas não são reenviadas automaticamente.</p></div><button className="erp-ghost" disabled={busy} onClick={()=>act(load)}><RefreshCw size={16}/> Atualizar</button></div>{data.jobs.length?<div className="ig-table-wrap"><table><thead><tr><th>Produto / programação</th><th>Horário</th><th>Formato</th><th>Resultado</th></tr></thead><tbody>{data.jobs.map(job=><tr key={job.id}><td><b>{job.product_name||'Sem produto elegível'}</b><small>{job.schedule_name}</small></td><td>{dateLabel(job.scheduled_at)}</td><td>{job.format==='story'?'Story':'Feed'}{job.asset_url&&<a href={job.asset_url} target="_blank" rel="noreferrer">Ver imagem</a>}</td><td><span className={'erp-status '+(job.status==='published'?'ok':job.status==='uncertain'||job.status==='failed'?'warn':'')}>{statusNames[job.status]}</span>{job.error_message&&<small>{job.error_message}</small>}{job.media_id&&<small>ID: {job.media_id}</small>}</td></tr>)}</tbody></table></div>:<div className="ig-empty"><Clock3 size={36}/><h3>A história começa no primeiro post.</h3><p>As publicações e os motivos de falha aparecerão aqui.</p></div>}</div>}
  </section>;
}
