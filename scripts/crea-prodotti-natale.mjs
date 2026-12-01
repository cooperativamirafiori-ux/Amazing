#!/usr/bin/env node
/**
 * Crea i prodotti della vetrina Natale 2026 che mancano (le Spille le crea
 * scripts/crea-spille-natale.mjs, che va lanciato prima: crea le colonne).
 *
 * Fonti: mail di Stefano Martino del 2026-12-01 ("Info e immagini catalogo")
 * per prezzi e quantità, mail di Stefania Lapone del 2026-12-01 ("quaderni per
 * app") per copertine e scorte dei quaderni.
 *
 *   Prodotti a griglia (un ordine, più varianti — vedi lib/spille.ts):
 *     - Quaderni   9 copertine, € 4,50, 250 pz
 *     - Tote bag   6 stampe × manico lungo/corto, € 10, contatore comune per
 *                  manico (58 lunghe, 25 corte): si realizzano dopo gli ordini
 *   Prodotti semplici (quantità per ordine):
 *     - Agenda 2027 "Il barattolo delle necessità"   70 pz, € 13
 *     - Libro "La valigia di Cosma"                  50 pz, € 13
 *     - Libro "Raccontati, raccontami"               20 pz, € 13
 *
 * Uso (dalla cartella web/):
 *   node scripts/crea-prodotti-natale.mjs
 *
 * Idempotente: un prodotto con lo stesso titolo nella vetrina Natale non viene
 * ricreato. Codici e scorte delle griglie allineati a lib/spille.ts.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))

const QUADERNI = {
  'Q-GRATITUDINE|U': 29,
  'Q-VADOBENE-A4|U': 45,
  'Q-SCATOLA|U': 13,
  'Q-GROVIGLIO|U': 11,
  'Q-EMOZ-GIALLO|U': 1,
  'Q-ABRACADABRA|U': 50,
  'Q-EMOZ-AZZURRO|U': 50,
  'Q-VADOBENE-A5|U': 50,
  'Q-DSA|U': 1,
}

// Le tote si realizzano dopo gli ordini: contatore comune per manico,
// qualunque stampa (chiave T-TUTTE, vedi TOTE.scortaComune in lib/spille.ts).
const TOTE = { 'T-TUTTE|L': 58, 'T-TUTTE|C': 25 }

const somma = (o) => Object.values(o).reduce((t, n) => t + n, 0)

const PRODOTTI = [
  {
    Title: 'Quaderni',
    Descrizione:
      'Quaderni con copertine illustrate, in formato A4 e A5. Scegli quanti ne vuoi di ognuno in un solo ordine.',
    Prezzo: 4.5,
    Immagine: '/natale/quaderni/copertina.jpg',
    varianti: QUADERNI,
  },
  {
    Title: 'Tote bag',
    Descrizione:
      'Tote bag in cotone con sei stampe diverse, a manico lungo o corto. Scegli quante ne vuoi di ognuna in un solo ordine.',
    Prezzo: 10,
    Immagine: '/natale/tote/copertina.jpg',
    varianti: TOTE,
  },
  {
    Title: 'Agenda 2027',
    Descrizione: 'Agenda 2027 "Il barattolo delle necessità", realizzata da COSMILAB - CRP CO.S.MI.C.A.2.',
    Prezzo: 13,
    Quantita: 70,
    Immagine: '/natale/prodotti/agenda-2027.jpg',
  },
  {
    Title: 'La valigia di Cosma',
    Descrizione: 'Libro delle Edizioni Cosmici.',
    Prezzo: 13,
    Quantita: 50,
    Immagine: '/natale/prodotti/la-valigia-di-cosma.jpg',
  },
  {
    Title: 'Raccontati, raccontami',
    Descrizione: 'Libro delle Edizioni Cosmici.',
    Prezzo: 13,
    Quantita: 20,
    Immagine: '/natale/prodotti/raccontati-raccontami.jpg',
  },
]

function loadEnvLocal() {
  try {
    const raw = readFileSync(join(__dirname, '..', '.env.local'), 'utf8')
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!m) continue
      const key = m[1]
      const val = m[2].replace(/^["']|["']$/g, '')
      if (!process.env[key]) process.env[key] = val
    }
  } catch {
    // .env.local assente: si presume env già impostate
  }
}

async function getToken() {
  const { GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET } = process.env
  const res = await fetch(
    `https://login.microsoftonline.com/${GRAPH_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: GRAPH_CLIENT_ID,
        client_secret: GRAPH_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
      }),
    },
  )
  if (!res.ok) throw new Error(`Token error ${res.status}: ${await res.text()}`)
  return (await res.json()).access_token
}

async function graph(token, method, path, body) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`)
  return text ? JSON.parse(text) : {}
}

async function main() {
  loadEnvLocal()
  for (const k of ['GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET', 'SHAREPOINT_SITE_ID', 'SP_LIST_BENI']) {
    if (!process.env[k]) throw new Error(`Variabile mancante: ${k}`)
  }
  const site = process.env.SHAREPOINT_SITE_ID
  const beni = `/sites/${site}/lists/${process.env.SP_LIST_BENI}/items`

  console.log('→ Autenticazione Graph...')
  const token = await getToken()

  const cols = await graph(token, 'GET', `/sites/${site}/lists/${process.env.SP_LIST_BENI}/columns?$select=name&$top=200`)
  if (!(cols.value || []).some((c) => c.name === 'Varianti')) {
    throw new Error('Colonna Varianti assente: lancia prima node scripts/crea-spille-natale.mjs')
  }

  const esistenti = await graph(token, 'GET', `${beni}?$expand=fields($select=Title,Sezione)&$top=500`)
  const titoliNatale = new Set(
    (esistenti.value || [])
      .filter((i) => String(i.fields?.Sezione ?? '').toUpperCase() === 'NATALE')
      .map((i) => String(i.fields?.Title ?? '').trim().toLowerCase())
  )

  let base = Date.now()
  for (const p of PRODOTTI) {
    if (titoliNatale.has(p.Title.toLowerCase())) {
      console.log(`  ✓ "${p.Title}" esiste già nella vetrina Natale: saltato.`)
      continue
    }
    const quantita = p.varianti ? somma(p.varianti) : p.Quantita
    const creato = await graph(token, 'POST', beni, {
      fields: {
        Title: p.Title,
        Descrizione: p.Descrizione,
        Prezzo: p.Prezzo,
        Quantita: quantita,
        Venduti: 0,
        Immagine: p.Immagine,
        ImportoLibero: false,
        IdLogico: String(base++),
        Canale: '',
        Sezione: 'NATALE',
        ...(p.varianti ? { Varianti: JSON.stringify(p.varianti), VendutiVarianti: '' } : {}),
      },
    })
    console.log(`  + Creato "${p.Title}" (id ${creato.id}): ${quantita} pezzi, € ${p.Prezzo}.`)
  }
  console.log('Fatto.')
}

main().catch((err) => {
  console.error('\n✗ ERRORE:', err.message)
  process.exit(1)
})
