import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { Archive, ArrowDownLeft, ArrowUpRight, CalendarDays, Check, ChevronLeft, CircleHelp, ClipboardList, Cloud, Download, LockKeyhole, LogOut, Mail, Menu, Moon, Pencil, Plus, Settings, ShieldCheck, Snowflake, Sun, Trash2, TrendingUp, UserRound, X } from 'lucide-react'

type Currency = 'SYP' | 'USD'
type Entry = { id: string; date: string; product: string; capital: number; sale: number; currency: Currency; created_at?: string }
type DayClosing = { date: string; closed_at: string }
type DebtMemo = { id: string; person: string; amount: number; currency: Currency; created_at?: string }
type FormValues = { date: string; product: string; capital: string; sale: string; currency: Currency }
type Screen = 'dashboard' | 'archive' | 'dailyArchive' | 'debts' | 'settings'
type Theme = 'light' | 'dark'
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const supabase = url && key && !url.includes('your-project-id') && !key.startsWith('your-') ? createClient(url, key) : null
const currency = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const dateFormat = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' })
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const parseDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }
const money = (n: number, unit: Currency = 'SYP') => `${currency.format(n)} ${unit === 'USD' ? 'USD' : 'ل.س'}`
const profit = (e: Entry) => e.sale - e.capital
const summarize = (list: Entry[]) => list.reduce((sum, entry) => {
  const amount = profit(entry); const parts = shares(amount, entry)
  sum.capital += entry.capital; sum.sales += entry.sale; sum.profit += amount
  sum.shares[0] += parts[0]; sum.shares[1] += parts[1]
  return sum
}, { capital: 0, sales: 0, profit: 0, shares: [0, 0] as [number, number] })
// حصة المحل مدمجة مع أبي رائد؛ يتوزع الربح بين عبد وأبي رائد دون كسور.
function shares(amount: number, entry?: Pick<Entry, 'sale' | 'currency'>): [number, number] {
  const n = BigInt(Math.trunc(amount)); const sign = n < 0n ? -1n : 1n; const abs = n < 0n ? -n : n
  if (entry?.currency === 'SYP' && ((entry.sale >= 25 && entry.sale <= 100) || (entry.sale >= 50_000 && entry.sale <= 100_000))) {
    const q = abs / 2n; const r = Number(abs % 2n)
    return [Number(q + (r === 1 ? 1n : 0n)) * Number(sign), Number(q) * Number(sign)]
  }
  const q = abs / 3n; const r = Number(abs % 3n)
  return [Number(q + (r >= 1 ? 1n : 0n)) * Number(sign), Number(2n * q + (r >= 2 ? 1n : 0n)) * Number(sign)]
}
function weekStart(iso: string) {
  const d = parseDate(iso)
  // الجمعة يوم راحة؛ تُسند عملياته إلى أسبوع السبت التالي كي لا تختفي من الحساب.
  if (d.getDay() === 5) d.setDate(d.getDate() + 1)
  const sinceSaturday = (d.getDay() - 6 + 7) % 7; d.setDate(d.getDate() - sinceSaturday)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const formatDate = (iso: string) => dateFormat.format(parseDate(iso))
const formatWeek = (iso: string) => { const end = parseDate(iso); end.setDate(end.getDate() + 5); return `${formatDate(iso)} — ${formatDate(`${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`)}` }

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login')
  const [screen, setScreen] = useState<Screen>('dashboard')
  const [entries, setEntries] = useState<Entry[]>([])
  const [debtMemos, setDebtMemos] = useState<DebtMemo[]>([])
  const [debtPerson, setDebtPerson] = useState('')
  const [debtAmount, setDebtAmount] = useState('')
  const [debtCurrency, setDebtCurrency] = useState<Currency>('SYP')
  const [closings, setClosings] = useState<DayClosing[]>([])
  const [dailyReportDate, setDailyReportDate] = useState<string | null>(null)
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [modal, setModal] = useState<'add' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [form, setForm] = useState<FormValues>({ date: todayISO(), product: '', capital: '', sale: '', currency: 'SYP' })
  const [settingsEmail, setSettingsEmail] = useState('')
  const [settingsPassword, setSettingsPassword] = useState('')
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [closingBusy, setClosingBusy] = useState(false)
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('daftar-theme') === 'dark' ? 'dark' : 'light')
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [installHintOpen, setInstallHintOpen] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('daftar-theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#142027' : '#f4f7f8')
  }, [theme])

  useEffect(() => {
    const onInstallPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent) }
    const onInstalled = () => { setInstallPrompt(null); setNotice({ type: 'success', text: 'تم تثبيت دفتر الأسبوع على جهازك.' }) }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onInstallPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true) })
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setMode('reset')
    })
    return () => listener.subscription.unsubscribe()
  }, [])
  useEffect(() => { if (session?.user.email) setSettingsEmail(session.user.email) }, [session])
  useEffect(() => {
    if (!supabase || !session) { setEntries([]); setDebtMemos([]); return }
    let active = true
    setLoading(true); setNotice(null)
    void (async () => {
      try {
        const [ownerResult, entriesResult, closingsResult, debtsResult] = await Promise.all([
          supabase.from('app_owner').select('owner_id').maybeSingle(),
          supabase.from('transactions').select('id,date,product,capital,sale,currency,created_at').order('date', { ascending: false }).order('created_at', { ascending: false }),
          supabase.from('daily_closings').select('date,closed_at').order('date', { ascending: false }),
          supabase.from('debt_memos').select('id,person,amount,currency,created_at').order('created_at', { ascending: false }),
        ])
        if (!active) return
        if (ownerResult.error || !ownerResult.data) { setNotice({ type: 'error', text: 'هذا الحساب غير مهيأ كمالك للدفتر. راجع خطوة ربط البريد في ملف التعليمات.' }); setLoading(false); return }
        if (entriesResult.error) setNotice({ type: 'error', text: `تعذّر تحميل العمليات: ${entriesResult.error.message}` }); else setEntries((entriesResult.data ?? []).map(item => ({ ...item, currency: (item.currency ?? 'SYP') as Currency })) as Entry[])
        if (closingsResult.error) setNotice({ type: 'error', text: 'تعذّر تحميل أرشيف إغلاقات الأيام. طبّق تحديث قاعدة البيانات من ملف supabase/schema.sql.' }); else setClosings((closingsResult.data ?? []) as DayClosing[])
        if (debtsResult.error) setNotice({ type: 'error', text: 'تعذّر تحميل مذكرات الديون. طبّق تحديث قاعدة البيانات من ملف supabase/schema.sql.' }); else setDebtMemos((debtsResult.data ?? []) as DebtMemo[])
        setLoading(false)
      } catch {
        if (active) { setNotice({ type: 'error', text: 'تعذّر الاتصال بقاعدة البيانات. تحقق من الإعدادات والاتصال.' }); setLoading(false) }
      }
    })()
    return () => { active = false }
  }, [session])

  const currentWeek = weekStart(todayISO())
  const thisWeek = useMemo(() => entries.filter(e => weekStart(e.date) === currentWeek), [entries, currentWeek])
  const archived = useMemo(() => {
    const weeks = new Map<string, Entry[]>()
    entries.filter(e => weekStart(e.date) < currentWeek).forEach(e => { const w = weekStart(e.date); weeks.set(w, [...(weeks.get(w) ?? []), e]) })
    return [...weeks.entries()].sort(([a], [b]) => b.localeCompare(a))
  }, [entries, currentWeek])
  const dailyReports = useMemo(() => {
    const byDate = new Map<string, Entry[]>()
    entries.forEach(entry => byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]))
    const closingByDate = new Map(closings.map(closing => [closing.date, closing]))
    const dates = new Set([...byDate.keys(), ...closingByDate.keys()])
    return [...dates].sort((a, b) => b.localeCompare(a)).map(date => ({ date, entries: byDate.get(date) ?? [], closing: closingByDate.get(date) ?? null }))
  }, [entries, closings])
  const currentTotals = { SYP: summarize(thisWeek.filter(e => (e.currency ?? 'SYP') === 'SYP')), USD: summarize(thisWeek.filter(e => e.currency === 'USD')) }
  const todayEntries = useMemo(() => entries.filter(entry => entry.date === todayISO()), [entries])
  const todayClosed = closings.some(closing => closing.date === todayISO())
  const toggleTheme = () => setTheme(value => value === 'dark' ? 'light' : 'dark')
  const installApp = async () => {
    if (!installPrompt) { setInstallHintOpen(true); return }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setInstallPrompt(null)
  }

  const closeToday = async () => {
    const date = todayISO()
    if (todayClosed) { setDailyReportDate(date); return }
    if (!supabase || !session) return
    setClosingBusy(true); clearNotice()
    const { data, error } = await supabase.from('daily_closings').upsert({ owner_id: session.user.id, date, closed_at: new Date().toISOString() }, { onConflict: 'owner_id,date' }).select('date,closed_at').single()
    setClosingBusy(false)
    if (error) { setNotice({ type: 'error', text: 'تعذّر حفظ إنهاء اليوم. طبّق تحديث قاعدة البيانات من ملف supabase/schema.sql.' }); return }
    setClosings(items => [data as DayClosing, ...items.filter(item => item.date !== date)].sort((a, b) => b.date.localeCompare(a.date)))
    setDailyReportDate(date)
    setNotice({ type: 'success', text: 'تم إنهاء اليوم وحفظه في أرشيف الأيام.' })
  }

  const clearNotice = () => setNotice(null)
  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase) return
    const data = new FormData(event.currentTarget); const email = String(data.get('email') ?? '').trim(); const password = String(data.get('password') ?? '')
    setAuthBusy(true); clearNotice()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setNotice({ type: 'error', text: 'تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور.' })
    setAuthBusy(false)
  }
  const requestReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase) return
    setAuthBusy(true); clearNotice()
    const { error } = await supabase.auth.resetPasswordForEmail(recoveryEmail.trim(), { redirectTo: window.location.origin })
    setNotice(error ? { type: 'error', text: `تعذّر إرسال رسالة الاستعادة: ${error.message}` } : { type: 'success', text: 'إذا كان البريد مسجّلًا، ستصلك رسالة لاستعادة كلمة المرور.' })
    setAuthBusy(false)
  }
  const updateRecoveredPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase) return
    const password = String(new FormData(event.currentTarget).get('newPassword') ?? '')
    if (password.length < 8) { setNotice({ type: 'error', text: 'استخدم كلمة مرور من 8 أحرف على الأقل.' }); return }
    setAuthBusy(true); const { error } = await supabase.auth.updateUser({ password }); setAuthBusy(false)
    if (error) setNotice({ type: 'error', text: `تعذّر تحديث كلمة المرور: ${error.message}` })
    else { setNotice({ type: 'success', text: 'تم تحديث كلمة المرور.' }); setMode('login'); await supabase.auth.signOut() }
  }
  const saveEntry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase) return
    const capital = Number(form.capital); const sale = Number(form.sale)
    if (!form.date || !form.product.trim() || !Number.isSafeInteger(capital) || capital < 0 || !Number.isSafeInteger(sale) || sale < 0) { setNotice({ type: 'error', text: 'أدخل وصفًا وتاريخًا صحيحين ومبالغ صحيحة غير سالبة.' }); return }
    setLoading(true); clearNotice()
    const payload = { date: form.date, product: form.product.trim(), capital, sale, currency: form.currency }
    const result = editing ? await supabase.from('transactions').update(payload).eq('id', editing.id).select().single() : await supabase.from('transactions').insert(payload).select().single()
    setLoading(false)
    if (result.error) { setNotice({ type: 'error', text: `تعذّر حفظ العملية: ${result.error.message}` }); return }
    if (editing) setEntries(items => items.map(e => e.id === editing.id ? result.data as Entry : e))
    else setEntries(items => [result.data as Entry, ...items])
    setNotice({ type: 'success', text: editing ? 'تم تعديل العملية.' : 'تمت إضافة العملية.' }); setModal(null); setEditing(null)
  }
  const deleteEntry = async (entry: Entry) => {
    if (!supabase || !window.confirm(`هل تريد حذف عملية «${entry.product}»؟ لا يمكن التراجع عن هذا الحذف.`)) return
    const { error } = await supabase.from('transactions').delete().eq('id', entry.id)
    if (error) setNotice({ type: 'error', text: `تعذّر حذف العملية: ${error.message}` })
    else { setEntries(items => items.filter(e => e.id !== entry.id)); setNotice({ type: 'success', text: 'تم حذف العملية.' }) }
  }
  const saveDebtMemo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase || !session) return
    const amount = Number(debtAmount)
    if (!debtPerson.trim() || !Number.isSafeInteger(amount) || amount < 0) { setNotice({ type: 'error', text: 'أدخل اسم الشخص ومبلغًا صحيحًا غير سالب.' }); return }
    setLoading(true); clearNotice()
    const { data, error } = await supabase.from('debt_memos').insert({ owner_id: session.user.id, person: debtPerson.trim(), amount, currency: debtCurrency }).select('id,person,amount,currency,created_at').single()
    setLoading(false)
    if (error) { setNotice({ type: 'error', text: `تعذّر حفظ مذكرة الدين: ${error.message}` }); return }
    setDebtMemos(items => [data as DebtMemo, ...items]); setDebtPerson(''); setDebtAmount(''); setNotice({ type: 'success', text: 'تم حفظ مذكرة الدين. لم تُضف إلى الحسابات.' })
  }
  const deleteDebtMemo = async (memo: DebtMemo) => {
    if (!supabase || !window.confirm(`هل تريد حذف مذكرة الدين الخاصة بـ«${memo.person}»؟`)) return
    const { error } = await supabase.from('debt_memos').delete().eq('id', memo.id)
    if (error) setNotice({ type: 'error', text: `تعذّر حذف المذكرة: ${error.message}` })
    else { setDebtMemos(items => items.filter(item => item.id !== memo.id)); setNotice({ type: 'success', text: 'تم حذف المذكرة.' }) }
  }
  const changeSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!supabase) return
    if (settingsPassword && settingsPassword.length < 8) { setNotice({ type: 'error', text: 'استخدم كلمة مرور من 8 أحرف على الأقل.' }); return }
    const updates: { email?: string; password?: string } = {}
    if (settingsEmail.trim() && settingsEmail.trim() !== session?.user.email) updates.email = settingsEmail.trim()
    if (settingsPassword) updates.password = settingsPassword
    if (!Object.keys(updates).length) { setNotice({ type: 'error', text: 'أدخل تغييرًا واحدًا على الأقل.' }); return }
    setSettingsBusy(true); clearNotice(); const { error } = await supabase.auth.updateUser(updates); setSettingsBusy(false)
    if (error) setNotice({ type: 'error', text: `تعذّر تحديث بيانات الحساب: ${error.message}` })
    else { setSettingsPassword(''); setNotice({ type: 'success', text: updates.email ? 'تم إرسال رسالة تأكيد إلى البريد الجديد. أكّد التغيير من الرسالة.' : 'تم تحديث كلمة المرور.' }) }
  }
  const openEntry = (entry?: Entry) => {
    setEditing(entry ?? null); setForm(entry ? { date: entry.date, product: entry.product, capital: String(entry.capital), sale: String(entry.sale), currency: entry.currency ?? 'SYP' } : { date: todayISO(), product: '', capital: '', sale: '', currency: 'SYP' }); setModal(entry ? 'edit' : 'add'); clearNotice()
  }

  if (!authReady) return <div className="center-state"><div className="loader" /><span>جارٍ التحقق من الجلسة…</span></div>
  if (!supabase) return <div className="setup-screen"><div className="setup-card"><div className="brand-mark"><Snowflake /></div><span className="eyebrow">دفتر الأسبوع</span><h1>أكمل إعداد الاتصال الآمن</h1><p>أضف عنوان مشروع Supabase والمفتاح العام في ملف <code>.env</code>، ثم أعد تشغيل خادم التطوير.</p><div className="setup-code"><code>VITE_SUPABASE_URL=…</code><code>VITE_SUPABASE_ANON_KEY=…</code></div><p className="muted">لا تضع مفتاح <b>service_role</b> في واجهة الموقع. راجع README لإعداد المالك وسياسات قاعدة البيانات.</p></div></div>
  if (!session || mode === 'reset') return <AuthScreen mode={mode} theme={theme} toggleTheme={toggleTheme} setMode={setMode} notice={notice} clearNotice={clearNotice} email={recoveryEmail} setEmail={setRecoveryEmail} busy={authBusy} onInstall={installApp} installHintOpen={installHintOpen} setInstallHintOpen={setInstallHintOpen} onLogin={authenticate} onReset={requestReset} onNewPassword={updateRecoveredPassword} />

  return <div className={`app-shell ${theme === 'dark' ? 'theme-dark' : ''}`}>
    <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Snowflake size={22} /></div><div><strong>دفتر الأسبوع</strong><small>حساباتك بوضوح</small></div><button className="icon-button close-nav" aria-label="إغلاق القائمة" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
      <div className="nav-label">القائمة الرئيسية</div>
      <nav className="main-nav">
        <button className={screen === 'dashboard' ? 'active' : ''} onClick={() => { setScreen('dashboard'); setMobileNav(false) }}><ClipboardList /> <span>ملخص الأسبوع</span></button>
        <button className={screen === 'archive' ? 'active' : ''} onClick={() => { setScreen('archive'); setMobileNav(false) }}><Archive /> <span>أرشيف الأسابيع</span><span className="nav-count">{archived.length}</span></button>
        <button className={screen === 'dailyArchive' ? 'active' : ''} onClick={() => { setScreen('dailyArchive'); setMobileNav(false) }}><CalendarDays /> <span>أرشيف الأيام</span><span className="nav-count">{dailyReports.length}</span></button>
        <button className={screen === 'debts' ? 'active' : ''} onClick={() => { setScreen('debts'); setMobileNav(false) }}><ClipboardList /> <span>مذكرات الديون</span><span className="nav-count">{debtMemos.length}</span></button>
        <button className={screen === 'settings' ? 'active' : ''} onClick={() => { setScreen('settings'); setMobileNav(false) }}><Settings /> <span>إعدادات الحساب</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17} /><span>اتصالك وبياناتك محمية</span></div><button className="sidebar-action" onClick={installApp}><Download size={16} /><span>إضافة كتطبيق للجوال</span></button><button className="sidebar-action" onClick={toggleTheme}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}<span>{theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}</span></button><div className="account-line"><div className="avatar"><UserRound size={17} /></div><div className="account-copy"><b>{session.user.email}</b><small>المالك</small></div><button className="icon-button" title="تسجيل الخروج" aria-label="تسجيل الخروج" onClick={() => supabase.auth.signOut()}><LogOut size={17} /></button></div></div>
    </aside>
    {mobileNav && <button className="scrim" aria-label="إغلاق القائمة" onClick={() => setMobileNav(false)} />}
    <main className="main-content">
      <header className="topbar"><button className="icon-button mobile-menu" aria-label="فتح القائمة" onClick={() => setMobileNav(true)}><Menu /></button><div><span className="today-label"><CalendarDays size={15} /> {formatDate(todayISO())}</span><h1>{screen === 'dashboard' ? 'ملخص الأسبوع' : screen === 'archive' ? 'أرشيف الأسابيع' : screen === 'dailyArchive' ? 'أرشيف الأيام' : screen === 'debts' ? 'مذكرات الديون' : 'إعدادات الحساب'}</h1></div><div className="top-actions"><button className="icon-button theme-toggle" title={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'} aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><span className="live-indicator"><i /> متصل</span>{screen !== 'debts' && <button className="primary-button add-button" onClick={() => openEntry()}><Plus size={18} /><span>عملية جديدة</span></button>}</div></header>
      {notice && <div className={`notice ${notice.type}`} role="status"><span>{notice.type === 'success' ? <Check size={18} /> : <CircleHelp size={18} />}{notice.text}</span><button className="icon-button" aria-label="إغلاق التنبيه" onClick={clearNotice}><X size={16} /></button></div>}
      {screen === 'dashboard' && <>
        <section className="welcome-row"><div><div className="eyebrow">نظرة سريعة</div><h2>أسبوعك في لمحة <span>✦</span></h2><p>من السبت {formatDate(currentWeek)} إلى الخميس. الأرقام تتحدث مع كل عملية جديدة.</p></div><div className="week-chip"><CalendarDays size={17} /><span>{formatWeek(currentWeek)}</span></div></section>
        <section className="currency-summary-pair"><CurrencyCards label="الليرة السورية" unit="SYP" summary={currentTotals.SYP} count={thisWeek.filter(e => (e.currency ?? 'SYP') === 'SYP').length} /><CurrencyCards label="الدولار الأمريكي" unit="USD" summary={currentTotals.USD} count={thisWeek.filter(e => e.currency === 'USD').length} /></section>
        <section className="panel transactions-panel"><div className="panel-heading"><div><h3>عمليات هذا الأسبوع</h3><p>مرتبة حسب تاريخ العملية</p></div><button className="text-button" onClick={() => setScreen('archive')}>عرض الأرشيف <ChevronLeft size={16} /></button></div>
          {loading && entries.length === 0 ? <Loading /> : thisWeek.length === 0 ? <EmptyState title="لا توجد عمليات هذا الأسبوع" text="أضف أول عملية لتظهر هنا وتبدأ متابعة أرباحك." action={() => openEntry()} /> : <div className="table-wrap"><table><thead><tr><th>التاريخ</th><th>المنتج / الوصف</th><th>رأس المال</th><th>سعر المبيع</th><th>الربح</th><th>الحصص (عبد · أبو رائد)</th><th>إجراءات</th></tr></thead><tbody>{thisWeek.map(entry => <EntryRow key={entry.id} entry={entry} onEdit={() => openEntry(entry)} onDelete={() => deleteEntry(entry)} />)}</tbody></table><div className="mobile-entry-list">{thisWeek.map(entry => <EntryMobile key={entry.id} entry={entry} onEdit={() => openEntry(entry)} onDelete={() => deleteEntry(entry)} />)}</div></div>}
        </section>
        <section className="daily-close-panel panel"><div className="daily-close-head"><div><span className="eyebrow">كشف أسبوعي كامل</span><h3>حساب نهاية الأسبوع</h3><p>احسب رأس المال والمبيع والربح وحصة كل شخص للفترة من السبت إلى الخميس. عمليات الجمعة تُضاف إلى أسبوع السبت التالي.</p></div><button className="primary-button" onClick={() => setWeeklyReportOpen(value => !value)} disabled={loading}>{weeklyReportOpen ? 'إخفاء الحساب' : 'حساب نهاية الأسبوع'}<TrendingUp size={17} /></button></div>{weeklyReportOpen && <WeeklySummary week={currentWeek} entries={thisWeek} />}</section>
      <section className="daily-close-panel panel"><div className="daily-close-head"><div><span className="eyebrow">حساب يومي محفوظ</span><h3>إنهاء اليوم</h3><p>اعرض رأس المال والربح والحصص لعمليات تاريخ اليوم، واحفظ اليوم في الأرشيف.</p></div><button className="primary-button" onClick={closeToday} disabled={closingBusy || loading}>{closingBusy ? 'جارٍ الحفظ…' : todayClosed ? 'عرض ملخص اليوم' : 'إنهاء اليوم'}<Check size={17} /></button></div>{dailyReportDate === todayISO() && <DailySummary date={todayISO()} entries={todayEntries} closedAt={closings.find(item => item.date === todayISO())?.closed_at ?? null} />}</section>
        <p className="footnote"><LockKeyhole size={14} /> تحفظ بياناتك على قاعدة بيانات خاصة بحسابك، وتبقى الأسابيع السابقة محفوظة تلقائيًا.</p>
      </>}
      {screen === 'archive' && <section className="archive-content"><div className="welcome-row"><div><div className="eyebrow">سجلّك السابق</div><h2>كل الأسابيع في مكان واحد</h2><p>العمليات القديمة تبقى محفوظة عند بداية أسبوع جديد.</p></div><span className="archive-badge"><Archive size={16} /> {archived.length} أسبوع</span></div>{loading && entries.length === 0 ? <Loading /> : archived.length === 0 ? <EmptyState title="الأرشيف فارغ حتى الآن" text="ستظهر هنا الأسابيع السابقة تلقائيًا عند تسجيل عملياتك." /> : <div className="archive-list">{archived.map(([week, list]) => <ArchiveWeek key={week} week={week} entries={list} onEdit={openEntry} onDelete={deleteEntry} />)}</div>}</section>}
      {screen === 'dailyArchive' && <section className="archive-content"><div className="welcome-row"><div><div className="eyebrow">سجلّ يومي دائم</div><h2>كل أيامك في مكان واحد</h2><p>الملخصات تُحسب من العمليات المحفوظة وتبقى متاحة حتى بعد تغيير الأسبوع.</p></div><span className="archive-badge"><CalendarDays size={16} /> {dailyReports.length} يوم</span></div>{loading && entries.length === 0 ? <Loading /> : dailyReports.length === 0 ? <EmptyState title="لا توجد أيام محفوظة بعد" text="أضف عملياتك، ثم استخدم إنهاء اليوم لحفظ ملخص اليوم في الأرشيف." /> : <div className="archive-list">{dailyReports.map(report => <ArchiveDay key={report.date} report={report} onEdit={openEntry} onDelete={deleteEntry} />)}</div>}</section>}
      {screen === 'debts' && <section className="archive-content"><div className="welcome-row"><div><div className="eyebrow">ملاحظات مستقلة</div><h2>مذكرات الديون</h2><p>سجّل اسم الشخص والمبلغ للرجوع إليهما لاحقًا. هذه المذكرات لا تدخل في حساب رأس المال أو الأرباح.</p></div><span className="archive-badge"><ClipboardList size={16} /> {debtMemos.length} مذكرة</span></div><form className="panel debt-form" onSubmit={saveDebtMemo}><div className="panel-heading"><div><h3>مذكرة دين جديدة</h3><p>اختر العملة؛ تحفظ المذكرة منفصلة عن دفتر العمليات.</p></div></div><div className="form-grid"><label className="field span-two"><span>اسم الشخص</span><div className="input-wrap"><UserRound size={17} /><input value={debtPerson} onChange={e => setDebtPerson(e.target.value)} required maxLength={120} placeholder="اسم الشخص" /></div></label><label className="field"><span>المبلغ</span><div className="input-wrap amount-input"><AmountInput value={debtAmount} onChange={setDebtAmount} /><span>{debtCurrency === 'USD' ? 'USD' : 'ل.س'}</span></div></label><label className="field"><span>العملة</span><div className="input-wrap"><select value={debtCurrency} onChange={e => setDebtCurrency(e.target.value as Currency)}><option value="SYP">ليرة سورية</option><option value="USD">دولار أمريكي</option></select></div></label></div><button className="primary-button" disabled={loading}>{loading ? 'جارٍ الحفظ…' : 'حفظ المذكرة'}<Check size={17} /></button></form>{loading && debtMemos.length === 0 ? <Loading /> : debtMemos.length === 0 ? <EmptyState title="لا توجد مذكرات ديون" text="ستظهر المذكرات التي تضيفها هنا، ولن تؤثر في المجاميع." /> : <div className="debt-list">{debtMemos.map(memo => <article className="panel debt-memo" key={memo.id}><div><span className="eyebrow">مذكرة مستقلة</span><h3>{memo.person}</h3><small>{memo.created_at ? formatDate(memo.created_at.slice(0, 10)) : ''}</small></div><strong>{money(memo.amount, memo.currency)}</strong><button className="icon-button delete-action" aria-label={`حذف مذكرة ${memo.person}`} title="حذف المذكرة" onClick={() => deleteDebtMemo(memo)}><Trash2 size={17} /></button></article>)}</div>}</section>}
      {screen === 'settings' && <section className="settings-content"><div className="welcome-row"><div><div className="eyebrow">إدارة الدخول</div><h2>إعدادات الحساب</h2><p>غيّر البريد أو كلمة المرور المرتبطة بحسابك.</p></div><div className="settings-icon"><ShieldCheck /></div></div><form className="panel settings-panel" onSubmit={changeSettings}><div className="settings-intro"><div className="avatar large"><UserRound /></div><div><b>حساب المالك</b><small>تُدار بيانات الدخول بشكل آمن عبر Supabase Auth.</small></div></div><label className="field"><span>البريد الإلكتروني</span><div className="input-wrap"><Mail size={17} /><input type="email" value={settingsEmail} onChange={e => setSettingsEmail(e.target.value)} required autoComplete="email" /></div><small>قد يُطلب تأكيد البريد الجديد من رسالة تصل إلى بريدك.</small></label><label className="field"><span>كلمة مرور جديدة <em>اختياري</em></span><div className="input-wrap"><LockKeyhole size={17} /><input type="password" value={settingsPassword} onChange={e => setSettingsPassword(e.target.value)} placeholder="٨ أحرف على الأقل" autoComplete="new-password" minLength={8} /></div></label><div className="settings-actions"><button className="primary-button" disabled={settingsBusy}>{settingsBusy ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}</button><button type="button" className="secondary-button" onClick={() => { setSettingsEmail(session.user.email ?? ''); setSettingsPassword('') }}>إلغاء</button></div></form><div className="security-tip"><ShieldCheck size={18} /><p><b>تلميح أمان</b><br />استخدم كلمة مرور قوية وفريدة، ولا تشارك بيانات الدخول. يمكنك استعادة الوصول من رابط «نسيت كلمة المرور؟» في شاشة الدخول.</p></div></section>}
    </main>
    {modal && <EntryModal modal={modal} form={form} setForm={setForm} close={() => { setModal(null); setEditing(null) }} save={saveEntry} />}
    {installHintOpen && <InstallInstructions onClose={() => setInstallHintOpen(false)} />}
  </div>
}
export default App

