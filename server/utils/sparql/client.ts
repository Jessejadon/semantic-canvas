// SPARQL 1.1 protocol, SELECT only, for both DMG and Wikidata.

export type SparqlRow = Record<string, string>

export class SparqlTimeoutError extends Error {
  constructor(public readonly endpoint: string, public readonly timeoutMs: number) {
    super(`SPARQL query to ${endpoint} took longer than ${timeoutMs} ms`)
    this.name = 'SparqlTimeoutError'
  }
}

export class SparqlHttpError extends Error {
  constructor(public readonly endpoint: string, public readonly status: number, body: string) {
    super(`SPARQL endpoint ${endpoint} answered HTTP ${status}: ${body.slice(0, 200)}`)
    this.name = 'SparqlHttpError'
  }

  /** A 4xx means our query is wrong; 429 and 5xx may work elsewhere. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500
  }
}

/** stad.gent randomly breaks off responses, more often the larger they are. */
export class SparqlIncompleteResponseError extends Error {
  constructor(public readonly endpoint: string, cause: unknown) {
    super(`SPARQL endpoint ${endpoint} sent an incomplete response: ${(cause as Error)?.message ?? cause}`, { cause })
    this.name = 'SparqlIncompleteResponseError'
  }
}

export function isRetryable(err: unknown): boolean {
  return (err instanceof SparqlHttpError && err.retryable) || err instanceof SparqlIncompleteResponseError
}

export interface SparqlResult {
  rows: SparqlRow[]
  endpoint: string
  ms: number
}

interface SparqlJson {
  results: { bindings: Record<string, { value: string }>[] }
}

class IncompleteCsvError extends SyntaxError {}

/**
 * RFC 4180. CSV has no closing bracket, so a broken-off body is caught by its shape: a final line break and
 * the header's field count on every row. Unbound values become empty strings.
 */
export function parseCsv(text: string): SparqlRow[] {
  if (text && !text.endsWith('\n')) throw new IncompleteCsvError('CSV result does not end with a line break')
  const records: string[][] = []
  let record: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      }
      else if (char === '"') {
        quoted = false
      }
      else {
        field += char
      }
    }
    else if (char === '"') {
      quoted = true
    }
    else if (char === ',') {
      record.push(field)
      field = ''
    }
    else if (char === '\n') {
      record.push(field.endsWith('\r') ? field.slice(0, -1) : field)
      records.push(record)
      record = []
      field = ''
    }
    else {
      field += char
    }
  }
  if (quoted) throw new IncompleteCsvError('CSV result ends inside a quoted field')
  const [header, ...rows] = records
  if (!header) return []
  return rows.map((cells) => {
    if (cells.length !== header.length) throw new IncompleteCsvError(`CSV row has ${cells.length} fields, expected ${header.length}`)
    return Object.fromEntries(header.map((name, k) => [name, cells[k]!]))
  })
}

/** CSV is less than half the size of JSON, but drops datatypes and language tags: only for IRIs and plain strings. */
export async function sparqlSelect(
  endpoint: string,
  query: string,
  opts: { timeoutMs: number, userAgent: string, format?: 'json' | 'csv' },
): Promise<SparqlResult> {
  const started = performance.now()
  // Also covers downloading the body.
  const signal = AbortSignal.timeout(opts.timeoutMs)
  let rows: SparqlRow[]
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': opts.format === 'csv' ? 'text/csv' : 'application/sparql-results+json',
        'User-Agent': opts.userAgent,
      },
      body: new URLSearchParams({ query }),
      signal,
    })
    if (!res.ok) {
      throw new SparqlHttpError(endpoint, res.status, await res.text().catch(() => ''))
    }
    if (opts.format === 'csv') {
      rows = parseCsv(await res.text())
    }
    else {
      const json = (await res.json()) as SparqlJson
      rows = json.results.bindings.map(binding =>
        Object.fromEntries(Object.entries(binding).map(([key, term]) => [key, term.value])),
      )
    }
  }
  catch (err) {
    if (signal.aborted) throw new SparqlTimeoutError(endpoint, opts.timeoutMs)
    // A broken-off body: TypeError("terminated") from fetch, SyntaxError from the parsers.
    if (err instanceof TypeError || err instanceof SyntaxError) throw new SparqlIncompleteResponseError(endpoint, err)
    throw err
  }
  return { rows, endpoint, ms: performance.now() - started }
}

export function sparqlString(value: string): string {
  return `"${value.replace(/[\\"]/g, m => `\\${m}`).replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`
}

export function sparqlIri(iri: string): string {
  if (!/^https?:\/\/[^\s<>"{}|\\^`]+$/.test(iri)) {
    throw new Error(`Refusing to use "${iri}" as an IRI in a SPARQL query`)
  }
  return `<${iri}>`
}

/** Queries made for one API request. */
export class QueryLog {
  queries = 0
  readonly endpoints = new Set<string>()

  record(result: SparqlResult): SparqlResult {
    this.queries++
    this.endpoints.add(result.endpoint)
    return result
  }
}
