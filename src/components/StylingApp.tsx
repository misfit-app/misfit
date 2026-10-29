import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X, Camera, ImagePlus, Link as LinkIcon, Shirt, ChartNoAxesCombined, Layers, UserRound, Check, SlidersHorizontal, Heart, LogOut, ChevronRight, Sparkles, Trash2, Upload, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { GarmentIllustration } from './GarmentIllustration';
import { SaveProgressSheet } from './SaveProgressSheet';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/integrations/supabase/client';
import { hydrateFromCloud, savePersistedProfile, savePersistedWardrobeItem, deletePersistedWardrobeItem, claimGuestDataNow } from '@/lib/persistence';
import { getSessionId } from '@/lib/session';
import { CATEGORIES, EMPTY_PROFILE, normalizeGarment, organization, withUsage, analyzeLook, type Garment, type Category, type StyleProfile } from '@/lib/styling';
import referenceSheet from '@/assets/style-reference-sheet.jpg';

type Tab = 'wardrobe' | 'organization' | 'looks' | 'profile';
const labels = { en: { top: 'Tops', bottom: 'Bottoms', shoe: 'Shoes', accessory: 'Accessories', standalone: 'One-pieces' }, pt: { top: 'Tops', bottom: 'Partes de baixo', shoe: 'Sapatos', accessory: 'Acessórios', standalone: 'Peças únicas' } };
const silOptions: Record<Category, string[]> = { top: ['shirt', 't-shirt', 'blazer', 'jacket', 'sweater'], bottom: ['trousers', 'jeans', 'skirt', 'shorts'], shoe: ['sneakers', 'boots', 'sandals'], accessory: ['bag', 'scarf', 'belt'], standalone: ['dress', 'jumpsuit'] };
const colourOptions = ['cream', 'white', 'graphite', 'black', 'sage', 'blue', 'navy', 'terracotta', 'wine', 'camel', 'blush', 'pink'];
const translatedColours: Record<string, string> = { cream: 'creme', white: 'branco', graphite: 'grafite', black: 'preto', sage: 'sálvia', blue: 'azul', navy: 'azul-marinho', terracotta: 'terracota', wine: 'vinho', camel: 'caramelo', blush: 'rosa claro', pink: 'rosa' };
function PhotoReference({ index }: { index: number }) {
  return <div className="reference-photo"><img src={referenceSheet} alt={`Style inspiration ${index + 1}`} loading={index < 4 ? 'eager' : 'lazy'} style={{ left: `${-(index % 4) * 100}%`, top: `${-Math.floor(index / 4) * 100}%` }} /></div>;
}
function mergeProfile(raw: unknown): StyleProfile {
  const value = raw && typeof raw === 'object' ? raw as Partial<StyleProfile> : {};
  return { ...EMPTY_PROFILE, ...value, targets: { ...EMPTY_PROFILE.targets, ...value.targets }, attributes: { ...EMPTY_PROFILE.attributes, ...value.attributes }, references: value.references || [], customReferences: value.customReferences || [], looks: value.looks || [] };
}
export function StylingApp() {
  const { lang, setLang } = useI18n();
  const pt = lang === 'pt-BR';
  const text = (en: string, br: string) => pt ? br : en;
  const categoryLabels = labels[pt ? 'pt' : 'en'];
  const [tab, setTab] = useState<Tab>('wardrobe');
  const [profile, setProfile] = useState<StyleProfile>(EMPTY_PROFILE);
  const [items, setItems] = useState<Garment[]>([]);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [detail, setDetail] = useState<string | null>(null);
  const [entry, setEntry] = useState(false);
  const [settings, setSettings] = useState(false);
  const [editingReferences, setEditingReferences] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [assembling, setAssembling] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);
  const [auth, setAuth] = useState(false);
  const [notice, setNotice] = useState('');
  const storageKey = useRef('');
  const latest = useRef({ profile, items });
  latest.current = { profile, items };
  useEffect(() => {
    let active = true;
    async function restore(claim = false) {
      setReady(false);
      const { data } = await supabase.auth.getSession();
      if (claim) await claimGuestDataNow();
      const key = `misfit.styling.${data.session?.user.id || getSessionId()}`;
      storageKey.current = key;
      let cached: { profile?: unknown; items?: Record<string, unknown>[] } = {};
      try { cached = JSON.parse(localStorage.getItem(key) || '{}'); } catch { /* Optional cache. */ }
      const cloud = await hydrateFromCloud();
      if (!active) return;
      const cloudProfile = cloud?.profile?.data?.styling;
      const nextProfile = mergeProfile(cached.profile || cloudProfile);
      if (!cached.profile && !cloudProfile && (cloud?.profile?.has_completed_onboarding || cloud?.wardrobe.length)) nextProfile.completed = true;
      const nextItems = (cached.items || cloud?.wardrobe || []).map(normalizeGarment);
      setProfile(nextProfile); setItems(nextItems); setSignedIn(Boolean(data.session)); setReady(true);
    }
    void restore();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        const guest = latest.current;
        // Save the guest's new styling fields before claiming the existing guest rows.
        savePersistedProfile({ data: { styling: guest.profile }, has_completed_onboarding: guest.profile.completed });
        void restore(true);
      }
      if (event === 'SIGNED_OUT') void restore();
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(storageKey.current, JSON.stringify({ profile, items })); } catch { setNotice(text('Your device is low on storage. Keep this page open while your changes sync.', 'Seu dispositivo está sem espaço. Mantenha esta página aberta enquanto as alterações são salvas.')); }
    savePersistedProfile({ language: lang, has_completed_onboarding: profile.completed, data: { styling: profile } });
  }, [profile, items, ready, lang]);
  const wardrobe = withUsage(items, profile.looks);
  const stats = organization(wardrobe, profile.targets);
  const current = wardrobe.find(x => x.id === detail);
  const chosen = wardrobe.filter(x => selected.includes(x.id));
  const analysis = analyzeLook(chosen, pt);
  const saved = profile.looks.filter(x => x.status === 'saved');
  function saveItem(item: Garment) {
    setItems(prev => [...prev.filter(x => x.id !== item.id), item]);
    savePersistedWardrobeItem(item); setEntry(false);
  }
  function saveLook() {
    if (chosen.length < 2) return;
    const look = { id: crypto.randomUUID(), garmentIds: selected, ...analysis, date: new Date().toISOString(), status: 'saved' as const };
    setProfile(p => ({ ...p, looks: [look, ...p.looks] }));
    setSelected([]); setAssembling(false); setAnalyzed(false); setNotice(text('Look saved. A new way to wear what you own.', 'Look salvo. Um novo jeito de usar o que é seu.'));
  }
  function discardLook() {
    if (analyzed) setProfile(p => ({ ...p, looks: [{ id: crypto.randomUUID(), garmentIds: selected, ...analysis, date: new Date().toISOString(), status: 'discarded' }, ...p.looks] }));
    setSelected([]); setAnalyzed(false); setAssembling(false);
  }
  if (!ready) return <main className="styling-app loading-app"><span className="wordmark">misfit<span>✳</span></span><div className="loading-line"/><p>{text('Making room for your style…', 'Abrindo espaço para o seu estilo…')}</p></main>;
  if (!profile.completed || editingReferences) return <ReferenceOnboarding profile={profile} pt={pt} editing={editingReferences} onCancel={() => setEditingReferences(false)} onFinish={p => { setProfile({ ...p, completed: true }); setEditingReferences(false); setTab('wardrobe'); }} />;
  return <div className="styling-app">
    <header className="brand-bar"><span className="wordmark">misfit<span>✳</span></span><span className="brand-caption">{text('a little more you', 'mais a sua cara')}</span><Button variant="ghost" size="icon" aria-label={text('Preferences', 'Preferências')} title={text('Preferences', 'Preferências')} onClick={() => setSettings(true)}><SlidersHorizontal/></Button></header>
    {notice && <div className="app-notice" role="status">{notice}<Button variant="ghost" size="icon" aria-label={text('Dismiss', 'Fechar')} onClick={() => setNotice('')}><X/></Button></div>}
    <main className="styling-main">
      {current ? <>
        <Button variant="ghost" className="back-link" onClick={() => setDetail(null)}><ArrowLeft/>{text('Your wardrobe', 'Seu guarda-roupa')}</Button>
        <div className="detail-visual"><GarmentIllustration item={current}/>{current.image && <img className="original-photo" src={current.image} alt={text('Original garment photo', 'Foto original da peça')} referrerPolicy="no-referrer"/>}</div>
        <p className="section-kicker">{categoryLabels[current.category]}</p><h1>{current.name}</h1><p className="secondary-copy">{text(`Worn in ${current.usageCount} saved looks`, `Em ${current.usageCount} looks salvos`)}</p><p className="handwritten">{text('The details make it yours.', 'O detalhe é o que faz ser seu.')}</p>
        <dl className="spec-list">{(['colour', 'pattern', 'texture', 'fit', 'layering', 'proportion', 'styling', 'detail'] as const).map((key, i) => <div key={key}><dt>{pt ? ['Cor', 'Estampa', 'Textura', 'Caimento', 'Camada', 'Proporção', 'Ocasião', 'Acabamento'][i] : key}</dt><dd>{pt && key === 'colour' ? translatedColours[current[key]] || current[key] : current[key]}</dd></div>)}</dl>
        <Button className="primary-cta" onClick={() => { setSelected([current.id]); setDetail(null); setTab('looks'); setAssembling(true); setAnalyzed(false); }}><Layers/>{text('Build a look', 'Montar um look')}</Button>
        <Button variant="ghost" className="delete-item" onClick={() => { if (window.confirm(text('Remove this garment from your wardrobe?', 'Remover esta peça do guarda-roupa?'))) { deletePersistedWardrobeItem(current.id); setItems(p => p.filter(x => x.id !== current.id)); setDetail(null); } }}><Trash2/>{text('Remove garment', 'Remover peça')}</Button>
      </> : tab === 'wardrobe' ? <>
        <div className="heading-row"><div><p className="section-kicker">{text('YOUR EVERYDAY, RECONSIDERED', 'UM NOVO OLHAR PARA O SEU DIA')}</p><h1>{text('Hello', 'Olá')}{profile.name ? `, ${profile.name.split(' ')[0]}` : ''}<span className="heading-dot">.</span></h1><p className="secondary-copy">{text(`${items.length} pieces. Plenty of possibilities.`, `${items.length} peças. Muitas possibilidades.`)}</p></div><Button variant="ghost" className="mini-ring" aria-label={text('Open organization', 'Abrir organização')} onClick={() => setTab('organization')}><svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="23" className="ring-track"/><circle cx="28" cy="28" r="23" pathLength="100" strokeDasharray={`${stats.coverage} 100`} className="ring-progress"/></svg><span>{stats.coverage}%</span></Button></div>
        <p className="handwritten">{text('Good style starts with what’s already yours.', 'Seu estilo começa no que já é seu.')}</p>
        <div className="category-filters"><Button variant="outline" className={filter === 'all' ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter('all')}>{text('All', 'Tudo')}</Button>{CATEGORIES.map(c => <Button key={c} variant="outline" className={filter === c ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter(c)}>{categoryLabels[c]}</Button>)}</div>
        {items.length === 0 ? <section className="empty-wardrobe"><div className="empty-art"><GarmentIllustration item={normalizeGarment({ id: 'empty', name: 'Shirt', silhouette: 'shirt', colour: 'sage' })}/></div><h2>{text('Your first piece, a fresh start.', 'A primeira peça. Um novo começo.')}</h2><p>{text('That shirt you reach for again and again? Start there.', 'Aquela camisa que você usa sempre? Comece por ela.')}</p><Button className="primary-cta" onClick={() => setEntry(true)}><Plus/>{text('Add your first garment', 'Adicionar a primeira peça')}</Button></section> : <div className="wardrobe-grid">{wardrobe.filter(x => filter === 'all' || x.category === filter).map(item => <Button key={item.id} variant="ghost" className="garment-tile" onClick={() => setDetail(item.id)}><GarmentIllustration item={item}/><span className="garment-name">{item.name}</span><span className="garment-meta">{pt ? translatedColours[item.colour] || item.colour : item.colour}</span></Button>)}</div>}
        {items.length > 0 && <p className="wardrobe-end">{text('A wardrobe that feels like you.', 'Um guarda-roupa com a sua cara.')}</p>}
        <Button size="icon" className="add-fab" aria-label={text('Add garment', 'Adicionar peça')} title={text('Add garment', 'Adicionar peça')} onClick={() => setEntry(true)}><Plus/></Button>
      </> : tab === 'organization' ? <>
        <p className="section-kicker">{text('THE BIGGER PICTURE', 'O GUARDA-ROUPA POR INTEIRO')}</p><div className="heading-row"><h1>{text('Room for balance', 'Espaço para equilibrar')}<span className="heading-dot">.</span></h1><Button variant="ghost" size="icon" title={text('Category targets', 'Metas por categoria')} aria-label={text('Category targets', 'Metas por categoria')} onClick={() => setSettings(true)}><Settings2/></Button></div><p className="handwritten">{text('Less guesswork. More good combinations.', 'Menos dúvida. Mais boas combinações.')}</p>
        <div className="organization-chart"><svg viewBox="0 0 240 240" aria-label={text('Actual wardrobe category proportions', 'Proporções reais das categorias')}><circle cx="120" cy="120" r="94" className="ring-track"/>{(() => { let offset = 0; return stats.rows.map((row, index) => { const start = offset; offset += row.percentage; return row.count > 0 ? <circle key={row.category} cx="120" cy="120" r="94" pathLength="100" strokeDasharray={`${Math.max(.2, row.percentage - 3)} ${100 - Math.max(.2, row.percentage - 3)}`} strokeDashoffset={-start} className={`segment segment-${index}`}/> : null; }); })()}</svg><div className="chart-number"><strong>{stats.usedPercentage}<small>%</small></strong><span>{text('pieces worn in\nsaved looks', 'peças usadas em\nlooks salvos')}</span></div></div>
        <div className="chart-legend">{stats.rows.map((row, i) => <div key={row.category}><span className={`legend-dot segment-bg-${i}`}/><span>{categoryLabels[row.category]}</span><span className="legend-count">{row.count} {text('pieces', 'peças')}</span><strong>{Math.round(row.percentage)}%</strong></div>)}</div>
        {items.length === 0 ? <div className="inline-empty"><h2>{text('Start with one piece.', 'Comece com uma peça.')}</h2><p>{text('Your wardrobe’s balance will take shape from there.', 'O equilíbrio do seu guarda-roupa começa ali.')}</p><Button variant="outline" onClick={() => setEntry(true)}><Plus/>{text('Add garment', 'Adicionar peça')}</Button></div> : stats.rows.filter(x => x.gap).map(row => <div className="gap-alert" key={row.category}><Sparkles/><div><p className="section-kicker">{text('REAL GAP', 'LACUNA REAL')}</p><h3>{categoryLabels[row.category]}</h3><p>{text(`Below your ${row.target}% target. A ${row.category === 'bottom' ? 'neutral bottom' : categoryLabels[row.category].toLowerCase().replace(/s$/, '')} could bring more of your pieces together.`, `Abaixo da sua meta de ${row.target}%. Uma peça desta categoria pode abrir novas combinações.`)}</p></div></div>)}
        <Button variant="ghost" className="text-action" onClick={() => setSettings(true)}>{text('Adjust your category targets', 'Ajustar metas por categoria')}<ArrowRight/></Button>
      </> : tab === 'looks' ? <>
        <p className="section-kicker">{text('PIECES, MEET POSSIBILITIES', 'PEÇAS QUE SE ENCONTRAM')}</p><h1>{assembling ? text('Make it your own', 'Do seu jeito') : text('Your looks', 'Seus looks')}<span className="heading-dot">.</span></h1><p className="handwritten">{text('Some things are better together.', 'Tem coisas que ficam melhores juntas.')}</p>
        {assembling ? <><div className="look-flatlay">{chosen.length ? chosen.map(item => <GarmentIllustration item={item} key={item.id}/>) : <p>{text('Which pieces feel right today?', 'Que peças combinam com o seu dia?')}</p>}</div>
          {analyzed ? <><div className="analysis-block"><p className="section-kicker">{text('A SECOND OPINION', 'UM SEGUNDO OLHAR')}</p><p>{analysis.analysis}</p><div className="reason-chips">{analysis.reasons.map(reason => <span key={reason}><Check/>{reason}</span>)}</div></div><Button className="primary-cta" onClick={saveLook}><Heart/>{text('Save this look', 'Salvar este look')}</Button><Button variant="ghost" className="text-action" onClick={() => setAnalyzed(false)}>{text('Keep editing', 'Continuar editando')}</Button></> : <><div className="picker-heading"><h2>{text('Pick your pieces', 'Escolha as peças')}</h2><span>{selected.length} {text('selected', 'selecionadas')}</span></div><div className="wardrobe-grid look-picker">{wardrobe.map(item => <Button key={item.id} variant="ghost" className={`garment-tile ${selected.includes(item.id) ? 'selected' : ''}`} aria-pressed={selected.includes(item.id)} onClick={() => setSelected(p => p.includes(item.id) ? p.filter(id => id !== item.id) : [...p, item.id])}><GarmentIllustration item={item}/><span className="garment-name">{item.name}</span>{selected.includes(item.id) && <span className="selection-check"><Check/></span>}</Button>)}</div><Button className="primary-cta" disabled={selected.length < 2} onClick={() => setAnalyzed(true)}><Sparkles/>{text('Take a closer look', 'Analisar combinação')}</Button></>}
          <Button variant="ghost" className="text-action" onClick={discardLook}>{text('Discard', 'Descartar')}</Button>
        </> : <><Button className="primary-cta" disabled={items.length < 2} onClick={() => { setAssembling(true); setSelected([]); setAnalyzed(false); }}><Plus/>{text('Put a look together', 'Montar um look')}</Button>{items.length < 2 && <div className="inline-empty"><h2>{text('A good pairing starts with two.', 'Uma boa dupla começa com duas peças.')}</h2><p>{text('Add a couple of garments to make your first combination.', 'Adicione algumas peças para criar a primeira combinação.')}</p><Button variant="outline" onClick={() => setEntry(true)}><Plus/>{text('Add garment', 'Adicionar peça')}</Button></div>}<div className="picker-heading"><h2>{text('Saved for another day', 'Para usar de novo')}</h2><span>{saved.length}</span></div>{saved.length === 0 && <p className="secondary-copy">{text('Your favourite combinations will find a home here.', 'Suas combinações favoritas ficam aqui.')}</p>}{saved.map(look => <article className="saved-look" key={look.id}><div className="saved-flatlay">{wardrobe.filter(x => look.garmentIds.includes(x.id)).map(item => <GarmentIllustration key={item.id} item={item}/>)}</div><div className="saved-look-body"><time>{new Date(look.date).toLocaleDateString(pt ? 'pt-BR' : 'en-GB', { day: 'numeric', month: 'long' })}</time><p>{look.analysis}</p><div className="reason-chips">{look.reasons.map(r => <span key={r}>{r}</span>)}</div><Button variant="ghost" size="icon" aria-label={text('Remove saved look', 'Remover look salvo')} onClick={() => setProfile(p => ({ ...p, looks: p.looks.map(l => l.id === look.id ? { ...l, status: 'discarded' } : l) }))}><Trash2/></Button></div></article>)}</>}
      </> : <>
        <p className="section-kicker">{text('UNIQUELY YOURS', 'SÓ SEU')}</p><div className="profile-heading"><div className="profile-avatar">{profile.name ? profile.name.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase() : 'm'}</div><div><h1>{profile.name || text('Your style', 'Seu estilo')}<span className="heading-dot">.</span></h1><p className="secondary-copy">{text('Always a work in progress.', 'Sempre em movimento.')}</p></div></div><p className="handwritten">{text('No one wears you quite like you do.', 'Ninguém veste você como você.')}</p>
        <div className="profile-stats"><div><strong>{items.length}</strong><span>{text('garments', 'peças')}</span></div><div><strong>{saved.length}</strong><span>{text('saved looks', 'looks salvos')}</span></div><div><strong>{stats.coverage}%</strong><span>{text('category balance', 'equilíbrio')}</span></div></div>
        <div className="picker-heading"><h2>{text('Your style, in a few words', 'Seu estilo, em poucas palavras')}</h2><Button variant="ghost" size="icon" aria-label={text('Edit style profile', 'Editar perfil de estilo')} onClick={() => setSettings(true)}><SlidersHorizontal/></Button></div><div className="profile-chips">{Object.entries(profile.attributes).map(([key, value]) => <span key={key}>{key}: {value}</span>)}</div>
        <div className="reference-strip">{profile.references.slice(0, 4).map(index => <PhotoReference key={index} index={index}/>)}</div>
        <section className="settings-list"><Button variant="ghost" onClick={() => setEditingReferences(true)}><ImagePlus/>{text('Edit style references', 'Editar referências')}<ChevronRight/></Button><Button variant="ghost" onClick={() => setSettings(true)}><SlidersHorizontal/>{text('Preferences', 'Preferências')}<ChevronRight/></Button><Button variant="ghost" onClick={() => setAuth(true)}><UserRound/>{signedIn ? text('Your account', 'Sua conta') : text('Save my progress', 'Salvar meu progresso')}<ChevronRight/></Button>{signedIn && <Button variant="ghost" onClick={async () => { await supabase.auth.signOut(); setTab('wardrobe'); }}><LogOut/>{text('Log out', 'Sair')}<ChevronRight/></Button>}</section>
      </>}
    </main>
    <nav className="styling-nav" aria-label={text('Main navigation', 'Navegação principal')}>{([{ key: 'wardrobe', icon: Shirt, en: 'Wardrobe', br: 'Armário' }, { key: 'organization', icon: ChartNoAxesCombined, en: 'Organization', br: 'Organização' }, { key: 'looks', icon: Layers, en: 'Looks', br: 'Looks' }, { key: 'profile', icon: UserRound, en: 'Profile', br: 'Perfil' }] as const).map(({ key, icon: Icon, en, br }) => <Button key={key} variant="ghost" className={tab === key ? 'nav-item active' : 'nav-item'} aria-current={tab === key ? 'page' : undefined} onClick={() => { setTab(key); setDetail(null); }}><Icon/><span>{text(en, br)}</span>{tab === key && <i/>}</Button>)}</nav>
    <GarmentEntry open={entry} onClose={() => setEntry(false)} onSave={saveItem} pt={pt}/>
    <Dialog open={settings} onOpenChange={setSettings}><DialogContent className="styling-dialog"><DialogTitle>{text('A little more personal', 'Mais a sua cara')}</DialogTitle><DialogDescription>{text('Make room for what matters to you.', 'Dê espaço ao que importa para você.')}</DialogDescription><label className="form-label">{text('Your name', 'Seu nome')}<input value={profile.name} onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}/></label><label className="form-label">{text('Language', 'Idioma')}<select value={lang} onChange={e => setLang(e.target.value as 'en' | 'pt-BR')}><option value="en">English</option><option value="pt-BR">Português</option></select></label><h3>{text('Your style preferences', 'Suas preferências de estilo')}</h3>{Object.entries(profile.attributes).map(([key, value]) => <label className="form-label" key={key}>{key}<input value={value} onChange={e => setProfile(p => ({ ...p, attributes: { ...p.attributes, [key]: e.target.value } }))}/></label>)}<h3>{text('Category minimum targets', 'Metas mínimas por categoria')}</h3><p className="secondary-copy">{text('Starter settings, not a rulebook. Set what works for your life.', 'Metas iniciais, não regras. Ajuste ao que faz sentido na sua vida.')}</p>{CATEGORIES.map(c => <label className="target-control" key={c}><span>{categoryLabels[c]}</span><input type="number" min="0" max="100" value={profile.targets[c]} onChange={e => setProfile(p => ({ ...p, targets: { ...p.targets, [c]: Math.min(100, Math.max(0, Number(e.target.value))) } }))}/><span>%</span></label>)}<Button className="primary-cta" onClick={() => setSettings(false)}><Check/>{text('Done', 'Pronto')}</Button></DialogContent></Dialog>
    <SaveProgressSheet open={auth} mode="signup" onOpenChange={setAuth}/>
  </div>;
}

