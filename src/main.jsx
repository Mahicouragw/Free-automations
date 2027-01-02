import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Check, CheckCircle2, ChevronDown,
  CircleHelp, Clock3, ExternalLink, Eye, FileText, Filter, Instagram, Link2, LoaderCircle,
  Menu, MessageCircle, MoreHorizontal, Pause, Play, Plus, Send, Settings2, ShieldCheck,
  Sparkles, Trash2, Users, X, Zap
} from 'lucide-react';
import './styles.css';

const reelData = [
  { id: 'reel-01', caption: 'The 3-minute morning reset I swear by ☀️', views: '24.8k', comments: 142, thumbnail: 'https://images.unsplash.com/photo-1499209974431-9dddcece7f88?auto=format&fit=crop&w=600&q=85', date: '2 days ago' },
  { id: 'reel-02', caption: 'A little reminder to make room for good things ✨', views: '18.2k', comments: 86, thumbnail: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=600&q=85', date: '5 days ago' },
  { id: 'reel-03', caption: 'What I wish I knew before starting my business', views: '12.6k', comments: 59, thumbnail: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=600&q=85', date: '1 week ago' },
  { id: 'reel-04', caption: 'Your Sunday reset checklist, saved in one place 📝', views: '9.4k', comments: 37, thumbnail: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=600&q=85', date: '2 weeks ago' }
];
const starterRules = [
  { id: 'sample-1', reelId: 'reel-01', keywords: ['RESET', 'MORNING'], match: 'contains', followerGate: true, payloadType: 'link', dmText: 'Hey! Here’s the reset routine I mentioned ☀️', payload: { url: 'https://example.com/morning-reset' }, replyText: 'Just sent it your way! Check your DMs ☀️', status: 'active', demo: true },
  { id: 'sample-2', reelId: 'reel-03', keywords: ['GUIDE'], match: 'exact', followerGate: false, payloadType: 'pdf', dmText: 'Here’s the free starter guide. Hope it helps!', payload: { url: 'https://example.com/business-guide.pdf' }, replyText: 'Check your inbox for the guide 📩', status: 'active', demo: true }
];
const initialLogs = [
  { id: 'l1', username: 'sarah.makes', comment: 'RESET please, I need this!', reelId: 'reel-01', follower: 'following', dm: 'sent', reply: 'sent', time: new Date(Date.now() - 4 * 60000).toISOString() },
  { id: 'l2', username: 'thecozyedit', comment: 'MORNING routine ✨', reelId: 'reel-01', follower: 'not following', dm: 'skipped', reply: 'sent', time: new Date(Date.now() - 22 * 60000).toISOString() },
  { id: 'l3', username: 'by.jules', comment: 'GUIDE', reelId: 'reel-03', follower: 'not required', dm: 'sent', reply: 'sent', time: new Date(Date.now() - 58 * 60000).toISOString() }
];
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const saveStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const reelOf = (id) => reelData.find((r) => r.id === id) || reelData[0];
const apiFetch = (path, options = {}) => fetch(`${import.meta.env.VITE_API_BASE_URL || ''}${path}`, { credentials: 'include', ...options });
const niceTime = (time) => { const mins = Math.max(1, Math.round((Date.now() - new Date(time).getTime()) / 60000)); return mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.floor(mins / 60)}h ago` : `${Math.floor(mins / 1440)}d ago`; };

function App() {
  const [rules, setRules] = useState(() => readStore('replyflow_rules', starterRules));
  const [logs, setLogs] = useState(() => readStore('replyflow_logs', initialLogs));
  const [demo, setDemo] = useState(() => readStore('replyflow_demo', true));
  const [connected, setConnected] = useState(false);
  const [connectedAccount, setConnectedAccount] = useState(null);
  const [serverRequiresAuth, setServerRequiresAuth] = useState(false);
  const [serverAuthenticated, setServerAuthenticated] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);
  const [reels, setReels] = useState(reelData);
  const [loadingReels, setLoadingReels] = useState(false);
  const [view, setView] = useState('dashboard');
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState('all');
  const [toast, setToast] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [rule, setRule] = useState(null);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => { saveStore('replyflow_rules', rules); }, [rules]);
  useEffect(() => { saveStore('replyflow_logs', logs); }, [logs]);
  useEffect(() => { saveStore('replyflow_demo', demo); }, [demo]);
  const refreshConnection = useCallback(async () => {
    try {
      const sessionResponse = await apiFetch('/api/session');
      const session = await sessionResponse.json();
      setServerRequiresAuth(Boolean(session.required));
      setServerAuthenticated(Boolean(session.authenticated));
      if (typeof session.demo === 'boolean') setDemo(session.demo);
      if (!session.authenticated) return;
      const accountResponse = await apiFetch('/api/instagram/account');
      const accountData = await accountResponse.json();
      if (accountResponse.status === 401) { setServerRequiresAuth(true); setServerAuthenticated(false); return; }
      setConnected(Boolean(accountData.connected));
      setConnectedAccount(accountData.accounts?.[0] || null);
      const reelsResponse = await apiFetch('/api/reels');
      const reelDataResponse = await reelsResponse.json();
      if (reelsResponse.ok && reelDataResponse.reels?.length) setReels(reelDataResponse.reels);
      const [automationsResponse, activityResponse] = await Promise.all([apiFetch('/api/automations'), apiFetch('/api/logs')]);
      if (automationsResponse.ok) {
        const saved = await automationsResponse.json();
        if (Array.isArray(saved.automations)) setRules(saved.automations);
      }
      if (activityResponse.ok) {
        const saved = await activityResponse.json();
        if (Array.isArray(saved.logs)) setLogs(saved.logs);
      }
      if (!automationsResponse.ok && automationsResponse.status >= 500) setToast('ReplyFlow storage is not ready. Your automation was not loaded.');
      if (!accountResponse.ok && accountData.error) setToast(accountData.error);
    } catch {}
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthResult = params.get('instagram_auth');
    if (oauthResult) {
      const messages = {
        connected: 'Instagram connected. Demo mode is still on; no comments or DMs will be sent.',
        setup_required: 'Instagram sign-in is not configured yet. Finish the private Meta and Vercel setup first.',
        cancelled: 'Instagram connection was cancelled.',
        state_invalid: 'The secure Instagram sign-in expired. Start Connect Instagram again.',
        code_missing: 'Meta did not return a sign-in code. Try Connect Instagram again.',
        token_exchange_failed: 'Meta could not complete authorization. Check the app login configuration and try again.',
        select_one_account: 'Share exactly one Instagram professional account in the Meta login configuration, then reconnect.',
        account_lookup_failed: 'Meta authorization worked, but ReplyFlow could not verify the shared Instagram account. Check the account permissions and try again.'
      };
      setToast(messages[oauthResult] || 'Instagram sign-in did not complete. Try again.');
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    }
    apiFetch('/api/health').then((r) => r.json()).then((d) => { if (typeof d.demo === 'boolean') setDemo(d.demo); }).catch(() => {});
    refreshConnection();
  }, [refreshConnection]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 3000); return () => clearTimeout(timer); }, [toast]);

  const activeCount = rules.filter((r) => r.status === 'active').length;
  const filteredLogs = useMemo(() => logs.filter((l) => (filter === 'all' || (filter === 'sent' ? l.dm === 'sent' : l.follower === 'not following' || l.follower === 'unknown')) && `${l.username} ${l.comment}`.toLowerCase().includes(logSearch.toLowerCase())), [logs, filter, logSearch]);
  const changeView = (next) => { setView(next); setMobileNav(false); document.getElementById('main-scroll')?.scrollTo({ top: 0, behavior: 'smooth' }); };
  const loadReels = () => { setLoadingReels(true); apiFetch('/api/reels').then((r) => r.json()).then((d) => { if (d.reels) setReels(d.reels); setToast('Your latest Reels are ready'); }).catch(() => setToast('Demo Reels loaded')).finally(() => setLoadingReels(false)); };
  const startRule = (selected = reelData[0], existing = null) => {
    setRule(existing ? { ...existing, payload: { ...existing.payload } } : { id: null, reelId: selected.id, keywords: [], match: 'contains', followerGate: false, payloadType: 'link', dmText: '', payload: { url: '', title: '', price: '', tag: '' }, replyText: 'Just sent you a DM! Check your inbox 💌', status: 'active' });
    setKeywordDraft(''); setModal('builder');
  };
  const addKeyword = (value = keywordDraft) => { const word = value.trim().replace(/^#/, '').toUpperCase(); if (word && !rule.keywords.includes(word)) setRule({ ...rule, keywords: [...rule.keywords, word] }); setKeywordDraft(''); };
  const updatePayload = (key, value) => setRule({ ...rule, payload: { ...rule.payload, [key]: value } });
  const saveRule = async () => {
    if (!rule.keywords.length) return setToast('Add at least one trigger keyword');
    if (!rule.dmText.trim()) return setToast('Add a message for your DM');
    if (rule.payloadType !== 'text' && !rule.payload.url?.trim()) return setToast('Add a link or resource URL');
    const saved = { ...rule, id: rule.id || `rule-${Date.now()}`, updatedAt: new Date().toISOString() };
    let finalRule = saved;
    try {
      const response = await apiFetch('/api/automations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saved) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok && serverRequiresAuth && serverAuthenticated) return setToast(result.error || 'ReplyFlow could not save this rule to its server.');
      if (response.ok && result.automation) finalRule = result.automation;
    } catch {
      if (serverRequiresAuth && serverAuthenticated) return setToast('ReplyFlow server is unavailable. This rule was not saved.');
    }
    setRules((prev) => [finalRule, ...prev.filter((x) => x.id !== finalRule.id)]);
    setModal(null); setToast(demo ? 'Demo rule saved for simulation only' : 'Automation saved and activated');
  };
  const toggleRule = async (item) => { const updated = { ...item, status: item.status === 'active' ? 'paused' : 'active' }; setRules((prev) => prev.map((x) => x.id === item.id ? updated : x)); apiFetch(`/api/automations/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) }).catch(() => {}); setToast(demo ? `Demo rule ${updated.status === 'active' ? 'enabled' : 'paused'}; no Instagram messages are sent` : updated.status === 'active' ? 'Automation activated' : 'Automation paused'); };
  const deleteRule = (item) => { setRules((prev) => prev.filter((x) => x.id !== item.id)); apiFetch(`/api/automations/${item.id}`, { method: 'DELETE' }).catch(() => {}); setModal(null); setToast('Automation deleted'); };
  const testRule = async (selected = rule) => {
    if (!selected?.keywords?.length) return setToast('Add a keyword to test this rule');
    setTestBusy(true);
    let event;
    try { const response = await apiFetch('/api/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ automationId: selected.id, rule: selected, comment: `${selected.keywords[0]} please!`, username: 'demo.creator' }) }); const data = await response.json(); if (data.result) event = data.result; } catch {}
    const item = { id: `log-${Date.now()}`, username: event?.username || 'demo.creator', comment: event?.comment || `${selected.keywords[0]} please!`, reelId: selected.reelId, follower: selected.followerGate ? 'unknown' : 'not required', dm: 'sent', reply: 'sent', time: new Date().toISOString() };
    setLogs((prev) => [item, ...prev]); setTestBusy(false); setToast('Test complete — simulated DM and reply sent');
  };
  const toggleDemo = async () => {
    if (!demo) {
      setDemo(true);
      apiFetch('/api/mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: true }) }).catch(() => {});
      setToast('Demo mode enabled — no messages will be sent');
      return;
    }
    try {
      const response = await apiFetch('/api/mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo: false }) });
      const data = await response.json();
      if (!response.ok) return setToast(data.error || 'Live automations are not ready yet');
      setDemo(false);
    } catch { setToast('Could not change mode. Keep using safe demo mode.'); }
  };
  const connectInstagram = () => {
    setLoginBusy(true);
    window.location.assign(`${import.meta.env.VITE_API_BASE_URL || ''}/api/auth/instagram`);
  };

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Sparkles size={19} strokeWidth={2.2}/></div><span>replyflow</span><span className="brand-beta">BETA</span><button className="mobile-close icon-button" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={19}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <button className={`account-switch ${view === 'settings' ? 'account-current' : ''}`} onClick={() => changeView('settings')}><div className="avatar">S</div><div className="account-name"><strong>Studio Sunday</strong><span>{connected ? `@${connectedAccount?.username || 'Instagram account'}` : 'Connect an account'}</span></div><ChevronDown size={15} className="switch-chevron"/></button>
      <nav className="nav-links" aria-label="Main navigation">
        <div className="nav-group-label">AUTOMATION</div>
        <button className={`nav-item ${view === 'dashboard' ? 'nav-active' : ''}`} onClick={() => changeView('dashboard')}><Zap size={18}/><span>Overview</span></button>
        <button className={`nav-item ${view === 'automations' ? 'nav-active' : ''}`} onClick={() => changeView('automations')}><MessageCircle size={18}/><span>Automations</span><span className="nav-count">{activeCount}</span></button>
        <button className={`nav-item ${view === 'activity' ? 'nav-active' : ''}`} onClick={() => changeView('activity')}><Activity size={18}/><span>Activity</span>{logs.length > 0 && <span className="nav-dot"/>}</button>
        <div className="nav-group-label nav-tools">PREFERENCES</div>
        <button className={`nav-item ${view === 'settings' ? 'nav-active' : ''}`} onClick={() => changeView('settings')}><Settings2 size={18}/><span>Settings</span></button>
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><div className="help-icon"><CircleHelp size={16}/></div><strong>Need a hand?</strong><p>Get your first automation up and running.</p><button onClick={() => setModal('help')}>Visit the help center <ArrowUpRight size={13}/></button></div>
        <button className="profile-row" onClick={() => changeView('settings')}><div className="profile-avatar">A</div><div className="profile-info"><strong>Alex Morgan</strong><span>Free plan</span></div><MoreHorizontal size={19} className="profile-more"/></button>
      </div>
    </aside>
    {mobileNav && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)}/>}
    <main className="main-panel" id="main-scroll">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{view === 'dashboard' ? 'Overview' : view === 'automations' ? 'Automations' : view === 'activity' ? 'Activity' : 'Settings'}</strong></div></div><div className="topbar-right"><button className={`mode-pill ${demo ? 'mode-demo' : 'mode-live'}`} onClick={toggleDemo} title="Toggle demo simulation mode"><span className="mode-dot"/>{demo ? 'Demo mode' : 'Live mode'}<span className="mode-switch"><span/></span></button><button className="icon-button notification-button" aria-label="Notifications" onClick={() => changeView('activity')}><Bell size={18}/><i/></button><div className={`connected-status ${connected ? 'is-connected' : ''}`}><span className="status-dot"/>{connected ? 'Connected' : 'Not connected'}</div><button className="top-connect" onClick={connected ? () => changeView('settings') : connectInstagram}>{connected ? 'Account settings' : <><Instagram size={15}/> Connect Instagram</>}</button></div></header>
      <div className="page-content">
        {view === 'dashboard' && <>
          <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-spark">✳</span> YOUR INSTAGRAM, ON AUTOPILOT</div><h1>Good morning, Alex <span className="wave">✦</span></h1><p className="welcome-sub">Turn comments into conversations, while you do your thing.</p></div><button className="button-primary new-rule-top" onClick={() => startRule(reels[0])}><Plus size={17}/> New automation</button></section>
          {!connected && <div className="connect-banner"><div className="banner-icon"><Instagram size={21}/></div><div className="banner-copy"><strong>Connect Instagram to load your Reels</strong><span>Account connection is ready to configure. Comment replies and DMs remain simulated for now.</span></div><button onClick={connectInstagram}>Connect account <ArrowRight size={15}/></button><button className="banner-dismiss" onClick={() => setToast('You can connect anytime from the top bar')} aria-label="Dismiss"><X size={16}/></button></div>}
          <div className="stat-grid"><StatCard label={demo ? 'Sample comment events' : 'Comments captured'} value={String(logs.length)} detail={demo ? 'Demo data only' : 'Recent events'} icon={<MessageCircle size={17}/>} color="mint"/><StatCard label={demo ? 'Simulated DMs' : 'DMs sent'} value={String(logs.filter((l) => l.dm === 'sent').length)} detail={demo ? 'Not sent to Instagram' : 'Recent sends'} icon={<Send size={17}/>} color="lilac"/><StatCard label={demo ? 'Demo rules' : 'Active automations'} value={String(activeCount)} detail={demo ? 'Saved locally for testing' : 'Across your Reels'} icon={<Zap size={17}/>} color="peach"/><StatCard label="Follower status" value="Unavailable" detail="Meta has no general follower check" icon={<Users size={17}/>} color="blue"/></div>
          <div className="dashboard-grid"><section className="panel reels-panel"><div className="panel-heading"><div><div className="section-kicker">GET STARTED</div><h2>Choose a Reel</h2><p>Pick a post to turn comments into your next conversation.</p></div><button className="button-outline refresh-btn" onClick={loadReels} disabled={loadingReels}>{loadingReels ? <LoaderCircle size={15} className="spin"/> : <ArrowRight size={15}/>} {loadingReels ? 'Loading' : 'Load my Reels'}</button></div><div className="reel-grid">{reels.map((reel, i) => <article className="reel-card" key={reel.id}><div className="reel-image-wrap"><img src={reel.thumbnail} alt=""/><span className="reel-type"><Instagram size={11}/> REEL</span><span className="reel-duration">{i === 0 ? '0:28' : i === 1 ? '0:16' : i === 2 ? '0:42' : '0:31'}</span></div><div className="reel-card-info"><div className="reel-metrics"><span><Eye size={12}/>{reel.views}</span><span><MessageCircle size={12}/>{reel.comments}</span></div><p>{reel.caption}</p><div className="reel-footer"><span>{reel.date}</span><button onClick={() => startRule(reel)}>Select Reel <ArrowRight size={13}/></button></div></div></article>)}</div><div className="reel-footnote"><span className="mini-check"><Check size={11}/></span> Showing your latest Reels <span>·</span> Select one to create a comment trigger</div></section>
            <section className="panel activity-panel"><div className="activity-heading"><div><div className="section-kicker">{demo ? 'DEMO EVENTS' : "WHAT'S HAPPENING"}</div><h2>Recent activity</h2></div><button className="text-link" onClick={() => changeView('activity')}>View all <ArrowRight size={14}/></button></div><div className="activity-list">{logs.slice(0, 4).map((log) => <ActivityRow key={log.id} log={log} demo={demo}/>)}{!logs.length && <div className="empty-small">Your activity will show up here.</div>}</div><button className="activity-bottom-link" onClick={() => changeView('activity')}>See all activity <ArrowRight size={14}/></button></section>
          </div>
          <section className="panel automations-panel"><div className="list-heading"><div><div className="section-kicker">YOUR WORKFLOWS</div><h2>{demo ? 'Demo rules' : 'Active automations'} <span className="heading-count">{activeCount}</span></h2></div><button className="button-outline" onClick={() => changeView('automations')}>Manage all <ArrowRight size={14}/></button></div>{rules.length ? <div className="automation-table-wrap"><AutomationTable rules={rules.slice(0, 3)} demo={demo} onToggle={toggleRule} onEdit={(r) => startRule(reelOf(r.reelId), r)} onDelete={(r) => setModal({ type: 'delete', rule: r })}/></div> : <EmptyRules onCreate={() => startRule(reels[0])}/>}</section>
          <footer className="page-footer"><span>Made for the conversations that matter <span className="footer-heart">♥</span></span><span>ReplyFlow <span className="footer-sep">·</span> Instagram automation, simplified</span></footer>
        </>}
        {view === 'automations' && <><PageTitle eyebrow={demo ? 'DEMO WORKFLOWS' : 'YOUR WORKFLOWS'} title="Automations" subtitle={demo ? 'Rules are saved for simulation only; no Instagram replies or DMs are sent.' : 'Build, manage, and fine-tune your comment triggers.'} action={<button className="button-primary" onClick={() => startRule(reels[0])}><Plus size={17}/> New automation</button>}/><div className="automation-summary"><div><Zap size={17}/><strong>{activeCount} {demo ? 'enabled in demo' : 'active'}</strong><span>{demo ? 'not running on Instagram' : 'automations running'}</span></div><div><Pause size={16}/><strong>{rules.length - activeCount} paused</strong><span>{demo ? 'demo rules only' : 'ready when you are'}</span></div></div><section className="panel full-list-panel">{rules.length ? <div className="automation-table-wrap"><AutomationTable rules={rules} demo={demo} onToggle={toggleRule} onEdit={(r) => startRule(reelOf(r.reelId), r)} onDelete={(r) => setModal({ type: 'delete', rule: r })}/></div> : <EmptyRules onCreate={() => startRule(reels[0])}/>}</section></>}
        {view === 'activity' && <><PageTitle eyebrow={demo ? 'SIMULATION LOG' : 'LIVE FEED'} title="Activity" subtitle={demo ? 'Sample and simulated events only; no Instagram comments or DMs are processed.' : 'A clear view of every comment trigger and what happened next.'}/><section className="panel logs-panel"><div className="logs-toolbar"><div className="logs-count"><span className="live-indicator"/> All events <span className="count-chip">{filteredLogs.length}</span></div><div className="log-actions"><label className="searchbox"><input value={logSearch} onChange={(e) => setLogSearch(e.target.value)} placeholder="Search activity"/><span>⌕</span></label><div className="filter-wrap"><Filter size={14}/><select aria-label="Filter activity" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All activity</option><option value="sent">DM sent</option><option value="gated">Follower gated</option></select></div><button className="button-outline clear-button" onClick={() => { setLogs([]); setToast('Activity log cleared'); }}>Clear logs</button></div></div>{filteredLogs.length ? <div className="log-table"><div className="log-row log-header"><span>COMMENT</span><span>REEL</span><span>FOLLOWER CHECK</span><span>DM STATUS</span><span>REPLY STATUS</span><span>TIME</span></div>{filteredLogs.map((l) => <LogRow key={l.id} log={l} demo={demo}/>)}</div> : <div className="empty-logs"><div className="empty-logs-icon"><Activity size={23}/></div><strong>No activity found</strong><span>Try adjusting your filter, or run a test automation.</span><button className="button-outline" onClick={() => setFilter('all')}>Show all activity</button></div>}</section><div className="log-note"><ShieldCheck size={16}/> <span>Activity is stored in this browser in demo mode. Live events require an active Meta webhook subscription.</span></div></>}
        {view === 'settings' && <><PageTitle eyebrow="PREFERENCES" title="Account settings" subtitle="Connect your Instagram account and configure your workspace."/><div className="settings-grid"><section className="panel settings-card"><div className="settings-card-head"><div className="settings-icon ig-settings"><Instagram size={21}/></div><div><h2>Instagram account</h2><p>Connect a Business or Creator account through Meta.</p></div></div><div className="account-preview"><div className="avatar large-avatar">S</div><div><strong>{connected ? `@${connectedAccount?.username || 'Instagram account'}` : 'No account connected'}</strong><span>{connected ? `${connectedAccount?.accountType || 'Instagram professional'} · Connected` : 'Connect to load your posts and Reels'}</span></div><span className={`account-state ${connected ? 'connected-label' : ''}`}><span className="status-dot"/>{connected ? 'Connected' : 'Not connected'}</span></div><button className="button-primary settings-connect" onClick={connected ? () => setToast('Account is connected') : connectInstagram}><Instagram size={16}/>{connected ? 'Reconnect account' : 'Connect Instagram'}</button><p className="settings-hint"><ShieldCheck size={14}/> Your access token stays on your server and is never exposed to the browser.</p></section><section className="panel settings-card"><div className="settings-card-head"><div className="settings-icon demo-settings"><Sparkles size={20}/></div><div><h2>Test mode</h2><p>Try the complete workflow safely, without messaging anyone.</p></div></div><div className="mode-setting-row"><div><strong>Demo / Simulation mode</strong><span>DMs and replies are simulated locally.</span></div><button className={`toggle ${demo ? 'toggle-on' : ''}`} onClick={toggleDemo} role="switch" aria-checked={demo}><span/></button></div><div className="settings-hint bordered-hint"><CircleHelp size={14}/> Turn this off only after Meta credentials and webhooks are configured.</div></section><section className="panel settings-card config-card"><div className="settings-card-head"><div className="settings-icon config-settings"><Settings2 size={20}/></div><div><h2>Live API setup</h2><p>Credentials belong in server environment variables — never in this browser.</p></div><span className="coming-label">SERVER CONFIG</span></div><div className="config-checklist"><div><span className="check-circle"><Check size={12}/></span><span><strong>Meta Unified Login</strong><small>App ID + config ID + server-only App Secret</small></span><span className={connected ? 'config-done' : 'config-pending'}>{connected ? 'Connected' : 'Pending'}</span></div><div><span className="check-circle"><Check size={12}/></span><span><strong>Instagram account lookup</strong><small>Verified after Meta shares one professional account</small></span><span className={connected ? 'config-done' : 'config-pending'}>{connected ? 'Ready' : 'Pending'}</span></div><div><span className="check-circle"><Check size={12}/></span><span><strong>Webhook setup (next phase)</strong><small>META_APP_SECRET · verify token · callback URL</small></span><span className="config-pending">Pending</span></div></div><div className="config-footer"><FileText size={15}/><span>See <strong>SETUP.md</strong> for step-by-step Meta setup and required permissions.</span><button onClick={() => setModal('help')}>View guide <ArrowUpRight size={13}/></button></div></section></div></>}
      </div>
    </main>
    {modal === 'builder' && rule && <BuilderModal rule={rule} setRule={setRule} keywordDraft={keywordDraft} setKeywordDraft={setKeywordDraft} addKeyword={addKeyword} updatePayload={updatePayload} onClose={() => setModal(null)} onSave={saveRule} onTest={() => testRule(rule)} testBusy={testBusy}/>}
    {modal === 'connect' && <Modal onClose={() => setModal(null)} title="Connect Instagram"><div className="connect-modal-content"><div className="connect-modal-icon"><Instagram size={25}/></div><h3>Bring your conversations together.</h3><p>Connect a professional Instagram account to load your Reels. Replies and DMs remain simulated while live automation is built.</p><div className="connect-steps"><div><span>1</span><p>Use an Instagram <strong>Business or Creator</strong> account.</p></div><div><span>2</span><p>Continue to Meta and choose the Instagram account to share.</p></div><div><span>3</span><p>Approve only the permissions shown in Meta’s consent screen.</p></div></div><button className="button-primary connect-modal-button" onClick={() => { setModal(null); connectInstagram(); }}>Continue to Meta <ArrowRight size={15}/></button><div className="safe-note"><ShieldCheck size={14}/> Demo mode is safe to explore — no messages will be sent.</div></div></Modal>}
    {modal === 'help' && <Modal onClose={() => setModal(null)} title="Quick setup guide"><div className="help-modal-content"><p>Get ReplyFlow ready for your Instagram account in a few steps.</p><ol><li>Use a professional Instagram account and open the <strong>Unified Login</strong> setup in your Meta app.</li><li>Create a Meta login configuration that shares only the intended Instagram account and uses the required permissions.</li><li>Set App ID, App Secret, configuration ID, and the exact OAuth callback URL in the server’s private settings.</li><li>Keep Demo mode on. Comment and message webhooks still need to be implemented and verified before live sending.</li></ol><p className="help-doc-link"><FileText size={15}/> Full, permission-aware guide: <strong>SETUP.md</strong></p><button className="button-primary" onClick={() => { setModal(null); changeView('settings'); }}>Open settings <ArrowRight size={14}/></button></div></Modal>}
    {modal?.type === 'delete' && <Modal onClose={() => setModal(null)} title="Delete automation?"><div className="delete-modal"><div className="delete-icon"><Trash2 size={22}/></div><p>This will permanently remove the automation for <strong>{reelOf(modal.rule.reelId).caption}</strong>.</p><div className="modal-actions"><button className="button-outline" onClick={() => setModal(null)}>Keep automation</button><button className="button-danger" onClick={() => deleteRule(modal.rule)}><Trash2 size={15}/> Delete automation</button></div></div></Modal>}
    {serverRequiresAuth && !serverAuthenticated && <div className="server-login-backdrop"><section className="server-login-card"><div className="login-brand-mark"><Instagram size={20}/></div><div className="section-kicker">SECURE INSTAGRAM CONNECTION</div><h2>Connect your Instagram</h2><p>Continue to Meta to approve access to your professional Instagram account. There is no separate ReplyFlow password. The Meta app setup must be completed once before this button can open Meta.</p><button className="button-primary" onClick={connectInstagram} disabled={loginBusy}>{loginBusy ? <LoaderCircle size={15} className="spin"/> : <Instagram size={15}/>} {loginBusy ? 'Opening Meta…' : 'Continue with Instagram'}</button><span className="login-footnote">Meta’s token is encrypted in an HttpOnly cookie and never exposed to page JavaScript. Demo mode stays on.</span></section></div>}
    {toast && <div className="toast-message"><span><CheckCircle2 size={17}/></span>{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><X size={15}/></button></div>}
  </div>;
}

function StatCard({ label, value, trend, trendUp, detail, icon, color }) { return <article className="stat-card"><div className="stat-top"><span>{label}</span><span className={`stat-icon ${color}`}>{icon}</span></div><div className="stat-value-row"><strong>{value}</strong>{trend && <span className="stat-trend"><ArrowUpRight size={13}/>{trend}</span>}</div><div className="stat-detail">{trend ? <><span className="trend-positive">{trend}</span> {detail}</> : detail}</div><div className={`stat-line ${color}`}/></article>; }
function PageTitle({ eyebrow, title, subtitle, action }) { return <div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-spark">✳</span> {eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>; }
function ActivityRow({ log, demo }) { return <div className="activity-row"><div className="activity-avatar">{log.username?.[0]?.toUpperCase() || 'U'}</div><div className="activity-desc"><strong>@{log.username}</strong><span>commented <em>“{log.comment}”</em></span><small>{reelOf(log.reelId).caption}</small></div><div className={`activity-state ${log.dm === 'sent' ? 'state-sent' : 'state-skipped'}`}><span/>{demo && log.dm === 'sent' ? 'DM simulated' : log.dm === 'sent' ? 'DM sent' : 'Skipped'}</div><span className="activity-time">{niceTime(log.time)}</span></div>; }
function AutomationTable({ rules, demo, onToggle, onEdit, onDelete }) { return <table className="automation-table"><thead><tr><th>REEL</th><th>TRIGGER KEYWORD</th><th>FOLLOWER GATE</th><th>DM CONTENT</th><th>{demo ? 'DEMO STATUS' : 'STATUS'}</th><th/></tr></thead><tbody>{rules.map((r) => <tr key={r.id}><td><div className="table-reel"><img src={reelOf(r.reelId).thumbnail} alt=""/><span>{reelOf(r.reelId).caption}</span></div></td><td><div className="keyword-chips">{r.keywords.slice(0, 2).map((k) => <span className="keyword-chip" key={k}>{k}</span>)}{r.keywords.length > 2 && <span className="keyword-more">+{r.keywords.length - 2}</span>}</div></td><td><span className={`gate-label ${r.followerGate ? 'gate-on' : ''}`}><span/>{r.followerGate ? 'Followers only' : 'Everyone'}</span></td><td><span className="payload-label">{r.payloadType === 'pdf' ? <FileText size={14}/> : r.payloadType === 'product' ? <Sparkles size={14}/> : <Link2 size={14}/>} {r.payloadType === 'pdf' ? 'PDF' : r.payloadType === 'product' ? 'Product' : 'Link'}</span></td><td><button className={`status-toggle ${r.status === 'active' ? 'status-active' : 'status-paused'}`} onClick={() => onToggle(r)}><span/>{demo ? r.status === 'active' ? 'Demo on' : 'Paused' : r.status === 'active' ? 'Active' : 'Paused'}</button></td><td><div className="table-actions"><button title="Edit automation" onClick={() => onEdit(r)}><Settings2 size={15}/></button><button title="Delete automation" onClick={() => onDelete(r)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>; }
function LogRow({ log, demo }) { const followerText = demo ? 'Not checked' : log.follower === 'following' ? 'Following' : log.follower === 'not following' ? 'Not following' : log.follower === 'unknown' ? 'Unavailable' : 'Not required'; const deliveryText = (value) => demo && value === 'sent' ? 'Simulated' : value === 'sent' ? 'Sent' : value === 'skipped' ? 'Skipped' : value; return <div className="log-row"><div className="log-comment-cell"><div className="log-avatar">{log.username?.[0]?.toUpperCase() || 'U'}</div><div><strong>@{log.username}</strong><span>“{log.comment}”</span></div></div><div className="log-reel-cell"><img src={reelOf(log.reelId).thumbnail} alt=""/><span>{reelOf(log.reelId).caption}</span></div><div><span className={`result-pill ${demo || log.follower === 'unknown' ? 'result-unknown' : log.follower === 'following' ? 'result-good' : log.follower === 'not required' ? 'result-muted' : 'result-blocked'}`}><span/>{followerText}</span></div><div><span className={`result-pill ${demo ? 'result-muted' : log.dm === 'sent' ? 'result-good' : 'result-blocked'}`}><span/>{deliveryText(log.dm)}</span></div><div><span className={`result-pill ${demo ? 'result-muted' : log.reply === 'sent' ? 'result-good' : 'result-muted'}`}><span/>{deliveryText(log.reply)}</span></div><div className="log-time"><Clock3 size={13}/>{niceTime(log.time)}</div></div>; }
function EmptyRules({ onCreate }) { return <div className="empty-rules"><div className="empty-rules-icon"><Zap size={24}/></div><strong>No automations yet</strong><span>Pick a Reel above and set up your first comment-to-DM workflow.</span><button className="button-primary" onClick={onCreate}><Plus size={15}/> Create an automation</button></div>; }
function Modal({ children, onClose, title }) { return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal-card small-modal" role="dialog" aria-modal="true" aria-label={title}><div className="modal-head"><strong>{title}</strong><button onClick={onClose} aria-label="Close"><X size={19}/></button></div>{children}</div></div>; }
function BuilderModal({ rule, setRule, keywordDraft, setKeywordDraft, addKeyword, updatePayload, onClose, onSave, onTest, testBusy }) {
  const selected = reelOf(rule.reelId);
  const [tab, setTab] = useState('setup');
  const quickWords = ['FREE', 'LINK', 'INFO'];
  const payloads = [{ id: 'link', icon: <Link2 size={16}/>, name: 'Send link' }, { id: 'pdf', icon: <FileText size={16}/>, name: 'Send PDF' }, { id: 'product', icon: <Sparkles size={16}/>, name: 'Product' }, { id: 'text', icon: <MessageCircle size={16}/>, name: 'Text only' }];
  return <div className="modal-backdrop builder-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="builder-modal" role="dialog" aria-modal="true" aria-label="Automation builder"><div className="builder-head"><div><div className="builder-eyebrow"><span className="eyebrow-spark">✳</span> AUTOMATION BUILDER</div><h2>{rule.id ? 'Edit automation' : 'Let’s set up your trigger'}</h2><p>Choose what starts the conversation and what your new follower receives.</p></div><button className="builder-close" onClick={onClose} aria-label="Close"><X size={19}/></button></div><div className="builder-reel-selected"><img src={selected.thumbnail} alt=""/><div><span>TRIGGERING ON REEL</span><strong>{selected.caption}</strong><small><Eye size={12}/> {selected.views} views <span>·</span> {selected.date}</small></div><button onClick={onClose}>Change</button></div><div className="builder-tabs"><button className={tab === 'setup' ? 'selected-tab' : ''} onClick={() => setTab('setup')}><span>1</span> Trigger</button><div/><button className={tab === 'message' ? 'selected-tab' : ''} onClick={() => setTab('message')}><span>2</span> Your message</button></div><div className="builder-body">{tab === 'setup' ? <><label className="field-label">TRIGGER KEYWORDS <span>— add one or more</span></label><div className="keyword-input-wrap"><div className="keyword-input-content">{rule.keywords.map((k) => <button className="editable-keyword" key={k} onClick={() => setRule({ ...rule, keywords: rule.keywords.filter((x) => x !== k) })}>{k}<X size={12}/></button>)}<input value={keywordDraft} onChange={(e) => setKeywordDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addKeyword(); } }} placeholder={rule.keywords.length ? 'Add another…' : 'Type a keyword and press Enter'}/></div><button className="keyword-add" onClick={() => addKeyword()}><Plus size={14}/> Add</button></div><div className="quick-keywords">Quick add {quickWords.map((w) => <button key={w} onClick={() => addKeyword(w)} disabled={rule.keywords.includes(w)}>{w}</button>)}</div><div className="match-row"><span>Keyword matching</span><div className="segmented"><button className={rule.match === 'contains' ? 'segment-active' : ''} onClick={() => setRule({ ...rule, match: 'contains' })}>Contains</button><button className={rule.match === 'exact' ? 'segment-active' : ''} onClick={() => setRule({ ...rule, match: 'exact' })}>Exact match</button></div></div><div className="follower-toggle-card"><div className="follower-toggle-icon"><Users size={17}/></div><div className="follower-toggle-copy"><strong>Only for followers</strong><span>Require the commenter to follow @studiosunday.</span><small><ShieldCheck size={12}/> Meta does not expose a general follower-status check for this workflow. Live gate may fall back to unavailable.</small></div><button className={`toggle ${rule.followerGate ? 'toggle-on' : ''}`} role="switch" aria-checked={rule.followerGate} onClick={() => setRule({ ...rule, followerGate: !rule.followerGate })}><span/></button></div><div className="builder-next-row"><span><span className="step-dot done"><Check size={10}/></span> Your Reel is selected</span><button className="button-primary" onClick={() => setTab('message')}>Set up your DM <ArrowRight size={14}/></button></div></> : <><label className="field-label">WHAT SHOULD WE SEND? <span>— choose your content type</span></label><div className="payload-selector">{payloads.map((p) => <button key={p.id} className={`payload-option ${rule.payloadType === p.id ? 'payload-selected' : ''}`} onClick={() => setRule({ ...rule, payloadType: p.id })}>{p.icon}<span>{p.name}</span>{rule.payloadType === p.id && <Check size={13} className="payload-check"/>}</button>)}</div>{rule.payloadType === 'product' && <div className="form-grid"><label className="form-field">PRODUCT NAME<input value={rule.payload.title || ''} onChange={(e) => updatePayload('title', e.target.value)} placeholder="e.g. The Sunday Reset Kit"/></label><label className="form-field">PRICE<input value={rule.payload.price || ''} onChange={(e) => updatePayload('price', e.target.value)} placeholder="$29.00"/></label><label className="form-field">PRODUCT LINK<input value={rule.payload.url || ''} onChange={(e) => updatePayload('url', e.target.value)} placeholder="https://yourstore.com/product"/></label><label className="form-field">TAG / DISCOUNT CODE<input value={rule.payload.tag || ''} onChange={(e) => updatePayload('tag', e.target.value)} placeholder="SUNDAY10"/></label></div>}{rule.payloadType !== 'text' && <label className="form-field full-field">{rule.payloadType === 'pdf' ? 'PDF URL OR RESOURCE LINK' : rule.payloadType === 'product' ? 'PRODUCT DETAILS (OPTIONAL)' : 'LINK URL'}<div className="input-with-icon"><Link2 size={15}/><input value={rule.payload.url || ''} onChange={(e) => updatePayload('url', e.target.value)} placeholder={rule.payloadType === 'pdf' ? 'https://…your-guide.pdf' : 'https://yourwebsite.com/your-resource'}/></div>{rule.payloadType === 'pdf' && <small className="field-help">Upload your PDF to a public, secure host and paste its share link here.</small>}</label>}<label className="form-field full-field">DIRECT MESSAGE <textarea value={rule.dmText} onChange={(e) => setRule({ ...rule, dmText: e.target.value })} placeholder="Hey! Thanks for commenting. Here’s the link you asked for…" rows="3"/><small className="field-help">Keep it personal. The resource will be included in your message.</small></label><label className="form-field full-field">PUBLIC COMMENT REPLY <div className="input-with-icon reply-input"><MessageCircle size={15}/><input value={rule.replyText} onChange={(e) => setRule({ ...rule, replyText: e.target.value })} placeholder="Just sent you a DM! Check your inbox 💌"/></div><small className="field-help">Reply publicly to let them know to check their inbox.</small></label><div className="builder-next-row final-builder-row"><button className="back-step" onClick={() => setTab('setup')}>← Back to trigger</button><span className="builder-actions"><button className="button-outline test-rule-btn" onClick={() => onTest()} disabled={testBusy}>{testBusy ? <LoaderCircle size={14} className="spin"/> : <Play size={14}/>} Test rule</button><button className="button-primary" onClick={onSave}><Zap size={14}/> Save & activate</button></span></div></>}</div><div className="builder-bottom-note"><ShieldCheck size={14}/> {rule.followerGate ? 'Follower-check access varies by Meta permissions and account eligibility.' : 'Only one automated DM per person is allowed in a 24-hour messaging window.'}</div></div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
