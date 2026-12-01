'use client'

import { useEffect, useState } from 'react'
import type { Bene } from '@/types'
import { chiaveScorta, chiaveVariante, type Griglia, type SoggettoSpilla } from '@/lib/spille'

/**
 * Griglia di scelta dei prodotti a varianti (spille, quaderni: vedi
 * lib/spille.ts): una scheda per soggetto con un contatore per ogni misura.
 * Le varianti esaurite o non in vendita restano visibili ma disattivate.
 * Cliccando la foto si apre l'ingrandimento (chiusura con clic o Esc).
 */
export default function GrigliaSpille({
  bene,
  griglia,
  qta,
  onChange,
  totale,
  pezzi,
}: {
  bene: Bene
  griglia: Griglia
  qta: Record<string, number>
  onChange: (chiave: string, n: number) => void
  totale: number
  pezzi: number
}) {
  const varianti = bene.varianti ?? {}
  const soggetti = griglia.soggetti.filter((s) =>
    griglia.misure.some((m) => varianti[chiaveScorta(chiaveVariante(s.codice, m.codice))] !== undefined)
  )
  // Pezzi già scelti per chiave di scorta: per le tote bag più stampe
  // consumano la stessa scorta comune del manico.
  const usati: Record<string, number> = {}
  for (const [k, n] of Object.entries(qta)) {
    const ks = chiaveScorta(k)
    usati[ks] = (usati[ks] ?? 0) + n
  }
  const pieno = pezzi >= griglia.maxPezzi
  const unaMisura = griglia.misure.length === 1
  const tonde = griglia.id === 'SPILLE'
  const [zoom, setZoom] = useState<SoggettoSpilla | null>(null)

  useEffect(() => {
    if (!zoom) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [zoom])

  return (
    <div className="mb-6">
      <div className="rounded-xl bg-brand-bg p-4 text-sm text-brand-darker/80">
        {unaMisura ? (
          <>
            Scegli quanti {griglia.unita.plurale} vuoi di ogni tipo: € {griglia.misure[0].prezzo.toFixed(2)}{' '}
            l&apos;uno.
          </>
        ) : (
          <>
            Scegli quante {griglia.unita.plurale} vuoi per ogni soggetto e misura:{' '}
            {griglia.misure.map((m) => `${m.nome.toLowerCase()} € ${m.prezzo}`).join(', ')}.
          </>
        )}
        <span className="mt-1 block text-xs text-brand-darker/60">
          Tocca una foto per ingrandirla.{griglia.nota ? ` ${griglia.nota}` : ''}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {soggetti.map((s) => {
          const scelte = griglia.misure.reduce(
            (t, m) => t + (qta[chiaveVariante(s.codice, m.codice)] ?? 0),
            0
          )
          return (
            <div
              key={s.codice}
              className={`flex gap-3 rounded-xl border bg-white p-3 transition ${
                scelte ? 'border-brand ring-2 ring-brand/20' : 'border-brand/15'
              }`}
            >
              <button
                type="button"
                onClick={() => setZoom(s)}
                aria-label={`Ingrandisci ${s.nome}`}
                className="shrink-0 cursor-zoom-in"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.immagine}
                  alt={s.nome}
                  loading="lazy"
                  className={
                    tonde
                      ? 'h-20 w-20 rounded-full object-cover transition hover:scale-105'
                      : 'h-24 w-[4.25rem] rounded-md object-cover shadow-sm transition hover:scale-105'
                  }
                />
              </button>
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold leading-tight text-brand-darker">{s.nome}</p>
                {s.descrizione && (
                  <p className="mt-0.5 text-[11px] text-brand-darker/60">{s.descrizione}</p>
                )}
                <div
                  className="mt-1.5 grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${unaMisura ? 2 : griglia.misure.length}, minmax(0, 1fr))` }}
                >
                  {griglia.misure.map((m) => {
                    const k = chiaveVariante(s.codice, m.codice)
                    const ks = chiaveScorta(k)
                    const inVendita = varianti[ks] !== undefined
                    const disp = bene.disponibiliVarianti[ks] ?? 0
                    const n = qta[k] ?? 0
                    const esaurita = !inVendita || disp <= 0
                    const finita = (usati[ks] ?? 0) >= disp
                    const nome = m.nome ? `${s.nome} ${m.nome.toLowerCase()}` : s.nome
                    return (
                      <div key={m.codice} className="text-center">
                        <span
                          className={`block text-[11px] font-semibold ${
                            esaurita ? 'text-brand-darker/30 line-through' : 'text-brand-darker/70'
                          }`}
                          title={esaurita ? 'Esaurito' : `${disp} disponibili`}
                        >
                          {m.nome ? `${m.nome} €${m.prezzo}` : esaurita ? 'Esaurito' : `€ ${m.prezzo.toFixed(2)}`}
                        </span>
                        <div
                          className={`mt-0.5 flex items-center justify-between rounded-lg border ${
                            n ? 'border-brand bg-brand/5' : 'border-brand/25'
                          } ${esaurita ? 'opacity-40' : ''}`}
                        >
                          <button
                            type="button"
                            aria-label={`${nome}: uno in meno`}
                            onClick={() => onChange(k, n - 1)}
                            disabled={n <= 0}
                            className="px-2 py-1 font-bold text-brand disabled:opacity-30"
                          >
                            −
                          </button>
                          <span className="text-sm font-bold text-brand-darker" aria-live="polite">
                            {n}
                          </span>
                          <button
                            type="button"
                            aria-label={`${nome}: uno in più`}
                            onClick={() => onChange(k, n + 1)}
                            disabled={esaurita || finita || pieno}
                            className="px-2 py-1 font-bold text-brand disabled:opacity-30"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-4 rounded-xl border border-brand/20 bg-white/95 px-5 py-3 shadow-md backdrop-blur">
        <span className="text-sm text-brand-darker/80">
          {pezzi === 0
            ? `Nessun${griglia.unita.uno.startsWith('una') ? 'a' : ''} ${griglia.unita.singolare} scelt${griglia.unita.uno.startsWith('una') ? 'a' : 'o'}`
            : pezzi === 1
            ? `1 ${griglia.unita.singolare}`
            : `${pezzi} ${griglia.unita.plurale}`}
          {pieno && <span className="block text-xs">Massimo per ordine raggiunto</span>}
        </span>
        <span className="text-right">
          <span className="block text-xs uppercase tracking-wide text-brand-darker/60">
            {bene.flexibleAmount ? 'Donazione minima' : 'Donazione'}
          </span>
          <span className="text-2xl font-bold text-brand">€ {totale.toFixed(2)}</span>
        </span>
      </div>

      {zoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoom.nome}
          onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 flex cursor-zoom-out flex-col items-center justify-center bg-black/80 p-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoom.dettaglio ?? zoom.immagine}
            alt={zoom.nome}
            className={`max-h-[80vh] max-w-full object-contain shadow-2xl ${
              tonde ? 'rounded-full' : 'rounded-lg bg-white'
            }`}
          />
          <p className="mt-3 text-center font-display text-lg font-bold text-white">{zoom.nome}</p>
          {zoom.descrizione && <p className="text-center text-sm text-white/80">{zoom.descrizione}</p>}
          <button
            type="button"
            onClick={() => setZoom(null)}
            className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-sm font-bold text-brand-darker"
          >
            Chiudi ✕
          </button>
        </div>
      )}
    </div>
  )
}
