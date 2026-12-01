'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import type { Bene, Prenotazione, StatoPagamento } from '@/types'
import { isPersonaGiuridica } from '@/lib/donatore'
import { TAGLIE, descriviBene, sommaTaglie, type ScortaTaglie, type Taglia } from '@/lib/natale'
import {
  QUADERNI,
  chiaveVariante,
  grigliaDiVarianti,
  nomeVariante,
  righeScorta,
  type ScortaVarianti,
} from '@/lib/spille'

type Tab = 'catalogo' | 'prenotazioni' | 'admin'

type SortKey = 'data' | 'stato' | 'consegna'
type SortDir = 'asc' | 'desc'

const STATO_ORDER: Record<StatoPagamento, number> = { pending: 0, paid: 1, annullato: 2 }

const STATO_LABEL: Record<StatoPagamento, string> = {
  pending: 'In attesa',
  paid: 'Pagato',
  annullato: 'Annullato',
}
const STATO_COLOR: Record<StatoPagamento, string> = {
  pending: 'bg-amber-100 text-amber-800',
  paid: 'bg-emerald-100 text-emerald-800',
  annullato: 'bg-red-100 text-red-700',
}
/**
 * Filtri della scheda Prenotazioni. "Da consegnare" e' quello che serve ogni
 * giorno: sono le prenotazioni pagate il cui bene non e' ancora stato
 * ritirato, cioe' le persone a cui scrivere per fissare il ritiro.
 */
type Filtro = 'tutte' | 'da-consegnare' | 'consegnate' | 'in-attesa' | 'annullate'

const FILTRI: { key: Filtro; label: string; test: (p: Prenotazione) => boolean }[] = [
  { key: 'tutte', label: 'Tutte', test: () => true },
  {
    key: 'da-consegnare',
    label: 'Da consegnare',
    // Le donazioni libere non hanno un bene da ritirare.
    test: (p) => p.stato === 'paid' && !p.consegnato && !p.donazioneLibera,
  },
  { key: 'consegnate', label: 'Consegnate', test: (p) => p.consegnato },
  { key: 'in-attesa', label: 'In attesa di pagamento', test: (p) => p.stato === 'pending' },
  { key: 'annullate', label: 'Annullate', test: (p) => p.stato === 'annullato' },
]

const METODO_LABEL: Record<string, string> = {
  paypal: 'PayPal',
  satispay: 'Satispay',
  bonifico: 'Bonifico',
}

