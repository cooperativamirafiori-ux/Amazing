/**
 * Prodotti "a griglia" della vetrina Natale 2026: un solo prodotto con più
 * varianti (soggetto × misura) che il donatore compone in un unico ordine.
 * Oggi sono tre: **Spille** (12 soggetti × 3 misure), **Quaderni**
 * (9 copertine, una sola misura) e **Tote bag** (6 stampe × 2 manici).
 *
 * Non è un carrello: si resta su un solo prodotto, una sola pagina, una sola
 * prenotazione e una sola ricevuta AMZ. Nel checkout c'è una griglia con una
 * scheda per soggetto e un contatore per ogni misura; la donazione è la somma
 * di prezzo della misura × pezzi. Cliccando la foto si apre l'ingrandimento.
 *
 * Dati su SharePoint:
 *   - Beni.Varianti         (testo JSON) scorta per variante, es. {"VOLPINA|P":30}
 *   - Beni.VendutiVarianti  (testo JSON) pezzi riservati/venduti per variante
 *   - Prenotazioni.Righe    (testo JSON) righe dell'ordine (vedi RigaOrdine)
 *   - Prenotazioni.Pezzi    totale dei pezzi dell'ordine
 * Un bene è "a griglia" se la colonna Varianti è valorizzata; a quale griglia
 * appartiene lo dicono le sue chiavi (i codici dei soggetti sono unici tra le
 * griglie). `Quantita` e `Venduti` sono tenuti allineati alle somme.
 *
 * Soggetti, misure e prezzi stanno qui nel codice. Le scorte invece stanno su
 * SharePoint e si modificano dall'admin.
 *
 * Nessuna env, nessuna dipendenza server: importabile anche dai componenti client.
 */

export interface MisuraSpilla {
  codice: string
  /** Vuoto se la griglia ha una sola misura (quaderni). */
  nome: string
  /** Donazione per un pezzo di questa misura (€). */
  prezzo: number
}

export interface SoggettoSpilla {
  codice: string
  nome: string
  /** Miniatura nella griglia. */
  immagine: string
  /** Immagine grande per l'ingrandimento (se manca si usa `immagine`). */
  dettaglio?: string
  /** Riga sotto il nome, es. "A4 · righe 1 cm". */
  descrizione?: string
  /** Scorta iniziale per ogni misura (se manca: scortaIniziale della griglia). */
  scorta?: number
}

export interface Griglia {
  id: 'SPILLE' | 'QUADERNI' | 'TOTE'
  /** Nome del prodotto su SharePoint e nelle ricevute. */
  nome: string
  /** Es. { singolare: 'spilla', plurale: 'spille', uno: 'una spilla' } */
  unita: { singolare: string; plurale: string; uno: string }
  misure: MisuraSpilla[]
  soggetti: SoggettoSpilla[]
  scortaIniziale: number
  /** Massimo di pezzi in un singolo ordine. */
  maxPezzi: number
  /** Come chiamare i soggetti nella scheda prodotto (default "soggetti"). */
  nomeSoggetti?: string
  /**
   * Scorta in comune tra tutti i soggetti, per misura (es. tote bag fatte su
   * ordinazione: conta solo quante a manico lungo e quante a manico corto,
   * qualunque stampa). Su SharePoint la scorta sta sotto `codice|misura`; le
   * righe degli ordini restano per soggetto.
   */
  scortaComune?: { codice: string; scorta: Record<string, number> }
  /** Riga di credito/nota sotto le istruzioni, opzionale. */
  nota?: string
  /** Immagine del prodotto in vetrina. */
  copertina: string
  descrizione: string
}

const imgS = (f: string) => `/natale/spille/${f}.jpg`

export const MISURE_SPILLE: MisuraSpilla[] = [
  { codice: 'P', nome: 'Piccola', prezzo: 2 },
  { codice: 'M', nome: 'Media', prezzo: 3 },
  { codice: 'G', nome: 'Grande', prezzo: 4 },
]

export const SOGGETTI_SPILLE: SoggettoSpilla[] = [
  { codice: 'MA-CIAO', nome: 'Ma ciao!', immagine: imgS('ma-ciao') },
  { codice: 'PAPPAGALLO', nome: 'Pappagallo', immagine: imgS('pappagallo') },
  { codice: 'TOILETTE-KING', nome: 'Toilette King', immagine: imgS('toilette-king') },
  { codice: 'SCHIENA', nome: 'Schiena', immagine: imgS('schiena') },
  { codice: 'SPLASH', nome: 'Splash', immagine: imgS('splash') },
  { codice: 'VOLPINA', nome: 'Volpina', immagine: imgS('volpina') },
  { codice: 'PESCE-SQUALO', nome: 'Pesce squalo', immagine: imgS('pesce-squalo') },
  { codice: 'DRAGHETTO', nome: 'Draghetto innamorato', immagine: imgS('draghetto-innamorato') },
  { codice: 'TI-PENSO', nome: 'Ti penso', immagine: imgS('ti-penso') },
  { codice: 'LIMONI', nome: 'Limoni', immagine: imgS('limoni') },
  { codice: 'OCA-REALE', nome: 'Oca reale', immagine: imgS('oca-reale') },
  { codice: 'TUFFO-DOLCE', nome: 'Tuffo dolce', immagine: imgS('tuffo-dolce') },
]

