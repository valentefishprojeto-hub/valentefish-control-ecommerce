import React,{useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,AtSign,Boxes,Camera,Globe,ImagePlus,LayoutDashboard,Package,Plus,Search,ShoppingBag,Sparkles,Store,Trash2,Users,Wallet,X} from 'lucide-react';
import {api,formatPrice} from './commerce';
import {mediaKind,mediaProblem,resolveMediaType} from '../shared/media-types.js';
import {uploadWithProgress} from './mediaUpload';
import VideoTrimmer from './VideoTrimmer';
import {MAX_MEDIA_BYTES} from '../shared/media-types.js';
import {getSupabase} from './supabaseClient';
import {BrandLockup} from './brand';
import {FEATURED_LIMIT,moneyInput} from './catalog';
import InstagramBot from './InstagramBot';
import InstagramMarketing from './InstagramMarketing';
import ProductInstagramComposer from './ProductInstagramComposer';
import {arrivalPresets,arrivalPresetForCategory} from '../shared/instagram-arrivals.js';
import {bocaStockFields,productUnits,specimenLabel,stockUnit} from '../shared/product-units.js';
import {groupByFamily,resolveFamily} from '../shared/product-families.js';
import {coralTypes,suggestCoralType} from '../shared/coral-types.js';

const groups=[
  ['Operação',[
    ['painel','Painel',LayoutDashboard,'Visão da loja física e da vitrine'],
    ['produtos','Produtos',Package,'Cadastro publicado no e-commerce'],
    ['destaques','Destaques',Sparkles,'Escolha e ordem dos produtos na página inicial'],
    ['categorias','Categorias',Boxes,'Menu Categorias da loja'],
    ['estoque','Estoque',Store,'Entradas, saídas e ajustes']
  ]],
  ['Loja física',[
    ['vendas','Vendas',ShoppingBag,'PDV com baixa de estoque'],
    ['clientes','Clientes',Users,'Cadastro e histórico'],
    ['financeiro','Financeiro',Wallet,'Receitas e despesas']
  ]],
  ['Marketing',[
    ['instagram','Bot do Instagram',AtSign,'Conversas, interações e atendimento humano'],
    ['publicacoes','Publicações',ImagePlus,'Posts e Stories programados no Instagram']
  ]],
  ['Digital',[
    ['ecommerce','E-commerce',Globe,'Buscas, carrinhos, origem e comportamento']
  ]]
];
const pages=groups.flatMap(([,items])=>items);
const pageFromPath=path=>{
  const part=path.replace(/^\/admin\/?/,'').split('/')[0]||'painel';
  return pages.some(([id])=>id===part)?part:'painel';
};
const sourceLabel={instagram:'Instagram',whatsapp:'WhatsApp',facebook:'Facebook',google:'Google',tiktok:'TikTok',youtube:'YouTube',referral:'Indicação',direct:'Acesso direto'};
const eventLabel={page_view:'Navegou',search:'Buscou',add_to_cart:'Adicionou ao carrinho',cart_view:'Abriu o carrinho',checkout:'Foi ao checkout',cart_snapshot:'Carrinho atualizado'};

function Field({label,children}){return <label className="erp-field">{label}{children}</label>}
function Status({tone='ok',children}){return <span className={`erp-status ${tone}`}>{children}</span>}
function Empty({title,text}){return <div className="erp-empty-card"><b>{title}</b><p>{text}</p></div>}

function Modal({open,title,onClose,children,wide}){
  useEffect(()=>{if(!open)return;const onKey=event=>{if(event.key==='Escape')onClose()};window.addEventListener('keydown',onKey);document.body.style.overflow='hidden';return()=>{window.removeEventListener('keydown',onKey);document.body.style.overflow=''}},[open,onClose]);
  if(!open) return null;
  return createPortal(<div className="erp-modal">
    <button className="erp-modal-backdrop" onClick={onClose} aria-label="Fechar"/>
    <section className={`erp-dialog${wide?' wide':''}`}>
      <header><div><span className="eyebrow">CADASTRO</span><h2>{title}</h2></div><button type="button" onClick={onClose} aria-label="Fechar"><X size={18}/></button></header>
      <div className="erp-drawer-body">{children}</div>
    </section>
  </div>,document.body);
}

function Toolbar({search,onSearch,placeholder,filters,filter,onFilter,action}){
  return <div className="erp-toolbar">
    <label className="erp-search"><Search size={16}/><input value={search} onChange={event=>onSearch(event.target.value)} placeholder={placeholder}/></label>
    {filters&&<div className="erp-filters">{filters.map(([id,label])=><button key={id} type="button" className={filter===id?'active':''} onClick={()=>onFilter(id)}>{label}</button>)}</div>}
    {action}
  </div>;
}