function ReferenceOnboarding({ profile, pt, editing, onFinish, onCancel }: { profile: StyleProfile; pt: boolean; editing: boolean; onFinish: (p: StyleProfile) => void; onCancel: () => void }) {
  const [refs, setRefs] = useState(profile.references);
  const [custom, setCustom] = useState(profile.customReferences);
  const [phase, setPhase] = useState<'select' | 'duel'>('select');
  const [round, setRound] = useState(0);
  const [winners, setWinners] = useState<number[]>([]);
  const [uploadError, setUploadError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const text = (en: string, br: string) => pt ? br : en;
  const count = refs.length + custom.length;
  function finishDuel(winner: number) {
    const next = [...winners, winner]; setWinners(next);
    if (round >= Math.floor(refs.length / 2) - 1) {
      onFinish({ ...profile, references: [...next, ...refs.filter(x => !next.includes(x))], customReferences: custom });
    } else setRound(r => r + 1);
  }
  return <div className="styling-app onboarding-app"><header className="brand-bar"><span className="wordmark">misfit<span>✳</span></span><span className="onboarding-step">{phase === 'select' ? text('01 / YOUR EYE', '01 / SEU OLHAR') : text('02 / YOUR INSTINCT', '02 / SEU INSTINTO')}</span></header><main className="onboarding-main"><p className="section-kicker">{text('LET’S START WITH WHAT YOU LOVE', 'VAMOS COMEÇAR PELO QUE VOCÊ AMA')}</p><h1>{phase === 'select' ? <>{text('A style that’s', 'Um estilo que é')}<br/><em>{text('already yours.', 'só seu.')}</em></> : <>{text('Trust your', 'Confie no seu')}<br/><em>{text('first instinct.', 'primeiro olhar.')}</em></>}</h1><p className="handwritten">{text('Follow your eye. We’ll find the thread.', 'Siga seu olhar. A gente encontra o fio.')}</p><p className="onboarding-description">{phase === 'select' ? text('Choose 15–20 looks you’d love to wear. No labels, no right answers. Just what feels like you.', 'Escolha de 15 a 20 looks que você adoraria usar. Sem rótulos, sem respostas certas. Só o que é a sua cara.') : text('Which would you reach for? Pick the look that feels more like you.', 'Qual você escolheria? Vá no look que tem mais a sua cara.')}</p>
    {phase === 'select' ? <><div className="reference-toolbar"><span><strong>{count}</strong> / 20 {text('selected', 'selecionadas')}</span><Button variant="ghost" onClick={() => input.current?.click()}><Upload/>{text('Add yours', 'Adicionar suas')}</Button></div><input ref={input} className="sr-only" type="file" accept="image/*" multiple onChange={async e => { const files = Array.from(e.target.files || []).slice(0, 20 - count); for (const file of files) { if (file.size > 5 * 1024 * 1024) { setUploadError(text('Choose images smaller than 5 MB.', 'Escolha imagens menores que 5 MB.')); continue; } const data = await readImage(file); setCustom(p => [...p, data]); } }}/>{uploadError && <p role="alert">{uploadError}</p>}<div className="reference-grid">{custom.map((src, i) => <Button variant="ghost" className="reference-card picked" key={`custom-${i}`} aria-label={text('Remove your reference', 'Remover referência')} onClick={() => setCustom(p => p.filter((_, j) => j !== i))}><img src={src} alt={text('Your style reference', 'Sua referência de estilo')}/><span className="reference-check"><Check/></span></Button>)}{Array.from({ length: 20 }, (_, index) => <Button key={index} variant="ghost" className={`reference-card ${refs.includes(index) ? 'picked' : ''}`} aria-label={text(`Select reference ${index + 1}`, `Selecionar referência ${index + 1}`)} aria-pressed={refs.includes(index)} onClick={() => setRefs(p => p.includes(index) ? p.filter(x => x !== index) : count < 20 ? [...p, index] : p)}><PhotoReference index={index}/><span className="reference-check">{refs.includes(index) ? <Check/> : <Plus/>}</span></Button>)}</div></> : <><div className="duel-progress"><span>{round + 1} / {Math.floor(refs.length / 2)}</span></div><div className="reference-duel">{refs.slice(round * 2, round * 2 + 2).map(index => <Button variant="ghost" key={index} className="reference-card" onClick={() => finishDuel(index)}><PhotoReference index={index}/><span className="duel-label">{text('This feels like me', 'Esse é a minha cara')}<Heart/></span></Button>)}</div></>}
    </main>{phase === 'select' && <div className="onboarding-bottom"><div><span>{count >= 15 ? text('Your eye has good taste.', 'Seu olhar tem bom gosto.') : text(`${Math.max(0, 15 - count)} more to get to know your style`, `Mais ${Math.max(0, 15 - count)} para conhecer seu estilo`)}</span><Button className="primary-cta" disabled={count < 15} onClick={() => refs.length >= 2 ? setPhase('duel') : onFinish({ ...profile, references: refs, customReferences: custom })}>{text('Find my thread', 'Encontrar meu estilo')}<ArrowRight/></Button>{editing && <Button variant="ghost" onClick={onCancel}>{text('Cancel', 'Cancelar')}</Button>}</div></div>}</div>;
}

async function readImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try { const image = new Image(); image.src = url; await image.decode(); const canvas = document.createElement('canvas'); const scale = Math.min(1, 700 / Math.max(image.width, image.height)); canvas.width = image.width * scale; canvas.height = image.height * scale; const ctx = canvas.getContext('2d'); if (!ctx) return ''; ctx.drawImage(image, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/jpeg', .8); } finally { URL.revokeObjectURL(url); }
}
function GarmentEntry({ open, onClose, onSave, pt }: { open: boolean; onClose: () => void; onSave: (g: Garment) => void; pt: boolean }) {
  const [method, setMethod] = useState<'photo' | 'reference' | 'link'>('photo');
  const [category, setCategory] = useState<Category>('top');
  const [silhouette, setSilhouette] = useState('shirt');
  const [name, setName] = useState('');
  const [image, setImage] = useState('');
  const [link, setLink] = useState('');
  const [colour, setColour] = useState('cream');
  const [texture, setTexture] = useState('cotton');
  const [fit, setFit] = useState('regular');
  const [pattern, setPattern] = useState('solid');
  const [styling, setStyling] = useState('everyday');
  const [detail, setDetail] = useState('clean finish');
  const [layering, setLayering] = useState('base layer');
  const [proportion, setProportion] = useState('balanced');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const text = (en: string, br: string) => pt ? br : en;
  useEffect(() => { if (open) { setName(''); setImage(''); setLink(''); setError(''); } }, [open]);
  const preview = normalizeGarment({ id: 'preview', name: name || silhouette, category, silhouette, colour, pattern });
  return <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}><DialogContent className="styling-dialog garment-entry"><DialogTitle>{text('Make room for a piece', 'Espaço para uma nova peça')}</DialogTitle><DialogDescription>{text('Something you own. Something worth seeing again.', 'Uma peça sua. Que merece um novo olhar.')}</DialogDescription><div className="entry-methods">{([{ key: 'photo', icon: Camera, en: 'My photo', br: 'Minha foto' }, { key: 'reference', icon: ImagePlus, en: 'Reference', br: 'Referência' }, { key: 'link', icon: LinkIcon, en: 'Store link', br: 'Link da loja' }] as const).map(({ key, icon: Icon, en, br }) => <Button key={key} variant="outline" className={method === key ? 'active' : ''} onClick={() => { setMethod(key); setError(''); }}><Icon/>{text(en, br)}</Button>)}</div><form onSubmit={e => { e.preventDefault(); if (!name.trim()) return; if (method === 'link') { try { const parsed = new URL(link); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(); } catch { setError(text('Add a complete store URL beginning with https://.', 'Adicione um link completo começando com https://.')); return; } } else if (!image) { setError(text('Choose a garment photo first.', 'Escolha uma foto da peça primeiro.')); return; } onSave(normalizeGarment({ id: crypto.randomUUID(), name: name.trim(), category, silhouette, colour, image, texture, fit, pattern, styling, detail, layering, proportion, sourceUrl: method === 'link' ? link : undefined, inputMethod: method })); }}>
    {method === 'link' ? <label className="form-label">{text('Product URL', 'Link do produto')}<input type="url" required placeholder="https://…" value={link} onChange={e => setLink(e.target.value)}/></label> : <><input ref={input} className="sr-only" type="file" accept="image/*" capture={method === 'photo' ? 'environment' : undefined} onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setUploading(true); setError(''); try { if (file.size > 12 * 1024 * 1024) throw new Error(); setImage(await readImage(file)); } catch { setError(text('This photo could not be opened. Try a JPG or PNG under 12 MB.', 'Não foi possível abrir a foto. Tente JPG ou PNG menor que 12 MB.')); } finally { setUploading(false); } }}/><Button type="button" variant="outline" className="photo-upload" onClick={() => input.current?.click()}>{image ? <img src={image} alt={text('Selected garment', 'Peça escolhida')}/> : <><Camera/><span>{uploading ? text('Opening photo…', 'Abrindo foto…') : method === 'photo' ? text('Take or choose a photo', 'Tirar ou escolher uma foto') : text('Choose a reference photo', 'Escolher foto de referência')}</span></>}</Button></>}
    <div className="entry-preview"><GarmentIllustration item={preview}/><p className="handwritten">{text('A familiar piece, a fresh perspective.', 'Uma peça conhecida, um novo olhar.')}</p></div>
    <label className="form-label">{text('Garment name', 'Nome da peça')}<input required placeholder={text('e.g. My favourite linen shirt', 'Ex.: Minha camisa de linho favorita')} value={name} onChange={e => setName(e.target.value)}/></label><div className="form-grid"><label className="form-label">{text('Category', 'Categoria')}<select value={category} onChange={e => { const c = e.target.value as Category; setCategory(c); setSilhouette(silOptions[c][0]); }}>{CATEGORIES.map(c => <option key={c} value={c}>{labels[pt ? 'pt' : 'en'][c]}</option>)}</select></label><label className="form-label">{text('Shape', 'Tipo')}<select value={silhouette} onChange={e => setSilhouette(e.target.value)}>{silOptions[category].map(s => <option key={s}>{s}</option>)}</select></label></div>
    <fieldset className="colour-field"><legend>{text('Colour', 'Cor')}</legend><div className="colour-swatches">{colourOptions.map(c => <Button type="button" variant="ghost" size="icon" key={c} className={`colour-swatch fabric-${c} ${colour === c ? 'chosen' : ''}`} aria-label={pt ? translatedColours[c] : c} title={pt ? translatedColours[c] : c} aria-pressed={colour === c} onClick={() => setColour(c)}>{colour === c && <Check/>}</Button>)}</div></fieldset>
    <div className="form-grid">{[{ label: text('Texture', 'Textura'), value: texture, setter: setTexture, options: ['cotton', 'linen', 'denim', 'knit', 'leather', 'silk'] }, { label: text('Fit', 'Caimento'), value: fit, setter: setFit, options: ['regular', 'relaxed', 'fitted', 'oversized'] }, { label: text('Pattern', 'Estampa'), value: pattern, setter: setPattern, options: ['solid', 'striped', 'floral', 'checked'] }, { label: text('Occasion', 'Ocasião'), value: styling, setter: setStyling, options: ['everyday', 'work', 'evening', 'sport'] }, { label: text('Layering', 'Camada'), value: layering, setter: setLayering, options: ['base layer', 'outer layer', 'standalone'] }, { label: text('Proportion', 'Proporção'), value: proportion, setter: setProportion, options: ['balanced', 'cropped', 'long', 'wide'] }].map(field => <label className="form-label" key={field.label}>{field.label}<select value={field.value} onChange={e => field.setter(e.target.value)}>{field.options.map(o => <option key={o}>{o}</option>)}</select></label>)}</div><label className="form-label">{text('Finishing detail', 'Detalhe de acabamento')}<input value={detail} onChange={e => setDetail(e.target.value)}/></label>{error && <p className="form-error" role="alert">{error}</p>}<Button type="submit" className="primary-cta" disabled={uploading}><Plus/>{text('Add to my wardrobe', 'Adicionar ao guarda-roupa')}</Button></form></DialogContent></Dialog>;
}