export default function AdminDashboard() {
  const [tab, setTab] = useState<Tab>('prenotazioni')

  return (
    <div>
      <div className="mb-6 flex gap-2">
        <TabBtn active={tab === 'prenotazioni'} onClick={() => setTab('prenotazioni')}>
          Prenotazioni
        </TabBtn>
        <TabBtn active={tab === 'catalogo'} onClick={() => setTab('catalogo')}>
          Catalogo
        </TabBtn>
        <TabBtn active={tab === 'admin'} onClick={() => setTab('admin')}>
          Amministratori
        </TabBtn>
      </div>
      {tab === 'prenotazioni' && <Prenotazioni />}
      {tab === 'catalogo' && <Catalogo />}
      {tab === 'admin' && <Amministratori />}
    </div>
  )
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-5 py-2 text-sm font-bold transition ${
        active ? 'bg-brand text-white' : 'bg-white text-brand-darker/70 hover:bg-brand/10'
      }`}
    >
      {children}
    </button>
  )
}

// ============================================================
// PRENOTAZIONI
// ============================================================

function Prenotazioni() {
  const [rows, setRows] = useState<Prenotazione[]>([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  /** Chiave "<spItemId>:<azione>" dell'operazione lenta in corso. */
  const [busy, setBusy] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('data')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [filtro, setFiltro] = useState<Filtro>('tutte')
  const [cerca, setCerca] = useState('')
  /** Origine: tutte, solo Amazing (AMZ), solo vetrina Natale o solo pagina /dona (MIR). */
  const [origine, setOrigine] = useState<'tutte' | 'AMZ' | 'NATALE' | 'MIR'>('tutte')
  const [emailCopiate, setEmailCopiate] = useState(0)

  function toggleSort(key: SortKey) {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(key)
      setSortDir('asc')
    }
  }

  /** Quante prenotazioni cadono in ogni filtro: mostrato sul pulsante. */
  const conteggi = useMemo(() => {
    const out = {} as Record<Filtro, number>
    for (const f of FILTRI) out[f.key] = rows.filter(f.test).length
    return out
  }, [rows])

  const sortedRows = useMemo(() => {
    const test = FILTRI.find((f) => f.key === filtro)?.test ?? (() => true)
    const q = cerca.trim().toLowerCase()
    const arr = rows.filter(
      (p) =>
        test(p) &&
        (origine === 'tutte' ||
          (origine === 'NATALE' ? !!p.natale : (p.serie ?? 'AMZ') === origine)) &&
        (!q ||
          `${p.nome} ${p.cognome} ${p.email} ${descriviBene(p)} ${p.numeroRicevuta}`
            .toLowerCase()
            .includes(q))
    )
    arr.sort((a, b) => {
      let cmp = 0
      if (sortBy === 'data') cmp = new Date(a.data || 0).getTime() - new Date(b.data || 0).getTime()
      else if (sortBy === 'stato') cmp = STATO_ORDER[a.stato] - STATO_ORDER[b.stato]
      else if (sortBy === 'consegna') cmp = Number(a.consegnato) - Number(b.consegnato)
      return sortDir === 'asc' ? cmp : -cmp
    })
    return arr
  }, [rows, sortBy, sortDir, filtro, cerca, origine])

  /**
   * Email delle righe attualmente visibili, in un colpo solo: e' il modo
   * rapido di scrivere a tutti quelli "da consegnare". Separate da `;` perche'
   * e' quello che Outlook si aspetta nel campo destinatari.
   */
  async function copiaEmailVisibili() {
    const lista = [...new Set(sortedRows.map((p) => p.email?.trim()).filter(Boolean))]
    if (!lista.length) return
    try {
      await navigator.clipboard.writeText(lista.join('; '))
      setEmailCopiate(lista.length)
      setTimeout(() => setEmailCopiate(0), 2500)
    } catch {
      setMsg('Copia non riuscita: il browser ha negato l’accesso agli appunti.')
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/prenotazioni')
    const data = await res.json()
    setRows(data.prenotazioni ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function setStato(p: Prenotazione, stato: StatoPagamento) {
    if (stato === 'paid' && !confirm(`Confermare il pagamento e inviare la ricevuta a ${p.email}?`))
      return
    setMsg('')
    const res = await fetch(`/api/admin/prenotazioni/${p.spItemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stato }),
    })
    const data = await res.json()
    if (!res.ok) setMsg(data.error || 'Errore')
    else if (data.avvisi?.length)
      // Il pagamento è registrato: gli avvisi riguardano email/PDF/archiviazione.
      setMsg(`Pagamento registrato (${data.numeroRicevuta}) — ${data.avvisi.join(' · ')}`)
    else if (data.giaPagata) setMsg(`Già registrata come pagata (${data.numeroRicevuta}).`)
    else if (data.numeroRicevuta) setMsg(`Ricevuta ${data.numeroRicevuta} inviata a ${p.email}`)
    await load()
  }

  /** Rigenera il PDF, lo reinvia al donatore e ne salva la copia. */
  async function reinvia(p: Prenotazione) {
    if (!confirm(`Reinviare la ricevuta ${p.numeroRicevuta} a ${p.email}?`)) return
    setMsg('')
    setBusy(`${p.spItemId}:reinvia`)
    const res = await fetch(`/api/admin/prenotazioni/${p.spItemId}/reinvia`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) setMsg(data.error || 'Errore durante il reinvio')
    else setMsg(`Ricevuta ${data.numeroRicevuta} reinviata a ${data.email}`)
    await load()
  }

  /** Rigenera il PDF e salva/sovrascrive la copia nella cartella SharePoint. */
  async function archivia(p: Prenotazione) {
    setMsg('')
    setBusy(`${p.spItemId}:archivia`)
    const res = await fetch(`/api/admin/prenotazioni/${p.spItemId}/archivia`, { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) setMsg(data.error || 'Errore durante l’archiviazione')
    else setMsg(`Copia salvata su SharePoint: ${data.cartella}/${data.nomeFile}`)
    await load()
  }

  async function elimina(p: Prenotazione) {
    if (!confirm('Eliminare definitivamente questa prenotazione?')) return
    await fetch(`/api/admin/prenotazioni/${p.spItemId}`, { method: 'DELETE' })
    await load()
  }

  async function setConsegna(p: Prenotazione, consegnato: boolean) {
    setMsg('')
    const res = await fetch(`/api/admin/prenotazioni/${p.spItemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consegnato }),
    })
    const data = await res.json()
    if (!res.ok) setMsg(data.error || 'Errore')
    await load()
  }

  /**
   * Chiede a PayPal/Satispay lo stato reale delle prenotazioni rimaste in
   * sospeso e le chiude. Lo fa anche il cron notturno: questo pulsante serve
   * quando bisogna liberare un pezzo subito, senza aspettare.
   */
  async function verificaPending() {
    setMsg('')
    setBusy('verifica')
    const res = await fetch('/api/cron/verifica-pending', { method: 'POST' })
    const d = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) setMsg(d.error || 'Errore durante la verifica')
    else if (!d.trovate) setMsg('Nessuna prenotazione in sospeso da verificare.')
    else
      setMsg(
        `Verificate ${d.esaminate} di ${d.trovate}: ${d.completate} completate, ` +
          `${d.rilasciate} rilasciate, ${d.inAttesa} ancora in corso, ${d.errori} errori.` +
          (d.restanti ? ` Restano ${d.restanti}: rilancia per continuare.` : '')
      )
    await load()
  }

  if (loading) return <p className="text-brand-darker/60">Caricamento…</p>

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-brand-darker/60">
          Le prenotazioni PayPal/Satispay non pagate vengono verificate presso il provider e chiuse
          automaticamente una volta al giorno. Premi il pulsante per liberare subito un bene.
        </p>
        <ActionBtn onClick={verificaPending} title="Verifica subito, senza attendere il controllo notturno">
          {busy === 'verifica' ? 'Verifica in corso…' : 'Verifica pagamenti in sospeso'}
        </ActionBtn>
      </div>
      {msg && <p className="mb-4 rounded-lg bg-brand/10 px-4 py-3 text-sm text-brand-dark">{msg}</p>}

      {/*
        Filtri + ricerca, condivisi dalla vista a card e dalla tabella: agiscono
        su `sortedRows`, quindi anche "Copia le email" lavora esattamente su
        cio' che si sta guardando.
      */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTRI.map((f) => (
          <button
            key={f.key}
            onClick={() => setFiltro(f.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
              filtro === f.key
                ? 'bg-brand text-white'
                : 'bg-white text-brand-darker/70 hover:bg-brand/10'
            }`}
          >
            {f.label} ({conteggi[f.key]})
          </button>
        ))}
        <select
          value={origine}
          onChange={(e) => setOrigine(e.target.value as 'tutte' | 'AMZ' | 'NATALE' | 'MIR')}
          title="Origine della donazione"
          className="rounded-lg border border-brand/20 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand"
        >
          <option value="tutte">Tutte le origini</option>
          <option value="AMZ">Solo Amazing</option>
          <option value="NATALE">Solo Natale 2026</option>
          <option value="MIR">Solo Donazioni Cooperativa</option>
        </select>
        <input
          value={cerca}
          onChange={(e) => setCerca(e.target.value)}
          placeholder="Cerca nome, email, bene, ricevuta…"
          className="min-w-[14rem] flex-1 rounded-lg border border-brand/20 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand"
        />
        <ActionBtn
          onClick={copiaEmailVisibili}
          title="Copia negli appunti le email di tutte le prenotazioni mostrate, separate da ; (pronte per il campo A/Ccn di Outlook)"
        >
          {emailCopiate ? `${emailCopiate} email copiate!` : `Copia le email (${sortedRows.length})`}
        </ActionBtn>
      </div>

      {/*
        MOBILE E TABLET (< lg) — una card per prenotazione. La tabella a 9
        colonne su 390px si comprimeva a ~43px per colonna, rendendo il testo
        illeggibile: `w-full` le impediva perfino di scorrere in orizzontale.
        Il passaggio è a `lg` e non a `sm` perché questa tabella ha bisogno di
        circa 960px: sotto quella soglia si tornerebbe a scorrere di lato.
      */}
      <div className="lg:hidden">
        <label className="mb-3 flex items-center gap-2 text-sm">
          <span className="font-semibold text-brand-darker">Ordina per</span>
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [k, d] = e.target.value.split(':')
              setSortBy(k as SortKey)
              setSortDir(d as SortDir)
            }}
            className="flex-1 rounded-lg border border-brand/20 bg-white px-3 py-2 outline-none focus:border-brand"
          >
            <option value="data:desc">Data — dalla più recente</option>
            <option value="data:asc">Data — dalla più vecchia</option>
            <option value="stato:asc">Stato pagamento</option>
            <option value="consegna:asc">Stato consegna</option>
          </select>
        </label>

        {/* Su tablet due colonne: a 900px una lista a colonna singola sarebbe spoglia. */}
        <div className="grid gap-3 sm:grid-cols-2">
          {sortedRows.map((p) => (
            <article
              key={p.spItemId}
              className="flex flex-col rounded-xl border border-brand/10 bg-white p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-brand-darker">
                    {p.nome} {p.cognome}
                    {isPersonaGiuridica(p) && <BadgeEnte />}
                  </p>
                  <EmailRiga email={p.email} />
                  <p className="truncate text-xs text-brand-darker/60">
                    {p.serie === 'MIR' && <BadgeSerie serie="MIR" prima />}
                    {p.natale && <BadgeNatale prima />}
                    {descriviBene(p)}
                  </p>
                </div>
                <p className="shrink-0 font-semibold text-brand">
                  € {Number(p.importo).toFixed(2)}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <BadgeStato stato={p.stato} />
                <ConsegnaControl p={p} onChange={setConsegna} />
              </div>

              <dl className="my-3 space-y-1 border-t border-brand/5 pt-3 text-xs">
                <Campo label="Data">
                  {p.data ? new Date(p.data).toLocaleDateString('it-IT') : '—'}
                </Campo>
                <Campo label="Metodo">{METODO_LABEL[p.metodo] || p.metodo || '—'}</Campo>
                <Campo label="Ricevuta">
                  <LinkRicevuta p={p} />
                </Campo>
              </dl>

              {/* mt-auto: le azioni restano in fondo anche con card di altezza diversa. */}
              <div className="mt-auto grid grid-cols-2 gap-2 border-t border-brand/5 pt-3">
                <AzioniPrenotazione
                  p={p}
                  busy={busy}
                  onStato={setStato}
                  onReinvia={reinvia}
                  onArchivia={archivia}
                  onElimina={elimina}
                  piena
                />
              </div>
            </article>
          ))}
          {!sortedRows.length && (
            <p className="rounded-xl border border-brand/10 bg-white px-4 py-8 text-center text-brand-darker/50">
              Nessuna prenotazione con questi criteri.
            </p>
          )}
        </div>
      </div>

      {/* DA DESKTOP IN SU — la tabella completa. */}
      <div className="hidden overflow-x-auto rounded-xl border border-brand/10 bg-white lg:block">
        <table className="w-full min-w-[60rem] text-sm">
          <thead className="bg-brand-bg text-left text-brand-darker/70">
            <tr>
              <SortableTh label="Data" sortKey="data" sortBy={sortBy} sortDir={sortDir} onClick={toggleSort} />
              <th className="px-4 py-3">Ricevuta</th>
              <th className="px-4 py-3">Nominativo</th>
              <th className="px-4 py-3">Bene / progetto</th>
              <th className="px-4 py-3 text-right">Importo</th>
              <th className="px-4 py-3">Metodo</th>
              <SortableTh
                label="Stato pagamento"
                sortKey="stato"
                sortBy={sortBy}
                sortDir={sortDir}
                onClick={toggleSort}
              />
              <SortableTh
                label="Stato consegna"
                sortKey="consegna"
                sortBy={sortBy}
                sortDir={sortDir}
                onClick={toggleSort}
              />
              {/* Larghezza dichiarata: senza, il browser comprimeva la colonna
                  sotto la misura dei pulsanti e le etichette venivano tagliate. */}
              <th className="w-40 px-4 py-3">Azioni</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((p) => (
              <tr key={p.spItemId} className="border-t border-brand/5 [&>td]:align-top">
                <td className="whitespace-nowrap px-4 py-3 text-brand-darker/70">
                  {p.data ? new Date(p.data).toLocaleDateString('it-IT') : '—'}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                  <LinkRicevuta p={p} />
                </td>
                <td className="px-4 py-3">
                  <div>
                    {p.nome} {p.cognome}
                    {isPersonaGiuridica(p) && <BadgeEnte />}
                  </div>
                  <EmailRiga email={p.email} />
                </td>
                <td className="px-4 py-3">
                  {p.serie === 'MIR' && <BadgeSerie serie="MIR" prima />}
                  {p.natale && <BadgeNatale prima />}
                  {descriviBene(p)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                  € {Number(p.importo).toFixed(2)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-brand-darker/70">
                  {METODO_LABEL[p.metodo] || p.metodo || '—'}
                </td>
                <td className="px-4 py-3">
                  <BadgeStato stato={p.stato} />
                </td>
                <td className="px-4 py-3">
                  <ConsegnaControl p={p} onChange={setConsegna} />
                </td>
                <td className="px-4 py-3 align-top">
                  {/* In colonna e a piena larghezza: pulsanti allineati e mai tagliati. */}
                  <div className="flex flex-col items-stretch gap-1.5">
                    <AzioniPrenotazione
                      piena
                      p={p}
                      busy={busy}
                      onStato={setStato}
                      onReinvia={reinvia}
                      onArchivia={archivia}
                      onElimina={elimina}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {!sortedRows.length && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-brand-darker/50">
                  Nessuna prenotazione con questi criteri.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ------------------------------------------------------------
// Pezzi condivisi fra la vista a card (mobile) e la tabella (da sm in su):
// così le due viste non possono divergere per distrazione.
// ------------------------------------------------------------

/** Riga etichetta/valore usata nelle card. */
function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-brand-darker/50">{label}</dt>
      <dd className="min-w-0 truncate text-right text-brand-darker">{children}</dd>
    </div>
  )
}

/**
 * Email del donatore sotto il nominativo, in card e in tabella.
 * Un click la copia: serve spesso per incollarla in una mail, e selezionarla a
 * mano in una cella stretta e troncata era scomodo.
 */
function EmailRiga({ email }: { email: string }) {
  const [copiata, setCopiata] = useState(false)

  if (!email) return null

  async function copia() {
    try {
      await navigator.clipboard.writeText(email)
      setCopiata(true)
      setTimeout(() => setCopiata(false), 1500)
    } catch {
      // Clipboard negata (http o permessi): resta la selezione manuale.
    }
  }

  return (
    <button
      type="button"
      onClick={copia}
      title={`${email} — clicca per copiare`}
      className="block w-full max-w-full truncate text-left text-xs text-brand-darker/60 hover:text-brand hover:underline"
    >
      {copiata ? 'Copiata!' : email}
    </button>
  )
}

/** Etichetta delle donazioni arrivate dalla pagina /dona (serie MIR). */
/** Donatore persona giuridica (ente/azienda): cognome vuoto, vedi lib/donatore.ts. */
function BadgeEnte() {
  return (
    <span
      title="Donazione di un ente o di un'azienda (persona giuridica)"
      className="ml-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-slate-700"
    >
      Ente
    </span>
  )
}

function BadgeSerie({ serie, prima }: { serie: 'AMZ' | 'MIR'; prima?: boolean }) {
  if (serie !== 'MIR') return null
  return (
    <span
      title="Donazione dalla pagina Donazioni Cooperativa (/dona), ricevute MIR"
      className={`${
        prima ? 'mr-1.5' : 'ml-2'
      } inline-block rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-amber-800`}
    >
      Donazioni coop
    </span>
  )
}

/** Disponibili per taglia, es. "S 3 · M 0 · L 5". */
function DispTaglie({ b }: { b: Bene }) {
  return (
    <div className="mt-1 whitespace-normal text-[11px] text-brand-darker/60">
      {TAGLIE.filter((t) => b.taglie?.[t] !== undefined)
        .map((t) => `${t} ${b.disponibiliTaglie[t] ?? 0}`)
        .join(' · ')}
    </div>
  )
}

/** Prodotti a griglia (spille, quaderni): varianti in vendita ed esaurite. */
function DispVarianti({ b }: { b: Bene }) {
  const g = grigliaDiVarianti(b.varianti) ?? QUADERNI
  const chiavi = Object.keys(b.varianti ?? {})
  const esaurite = righeScorta(g).flatMap((sg) =>
    g.misure
      .filter((m) => {
        const k = chiaveVariante(sg.codice, m.codice)
        return b.varianti?.[k] !== undefined && (b.disponibiliVarianti[k] ?? 0) <= 0
      })
      .map((m) => nomeVariante({ soggetto: sg, misura: m }))
  )
  return (
    <div className="mt-1 whitespace-normal text-[11px] text-brand-darker/60">
      {chiavi.length} varianti ·{' '}
      {esaurite.length ? `esaurite: ${esaurite.join(', ')}` : 'nessuna esaurita'}
    </div>
  )
}

/** Prodotto della vetrina Natale 2026 (sezione NATALE, ricevute AMZ). */
function BadgeNatale({ prima }: { prima?: boolean }) {
  return (
    <span
      title="Prodotto della vetrina Natale 2026 (ricevute AMZ)"
      className={`${
        prima ? 'mr-1.5' : 'ml-2'
      } inline-block rounded-full bg-red-100 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-red-800`}
    >
      🎄 Natale
    </span>
  )
}

function BadgeStato({ stato }: { stato: StatoPagamento }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${STATO_COLOR[stato]}`}>
      {STATO_LABEL[stato]}
    </span>
  )
}

/**
 * Vero solo se PdfUrl contiene un indirizzo vero.
 *
 * Le prenotazioni importate dalla vecchia app hanno in PdfUrl il solo NOME del
 * file ("RIC-2026-AMZ-0008.pdf"): usato come href diventava un indirizzo
 * relativo e apriva un 404. Per riempirli con l'indirizzo del PDF gia'
 * presente su SharePoint c'e` `scripts/ripara-pdfurl.mjs`.
 */
function haPdfArchiviato(p: Prenotazione): boolean {
  return /^https?:\/\//i.test(p.pdfUrl)
}

/** Numero ricevuta, come link al PDF su SharePoint se archiviato. */
function LinkRicevuta({ p }: { p: Prenotazione }) {
  if (!p.numeroRicevuta) return <>—</>
  if (!haPdfArchiviato(p)) {
    return (
      <span
        title={
          p.stato === 'paid'
            ? 'Ricevuta emessa, copia su SharePoint non collegata'
            : 'Numero riservato alla prenotazione: la ricevuta parte alla conferma del pagamento'
        }
        className={p.stato === 'paid' ? undefined : 'text-brand-darker/50'}
      >
        {p.numeroRicevuta}
      </span>
    )
  }
  return (
    <a
      href={p.pdfUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="Apri il PDF archiviato su SharePoint"
      className="text-brand-dark underline hover:text-brand"
    >
      {p.numeroRicevuta}
    </a>
  )
}

/** Stato consegna: cliccabile in entrambi i versi, indipendente dal pagamento. */
function ConsegnaControl({
  p,
  onChange,
}: {
  p: Prenotazione
  onChange: (p: Prenotazione, consegnato: boolean) => void
}) {
  if (p.donazioneLibera) {
    return (
      <span
        className="whitespace-nowrap text-xs text-brand-darker/50"
        title="Donazione libera: nessun bene da consegnare"
      >
        Donazione
      </span>
    )
  }
  if (p.consegnato) {
    return (
      <button
        onClick={() => onChange(p, false)}
        title="Annulla consegna"
        className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 transition hover:bg-emerald-200"
      >
        Consegnato
      </button>
    )
  }
  if (p.stato === 'paid') {
    return (
      <ActionBtn variant="danger" onClick={() => onChange(p, true)}>
        Da consegnare
      </ActionBtn>
    )
  }
  return <span className="text-xs text-brand-darker/40">—</span>
}

/**
 * Azioni disponibili su una prenotazione. Con `piena` i pulsanti si allargano
 * per riempire la griglia della card: bersagli più comodi da toccare.
 */
function AzioniPrenotazione({
  p,
  busy,
  onStato,
  onReinvia,
  onArchivia,
  onElimina,
  piena = false,
}: {
  p: Prenotazione
  busy: string | null
  onStato: (p: Prenotazione, stato: StatoPagamento) => void
  onReinvia: (p: Prenotazione) => void
  onArchivia: (p: Prenotazione) => void
  onElimina: (p: Prenotazione) => void
  piena?: boolean
}) {
  const w = piena ? 'w-full' : ''
  return (
    <>
      {p.stato === 'pending' && (
        <ActionBtn
          className={w}
          onClick={() => onStato(p, 'paid')}
          title={`Registra il pagamento e invia la ricevuta a ${p.email}`}
        >
          Conferma
        </ActionBtn>
      )}
      {p.stato === 'paid' && (
        <ActionBtn
          className={w}
          onClick={() => onReinvia(p)}
          title={`Rigenera la ricevuta e reinviala a ${p.email}`}
        >
          {busy === `${p.spItemId}:reinvia` ? 'Invio…' : 'Reinvia'}
        </ActionBtn>
      )}
      {/*
        Solo su prenotazioni pagate: le righe importate dalla vecchia app hanno
        un numero ricevuta anche da `pending`, e archiviare il PDF di una
        donazione non ancora incassata metterebbe una ricevuta fiscale non
        dovuta nella cartella della Segreteria.
      */}
      {p.stato === 'paid' && p.numeroRicevuta && (
        <ActionBtn
          className={w}
          onClick={() => onArchivia(p)}
          title={
            haPdfArchiviato(p)
              ? 'Rigenera il PDF e sovrascrivi la copia su SharePoint (senza inviare email)'
              : 'Salva la copia del PDF su SharePoint (senza inviare email)'
          }
        >
          {busy === `${p.spItemId}:archivia`
            ? 'Archiviazione…'
            : haPdfArchiviato(p)
              ? 'Riarchivia'
              : 'Archivia'}
        </ActionBtn>
      )}
      {p.stato !== 'annullato' && (
        <ActionBtn
          className={w}
          variant="warn"
          onClick={() => onStato(p, 'annullato')}
          title="Annulla la prenotazione e rimetti il bene a disponibile"
        >
          Annulla
        </ActionBtn>
      )}
      {p.stato === 'annullato' && (
        <ActionBtn
          className={w}
          variant="danger"
          onClick={() => onElimina(p)}
          title="Elimina definitivamente la prenotazione"
        >
          Elimina
        </ActionBtn>
      )}
    </>
  )
}

// ============================================================
// CATALOGO
// ============================================================

const VUOTO = {
  name: '',
  description: '',
  price: '',
  quantity: '',
  image: '',
  flexibleAmount: false,
  /** AMZ = catalogo Amazing, MIR = progetto della pagina /dona. */
  canale: 'AMZ' as 'AMZ' | 'MIR',
  /** Solo canale AMZ: AMAZING = catalogo `/`, NATALE = vetrina `/natale`. */
  sezione: 'AMAZING' as 'AMAZING' | 'NATALE',
  /** Vetrina Natale: il prodotto ha le taglie (scorta per taglia). */
  conTaglie: false,
  /** Scorta per taglia come testo del campo; vuoto = taglia non venduta. */
  taglie: { S: '', M: '', L: '', XL: '' } as Record<Taglia, string>,
  /**
   * Spille (bene a varianti): scorta per soggetto|misura come testo del campo.
   * Vuoto = bene senza varianti. Si creano con scripts/crea-spille-natale.mjs e crea-prodotti-natale.mjs.
   */
  varianti: {} as Record<string, string>,
}

type FormBene = typeof VUOTO

/** Valore del menu "Dove compare": unisce canale e sezione. */
type Dove = 'AMZ' | 'NATALE' | 'MIR'
const doveDi = (f: FormBene): Dove =>
  f.canale === 'MIR' ? 'MIR' : f.sezione === 'NATALE' ? 'NATALE' : 'AMZ'

/** Scorte per taglia compilate nel form (le taglie vuote non sono in vendita). */
function taglieDaForm(f: FormBene): ScortaTaglie {
  const out: ScortaTaglie = {}
  for (const t of TAGLIE) {
    const v = f.taglie[t].trim()
    if (v !== '') out[t] = Number(v)
  }
  return out
}

/** Scorte per variante compilate nel form (i campi vuoti non sono in vendita). */
function variantiDaForm(f: FormBene): ScortaVarianti {
  const out: ScortaVarianti = {}
  for (const [k, v] of Object.entries(f.varianti)) if (v.trim() !== '') out[k] = Number(v)
  return out
}

function beneToForm(b: Bene): FormBene {
  return {
    name: b.name,
    description: b.description,
    price: String(b.price),
    quantity: String(b.quantity),
    image: b.image,
    flexibleAmount: b.flexibleAmount,
    canale: b.canale ?? 'AMZ',
    sezione: b.sezione ?? 'AMAZING',
    conTaglie: !!b.taglie,
    taglie: Object.fromEntries(
      TAGLIE.map((t) => [t, b.taglie?.[t] !== undefined ? String(b.taglie[t]) : ''])
    ) as Record<Taglia, string>,
    varianti: grigliaDiVarianti(b.varianti)
      ? Object.fromEntries(
          righeScorta(grigliaDiVarianti(b.varianti)!).flatMap((s) =>
            grigliaDiVarianti(b.varianti)!.misure.map((m) => {
              const k = chiaveVariante(s.codice, m.codice)
              return [k, b.varianti![k] !== undefined ? String(b.varianti![k]) : '']
            })
          )
        )
      : {},
  }
}

function Catalogo() {
  const [rows, setRows] = useState<Bene[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<FormBene>(VUOTO)
  /** Bene in modifica: null = modalità "aggiungi". */
  const [editing, setEditing] = useState<Bene | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  /** Griglia (spille/quaderni) del bene in modifica, null per gli altri beni. */
  const grigliaForm = Object.keys(form.varianti).length ? grigliaDiVarianti(editing?.varianti) : null

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/beni')
    const data = await res.json()
    setRows(data.beni ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function apriModifica(b: Bene) {
    setEditing(b)
    setForm(beneToForm(b))
    setMsg('')
    setOk('')
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function annullaModifica() {
    setEditing(null)
    setForm(VUOTO)
    setMsg('')
    setOk('')
  }

  async function salva(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    setOk('')

    const price = Number(form.price)
    const natale = doveDi(form) === 'NATALE'
    // Spille: le scorte sono per soggetto|misura (niente taglie né quantità).
    const aVarianti = Object.keys(form.varianti).length > 0
    const varianti = variantiDaForm(form)
    if (aVarianti) {
      if (!Object.keys(varianti).length) return setMsg('Indica la scorta di almeno una variante.')
      for (const [k, n] of Object.entries(varianti)) {
        const gia = editing?.vendutiVarianti[k] ?? 0
        if (!Number.isInteger(n) || n < 0) return setMsg(`Scorta non valida (${k}).`)
        if (n < gia) return setMsg(`${k}: ci sono già ${gia} pezzi prenotati o venduti.`)
      }
      for (const [k, gia] of Object.entries(editing?.vendutiVarianti ?? {}))
        if (gia > 0 && varianti[k] === undefined)
          return setMsg(`${k}: ci sono già pezzi prenotati, non si può togliere.`)
    }
    const conTaglie = natale && form.conTaglie && !aVarianti
    const taglie = taglieDaForm(form)
    if (conTaglie) {
      if (!Object.keys(taglie).length) return setMsg('Indica la scorta di almeno una taglia.')
      for (const t of TAGLIE) {
        const n = taglie[t]
        if (n === undefined) {
          if ((editing?.vendutiTaglie[t] ?? 0) > 0)
            return setMsg(`Taglia ${t}: ci sono già pezzi prenotati, non si può togliere.`)
          continue
        }
        if (!Number.isInteger(n) || n < 0) return setMsg(`Taglia ${t}: scorta non valida.`)
        const gia = editing?.vendutiTaglie[t] ?? 0
        if (n < gia) return setMsg(`Taglia ${t}: ci sono già ${gia} pezzi prenotati o venduti.`)
      }
    }
    // Con le taglie la quantità totale è la somma delle scorte.
    const quantity = aVarianti
      ? Object.values(varianti).reduce((t, n) => t + n, 0)
      : conTaglie
      ? sommaTaglie(taglie)
      : Number(form.quantity)
    if (!form.name.trim()) return setMsg('Il nome è obbligatorio.')
    if (!Number.isFinite(price) || price < 0) return setMsg('Prezzo non valido.')
    if (!Number.isInteger(quantity) || quantity < 0) return setMsg('Quantità non valida.')
    // La quantità totale non può scendere sotto i pezzi già prenotati/venduti.
    if (editing && quantity < editing.venduti)
      return setMsg(
        `Quantità troppo bassa: ci sono già ${editing.venduti} pezzi prenotati o venduti.`
      )

    const payload = {
      name: form.name.trim(),
      description: form.description,
      price,
      quantity,
      image: form.image.trim(),
      flexibleAmount: form.flexibleAmount,
      canale: form.canale,
      // Colonne Natale inviate solo quando servono: i beni classici restano
      // identici a prima (vedi campiNatale in lib/lists.ts).
      ...(natale || editing?.sezione === 'NATALE'
        ? { sezione: natale ? 'NATALE' : 'AMAZING' }
        : {}),
      ...(conTaglie ? { taglie } : editing?.taglie ? { taglie: null } : {}),
      ...(aVarianti ? { varianti } : {}),
    }

    setSaving(true)
    const res = await fetch(
      editing ? `/api/admin/beni/${editing.spItemId}` : '/api/admin/beni',
      {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )
    const data = await res.json().catch(() => ({}))
    setSaving(false)

    if (!res.ok) {
      setMsg(data.error || 'Errore')
      return
    }
    setOk(editing ? `"${payload.name}" aggiornato.` : `"${payload.name}" aggiunto al catalogo.`)
    setEditing(null)
    setForm(VUOTO)
    await load()
  }

  async function elimina(b: Bene) {
    if (!confirm(`Eliminare "${b.name}" dal catalogo?`)) return
    const res = await fetch(`/api/admin/beni/${b.spItemId}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setMsg(data.error || 'Errore durante l’eliminazione')
      return
    }
    if (editing?.spItemId === b.spItemId) annullaModifica()
    await load()
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <form
        onSubmit={salva}
        className={`h-fit rounded-xl border bg-white p-5 ${
          editing ? 'border-brand ring-2 ring-brand/20' : 'border-brand/10'
        }`}
      >
        <h3 className="font-display mb-3 text-lg font-bold text-brand-darker">
          {editing ? 'Modifica bene' : 'Aggiungi bene'}
        </h3>
        {editing && (
          <p className="mb-3 rounded-lg bg-brand/10 px-3 py-2 text-xs text-brand-dark">
            Stai modificando <strong>{editing.name}</strong> — venduti/prenotati:{' '}
            {editing.venduti}
          </p>
        )}
        <label className="mt-3 block text-sm">
          <span className="mb-1 block font-semibold text-brand-darker">Dove compare</span>
          <select
            value={doveDi(form)}
            onChange={(e) => {
              const dove = e.target.value as Dove
              const canale = dove === 'MIR' ? 'MIR' : 'AMZ'
              const sezione = dove === 'NATALE' ? 'NATALE' : 'AMAZING'
              // Un progetto della pagina donazioni è sempre a importo libero e
              // non si esaurisce: si precompilano i campi, restano modificabili.
              setForm(
                canale === 'MIR'
                  ? {
                      ...form,
                      canale,
                      sezione,
                      conTaglie: false,
                      flexibleAmount: true,
                      quantity: form.quantity || '1000000',
                      price: form.price || '1',
                    }
                  : { ...form, canale, sezione, conTaglie: sezione === 'NATALE' && form.conTaglie }
              )
            }}
            className="w-full rounded-lg border border-brand/20 bg-white px-3 py-2 outline-none focus:border-brand"
          >
            <option value="AMZ">Catalogo Amazing</option>
            <option value="NATALE">🎄 Natale 2026 (/natale) — ricevute AMZ</option>
            <option value="MIR">Pagina Donazioni Cooperativa (/dona) — ricevute MIR</option>
          </select>
          {doveDi(form) === 'NATALE' && (
            <span className="mt-1 block text-xs text-brand-darker/60">
              Compare nella vetrina di Natale (banner in home). Il donatore sceglie quanti pezzi; il
              prezzo è a pezzo.
            </span>
          )}
          {form.canale === 'MIR' && (
            <span className="mt-1 block text-xs text-brand-darker/60">
              Compare come pulsante su /dona. Il nome è il progetto a cui la persona sceglie di
              donare.
            </span>
          )}
        </label>
        <Inp label="Nome" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
        <Inp label="Descrizione" value={form.description} onChange={(v) => setForm({ ...form, description: v })} textarea />
        <Inp
          label="Prezzo / donazione minima (€)"
          value={form.price}
          onChange={(v) => setForm({ ...form, price: v })}
          type="number"
          step="0.01"
          min="0"
        />
        {doveDi(form) === 'NATALE' && !Object.keys(form.varianti).length && (
          <label className="mt-3 flex items-center gap-2 text-sm text-brand-darker/80">
            <input
              type="checkbox"
              checked={form.conTaglie}
              onChange={(e) => setForm({ ...form, conTaglie: e.target.checked })}
            />
            Il prodotto ha le taglie (S, M, L, XL)
          </label>
        )}
        {grigliaForm ? (
          <div className="mt-3 text-sm">
            <span className="mb-1 block font-semibold text-brand-darker">
              Scorta per {grigliaForm.unita.singolare}
            </span>
            <span className="mb-2 block text-xs text-brand-darker/60">
              Donazione fissata nel codice:{' '}
              {grigliaForm.misure
                .map((m) => `${m.nome ? `${m.nome.toLowerCase()} ` : ''}€ ${m.prezzo}`)
                .join(', ')}
              . Il prezzo qui sopra è solo indicativo. Campo vuoto = non in vendita.
            </span>
            <div className="max-h-80 overflow-y-auto rounded-lg border border-brand/10">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-brand-bg text-brand-darker/70">
                  <tr>
                    <th className="px-2 py-1 text-left">Soggetto</th>
                    {grigliaForm.misure.map((m) => (
                      <th key={m.codice} className="w-14 px-1 py-1 text-center">
                        {m.nome ? m.codice : 'Pz'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {righeScorta(grigliaForm).map((sg) => (
                    <tr key={sg.codice} className="border-t border-brand/5">
                      <td className="px-2 py-1 text-brand-darker">{sg.nome}</td>
                      {grigliaForm.misure.map((m) => {
                        const k = chiaveVariante(sg.codice, m.codice)
                        const gia = editing?.vendutiVarianti[k] ?? 0
                        return (
                          <td key={k} className="px-1 py-1">
                            <input
                              type="number"
                              min={String(gia)}
                              step="1"
                              value={form.varianti[k] ?? ''}
                              placeholder="—"
                              title={gia ? `${gia} già prese` : undefined}
                              onChange={(e) =>
                                setForm({ ...form, varianti: { ...form.varianti, [k]: e.target.value } })
                              }
                              className="w-full rounded border border-brand/20 px-1 py-1 text-center outline-none focus:border-brand"
                            />
                            {gia > 0 && (
                              <span className="block text-center text-[10px] text-brand-darker/50">
                                {gia} prese
                              </span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <span className="mt-1 block text-xs text-brand-darker/60">
              Totale: {Object.values(variantiDaForm(form)).reduce((t, n) => t + n, 0)} {grigliaForm.unita.plurale}.
            </span>
          </div>
        ) : doveDi(form) === 'NATALE' && form.conTaglie ? (
          <div className="mt-3 text-sm">
            <span className="mb-1 block font-semibold text-brand-darker">Scorta per taglia</span>
            <div className="grid grid-cols-4 gap-2">
              {TAGLIE.map((t) => (
                <label key={t} className="block">
                  <span className="mb-0.5 block text-center text-xs font-bold text-brand-darker/70">
                    {t}
                  </span>
                  <input
                    type="number"
                    min={String(editing?.vendutiTaglie[t] ?? 0)}
                    step="1"
                    value={form.taglie[t]}
                    placeholder="—"
                    onChange={(e) =>
                      setForm({ ...form, taglie: { ...form.taglie, [t]: e.target.value } })
                    }
                    className="w-full rounded-lg border border-brand/20 px-2 py-2 text-center outline-none focus:border-brand"
                  />
                  {(editing?.vendutiTaglie[t] ?? 0) > 0 && (
                    <span className="mt-0.5 block text-center text-[10px] text-brand-darker/50">
                      {editing!.vendutiTaglie[t]} presi
                    </span>
                  )}
                </label>
              ))}
            </div>
            <span className="mt-1 block text-xs text-brand-darker/60">
              Lascia vuota una taglia che non vendi. Totale: {sommaTaglie(taglieDaForm(form))} pezzi.
            </span>
          </div>
        ) : (
          <Inp
            label="Quantità"
            value={form.quantity}
            onChange={(v) => setForm({ ...form, quantity: v })}
            type="number"
            step="1"
            min={editing ? String(editing.venduti) : '0'}
          />
        )}
        <Inp label="URL immagine" value={form.image} onChange={(v) => setForm({ ...form, image: v })} />
        {form.image && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={form.image}
            alt=""
            className="mt-2 h-24 w-full rounded-lg object-cover"
            onError={(e) => {
              ;(e.currentTarget as HTMLImageElement).style.display = 'none'
            }}
          />
        )}
        <label className="mt-3 flex items-center gap-2 text-sm text-brand-darker/80">
          <input
            type="checkbox"
            checked={form.flexibleAmount}
            onChange={(e) => setForm({ ...form, flexibleAmount: e.target.checked })}
          />
          Importo libero (il donatore può dare di più)
        </label>
        {msg && <p className="mt-3 text-sm text-red-600">{msg}</p>}
        {ok && <p className="mt-3 text-sm text-emerald-700">{ok}</p>}
        <div className="mt-4 flex gap-2">
          <button
            disabled={saving}
            className="flex-1 rounded-full bg-brand px-5 py-2.5 font-bold text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            {saving ? 'Salvataggio…' : editing ? 'Salva modifiche' : 'Aggiungi'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={annullaModifica}
              className="rounded-full bg-brand/10 px-5 py-2.5 font-bold text-brand-dark transition hover:bg-brand/20"
            >
              Annulla
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-2">
        {loading ? (
          <p className="text-brand-darker/60">Caricamento…</p>
        ) : !rows.length ? (
          <p className="rounded-xl border border-brand/10 bg-white px-4 py-8 text-center text-brand-darker/50">
            Nessun bene nel catalogo.
          </p>
        ) : (
          <>
            {/* MOBILE (< sm) — una card per bene, senza scorrimento laterale. */}
            <div className="space-y-3 sm:hidden">
              {rows.map((b) => (
                <article
                  key={b.spItemId}
                  className={`rounded-xl border bg-white p-4 text-sm ${
                    editing?.spItemId === b.spItemId ? 'border-brand ring-2 ring-brand/20' : 'border-brand/10'
                  }`}
                >
                  <p className="font-semibold text-brand-darker">
                    {b.name}
                    {b.flexibleAmount && (
                      <span className="ml-2 text-xs font-normal text-brand/60">(libero)</span>
                    )}
                    {b.canale === 'MIR' && <BadgeSerie serie="MIR" />}
                    {b.sezione === 'NATALE' && <BadgeNatale />}
                  </p>
                  {b.description && (
                    <p className="mt-0.5 text-xs text-brand-darker/50">{b.description}</p>
                  )}
                  <div className="mt-3 flex items-center justify-between border-t border-brand/5 pt-3 text-sm">
                    <span className="font-semibold text-brand">€ {b.price.toFixed(2)}</span>
                    <span className="text-brand-darker/70">
                      Disponibili {b.available} di {b.quantity}
                    </span>
                  </div>
                  {b.taglie && <DispTaglie b={b} />}
                  {b.varianti && <DispVarianti b={b} />}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <ActionBtn className="w-full" onClick={() => apriModifica(b)}>
                      Modifica
                    </ActionBtn>
                    <ActionBtn className="w-full" variant="danger" onClick={() => elimina(b)}>
                      Elimina
                    </ActionBtn>
                  </div>
                </article>
              ))}
            </div>

            {/* DA TABLET IN SU — la tabella. */}
            <div className="hidden overflow-x-auto rounded-xl border border-brand/10 bg-white sm:block">
            {/*
              `table-fixed` + larghezze dichiarate: senza, i nomi lunghi e le
              descrizioni allargavano la tabella oltre il contenitore, il prezzo
              andava a capo e la colonna delle azioni finiva tagliata fuori.
              Così la colonna Nome assorbe lo spazio residuo e la descrizione
              viene troncata invece di spingere.
            */}
            <table className="w-full min-w-[36rem] table-fixed text-sm">
              <thead className="bg-brand-bg text-left text-brand-darker/70">
                <tr>
                  <th className="px-4 py-3">Nome</th>
                  <th className="w-24 px-4 py-3 text-right">Prezzo</th>
                  <th className="w-28 px-4 py-3 text-right">Disp.</th>
                  <th className="w-56 px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr
                    key={b.spItemId}
                    className={`border-t border-brand/5 ${
                      editing?.spItemId === b.spItemId ? 'bg-brand/5' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="truncate font-semibold text-brand-darker" title={b.name}>
                        {b.name}
                        {b.flexibleAmount && (
                          <span className="ml-2 text-xs font-normal text-brand/60">(libero)</span>
                        )}
                        {b.canale === 'MIR' && <BadgeSerie serie="MIR" />}
                        {b.sezione === 'NATALE' && <BadgeNatale />}
                      </div>
                      {b.description && (
                        <div
                          className="mt-0.5 truncate text-xs text-brand-darker/50"
                          title={b.description}
                        >
                          {b.description}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      € {b.price.toFixed(2)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {b.available}/{b.quantity}
                      {b.taglie && <DispTaglie b={b} />}
                  {b.varianti && <DispVarianti b={b} />}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-nowrap justify-end gap-1.5">
                        <ActionBtn onClick={() => apriModifica(b)}>Modifica</ActionBtn>
                        <ActionBtn variant="danger" onClick={() => elimina(b)}>
                          Elimina
                        </ActionBtn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Inp({
  label,
  value,
  onChange,
  type = 'text',
  step,
  min,
  textarea = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  step?: string
  min?: string
  textarea?: boolean
}) {
  const cls =
    'w-full rounded-lg border border-brand/20 px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20'
  return (
    <label className="mt-3 block text-sm">
      <span className="mb-1 block font-semibold text-brand-darker">{label}</span>
      {textarea ? (
        <textarea value={value} rows={3} onChange={(e) => onChange(e.target.value)} className={cls} />
      ) : (
        <input
          value={value}
          type={type}
          step={step}
          min={min}
          onChange={(e) => onChange(e.target.value)}
          className={cls}
        />
      )}
    </label>
  )
}

function ActionBtn({
  children,
  onClick,
  variant = 'default',
  title,
  className = '',
}: {
  children: React.ReactNode
  onClick: () => void
  variant?: 'default' | 'warn' | 'danger'
  title?: string
  /** Per allargare il pulsante nelle card mobile (`w-full`). */
  className?: string
}) {
  const cls = {
    default: 'bg-brand/10 text-brand-dark hover:bg-brand/20',
    warn: 'bg-amber-100 text-amber-800 hover:bg-amber-200',
    danger: 'bg-red-100 text-red-700 hover:bg-red-200',
  }[variant]
  return (
    <button
      onClick={onClick}
      title={title}
      // py-2 invece di py-1.5: bersaglio un po' più comodo da toccare.
      className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-bold transition ${cls} ${className}`}
    >
      {children}
    </button>
  )
}

function SortableTh({
  label,
  sortKey,
  sortBy,
  sortDir,
  onClick,
}: {
  label: string
  sortKey: SortKey
  sortBy: SortKey
  sortDir: SortDir
  onClick: (key: SortKey) => void
}) {
  const active = sortBy === sortKey
  return (
    <th className="px-4 py-3">
      <button
        onClick={() => onClick(sortKey)}
        className={`inline-flex items-center gap-1 font-bold transition hover:text-brand-dark ${
          active ? 'text-brand-dark' : ''
        }`}
      >
        {label}
        <span className="text-[10px]">{active ? (sortDir === 'asc' ? '▲' : '▼') : '⇅'}</span>
      </button>
    </th>
  )
}

// ============================================================
// AMMINISTRATORI
// ============================================================

function Amministratori() {
  const [seed, setSeed] = useState<string[]>([])
  const [admins, setAdmins] = useState<{ spItemId: string; email: string }[]>([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/admin/admins')
    const data = await res.json()
    setSeed(data.seed ?? [])
    setAdmins(data.admins ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function aggiungi(e: React.FormEvent) {
    e.preventDefault()
    setMsg('')
    const res = await fetch('/api/admin/admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    const data = await res.json()
    if (!res.ok) setMsg(data.error || 'Errore')
    else {
      setEmail('')
      await load()
    }
  }

  async function rimuovi(a: { spItemId: string; email: string }) {
    if (!confirm(`Rimuovere l'amministratore ${a.email}?`)) return
    await fetch(`/api/admin/admins/${a.spItemId}`, { method: 'DELETE' })
    await load()
  }

  if (loading) return <p className="text-brand-darker/60">Caricamento…</p>

  return (
    <div className="max-w-2xl">
      <form onSubmit={aggiungi} className="mb-6 flex gap-2 rounded-xl border border-brand/10 bg-white p-5">
        <input
          type="email"
          value={email}
          required
          placeholder="nome.cognome@cooperativamirafiori.com"
          onChange={(e) => setEmail(e.target.value)}
          className="flex-1 rounded-lg border border-brand/20 px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
        <button className="rounded-full bg-brand px-5 py-2 font-bold text-white hover:bg-brand-dark">
          Aggiungi
        </button>
      </form>
      {msg && <p className="mb-4 text-sm text-red-600">{msg}</p>}

      <div className="overflow-hidden rounded-xl border border-brand/10 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-brand-bg text-left text-brand-darker/70">
            <tr>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Origine</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {seed.map((e) => (
              <tr key={`seed-${e}`} className="border-t border-brand/5">
                <td className="px-4 py-3">{e}</td>
                <td className="px-4 py-3 text-brand-darker/50">fisso (env)</td>
                <td className="px-4 py-3"></td>
              </tr>
            ))}
            {admins
              .filter((a) => !seed.includes(a.email.toLowerCase()))
              .map((a) => (
                <tr key={a.spItemId} className="border-t border-brand/5">
                  <td className="px-4 py-3">{a.email}</td>
                  <td className="px-4 py-3 text-brand-darker/50">lista</td>
                  <td className="px-4 py-3 text-right">
                    <ActionBtn variant="danger" onClick={() => rimuovi(a)}>
                      Rimuovi
                    </ActionBtn>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-brand-darker/50">
        Gli admin &ldquo;fisso (env)&rdquo; sono definiti nella configurazione e non si rimuovono da qui.
        Gli altri si aggiungono/rimuovono al volo, senza redeploy.
      </p>
    </div>
  )
}