function AuthScreen({ mode, theme, toggleTheme, setMode, notice, clearNotice, email, setEmail, busy, onInstall, installHintOpen, setInstallHintOpen, onLogin, onReset, onNewPassword }: { mode: 'login' | 'forgot' | 'reset'; theme: Theme; toggleTheme: () => void; setMode: (m: 'login' | 'forgot' | 'reset') => void; notice: { type: 'success' | 'error'; text: string } | null; clearNotice: () => void; email: string; setEmail: (s: string) => void; busy: boolean; onInstall: () => void; installHintOpen: boolean; setInstallHintOpen: (open: boolean) => void; onLogin: (e: FormEvent<HTMLFormElement>) => void; onReset: (e: FormEvent<HTMLFormElement>) => void; onNewPassword: (e: FormEvent<HTMLFormElement>) => void }) {
  return <div className={`auth-screen ${theme === 'dark' ? 'theme-dark' : ''}`}><div className="auth-decoration deco-one" /><div className="auth-decoration deco-two" /><div className="auth-card"><div className="auth-brand"><div className="brand-mark"><Snowflake /></div><span>دفتر الأسبوع</span><button className="icon-button auth-theme-toggle" aria-label={theme === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button></div><div className="auth-heading"><span className="eyebrow">مساحة حساباتك الخاصة</span><h1>{mode === 'login' ? 'أهلًا بعودتك' : mode === 'forgot' ? 'استعادة كلمة المرور' : 'كلمة مرور جديدة'}</h1><p>{mode === 'login' ? 'سجّل الدخول لمتابعة عملياتك وأرباحك.' : mode === 'forgot' ? 'أدخل بريدك المسجل لنرسل إليك رابط الاستعادة.' : 'اختر كلمة مرور جديدة وآمنة لحسابك.'}</p></div>
    {notice && <div className={`notice ${notice.type}`}><span>{notice.type === 'success' ? <Check size={18} /> : <CircleHelp size={18} />}{notice.text}</span><button className="icon-button" onClick={clearNotice}><X size={16} /></button></div>}
    {mode === 'login' && <form className="auth-form" onSubmit={onLogin}><label className="field"><span>البريد الإلكتروني</span><div className="input-wrap"><Mail size={17} /><input name="email" type="email" required autoComplete="username" placeholder="name@example.com" dir="ltr" /></div></label><label className="field"><span>كلمة المرور</span><div className="input-wrap"><LockKeyhole size={17} /><input name="password" type="password" required autoComplete="current-password" placeholder="••••••••" /></div></label><button className="forgot-link" type="button" onClick={() => { clearNotice(); setMode('forgot') }}>نسيت كلمة المرور؟</button><button className="primary-button full-button" disabled={busy}>{busy ? 'جارٍ تسجيل الدخول…' : 'تسجيل الدخول'}<ChevronLeft size={18} /></button></form>}
    {mode === 'forgot' && <form className="auth-form" onSubmit={onReset}><label className="field"><span>البريد الإلكتروني</span><div className="input-wrap"><Mail size={17} /><input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" dir="ltr" /></div></label><button className="primary-button full-button" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط الاستعادة'}<Mail size={17} /></button><button className="back-link" type="button" onClick={() => { clearNotice(); setMode('login') }}>العودة لتسجيل الدخول</button></form>}
    {mode === 'reset' && <form className="auth-form" onSubmit={onNewPassword}><label className="field"><span>كلمة المرور الجديدة</span><div className="input-wrap"><LockKeyhole size={17} /><input name="newPassword" type="password" required minLength={8} autoComplete="new-password" placeholder="٨ أحرف على الأقل" /></div></label><button className="primary-button full-button" disabled={busy}>{busy ? 'جارٍ التحديث…' : 'تحديث كلمة المرور'}<Check size={17} /></button></form>}
    <div className="auth-footer"><ShieldCheck size={15} /> دخول آمن · البيانات محفوظة في قاعدة بيانات خاصة</div><button className="auth-install-button" type="button" onClick={onInstall}><Download size={16} /> أضف التطبيق إلى شاشة الجوال</button></div><div className="auth-side-note"><Snowflake size={16} /> تنظيم أهدأ، وحساب أوضح</div>{installHintOpen && <InstallInstructions onClose={() => setInstallHintOpen(false)} />}</div>
}
function CurrencyTotals({ entries, unit }: { entries: Entry[]; unit: Currency }) {
  const summary = summarize(entries.filter(entry => (entry.currency ?? 'SYP') === unit))
  return <div className="currency-report"><h5>{unit === 'USD' ? 'الدولار الأمريكي (USD)' : 'الليرة السورية (ل.س)'}</h5><div className="daily-summary-grid weekly-summary-grid"><div><span>رأس المال</span><strong>{money(summary.capital, unit)}</strong></div><div><span>مجموع المبيع</span><strong>{money(summary.sales, unit)}</strong></div><div><span>مجموع الربح</span><strong className={summary.profit < 0 ? 'negative' : 'positive'}>{money(summary.profit, unit)}</strong></div><div><span>حصة عبد</span><strong>{money(summary.shares[0], unit)}</strong></div><div><span>حصة أبو رائد (مع المحل)</span><strong>{money(summary.shares[1], unit)}</strong></div></div></div>
}
function DailySummary({ date, entries, closedAt }: { date: string; entries: Entry[]; closedAt: string | null }) {
  const closeTime = closedAt ? new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour: '2-digit', minute: '2-digit' }).format(new Date(closedAt)) : null
  return <div className="daily-summary"><div className="daily-summary-title"><div><h4>ملخص {formatDate(date)}</h4><p>{entries.length} عملية {closedAt ? '· أُغلق اليوم الساعة ' + closeTime : '· ملخص اليوم'}</p></div><span className={'day-status ' + (closedAt ? 'closed' : '')}>{closedAt ? 'محفوظ' : 'ملخص'}</span></div><CurrencyTotals entries={entries} unit="SYP" /><CurrencyTotals entries={entries} unit="USD" />{entries.length === 0 && <p className="daily-empty-note">لا توجد عمليات مسجلة لهذا اليوم؛ حُفظ الملخص بصفر في العملتين.</p>}</div>
}
function WeeklySummary({ week, entries }: { week: string; entries: Entry[] }) {
  return <div className="daily-summary"><div className="daily-summary-title"><div><h4>الحساب الكامل · {formatWeek(week)}</h4><p>{entries.length} عملية محسوبة من تاريخ العملية</p></div><span className="day-status closed">الإجمالي</span></div><CurrencyTotals entries={entries} unit="SYP" /><CurrencyTotals entries={entries} unit="USD" />{entries.length === 0 && <p className="daily-empty-note">لا توجد عمليات مسجلة خلال هذا الأسبوع.</p>}</div>
}
function ArchiveDay({ report, onEdit, onDelete }: { report: { date: string; entries: Entry[]; closing: DayClosing | null }; onEdit: (entry: Entry) => void; onDelete: (entry: Entry) => void }) {
  const [open, setOpen] = useState(false)
  const sy = summarize(report.entries.filter(entry => (entry.currency ?? 'SYP') === 'SYP'))
  const us = summarize(report.entries.filter(entry => entry.currency === 'USD'))
  return <article className={'archive-week archive-day ' + (open ? 'expanded' : '')}><button className="archive-week-head" onClick={() => setOpen(value => !value)}><div className="archive-week-title"><span className="archive-icon"><CalendarDays size={18} /></span><span><b>{formatDate(report.date)}</b><small>{report.entries.length} عملية مسجلة</small></span></div><div className="archive-metrics"><span><small>رأس المال · ل.س</small><b>{money(sy.capital)}</b><small>الربح · ل.س</small><b className={sy.profit < 0 ? 'negative' : 'positive'}>{money(sy.profit)}</b></span><span><small>رأس المال · USD</small><b>{money(us.capital, 'USD')}</b><small>الربح · USD</small><b className={us.profit < 0 ? 'negative' : 'positive'}>{money(us.profit, 'USD')}</b></span></div><span className={'day-status ' + (report.closing ? 'closed' : '')}>{report.closing ? 'مغلق' : 'مسجل'}</span><ChevronLeft className="archive-chevron" size={19} /></button><div className="archive-share-line"><span>عبد · ل.س <b>{money(sy.shares[0])}</b></span><span>أبو رائد · ل.س <b>{money(sy.shares[1])}</b></span><span>عبد · USD <b>{money(us.shares[0], 'USD')}</b></span><span>أبو رائد · USD <b>{money(us.shares[1], 'USD')}</b></span></div>{open && <div className="daily-archive-entries">{report.entries.length ? report.entries.map(entry => <EntryMobile key={entry.id} entry={entry} onEdit={() => onEdit(entry)} onDelete={() => onDelete(entry)} />) : <p className="daily-empty-note">لا توجد عمليات مسجلة في هذا اليوم.</p>}</div>}</article>
}