export const SPILLE: Griglia = {
  id: 'SPILLE',
  nome: 'Spille',
  unita: { singolare: 'spilla', plurale: 'spille', uno: 'una spilla' },
  misure: MISURE_SPILLE,
  soggetti: SOGGETTI_SPILLE,
  scortaIniziale: 30,
  maxPezzi: 200,
  nota: 'Disegni di Griselda Desclos e Stefania Lapone.',
  copertina: imgS('copertina'),
  descrizione:
    'Spille disegnate a mano da Griselda Desclos e Stefania Lapone: 12 soggetti in tre misure. Scegli quante ne vuoi di ognuno in un solo ordine.',
}

/**
 * Quaderni: copertine e quantità dalla mail di Stefania Lapone del 2026-12-01
 * ("quaderni per app"), il numero nel nome di ogni immagine è la scorta.
 */
const imgQ = (f: string) => `/natale/quaderni/${f}.jpg`
const quaderno = (
  codice: string,
  nome: string,
  file: string,
  descrizione: string,
  scorta: number
): SoggettoSpilla => ({
  codice,
  nome,
  immagine: imgQ(file),
  dettaglio: imgQ(`${file}-dettaglio`),
  descrizione,
  scorta,
})

export const QUADERNI: Griglia = {
  id: 'QUADERNI',
  nome: 'Quaderni',
  unita: { singolare: 'quaderno', plurale: 'quaderni', uno: 'un quaderno' },
  misure: [{ codice: 'U', nome: '', prezzo: 4.5 }],
  soggetti: [
    quaderno('Q-GRATITUDINE', 'Gratitudine', 'gratitudine', 'A4 · righe 1 cm', 29),
    quaderno('Q-VADOBENE-A4', 'Vado bene così come sono (azzurro)', 'vado-bene-a4', 'A4 · righe 1 cm con margine', 45),
    quaderno('Q-SCATOLA', 'La scatola dei ricordi', 'scatola-ricordi', 'A4 · quadretti 5 mm', 13),
    quaderno('Q-GROVIGLIO', 'Quaderno del groviglio', 'groviglio', 'A4 · quadretti 5 mm', 11),
    quaderno('Q-EMOZ-GIALLO', 'EmozionataMente (giallo)', 'emozionatamente-giallo', 'A4 · quadretti 5 mm', 1),
    quaderno('Q-ABRACADABRA', 'Abracadabra', 'abracadabra', 'A5 · quadretti 1 cm', 50),
    quaderno('Q-EMOZ-AZZURRO', 'EmozionataMente (azzurro)', 'emozionatamente-azzurro', 'A5 · quadretti 5 mm', 50),
    quaderno('Q-VADOBENE-A5', 'Vado bene così come sono (rosa)', 'vado-bene-a5', 'A5 · righe 1 cm con margine', 50),
    quaderno('Q-DSA', 'Quaderno DSA', 'dsa', 'A5 · quadretti 5 mm con aree colorate', 1),
  ],
  scortaIniziale: 0,
  maxPezzi: 100,
  copertina: imgQ('copertina'),
  descrizione:
    'Quaderni con copertine illustrate, in formato A4 e A5. Scegli quanti ne vuoi di ognuno in un solo ordine.',
}

/**
 * Tote bag: 6 stampe × manico lungo/corto, € 10. Si realizzano dopo gli
 * ordini, quindi la scorta è un contatore comune per manico (mail di Stefano
 * Martino del 2026-12-01: 58 a manico lungo, 25 a manico corto), qualunque
 * stampa si scelga. Nomi delle stampe come nel catalogo; nella descrizione la
 * scritta stampata.
 */
const imgT = (f: string) => `/natale/tote/${f}.jpg`
const tote = (codice: string, nome: string, file: string, descrizione: string): SoggettoSpilla => ({
  codice,
  nome,
  immagine: imgT(file),
  descrizione,
})