function ProductForm({categories,initial,busy,onSubmit,notify,shareInitially=false}){
  const [form,setForm]=useState(()=>{
    const sale=initial?.saleUnit||'peca';
    const stock=bocaStockFields({saleUnit:sale,exemplarMouths:initial?.exemplarMouths,stockQuantity:initial?.stockQuantity??0});
    return {
      name:initial?.name||'',sku:initial?.sku||'',categoryId:initial?.categoryId||categories[0]?.id||'',
      family:initial?.familyExplicit?initial.familyName:'',searchNames:(initial?.familyAliases||[]).join(', '),
      price:initial?moneyInput(initial.priceCents):'',stockQuantity:stock.stockQuantity,exemplarMouths:stock.exemplarMouths,saleUnit:sale,
      badge:initial?.badge||'',description:initial?.description||'',
      featured:Boolean(initial?.featured),featuredRank:initial?.featuredRank||0,active:initial?.active!==false,
      coralType:initial?.coralType||'',coralSubtype:initial?.coralSubtype||'',hashtags:(initial?.hashtags||[]).map(tag=>`#${tag}`).join(' ')
    };
  });
  const [media,setMedia]=useState(()=>initial?.media?.length?initial.media:initial?.imageUrl?[{url:initial.imageUrl,kind:'image',name:'capa'}]:[]);
  const [uploading,setUploading]=useState(false);
  const [progress,setProgress]=useState(null);
  const [mediaError,setMediaError]=useState('');
  const [trimQueue,setTrimQueue]=useState([]);
  const [aiEnabled,setAiEnabled]=useState(false);
  const [shareOnInstagram,setShareOnInstagram]=useState(shareInitially);
  const [shareFormat,setShareFormat]=useState('feed');
  const [shareMediaType,setShareMediaType]=useState('image');
  const [sharePreset,setSharePreset]=useState(()=>arrivalPresetForCategory(categories.find(category=>category.id===(initial?.categoryId||categories[0]?.id))?.slug));
  const [ai,setAi]=useState({notes:'',busy:false,result:null,error:''});
  const images=media.filter(item=>item.kind!=='video').map(item=>item.url);
  const videos=media.filter(item=>item.kind==='video').map(item=>item.url);
  const canShare=form.active&&Number(form.stockQuantity)>0&&(shareMediaType==='video'?videos.length>0:images.length>0);
  const coralCategory=categories.find(category=>category.id===form.categoryId)?.slug==='corais';
  const coralSuggestion=suggestCoralType(form.name,form.family);
  const fillWithAi=async()=>{
    setAi(current=>({...current,busy:true,result:null,error:''}));
    try{
      const {draft}=await api('/api/erp/ai-product',{method:'POST',body:{images,notes:ai.notes},timeoutMs:115000});
      setForm(current=>({...current,name:draft.name||current.name,description:draft.description||current.description,
        badge:draft.badge||current.badge,categoryId:draft.categoryId||current.categoryId,
        coralType:current.coralType||suggestCoralType(draft.name)?.type||'',coralSubtype:current.coralSubtype||suggestCoralType(draft.name)?.subtype||''}));
      if(draft.categoryId) setSharePreset(arrivalPresetForCategory(categories.find(category=>category.id===draft.categoryId)?.slug));
      setAi(current=>({...current,busy:false,result:draft}));
    }catch(error){
      setAi(current=>({...current,busy:false,error:error.message||'A IA não conseguiu preencher agora'}));
    }
  };
  const update=event=>{
    const {name,type,checked,value}=event.target;
    setForm(current=>{
      const next=type==='checkbox'?checked:value;
      if(name==='saleUnit'&&value==='boca'&&current.saleUnit!=='boca'){
        return {...current,saleUnit:value,...bocaStockFields({saleUnit:'boca',exemplarMouths:current.exemplarMouths,stockQuantity:current.stockQuantity})};
      }
      return {...current,[name]:next};
    });
  };
  const sendFile=async(file,where='')=>{
    const supabase=getSupabase();
    setProgress({label:`Enviando${where}`,percent:0});
    const contentType=resolveMediaType(file.name,file.type);
    const sign=await api('/api/erp/upload',{method:'POST',body:{name:file.name,contentType},timeoutMs:60000});
    await uploadWithProgress(sign.signedUrl,file,{apiKey:supabase.supabaseKey,onProgress:percent=>setProgress({label:`Enviando${where}`,percent})});
    return {url:sign.publicUrl,kind:sign.kind,name:file.name};
  };
  const runUpload=async task=>{
    setUploading(true);
    setMediaError('');
    try{await task()}
    catch(error){
      const message=error.message||'Não foi possível enviar o arquivo';
      setMediaError(message);
      notify(message);
    }finally{
      setUploading(false);
      setProgress(null);
    }
  };
  const addFiles=async event=>{
    const files=[...event.target.files||[]];
    event.target.value='';
    if(!files.length) return;
    const problem=files.map(file=>mediaProblem(file,{allowLargeVideo:true})).find(Boolean);
    if(problem){setMediaError(problem);notify(problem);return}
    const direct=[];
    const toTrim=[];
    for(const file of files){
      if(mediaKind(resolveMediaType(file.name,file.type))==='video'&&file.size>MAX_MEDIA_BYTES) toTrim.push(file);
      else direct.push(file);
    }
    if(toTrim.length) setTrimQueue(current=>[...current,...toTrim]);
    if(!direct.length) return;
    await runUpload(async()=>{
      const uploaded=[];
      for(const [index,file] of direct.entries()) uploaded.push(await sendFile(file,direct.length>1?` (${index+1} de ${direct.length})`:''));
      setMedia(current=>[...current,...uploaded]);
    });
  };
  const confirmTrimmed=async(file,note)=>{
    setTrimQueue(current=>current.slice(1));
    await runUpload(async()=>{
      const uploaded=await sendFile(file);
      setMedia(current=>[...current,uploaded]);
      if(note) notify(note);
    });
  };
  const mediaEditor=<div className="erp-media">
      <div className="erp-media-head"><b>{aiEnabled?'Fotos para análise da IA':'Imagens e vídeos'}</b><small>Pode enviar vários arquivos. A primeira imagem vira a capa da loja.</small></div>
      <small className="erp-media-hint">Vídeos acima de {Math.round(MAX_MEDIA_BYTES/1048576)} MB abrem um editor de cortes: você escolhe o trecho e a qualidade e confere a prévia antes de publicar.</small>
      <div className="erp-media-sources">
        {/* capture abre a câmera traseira direto no celular; no computador cai no seletor de arquivos */}
        <label className="erp-media-drop">
          <Camera size={22}/>
          <span>{uploading?'Enviando...':'Tirar foto'}</span>
          <input type="file" accept="image/*" capture="environment" hidden disabled={uploading||busy} onChange={addFiles}/>
        </label>
        <label className="erp-media-drop">
          <ImagePlus size={22}/>
          <span>{uploading?'Enviando...':'Galeria ou arquivos'}</span>
          <input type="file" accept="image/*,video/*" multiple hidden disabled={uploading||busy} onChange={addFiles}/>
        </label>
      </div>
      {trimQueue.length>0&&<VideoTrimmer key={trimQueue[0].name+trimQueue[0].size+trimQueue[0].lastModified} file={trimQueue[0]} quality="original" onConfirm={confirmTrimmed} onCancel={()=>setTrimQueue(current=>current.slice(1))}/>}
      {mediaError&&<p className="erp-media-error" role="alert">{mediaError}</p>}
      {progress&&<div className="erp-media-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress.percent} aria-label={progress.label}><div><i style={{width:`${progress.percent}%`}}/></div><small>{progress.label} · {progress.percent}%{progress.label.startsWith('Ajustando')?' · mantenha esta tela aberta':''}</small></div>}
      {media.length>0&&<ul className="erp-media-list">{media.map((item,index)=><li key={item.url}>
        {item.kind==='video'?<video src={`${item.url}#t=0.1`} muted playsInline preload="metadata"/>:<img src={item.url} alt=""/>}
        <small>{item.kind==='video'?'Vídeo':'Imagem'}{index===0?' • capa':''}</small>
        <button type="button" className="erp-danger" onClick={()=>setMedia(current=>current.filter((_,i)=>i!==index))} aria-label="Remover"><Trash2 size={14}/></button>
      </li>)}</ul>}
    </div>;
  return <form className="erp-form" onSubmit={event=>{event.preventDefault();onSubmit({...form,media,...(initial?{id:initial.id}:{})},shareOnInstagram&&canShare?{format:shareFormat,preset:sharePreset,mediaType:shareMediaType}:null)}}>
    <button type="button" className="erp-ai-toggle" aria-expanded={aiEnabled} onClick={()=>setAiEnabled(value=>!value)} disabled={ai.busy}>
      <Sparkles size={18}/><span>{aiEnabled?'Ocultar ajuda da IA':'Usar IA para preencher'}</span>
    </button>
    <section className="erp-product-instagram" aria-label="Divulgação no Instagram">
      <label className="erp-product-instagram-toggle"><input type="checkbox" checked={shareOnInstagram} onChange={event=>setShareOnInstagram(event.target.checked)}/><span><b>Divulgar este produto no Instagram</b><small>Salve o produto, revise a mídia e confirme o envio para Feed ou Story.</small></span></label>
      {shareOnInstagram&&<><div className="erp-product-instagram-options"><Field label="Formato"><select value={shareFormat} onChange={event=>setShareFormat(event.target.value)}><option value="feed">Feed</option><option value="story">Story</option></select></Field><Field label="Mídia"><select value={shareMediaType} onChange={event=>setShareMediaType(event.target.value)}><option value="image">Imagem</option><option value="video">Vídeo sem som</option></select></Field><Field label="Modelo da novidade"><select value={sharePreset} onChange={event=>setSharePreset(event.target.value)}>{Object.entries(arrivalPresets).map(([id,preset])=><option key={id} value={id}>{preset.label}</option>)}</select></Field></div>
        {!canShare&&<p role="status">Adicione {shareMediaType==='video'?'um vídeo':'uma foto'}, informe estoque maior que zero e deixe o produto visível para continuar.</p>}</>}
    </section>
    {aiEnabled&&<div className="erp-ai">
      <div className="erp-media-head"><b><Sparkles size={16}/> Ajuda da IA</b><small>Envie a foto. A IA diz a espécie e preenche título e descrição no padrão das lojas. Revise antes de publicar; preço e estoque ficam com você.</small></div>
      {mediaEditor}
      <textarea rows="2" value={ai.notes} onChange={event=>setAi(current=>({...current,notes:event.target.value}))} placeholder={'Dicas para a IA (ex.: Nome: Peixe-palhaço Ocellaris\nTamanho M, veio de Bali)'} maxLength={1000}/>
      <small>Para definir o nome do anúncio, escreva "Nome: ..." em uma linha das dicas.</small>
      <button type="button" className="erp-ghost" disabled={!images.length||ai.busy||uploading||busy} onClick={fillWithAi}>
        <Sparkles size={16}/> {ai.busy?'A IA está pesquisando ofertas…':images.length?'Preencher com IA':'Suba ao menos uma foto para usar a IA'}
      </button>
      {ai.error&&<p className="commerce-error" role="alert">{ai.error}</p>}
      {ai.result&&<div className={`erp-ai-result ${ai.result.confidence}`}>
        <p><b>{ai.result.name}</b>{ai.result.identification&&!String(ai.result.name||'').toLowerCase().includes(String(ai.result.identification).toLowerCase())?` (${ai.result.identification})`:''} • confiança {ai.result.confidence==='media'?'média':ai.result.confidence} • {ai.result.verified===true?'conferência independente: compatível':ai.result.verified===false?'conferência independente: divergente':'sem conferência'}</p>
        {ai.result.offers?.length>0&&<p><small>Ofertas parecidas: {ai.result.offers.map((offer,i)=><React.Fragment key={offer.url}>{i>0&&' · '}<a href={offer.url} target="_blank" rel="noopener noreferrer">{offer.store?`${offer.store}: ${offer.title}`:offer.title}</a></React.Fragment>)}</small></p>}
        {ai.result.related?.length>0&&<p>Mesmo animal de: {ai.result.related.join(', ')}</p>}
        {ai.result.notes&&<p>{ai.result.notes}</p>}
        {ai.result.observed&&<p><small>O que a IA viu na foto: {ai.result.observed}</small></p>}
        {ai.result.sources?.length>0&&<p><small>Fontes: {ai.result.sources.filter(source=>/^https?:\/\//.test(source?.url||'')).map((source,i)=><React.Fragment key={source.url}>{i>0&&' · '}<a href={source.url} target="_blank" rel="noopener noreferrer">{source.host}</a></React.Fragment>)}</small></p>}
      </div>}
    </div>}
    <div className="erp-form-grid">
      <Field label="Nome"><input name="name" value={form.name} onChange={update} required/></Field>
      <Field label="Família"><input name="family" value={form.family} onChange={update} placeholder={resolveFamily({name:form.name}).name||'Zoanthus'}/></Field>
      <Field label="Nomes de busca"><input name="searchNames" value={form.searchNames} onChange={update} placeholder="Coral Plate, Plate coral"/></Field>
      <Field label="SKU (opcional)"><input name="sku" value={form.sku} onChange={update} placeholder="Ex.: VF-PEI-010"/></Field>
      <Field label="Categoria"><select name="categoryId" value={form.categoryId} onChange={event=>{update(event);setSharePreset(arrivalPresetForCategory(categories.find(category=>category.id===event.target.value)?.slug))}} required>{categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      {coralCategory&&<><Field label="Tipo de coral"><select name="coralType" value={form.coralType} onChange={update}><option value="">{coralSuggestion?`Sugestão: ${coralTypes[coralSuggestion.type].label}`:'Sem sugestão — revisar'}</option>{Object.entries(coralTypes).map(([key,type])=><option key={key} value={key}>{type.label}</option>)}</select></Field><Field label="Gênero ou nome popular (opcional)"><input name="coralSubtype" value={form.coralSubtype} onChange={update} placeholder={coralSuggestion?.subtype||'Ex.: Acropora, Hammer, Mushroom'}/></Field></>}
      <Field label="Hashtags da divulgação"><input name="hashtags" value={form.hashtags} onChange={update} placeholder="#ValenteFish #AquarismoMarinho"/></Field>
      <Field label="Preço"><input name="price" value={form.price} onChange={update} placeholder="289,00" required/></Field>
      <Field label="Unidade de venda"><select name="saleUnit" value={form.saleUnit} onChange={update}>{Object.entries(productUnits).map(([value,unit])=><option key={value} value={value}>{unit.option||unit.name}</option>)}</select></Field>
      {form.saleUnit==='boca'&&<Field label="Bocas do exemplar"><input name="exemplarMouths" type="number" min="1" max="999" value={form.exemplarMouths} onChange={update} required/></Field>}
      <Field label={form.saleUnit==='boca'?'Estoque':`Estoque em ${productUnits[form.saleUnit].plural}`}><input name="stockQuantity" type="number" min="0" value={form.stockQuantity} onChange={update}/></Field>
      <Field label="Selo"><input name="badge" value={form.badge} onChange={update} placeholder="Quarentenado"/></Field>
      <Field label="Descrição"><textarea name="description" rows="4" value={form.description} onChange={update}/></Field>
    </div>
    {!aiEnabled&&mediaEditor}
    <p className="erp-meta">A família só agrupa a busca. Cada peça segue com a própria descrição e o próprio valor. Plate, Coral Plate e Plate coral abrem a mesma página, com todas as peças em estoque.</p>
    <section className="erp-featured-control" aria-label="Vitrine e destaques"><b>Vitrine da loja</b><div className="erp-checks"><label><input name="featured" type="checkbox" checked={form.featured} onChange={update}/> Mostrar como destaque na página inicial</label><label><input name="active" type="checkbox" checked={form.active} onChange={update}/> Visível no e-commerce</label></div>{form.featured&&<><Field label="Ordem do destaque"><input name="featuredRank" type="number" min="0" max="999" value={form.featuredRank} onChange={update}/></Field><small>Número menor aparece primeiro. Limite de {FEATURED_LIMIT} destaques ativos.</small></>}</section>
    <div className="erp-actions"><button type="submit" disabled={busy||uploading||trimQueue.length>0||shareOnInstagram&&!canShare}>{busy||uploading?'Salvando...':initial?'Salvar alterações':'Publicar na loja'}</button></div>
  </form>;
}

function AdminLogin({denied,onSuccess}){
  const [credentials,setCredentials]=useState({email:'',password:''});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const submit=async event=>{
    event.preventDefault();
    setBusy(true);setError('');
    try{
      const {error:failure}=await getSupabase().auth.signInWithPassword(credentials);
      if(failure) throw failure;
      setCredentials({email:'',password:''});
      await onSuccess();
    }catch(failure){
      setError(/Autenticação ainda não configurada/.test(failure?.message||'')?'Login indisponível: Supabase não configurado.':'Não foi possível entrar. Confira e-mail e senha.');
    }finally{
      setBusy(false);
    }
  };
  const signOut=async()=>{
    try{await getSupabase().auth.signOut()}catch{}
    window.location.reload();
  };
  return <div className="erp-login">
    <form className="erp-form" onSubmit={submit}>
      <BrandLockup layout="stacked"/>
      <h1>Acesso administrativo</h1>
      {denied?<>
        <p role="alert">Esta conta não tem permissão para acessar o ERP.</p>
        <button type="button" className="erp-ghost" onClick={signOut}>Entrar com outra conta</button>
      </>:<>
        <Field label="E-mail"><input type="email" autoComplete="username" required value={credentials.email} onChange={e=>setCredentials({...credentials,email:e.target.value})}/></Field>
        <Field label="Senha"><input type="password" autoComplete="current-password" required value={credentials.password} onChange={e=>setCredentials({...credentials,password:e.target.value})}/></Field>
        {error&&<p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy?'Entrando...':'Entrar no ERP'}</button>
      </>}
    </form>
  </div>;
}

export function ErpApp({notify}){
  const [page,setPage]=useState(()=>pageFromPath(window.location.pathname));
  const [access,setAccess]=useState('checking');
  const [loadError,setLoadError]=useState('');
  const [busy,setBusy]=useState(false);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('todos');
  const [modal,setModal]=useState(null);
  const [dashboard,setDashboard]=useState(null);
  const [commerce,setCommerce]=useState(null);
  const [products,setProducts]=useState([]);
  const [categories,setCategories]=useState([]);
  const [stock,setStock]=useState({products:[],movements:[]});
  const [customers,setCustomers]=useState([]);
  const [sales,setSales]=useState([]);
  const [finance,setFinance]=useState({entries:[],summary:{}});
  const [editing,setEditing]=useState(null);
  const [shareInitially,setShareInitially]=useState(false);
  const [instagramDraft,setInstagramDraft]=useState(null);
  const [categoryForm,setCategoryForm]=useState({name:'',description:''});
  const [customerForm,setCustomerForm]=useState({name:'',phone:'',email:'',notes:''});
  const [stockForm,setStockForm]=useState({productId:'',kind:'entrada',quantity:1,reason:''});
  const [saleForm,setSaleForm]=useState({customerId:'',customerName:'',paymentMethod:'pix',discount:'',archiveSoldOut:true,items:[{productId:'',quantity:1}]});
  const [saleProductSearch,setSaleProductSearch]=useState('');
  const [financeForm,setFinanceForm]=useState({kind:'despesa',category:'operacao',description:'',amount:''});

  const go=next=>{
    const path=next==='painel'?'/admin':`/admin/${next}`;
    if(window.location.pathname!==path) window.history.pushState({},'',path);
    setPage(next);setSearch('');setFilter('todos');setModal(null);setEditing(null);
  };

  // No celular as tabelas viram cartões: cada célula recebe o título da coluna para exibir como rótulo.
  useEffect(()=>{
    document.querySelectorAll('.erp-table').forEach(table=>{
      const heads=[...table.querySelectorAll('thead th')].map(th=>th.textContent.trim());
      table.querySelectorAll('tbody tr').forEach(row=>[...row.children].forEach((cell,i)=>{
        if(heads[i]) cell.dataset.label=heads[i]; else delete cell.dataset.label;
      }));
    });
  });

  useEffect(()=>{
    const onPop=()=>setPage(pageFromPath(window.location.pathname));
    window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[]);

  const loadAll=async()=>{
    setAccess('checking');setLoadError('');
    try{
      const session=await Promise.race([
        getSupabase().auth.getSession(),
        new Promise((_,reject)=>setTimeout(()=>reject(Object.assign(new Error('A sessão demorou demais. Tente novamente.'),{status:503})),8000))
      ]);
      const authToken=session.data.session?.access_token;
      if(!authToken) return setAccess('login');
      const options={authToken,timeoutMs:15000};
      const requests={
        painel:async()=>setDashboard(await api('/api/erp/dashboard',options)),
        produtos:async()=>setProducts((await api('/api/erp/products',options)).products||[]),
        destaques:async()=>setProducts((await api('/api/erp/products',options)).products||[]),
        categorias:async()=>setCategories((await api('/api/erp/categories',options)).categories||[]),
        estoque:async()=>setStock(await api('/api/erp/stock',options)),
        clientes:async()=>setCustomers((await api('/api/erp/customers',options)).customers||[]),
        vendas:async()=>{const [saleData,productData,customerData]=await Promise.all([api('/api/erp/sales',options),api('/api/erp/products',options),api('/api/erp/customers',options)]);setSales(saleData.sales||[]);setProducts(productData.products||[]);setCustomers(customerData.customers||[]);},
        financeiro:async()=>setFinance(await api('/api/erp/finance',options)),
        ecommerce:async()=>setCommerce(await api('/api/erp/commerce',{...options,timeoutMs:10000}))
      };
      // A autorização e a página aberta carregam primeiro; as demais não seguram a entrada no ERP.
      const first=page in requests?page:'painel';
      await Promise.all(first==='painel'?[requests.painel()]:[requests.painel(),requests[first]()]);
      setAccess('ok');
      await Promise.allSettled(Object.entries(requests).filter(([name])=>name!=='painel'&&name!==first&&!(first==='vendas'&&['produtos','clientes'].includes(name))).map(([,load])=>load()));
    }catch(error){
      if(error.status===401) return setAccess('login');
      if(error.status===403) return setAccess('denied');
      setLoadError(error.message||'Não foi possível carregar o ERP');
      setAccess('error');
    }
  };
  useEffect(()=>{loadAll()},[]);

  const run=async(task,ok)=>{
    setBusy(true);
    try{
      await task();
      await loadAll();
      setModal(null);setEditing(null);
      if(ok) notify(ok);
    }catch(error){
      if(error.status===401) setAccess('login');
      notify(error.message||'Não foi possível salvar');
    }finally{
      setBusy(false);
    }
  };
  const exportSales=async format=>{
    setBusy(true);
    try{
      const {data:{session}}=await getSupabase().auth.getSession();
      if(!session?.access_token) throw new Error('Entre novamente para exportar as vendas');
      const response=await fetch(`/api/erp/sales?export=${format}`,{headers:{authorization:`Bearer ${session.access_token}`}});
      if(!response.ok) throw new Error((await response.json().catch(()=>({}))).error||'Não foi possível exportar as vendas');
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');link.href=url;link.download=`vendas-valente-fish.${format}`;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){notify(error.message||'Não foi possível exportar as vendas')}finally{setBusy(false)}
  };
  const saveProduct=async(form,share)=>{
    setBusy(true);
    try{
      const result=await api('/api/erp/products',{method:form.id?'PATCH':'POST',body:form});
      await loadAll();setEditing(null);
      if(share){setInstagramDraft({product:result.product,...share});setModal('instagram-product');notify('Produto salvo. Revise a peça antes de publicar no Instagram.');}
      else {setModal(null);notify(form.id?'Produto atualizado':'Produto publicado na loja');}
    }catch(error){if(error.status===401) setAccess('login');notify(error.message||'Não foi possível salvar o produto');}
    finally{setBusy(false);}
  };

  const current=pages.find(([id])=>id===page);
  const featuredCount=products.filter(item=>item.featured&&item.active).length;
  const match=value=>String(value||'').toLowerCase().includes(search.toLowerCase());
  const visibleProducts=products.filter(item=>{
    const text=match(item.name)||match(item.sku)||match(item.categoryName);
    const vis=filter==='todos'||(filter==='destaque'&&item.featured)||(filter==='categoria'&&item.active&&!item.featured)||(filter==='oculto'&&!item.active)||(filter==='baixo'&&item.stockQuantity<=2)||(filter.startsWith('coral:')&&item.coralType===filter.slice(6));
    return text&&vis;
  });
  const visibleCategories=categories.filter(item=>match(item.name)||match(item.slug));
  const visibleStock=stock.products.filter(item=>{
    const text=match(item.name)||match(item.sku)||match(resolveFamily({name:item.name,metadata:item.metadata||{}}).name);
    return text&&(filter==='todos'||(filter==='baixo'&&item.stock_quantity<=2));
  });
  const stockGroups=groupByFamily(visibleStock.map(item=>{
    const family=resolveFamily({name:item.name,metadata:item.metadata||{}});
    return {...item,familyName:family.name,familySlug:family.slug,searchNames:family.aliases};
  }));
  const stockSummary=useMemo(()=>{
    const byUnit={};
    let quantity=0,valueCents=0,withStock=0,critical=0,criticalCents=0;
    for(const item of stock.products){
      const qty=Number(item.stock_quantity)||0;
      const line=qty*(Number(item.price_cents)||0);
      quantity+=qty;
      valueCents+=line;
      if(qty>0) withStock+=1;
      if(qty<=2){critical+=1;criticalCents+=line;}
      const unit=item.sale_unit||'peca';
      byUnit[unit]=(byUnit[unit]||0)+qty;
    }
    const parts=Object.entries(byUnit).filter(([,qty])=>qty>0);
    const units=parts.length>1?parts.map(([unit,qty])=>`${qty} ${stockUnit(unit,qty)}`).join(' • '):`${stock.products.length} produtos cadastrados`;
    return {quantity,valueCents,withStock,critical,criticalCents,empty:stock.products.length-withStock,units};
  },[stock.products]);
  const visibleSales=sales.filter(item=>match(item.customer_name)||match(item.number)||match(item.payment_method)||item.items?.some(line=>match(line.productName)));
  const visibleCustomers=customers.filter(item=>match(item.full_name)||match(item.phone)||match(item.email));
  const visibleFinance=finance.entries.filter(item=>{
    const text=match(item.description)||match(item.category);
    return text&&(filter==='todos'||item.kind===filter);
  });
  const saleTotal=useMemo(()=>saleForm.items.reduce((sum,line)=>{
    const product=products.find(item=>item.id===line.productId);
    return sum+(product?(product.priceCents||0)*Number(line.quantity||0):0);
  },0),[saleForm.items,products]);
  const saleProducts=products.filter(item=>item.active&&item.stockQuantity>0&&(item.name.toLocaleLowerCase('pt-BR').includes(saleProductSearch.toLocaleLowerCase('pt-BR'))||item.sku?.toLocaleLowerCase('pt-BR').includes(saleProductSearch.toLocaleLowerCase('pt-BR'))));
  const saleDiscount=Number(String(saleForm.discount||'0').replace(/\./g,'').replace(',','.'))||0;
  const addSaleProduct=product=>setSaleForm(current=>{
    const found=current.items.find(line=>line.productId===product.id);
    if(found){if(Number(found.quantity)>=product.stockQuantity)return current;return {...current,items:current.items.map(line=>line.productId===product.id?{...line,quantity:Number(line.quantity)+1}:line)}}
    const empty=current.items.findIndex(line=>!line.productId);
    if(empty>=0)return {...current,items:current.items.map((line,index)=>index===empty?{productId:product.id,quantity:1}:line)};
    return {...current,items:[...current.items,{productId:product.id,quantity:1}]};
  });
  const commerceSources=commerce?.sources||[];
  const sourceTotal=commerceSources.reduce((sum,item)=>sum+item.visitors,0)||1;

  if(access==='checking') return <div className="erp-boot">Carregando ERP...</div>;
  if(access==='error') return <div className="erp-login"><div className="erp-form"><BrandLockup layout="stacked"/><h1>Não foi possível carregar o ERP</h1><p role="alert">{loadError}</p><button type="button" onClick={loadAll}>Tentar novamente</button></div></div>;
  if(access!=='ok') return <AdminLogin denied={access==='denied'} onSuccess={loadAll}/>;

  return <div className="app erp-app">
    <aside>
      <div className="brand"><BrandLockup tone="light" layout="stacked"/></div>
      <nav>
        {groups.map(([label,items])=><div className="erp-nav-group" key={label}>
          <small>{label}</small>
          {items.map(([id,name,Icon])=><button key={id} className={page===id?'active':''} onClick={()=>go(id)}><Icon size={18}/>{name}</button>)}
        </div>)}
      </nav>
      <footer><i/>ERP + e-commerce<small>Dados da loja física e da vitrine</small></footer>
    </aside>
    <main>
      <details className="erp-mobile-menu">
        <summary>Menu do painel</summary>
        <nav aria-label="Todas as páginas do admin">
          {groups.map(([label,items])=><div className="erp-mobile-menu-group" key={label}>
            <small>{label}</small>
            {items.map(([id,name,Icon])=><button type="button" key={id} className={page===id?'active':''} onClick={event=>{event.currentTarget.closest('details').open=false;go(id)}}><Icon size={18}/>{name}</button>)}
          </div>)}
        </nav>
      </details>
      <header className="erp-topbar">
        <div><span className="eyebrow">{groups.find(([,items])=>items.some(([id])=>id===page))?.[0]}</span><h1>{current[1]}</h1><p>{current[3]}</p></div>
        <div className="erp-top-actions">
          <button type="button" className="erp-ghost" onClick={loadAll}>Atualizar</button>
          <a className="sync" href="/" target="_blank" rel="noreferrer">Abrir loja <ArrowUpRight size={16}/></a>
        </div>
      </header>

      {page==='instagram'&&<InstagramBot notify={notify}/>}
      {page==='publicacoes'&&<InstagramMarketing notify={notify}/>}

      {page==='painel'&&dashboard&&<>
        <div className="erp-kpis">
          <article><small>Vendas do mês</small><strong>{formatPrice((dashboard.metrics.month_sales_cents||0)/100)}</strong><span>Hoje {formatPrice((dashboard.metrics.today_sales_cents||0)/100)}</span></article>
          <article><small>Produtos ativos</small><strong>{dashboard.metrics.products}</strong><span>{dashboard.metrics.featured} em destaque</span></article>
          <article><small>Estoque baixo</small><strong>{dashboard.metrics.low_stock}</strong><span>Reposição imediata</span></article>
          <article><small>Visitantes 30 dias</small><strong>{commerce?.metrics?.visitors||0}</strong><span>{commerce?.metrics?.add_to_carts||0} add to cart</span></article>
        </div>
        <div className="erp-split">
          <section className="card"><div className="erp-card-head"><h2>Últimas vendas</h2><button type="button" className="text-link" onClick={()=>go('vendas')}>Ver todas</button></div>{dashboard.recentSales?.length?dashboard.recentSales.map(sale=><div className="erp-row" key={sale.id}><div><b>#{sale.number} • {sale.customer_name}</b><small>{new Date(sale.sold_at).toLocaleString('pt-BR')}</small></div><strong>{formatPrice(sale.total_cents/100)}</strong></div>):<Empty title="Sem vendas ainda" text="Feche a primeira venda no PDV."/>}</section>
          <section className="card"><div className="erp-card-head"><h2>Origem da loja</h2><button type="button" className="text-link" onClick={()=>go('ecommerce')}>E-commerce</button></div>{commerceSources.length?commerceSources.map(item=><div className="erp-source" key={item.source}><div><b>{sourceLabel[item.source]||item.source}</b><small>{item.visitors} visitantes</small></div><i style={{width:`${Math.max(8,(item.visitors/sourceTotal)*100)}%`}}/></div>):<Empty title="Aguardando tráfego" text="As visitas da loja aparecem aqui."/>}</section>
        </div>
      </>}

      {page==='produtos'&&<section className="card">
        <Toolbar search={search} onSearch={setSearch} placeholder="Buscar produto, SKU ou categoria" filter={filter} onFilter={setFilter} filters={[['todos','Todos'],['destaque','Destaque'],['categoria','Só categoria'],['baixo','Estoque baixo'],['oculto','Ocultos'],...Object.entries(coralTypes).map(([id,type])=>[`coral:${id}`,type.label])]} action={<button type="button" onClick={()=>{setEditing(null);setShareInitially(false);setModal('produto')}}><Plus size={16}/> Novo produto</button>}/>
        <p className="erp-meta">{visibleProducts.length} produtos • {featuredCount}/{FEATURED_LIMIT} destaques</p>
        <table className="erp-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Vitrine</th><th></th></tr></thead>
          <tbody>{visibleProducts.map(item=><tr key={item.id}>
            <td className="erp-product-cell">{item.imageUrl&&<img src={item.imageUrl} alt=""/>}<div><b>{item.name}</b><small>{item.sku||item.slug}{item.familyName?` • ${item.familyName}`:''}</small></div></td>
            <td>{item.categoryName}</td>
            <td>{formatPrice((item.priceCents||0)/100)}</td>
            <td><Status tone={item.stockQuantity<=2?'warn':'ok'}>{item.stockQuantity} {stockUnit(item.saleUnit,item.stockQuantity)}{specimenLabel(item.exemplarMouths)?` • ${specimenLabel(item.exemplarMouths)}`:''}</Status></td>
            <td><Status tone={item.featured?'info':item.active?'ok':'muted'}>{item.featured?'Destaque':item.active?'Categoria':'Oculto'}</Status></td>
            <td className="erp-row-actions"><button type="button" className="erp-ghost" onClick={()=>{setEditing(item);setShareInitially(false);setModal('produto')}}>Editar</button><button type="button" className="erp-ghost" onClick={()=>{setEditing(item);setShareInitially(true);setModal('produto')}}>Divulgar no Instagram</button><button type="button" className="erp-danger" aria-label={`Apagar ${item.name}`} onClick={()=>{if(window.confirm(`Apagar definitivamente "${item.name}"?\n\nEle sai da loja e do ERP e não dá para desfazer. Pedidos e vendas antigos continuam no histórico.\n\nPara só esconder da loja, use "Editar" e desmarque "Visível no e-commerce".`))run(()=>api('/api/erp/products',{method:'DELETE',body:{id:item.id}}),'Produto apagado')}}><Trash2 size={14}/></button></td>
          </tr>)}</tbody>
        </table>
        {!visibleProducts.length&&<Empty title="Nenhum produto neste filtro" text="Ajuste a busca ou cadastre um item."/>}
      </section>}

      {page==='destaques'&&<section className="card"><div className="erp-card-head"><h2>Destaques da página inicial</h2><span>{featuredCount}/{FEATURED_LIMIT}</span></div><p className="erp-meta">Selecione produtos para a vitrine e ajuste a ordem no cadastro. Número menor aparece primeiro.</p>{products.filter(item=>item.featured).sort((a,b)=>(a.featuredRank||0)-(b.featuredRank||0)).map(item=><div className="erp-row" key={item.id}><div className="erp-featured-item">{item.imageUrl&&<img src={item.imageUrl} alt=""/>}<div><b>{item.name}</b><small>Ordem {item.featuredRank||0} • {item.active?'Visível':'Oculto'}</small></div></div><button type="button" className="erp-ghost" onClick={()=>{setEditing(item);setShareInitially(false);setModal('produto')}}>Editar destaque</button></div>)}<h3>Adicionar destaque</h3><div className="erp-featured-picker">{products.filter(item=>!item.featured&&item.active).map(item=><button key={item.id} type="button" onClick={()=>{setEditing(item);setShareInitially(false);setModal('produto')}}>{item.imageUrl&&<img src={item.imageUrl} alt=""/>}<span>{item.name}</span><Plus size={15}/></button>)}</div></section>}

      {page==='categorias'&&<section className="card">
        <Toolbar search={search} onSearch={setSearch} placeholder="Buscar categoria" action={<button type="button" onClick={()=>setModal('categoria')}><Plus size={16}/> Nova categoria</button>}/>
        <table className="erp-table"><thead><tr><th>Categoria</th><th>No menu</th><th>Produtos</th><th></th></tr></thead>
          <tbody>{visibleCategories.map(category=><tr key={category.id}>
            <td><b>{category.name}</b><small>{category.description||`/${category.slug}`}</small></td>
            <td>/{category.slug}</td>
            <td>{category.product_count}</td>
            <td className="erp-row-actions"><button type="button" className="erp-danger" onClick={()=>run(()=>api('/api/erp/categories',{method:'DELETE',body:{id:category.id}}),'Categoria removida')}><Trash2 size={14}/></button></td>
          </tr>)}</tbody>
        </table>
        <h2>Tipos de corais</h2><p className="erp-meta">Subcategorias de Corais para a loja e a busca. O tipo é sugerido pelo nome e pode ser ajustado em Novo produto ou Editar.</p><div className="erp-coral-types">{Object.entries(coralTypes).map(([id,type])=><button key={id} type="button" onClick={()=>{go('produtos');setFilter(`coral:${id}`)}}><b>{type.label}</b><small>{type.description} • {products.filter(item=>item.coralType===id).length} produtos</small></button>)}</div>
      </section>}

      {page==='estoque'&&<>
      <div className="erp-kpis">
        <article><small>Quantidade total</small><strong>{stockSummary.quantity}</strong><span>{stockSummary.units}</span></article>
        <article><small>Valor em estoque</small><strong>{formatPrice(stockSummary.valueCents/100)}</strong><span>Preço de venda × quantidade</span></article>
        <article><small>Com saldo</small><strong>{stockSummary.withStock}</strong><span>{stockSummary.empty} zerados</span></article>
        <article><small>Estoque crítico</small><strong>{stockSummary.critical}</strong><span>{formatPrice(stockSummary.criticalCents/100)} até 2 unidades</span></article>
      </div>
      <section className="card">
        <Toolbar search={search} onSearch={setSearch} placeholder="Buscar no estoque" filter={filter} onFilter={setFilter} filters={[['todos','Todos'],['baixo','Crítico']]} action={<button type="button" onClick={()=>setModal('estoque')}><Plus size={16}/> Lançar movimento</button>}/>
        <table className="erp-table"><thead><tr><th>Produto</th><th>Atual</th></tr></thead>
          <tbody>{stockGroups.map(group=><React.Fragment key={group.slug}><tr><td colSpan={2}><b>{group.name}</b><small>{group.pieces.length} {group.pieces.length===1?'peça':'peças'}</small></td></tr>{group.pieces.map(item=><tr key={item.id}><td><b>{item.name}</b><small>{item.sku||item.category}</small></td><td><Status tone={item.stock_quantity<=2?'warn':'ok'}>{item.stock_quantity} {stockUnit(item.sale_unit,item.stock_quantity)}{specimenLabel(item.exemplar_mouths)?` • ${specimenLabel(item.exemplar_mouths)}`:''}</Status></td></tr>)}</React.Fragment>)}</tbody>
        </table>
        <h2 className="erp-sub">Movimentações</h2>
        <table className="erp-table"><thead><tr><th>Quando</th><th>Produto</th><th>Tipo</th><th>Qtd</th></tr></thead>
          <tbody>{stock.movements.map(item=><tr key={item.id}><td>{new Date(item.created_at).toLocaleString('pt-BR')}</td><td>{item.product_name}</td><td>{item.kind}</td><td>{item.quantity}</td></tr>)}</tbody>
        </table>
      </section>
      </>}

      {page==='vendas'&&<section className="card">
        <Toolbar search={search} onSearch={setSearch} placeholder="Buscar venda, cliente ou produto" action={<div className="erp-sale-tools"><button type="button" className="erp-ghost" disabled={busy} onClick={()=>exportSales('csv')}>CSV</button><button type="button" className="erp-ghost" disabled={busy} onClick={()=>exportSales('json')}>JSON</button><button type="button" onClick={()=>setModal('venda')}><Plus size={16}/> Abrir PDV</button></div>}/>
        <p className="erp-meta">Venda presencial baixa o estoque do mesmo catálogo usado no e-commerce. Itens zerados podem ficar arquivados para reativação futura.</p>
        <table className="erp-table"><thead><tr><th>Venda</th><th>Cliente</th><th>Produtos</th><th>Pagamento</th><th>Total</th></tr></thead>
          <tbody>{visibleSales.map(sale=><tr key={sale.id}><td><b>#{sale.number}</b><small>{new Date(sale.sold_at).toLocaleString('pt-BR')}</small></td><td>{sale.customer_name}</td><td>{sale.items?.map(line=><small key={line.id}>{line.quantity}× {line.productName}</small>)}</td><td><Status tone="ok">{sale.payment_method}</Status></td><td><b>{formatPrice(sale.total_cents/100)}</b>{sale.discount_cents>0&&<small>Desconto {formatPrice(sale.discount_cents/100)}</small>}</td></tr>)}</tbody>
        </table>
        {!visibleSales.length&&<Empty title="Nenhuma venda encontrada" text="Registre uma venda de balcão."/>}
      </section>}

      {page==='clientes'&&<section className="card">
        <Toolbar search={search} onSearch={setSearch} placeholder="Buscar nome, WhatsApp ou e-mail" action={<button type="button" onClick={()=>setModal('cliente')}><Plus size={16}/> Novo cliente</button>}/>
        <table className="erp-table"><thead><tr><th>Cliente</th><th>Contato</th><th>Compras</th><th></th></tr></thead>
          <tbody>{visibleCustomers.map(customer=><tr key={customer.id}>
            <td><b>{customer.full_name}</b><small>{customer.notes||'Loja física'}</small></td>
            <td>{customer.phone||customer.email||'—'}</td>
            <td>{customer.sale_count} • {formatPrice((customer.total_spent_cents||0)/100)}</td>
            <td className="erp-row-actions"><button type="button" className="erp-danger" onClick={()=>run(()=>api('/api/erp/customers',{method:'DELETE',body:{id:customer.id}}),'Cliente removido')}><Trash2 size={14}/></button></td>
          </tr>)}</tbody>
        </table>
      </section>}

      {page==='financeiro'&&<>
        <div className="erp-kpis">
          <article><small>Receitas do mês</small><strong>{formatPrice((finance.summary.month_income_cents||0)/100)}</strong><span>Inclui vendas</span></article>
          <article><small>Despesas do mês</small><strong>{formatPrice((finance.summary.month_expense_cents||0)/100)}</strong><span>Lançamentos manuais</span></article>
          <article><small>Saldo</small><strong>{formatPrice(((finance.summary.month_income_cents||0)-(finance.summary.month_expense_cents||0))/100)}</strong><span>Mês corrente</span></article>
        </div>
        <section className="card">
          <Toolbar search={search} onSearch={setSearch} placeholder="Buscar lançamento" filter={filter} onFilter={setFilter} filters={[['todos','Todos'],['receita','Receitas'],['despesa','Despesas']]} action={<button type="button" onClick={()=>setModal('financeiro')}><Plus size={16}/> Novo lançamento</button>}/>
          <table className="erp-table"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Valor</th></tr></thead>
            <tbody>{visibleFinance.map(entry=><tr key={entry.id}><td>{new Date(entry.created_at).toLocaleDateString('pt-BR')}</td><td><Status tone={entry.kind==='receita'?'ok':'warn'}>{entry.kind}</Status></td><td>{entry.description}<small>{entry.category}</small></td><td>{formatPrice(entry.amount_cents/100)}</td></tr>)}</tbody>
          </table>
        </section>
      </>}

      {page==='ecommerce'&&<div className="erp-commerce">
        <div className="erp-kpis">
          <article><small>Visitantes</small><strong>{commerce?.metrics?.visitors||0}</strong><span>Últimos 30 dias</span></article>
          <article><small>Buscas</small><strong>{commerce?.metrics?.searches||0}</strong><span>Termos digitados na loja</span></article>
          <article><small>Add to cart</small><strong>{commerce?.metrics?.add_to_carts||0}</strong><span>Itens colocados no carrinho</span></article>
          <article><small>Checkout</small><strong>{commerce?.metrics?.checkouts||0}</strong><span>Inícios de compra</span></article>
        </div>
        <div className="erp-split">
          <section className="card">
            <h2>De onde vieram</h2>
            <p className="erp-meta">Instagram, WhatsApp e outros canais da loja.</p>
            {commerceSources.length?commerceSources.map(item=><div className="erp-source" key={item.source}><div><b>{item.source==='instagram'?<><AtSign size={14}/> Instagram</>:item.source==='whatsapp'?'WhatsApp':sourceLabel[item.source]||item.source}</b><small>{item.visitors} visitantes • {Math.round((item.visitors/sourceTotal)*100)}%</small></div><i style={{width:`${Math.max(8,(item.visitors/sourceTotal)*100)}%`}}/></div>):<Empty title="Sem origem ainda" text="Links com ?utm_source=instagram ou whatsapp passam a aparecer aqui."/>}
          </section>
          <section className="card">
            <h2>O que as pessoas buscam</h2>
            {commerce?.searches?.length?commerce.searches.map(item=><div className="erp-row" key={item.query}><b>{item.query}</b><Status tone="info">{item.count}x</Status></div>):<Empty title="Nenhuma busca" text="As pesquisas da barra da loja entram nesta lista."/>}
          </section>
        </div>
        <div className="erp-split">
          <section className="card">
            <h2>Carrinhos abertos</h2>
            {commerce?.carts?.length?commerce.carts.map(cart=><div className="erp-cart" key={cart.visitor_id}>
              <div><b>{sourceLabel[cart.source]||cart.source}</b><small>{new Date(cart.created_at).toLocaleString('pt-BR')} • {cart.last_path}</small></div>
              <ul>{(cart.payload?.items||[]).map(item=><li key={item.name}>{item.quantity}× {item.name}</li>)}</ul>
            </div>):<Empty title="Nenhum carrinho ativo" text="Quando alguém adiciona um produto, o carrinho aparece aqui."/>}
          </section>
          <section className="card">
            <h2>Mais colocados no carrinho</h2>
            {commerce?.products?.length?commerce.products.map(item=><div className="erp-row" key={item.product_name}><b>{item.product_name}</b><span>{item.count}</span></div>):<Empty title="Sem itens ainda" text="O comportamento de carrinho da loja entra nesta aba."/>}
          </section>
        </div>
        <section className="card">
          <h2>Comportamento recente</h2>
          <table className="erp-table"><thead><tr><th>Quando</th><th>Ação</th><th>Detalhe</th><th>Origem</th></tr></thead>
            <tbody>{(commerce?.activity||[]).map(item=><tr key={item.id}>
              <td>{new Date(item.created_at).toLocaleString('pt-BR')}</td>
              <td>{eventLabel[item.event_type]||item.event_type}</td>
              <td>{item.query||item.product_name||item.path||'—'}</td>
              <td>{sourceLabel[item.source]||item.source}</td>
            </tr>)}</tbody>
          </table>
        </section>
      </div>}
    </main>
    <div className="mobileNav erp-mobile-nav">{pages.map(([id,label,Icon])=><button key={id} className={page===id?'active':''} onClick={()=>go(id)}><Icon size={18}/><small>{label}</small></button>)}</div>

    <Modal open={modal==='produto'} title={editing?'Editar produto':'Novo produto'} onClose={()=>setModal(null)} wide>
      <ProductForm key={`${editing?.id||'new'}-${shareInitially}`} categories={categories} initial={editing} busy={busy} notify={notify} onSubmit={saveProduct} shareInitially={shareInitially}/>
    </Modal>
    <Modal open={modal==='instagram-product'} title="Divulgar produto no Instagram" onClose={()=>{setModal(null);setInstagramDraft(null)}} wide>
      {instagramDraft&&<ProductInstagramComposer draft={instagramDraft} notify={notify} onDone={()=>{setModal(null);setInstagramDraft(null)}}/>}
    </Modal>
    <Modal open={modal==='categoria'} title="Nova categoria" onClose={()=>setModal(null)}>
      <form className="erp-form" onSubmit={event=>{event.preventDefault();run(async()=>{await api('/api/erp/categories',{method:'POST',body:categoryForm});setCategoryForm({name:'',description:''})},'Categoria no menu da loja')}}>
        <Field label="Nome"><input value={categoryForm.name} onChange={event=>setCategoryForm(current=>({...current,name:event.target.value}))} required/></Field>
        <Field label="Descrição"><input value={categoryForm.description} onChange={event=>setCategoryForm(current=>({...current,description:event.target.value}))}/></Field>
        <div className="erp-actions"><button type="submit" disabled={busy}>Criar categoria</button></div>
      </form>
    </Modal>
    <Modal open={modal==='estoque'} title="Movimentar estoque" onClose={()=>setModal(null)}>
      <form className="erp-form" onSubmit={event=>{event.preventDefault();run(async()=>{await api('/api/erp/stock',{method:'POST',body:stockForm});setStockForm(current=>({...current,quantity:1,reason:''}))},'Estoque atualizado')}}>
        <Field label="Produto"><select value={stockForm.productId} onChange={event=>setStockForm(current=>({...current,productId:event.target.value}))} required><option value="">Selecione</option>{stock.products.map(item=><option key={item.id} value={item.id}>{item.name} ({item.stock_quantity} {stockUnit(item.sale_unit,item.stock_quantity)})</option>)}</select></Field>
        <Field label="Tipo"><select value={stockForm.kind} onChange={event=>setStockForm(current=>({...current,kind:event.target.value}))}><option value="entrada">Entrada</option><option value="saida">Saída</option><option value="ajuste">Ajuste para</option></select></Field>
        <Field label="Quantidade"><input type="number" min="1" value={stockForm.quantity} onChange={event=>setStockForm(current=>({...current,quantity:event.target.value}))}/></Field>
        <Field label="Motivo"><input value={stockForm.reason} onChange={event=>setStockForm(current=>({...current,reason:event.target.value}))} placeholder="Compra, perda, contagem..."/></Field>
        <div className="erp-actions"><button type="submit" disabled={busy}>Lançar</button></div>
      </form>
    </Modal>
    <Modal open={modal==='venda'} title="PDV • Venda presencial" onClose={()=>setModal(null)} wide>
      <form className="erp-form" onSubmit={event=>{event.preventDefault();run(async()=>{await api('/api/erp/sales',{method:'POST',body:saleForm});setSaleForm({customerId:'',customerName:'',paymentMethod:'pix',discount:'',archiveSoldOut:true,items:[{productId:'',quantity:1}]})},'Venda registrada e estoque atualizado')}}>
        <p className="erp-meta">Registre aqui uma venda já paga na loja. Esta tela não cobra pelo Mercado Pago; ela registra o pagamento informado e baixa o estoque do e-commerce.</p>
        <div className="erp-form-grid">
          <Field label="Cliente"><select value={saleForm.customerId} onChange={event=>setSaleForm(current=>({...current,customerId:event.target.value}))}><option value="">Cliente avulso</option>{customers.map(customer=><option key={customer.id} value={customer.id}>{customer.full_name}</option>)}</select></Field>
          <Field label="Nome no cupom"><input value={saleForm.customerName} onChange={event=>setSaleForm(current=>({...current,customerName:event.target.value}))} placeholder="Cliente balcão"/></Field>
          <Field label="Pagamento"><select value={saleForm.paymentMethod} onChange={event=>setSaleForm(current=>({...current,paymentMethod:event.target.value}))}><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option><option value="transferencia">Transferência</option></select></Field>
          <Field label="Desconto"><input value={saleForm.discount} onChange={event=>setSaleForm(current=>({...current,discount:event.target.value}))} placeholder="0,00"/></Field>
        </div>
        <Field label="Buscar produto no catálogo"><input type="search" value={saleProductSearch} onChange={event=>setSaleProductSearch(event.target.value)} placeholder="Nome ou SKU"/></Field>
        <div className="erp-pdv-products" aria-label="Produtos disponíveis no PDV">{saleProducts.slice(0,40).map(product=><button type="button" key={product.id} onClick={()=>addSaleProduct(product)} disabled={Number(saleForm.items.find(line=>line.productId===product.id)?.quantity||0)>=product.stockQuantity}>
          {product.media?.find(item=>item.kind!=='video')?.url?<img src={product.media.find(item=>item.kind!=='video').url} alt=""/>:<span className="erp-pdv-no-image"><Package size={24}/></span>}
          <span><b>{product.name}</b><small>{product.sku||product.categoryName} • {product.stockQuantity} {stockUnit(product.saleUnit,product.stockQuantity)}</small><strong>{formatPrice(product.priceCents/100)}</strong></span><Plus size={16}/>
        </button>)}{!saleProducts.length&&<p className="erp-meta">Nenhum produto disponível para esta busca.</p>}</div>
        <h3 className="erp-sub">Itens da venda</h3>
        {saleForm.items.map((line,index)=><div className="erp-sale-line" key={index}>
          <select value={line.productId} onChange={event=>setSaleForm(current=>({...current,items:current.items.map((item,i)=>i===index?{...item,productId:event.target.value}:item)}))} required>
            <option value="">Produto</option>
            {products.filter(item=>item.id===line.productId||saleProducts.includes(item)).map(item=><option key={item.id} value={item.id} disabled={saleForm.items.some((other,i)=>i!==index&&other.productId===item.id)}>{item.name} • {item.stockQuantity} {stockUnit(item.saleUnit,item.stockQuantity)} • {formatPrice((item.priceCents||0)/100)}</option>)}
          </select>
          <input type="number" min="1" max={products.find(item=>item.id===line.productId)?.stockQuantity||undefined} aria-label="Quantidade" value={line.quantity} onChange={event=>setSaleForm(current=>({...current,items:current.items.map((item,i)=>i===index?{...item,quantity:event.target.value}:item)}))}/>
          <button type="button" className="erp-ghost" onClick={()=>setSaleForm(current=>({...current,items:current.items.filter((_,i)=>i!==index).concat(current.items.length===1?[{productId:'',quantity:1}]:[])}))}>Remover</button>
        </div>)}
        <label className="erp-sale-archive"><input type="checkbox" checked={saleForm.archiveSoldOut} onChange={event=>setSaleForm(current=>({...current,archiveSoldOut:event.target.checked}))}/><span>Arquivar produtos que zerarem nesta venda<small>Saem da vitrine, permanecem no histórico e podem ser reativados em Produtos.</small></span></label>
        <div className="erp-sale-summary"><span>Subtotal <b>{formatPrice(saleTotal/100)}</b></span><span>Desconto <b>{formatPrice(saleDiscount)}</b></span></div>
        <div className="erp-actions">
          <button type="button" className="erp-ghost" onClick={()=>setSaleForm(current=>({...current,items:[...current.items,{productId:'',quantity:1}]}))}>Mais item</button>
          <strong>Total {formatPrice(Math.max(0,saleTotal/100-saleDiscount))}</strong>
          <button type="submit" disabled={busy||saleDiscount<0||saleDiscount*100>saleTotal||!saleForm.items.every(line=>line.productId&&Number(line.quantity)>=1&&Number(line.quantity)<=Number(products.find(item=>item.id===line.productId)?.stockQuantity||0))}>Registrar venda paga</button>
        </div>
      </form>
    </Modal>
    <Modal open={modal==='cliente'} title="Novo cliente" onClose={()=>setModal(null)}>
      <form className="erp-form" onSubmit={event=>{event.preventDefault();run(async()=>{await api('/api/erp/customers',{method:'POST',body:customerForm});setCustomerForm({name:'',phone:'',email:'',notes:''})},'Cliente cadastrado')}}>
        <Field label="Nome"><input value={customerForm.name} onChange={event=>setCustomerForm(current=>({...current,name:event.target.value}))} required/></Field>
        <Field label="WhatsApp"><input value={customerForm.phone} onChange={event=>setCustomerForm(current=>({...current,phone:event.target.value}))}/></Field>
        <Field label="E-mail"><input value={customerForm.email} onChange={event=>setCustomerForm(current=>({...current,email:event.target.value}))}/></Field>
        <Field label="Observação"><input value={customerForm.notes} onChange={event=>setCustomerForm(current=>({...current,notes:event.target.value}))}/></Field>
        <div className="erp-actions"><button type="submit" disabled={busy}>Cadastrar</button></div>
      </form>
    </Modal>
    <Modal open={modal==='financeiro'} title="Novo lançamento" onClose={()=>setModal(null)}>
      <form className="erp-form" onSubmit={event=>{event.preventDefault();run(async()=>{await api('/api/erp/finance',{method:'POST',body:financeForm});setFinanceForm(current=>({...current,description:'',amount:''}))},'Lançamento salvo')}}>
        <Field label="Tipo"><select value={financeForm.kind} onChange={event=>setFinanceForm(current=>({...current,kind:event.target.value}))}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></Field>
        <Field label="Categoria"><input value={financeForm.category} onChange={event=>setFinanceForm(current=>({...current,category:event.target.value}))}/></Field>
        <Field label="Descrição"><input value={financeForm.description} onChange={event=>setFinanceForm(current=>({...current,description:event.target.value}))} required/></Field>
        <Field label="Valor"><input value={financeForm.amount} onChange={event=>setFinanceForm(current=>({...current,amount:event.target.value}))} placeholder="150,00" required/></Field>
        <div className="erp-actions"><button type="submit" disabled={busy}>Lançar</button></div>
      </form>
    </Modal>
  </div>;
}