function InstallInstructions({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="entry-modal install-modal" role="dialog" aria-modal="true" aria-labelledby="install-title"><div className="modal-heading"><div className="modal-icon"><Download /></div><div><h2 id="install-title">إضافة دفتر الأسبوع للجوال</h2><p>افتحه من الشاشة الرئيسية مثل أي تطبيق.</p></div><button className="icon-button" aria-label="إغلاق" onClick={onClose}><X size={19} /></button></div><div className="install-steps"><p><b>Android:</b> من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p><p><b>iPhone:</b> افتح الرابط في Safari، ثم «مشاركة» ← «إضافة إلى الشاشة الرئيسية».</p></div><button className="primary-button full-button" onClick={onClose}>حسنًا</button></section></div>
}

function StatCard({ tone, icon, label, value, hint, unit }: { tone: string; icon: ReactNode; label: string; value: number; hint: string; unit: Currency }) { return <div className={'stat-card ' + tone}><div className="stat-top"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span></div><strong className="stat-value">{money(value, unit)}</strong><small>{hint}</small></div> }
function ShareCard({ name, value, tone, unit }: { name: string; value: number; tone: string; unit: Currency }) { return <div className={'share-card ' + tone}><span className="share-dot" /><span className="share-name">حصة {name}</span><strong>{money(value, unit)}</strong></div> }
function CurrencyCards({ label, unit, summary, count }: { label: string; unit: Currency; summary: ReturnType<typeof summarize>; count: number }) { return <div className="currency-card-group"><div className="currency-card-title"><h3>{label}</h3><span>{unit === 'USD' ? 'USD' : 'ل.س'}</span></div><section className="stats-grid"><StatCard tone="blue" icon={<Cloud size={19} />} label="رأس المال" value={summary.capital} hint={count + ' عملية هذا الأسبوع'} unit={unit} /><StatCard tone="mint" icon={<TrendingUp size={19} />} label="صافي الربح" value={summary.profit} hint="المبيع ناقص رأس المال" unit={unit} /><ShareCard name="عبد" value={summary.shares[0]} tone="sand" unit={unit} /><ShareCard name="أبو رائد (مع المحل)" value={summary.shares[1]} tone="lavender" unit={unit} /></section></div> }
function EntryRow({ entry, onEdit, onDelete }: { entry: Entry; onEdit: () => void; onDelete: () => void }) { const p = profit(entry); const h = shares(p, entry); return <tr><td className="date-cell">{formatDate(entry.date)}</td><td className="product-cell">{entry.product}</td><td>{money(entry.capital, entry.currency)}</td><td>{money(entry.sale, entry.currency)}</td><td className={p < 0 ? 'negative' : 'positive'}><strong>{p < 0 ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}{money(p, entry.currency)}</strong></td><td className="shares-cell">عبد {money(h[0], entry.currency)} <i>·</i> أبو رائد {money(h[1], entry.currency)}</td><td><div className="row-actions"><button className="icon-button edit-action" aria-label="تعديل" title="تعديل" onClick={onEdit}><Pencil size={15} /></button><button className="icon-button delete-action" aria-label="حذف" title="حذف" onClick={onDelete}><Trash2 size={15} /></button></div></td></tr> }
function EntryMobile({ entry, onEdit, onDelete }: { entry: Entry; onEdit: () => void; onDelete: () => void }) { const p = profit(entry); const h = shares(p, entry); return <article className="mobile-entry"><div className="mobile-entry-head"><div><b>{entry.product}</b><small>{formatDate(entry.date)} · {entry.currency === 'USD' ? 'USD' : 'ل.س'}</small></div><div className="row-actions"><button className="icon-button edit-action" aria-label="تعديل" onClick={onEdit}><Pencil size={15} /></button><button className="icon-button delete-action" aria-label="حذف" onClick={onDelete}><Trash2 size={15} /></button></div></div><div className="mobile-money-grid"><span>رأس المال <b>{money(entry.capital, entry.currency)}</b></span><span>المبيع <b>{money(entry.sale, entry.currency)}</b></span><span className={p < 0 ? 'negative' : 'positive'}>الربح <b>{money(p, entry.currency)}</b></span></div><div className="mobile-shares">الحصص: عبد {money(h[0], entry.currency)} · أبو رائد {money(h[1], entry.currency)}</div></article> }
function Loading() { return <div className="loading-inline"><div className="loader small" /> جارٍ تحميل العمليات…</div> }
function EmptyState({ title, text, action }: { title: string; text: string; action?: () => void }) { return <div className="empty-state"><div className="empty-icon"><ClipboardList /></div><h4>{title}</h4><p>{text}</p>{action && <button className="secondary-button" onClick={action}><Plus size={16} /> إضافة عملية</button>}</div> }
function ArchiveWeek({ week, entries, onEdit, onDelete }: { week: string; entries: Entry[]; onEdit: (e: Entry) => void; onDelete: (e: Entry) => void }) { const [open, setOpen] = useState(false); const sy = summarize(entries.filter(entry => (entry.currency ?? 'SYP') === 'SYP')); const us = summarize(entries.filter(entry => entry.currency === 'USD')); return <article className={'archive-week ' + (open ? 'expanded' : '')}><button className="archive-week-head" onClick={() => setOpen(!open)}><div className="archive-week-title"><span className="archive-icon"><CalendarDays size={18} /></span><span><b>{formatWeek(week)}</b><small>{entries.length} عملية مسجلة</small></span></div><div className="archive-metrics"><span><small>ربح · ل.س</small><b className={sy.profit < 0 ? 'negative' : 'positive'}>{money(sy.profit)}</b><small>ربح · USD</small><b className={us.profit < 0 ? 'negative' : 'positive'}>{money(us.profit, 'USD')}</b></span><span><small>رأس المال · ل.س</small><b>{money(sy.capital)}</b><small>رأس المال · USD</small><b>{money(us.capital, 'USD')}</b></span></div><ChevronLeft className="archive-chevron" size={19} /></button><div className="archive-share-line"><span>عبد · ل.س <b>{money(sy.shares[0])}</b></span><span>أبو رائد · ل.س <b>{money(sy.shares[1])}</b></span><span>عبد · USD <b>{money(us.shares[0], 'USD')}</b></span><span>أبو رائد · USD <b>{money(us.shares[1], 'USD')}</b></span></div>{open && <div className="archive-entries"><table><tbody>{entries.map(e => <EntryRow key={e.id} entry={e} onEdit={() => onEdit(e)} onDelete={() => onDelete(e)} />)}</tbody></table></div>}</article> }
const groupAmount = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function AmountInput({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  return <input type="text" inputMode="numeric" dir="ltr" required placeholder="0" value={groupAmount(value)}
    onChange={event => {
      const input = event.currentTarget
      const normalized = input.value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15))
      if (!/^[\d,\u066c]*$/.test(normalized)) return
      const digits = normalized.replace(/\D/g, '')
      const beforeCaret = normalized.slice(0, input.selectionStart ?? normalized.length).replace(/\D/g, '').length
      const formatted = groupAmount(digits)
      let caret = 0
      let count = 0
      while (caret < formatted.length && count < beforeCaret) {
        if (formatted[caret++] !== ',') count++
      }
      input.value = formatted
      input.setSelectionRange(caret, caret)
      onChange(digits)
    }} />
}