export const TOTE: Griglia = {
  id: 'TOTE',
  nome: 'Tote bag',
  unita: { singolare: 'borsa', plurale: 'borse', uno: 'una borsa' },
  misure: [
    { codice: 'L', nome: 'Manico lungo', prezzo: 10 },
    { codice: 'C', nome: 'Manico corto', prezzo: 10 },
  ],
  soggetti: [
    tote('T-AJO', 'Ajo e ojo', 'ajo-e-ojo', 'Stampa "aj ojo e" con aglio e peperoncino'),
    tote('T-BALENA', 'Balena', 'balena', 'Stampa balena'),
    tote('T-MISSION', 'Mission', 'mission', 'Scritta "Saper essere è saper amare"'),
    tote('T-RILASSATI', 'Rilassati', 'rilassati', 'Scritta "Dormi." con molecola'),
    tote('T-GABA', 'Gaba', 'gaba', 'Scritta "Rilassati!" con molecola'),
    tote('T-SEROTONINA', 'Serotonina', 'serotonina', 'Scritta "Felice?" con molecola'),
  ],
  scortaIniziale: 0,
  scortaComune: { codice: 'T-TUTTE', scorta: { L: 58, C: 25 } },
  nomeSoggetti: 'stampe',
  maxPezzi: 50,
  nota: "Le borse vengono realizzate dopo l'ordine.",
  copertina: imgT('copertina'),
  descrizione:
    'Tote bag in cotone con sei stampe diverse, a manico lungo o corto. Scegli quante ne vuoi di ognuna in un solo ordine.',
}

export const GRIGLIE: Griglia[] = [SPILLE, QUADERNI, TOTE]

/** Massimo di pezzi per ordine tra tutte le griglie (controllo leggero in ingresso). */
export const MAX_PEZZI_GRIGLIA = Math.max(...GRIGLIE.map((g) => g.maxPezzi))

/** Scorta (o venduti) per variante, chiave "SOGGETTO|MISURA". */
export type ScortaVarianti = Record<string, number>

export const chiaveVariante = (soggetto: string, misura: string) => `${soggetto}|${misura}`

/** Griglia, soggetto e misura di una chiave, null se non è una variante del catalogo. */
export function infoVariante(
  chiave: string
): { griglia: Griglia; soggetto: SoggettoSpilla; misura: MisuraSpilla } | null {
  const [s, m] = String(chiave).split('|')
  for (const griglia of GRIGLIE) {
    const soggetto =
      griglia.soggetti.find((x) => x.codice === s) ??
      (griglia.scortaComune?.codice === s ? soggettoComune(griglia) : undefined)
    const misura = griglia.misure.find((x) => x.codice === m)
    if (soggetto && misura) return { griglia, soggetto, misura }
  }
  return null
}

/** Soggetto fittizio che rappresenta la scorta comune ("Tote bag"). */
function soggettoComune(g: Griglia): SoggettoSpilla {
  return { codice: g.scortaComune!.codice, nome: g.nome, immagine: g.copertina }
}

/**
 * Chiave sotto cui sta la scorta di una variante: la variante stessa, oppure
 * la scorta comune della misura (`T-TUTTE|L`) per le griglie con scortaComune.
 */
export function chiaveScorta(chiave: string): string {
  const info = infoVariante(chiave)
  if (!info?.griglia.scortaComune) return chiave
  return chiaveVariante(info.griglia.scortaComune.codice, info.misura.codice)
}

/** Righe raggruppate per chiave di scorta (somma dei pezzi). */
export function perScorta<T extends { chiave: string; pezzi: number }>(righe: T[]): { chiave: string; pezzi: number }[] {
  const tot = new Map<string, number>()
  for (const r of righe) {
    const k = chiaveScorta(r.chiave)
    tot.set(k, (tot.get(k) ?? 0) + r.pezzi)
  }
  return [...tot].map(([chiave, pezzi]) => ({ chiave, pezzi }))
}

/** Righe della tabella scorte (admin): i soggetti, o la sola scorta comune. */
export function righeScorta(g: Griglia): SoggettoSpilla[] {
  return g.scortaComune ? [soggettoComune(g)] : g.soggetti
}

/** "Volpina piccola" / "Abracadabra" (senza misura se la griglia ne ha una sola). */
export function nomeVariante(info: { soggetto: SoggettoSpilla; misura: MisuraSpilla }): string {
  return info.misura.nome ? `${info.soggetto.nome} ${info.misura.nome.toLowerCase()}` : info.soggetto.nome
}

/** Griglia di un bene a varianti, dalla prima chiave riconosciuta. */
export function grigliaDiVarianti(v: ScortaVarianti | null | undefined): Griglia | null {
  for (const k of Object.keys(v ?? {})) {
    const info = infoVariante(k)
    if (info) return info.griglia
  }
  return null
}