function EntryModal({ modal, form, setForm, close, save }: { modal: 'add' | 'edit'; form: FormValues; setForm: (v: FormValues) => void; close: () => void; save: (e: FormEvent<HTMLFormElement>) => void }) { const calculated = Number(form.sale || 0) - Number(form.capital || 0); const unitLabel = form.currency === 'USD' ? 'دولار أمريكي' : 'ليرة سورية'; const unitSymbol = form.currency === 'USD' ? 'USD' : 'ل.س'; return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close() }}><section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="entry-title"><div className="modal-heading"><div className="modal-icon"><ClipboardList /></div><div><h2 id="entry-title">{modal === 'edit' ? 'تعديل العملية' : 'إضافة عملية جديدة'}</h2><p>أدخل تفاصيل البيع ليُحسب الربح والحصص تلقائيًا.</p></div><button className="icon-button" aria-label="إغلاق" onClick={close}><X size={19} /></button></div><form onSubmit={save}><div className="form-grid"><label className="field"><span>تاريخ العملية</span><div className="input-wrap"><CalendarDays size={17} /><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required /></div></label><label className="field span-two"><span>المنتج أو الوصف</span><div className="input-wrap"><ClipboardList size={17} /><input value={form.product} onChange={e => setForm({ ...form, product: e.target.value })} required maxLength={120} placeholder="مثال: جهاز إلكتروني" /></div></label><label className="field"><span>العملة</span><div className="input-wrap"><select value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value as Currency })}><option value="SYP">ليرة سورية</option><option value="USD">دولار أمريكي</option></select></div></label><label className="field"><span>رأس المال <em>{unitLabel}</em></span><div className="input-wrap amount-input"><AmountInput value={form.capital} onChange={capital => setForm({ ...form, capital })} /><span>{unitSymbol}</span></div></label><label className="field"><span>سعر المبيع <em>{unitLabel}</em></span><div className="input-wrap amount-input"><AmountInput value={form.sale} onChange={sale => setForm({ ...form, sale })} /><span>{unitSymbol}</span></div></label></div><div className={'profit-preview ' + (calculated < 0 ? 'negative' : '')}><span>الربح المحسوب تلقائيًا</span><strong>{money(calculated, form.currency)}</strong></div><div className="modal-actions"><button className="primary-button" type="submit">{modal === 'edit' ? 'حفظ التعديلات' : 'حفظ العملية'}</button><button className="secondary-button" type="button" onClick={close}>إلغاء</button></div></form></section></div> }