export const prezzoMinimo = (g: Griglia) => Math.min(...g.misure.map((m) => m.prezzo))

/** Scorta iniziale di tutte le varianti di una griglia (per creare il prodotto). */
export function scortaInizialeVarianti(g: Griglia): ScortaVarianti {
  const out: ScortaVarianti = {}
  if (g.scortaComune) {
    for (const m of g.misure)
      out[chiaveVariante(g.scortaComune.codice, m.codice)] = g.scortaComune.scorta[m.codice] ?? 0
    return out
  }
  for (const s of g.soggetti)
    for (const m of g.misure) out[chiaveVariante(s.codice, m.codice)] = s.scorta ?? g.scortaIniziale
  return out
}

/**
 * Legge una colonna JSON di varianti. Tiene solo le chiavi del catalogo con
 * valori interi ≥ 0. Ritorna null se non c'è nessuna variante.
 */
export function leggiVarianti(raw: unknown): ScortaVarianti | null {
  if (raw == null || raw === '') return null
  let obj: any = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  const out: ScortaVarianti = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === '' || !infoVariante(k)) continue
    const n = Number(v)
    if (Number.isInteger(n) && n >= 0) out[k] = n
  }
  return Object.keys(out).length ? out : null
}

/** Serializza per la colonna SharePoint (stringa vuota = nessuna variante). */
export function scriviVarianti(v: ScortaVarianti | null | undefined): string {
  if (!v || !Object.keys(v).length) return ''
  return JSON.stringify(v)
}

export function sommaVarianti(v: ScortaVarianti | null | undefined): number {
  if (!v) return 0
  return Object.values(v).reduce((s, n) => s + (Number(n) || 0), 0)
}

/** Riga di un ordine a varianti, salvata nella prenotazione (colonna Righe). */
export interface RigaOrdine {
  chiave: string
  /** Nome del soggetto e della misura al momento dell'ordine (per lo storico). */
  soggetto: string
  misura: string
  pezzi: number
  /** Donazione per pezzo al momento dell'ordine. */
  prezzo: number
}

/** Richiesta del checkout: quante spille per variante. */
export interface RigaRichiesta {
  chiave: string
  pezzi: number
}

/**
 * Ripulisce le righe richieste: scarta chiavi sconosciute e quantità ≤ 0,
 * somma le righe con la stessa chiave. Ritorna null se qualcosa non è valido.
 */
export function normalizzaRighe(raw: unknown): RigaRichiesta[] | null {
  if (!Array.isArray(raw)) return null
  const tot = new Map<string, number>()
  for (const r of raw) {
    const chiave = String(r?.chiave ?? '')
    const pezzi = Number(r?.pezzi)
    if (!infoVariante(chiave) || !Number.isInteger(pezzi) || pezzi < 0) return null
    if (pezzi === 0) continue
    tot.set(chiave, (tot.get(chiave) ?? 0) + pezzi)
  }
  return [...tot].map(([chiave, pezzi]) => ({ chiave, pezzi }))
}

/** Righe complete (nomi e prezzi) a partire dalla richiesta. */
export function componiRighe(richiesta: RigaRichiesta[]): RigaOrdine[] {
  return richiesta.map(({ chiave, pezzi }) => {
    const info = infoVariante(chiave)!
    return {
      chiave,
      soggetto: info.soggetto.nome,
      misura: info.misura.nome,
      pezzi,
      prezzo: info.misura.prezzo,
    }
  })
}

export function totaleRighe(righe: { pezzi: number; prezzo: number }[]): number {
  return Math.round(righe.reduce((s, r) => s + r.pezzi * r.prezzo, 0) * 100) / 100
}

/** Legge la colonna Righe di una prenotazione ([] se vuota o non valida). */
export function leggiRighe(raw: unknown): RigaOrdine[] {
  if (raw == null || raw === '') return []
  let arr: any = raw
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(arr)) return []
  return arr
    .map((r) => ({
      chiave: String(r?.chiave ?? ''),
      soggetto: String(r?.soggetto ?? ''),
      misura: String(r?.misura ?? ''),
      pezzi: Math.max(0, Math.floor(Number(r?.pezzi) || 0)),
      prezzo: Number(r?.prezzo) || 0,
    }))
    .filter((r) => r.chiave && r.pezzi > 0)
}

/** "Volpina piccola ×5, Draghetto innamorato grande ×3" (quaderni: "Abracadabra ×2") */
export function descriviRighe(righe: RigaOrdine[]): string {
  return righe
    .map((r) => `${r.misura ? `${r.soggetto} ${r.misura.toLowerCase()}` : r.soggetto} ×${r.pezzi}`)
    .join(', ')
}
