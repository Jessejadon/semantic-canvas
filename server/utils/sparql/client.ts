// Minimal SPARQL 1.1 protocol client (SELECT only), used for both DMG and Wikidata.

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

  /** 429 and 5xx are worth retrying on another endpoint; 4xx means our query is wrong. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500
  }
}

/**
 * The endpoint answered, but the response broke off or was not valid JSON.
 * stad.gent cuts off JSON responses above ~160 KB after ~5 s (docs/sparql-research.md, implementation note 6).
 */
export class SparqlIncompleteResponseError extends Error {
  constructor(public readonly endpoint: string, cause: unknown) {
    super(`SPARQL endpoint ${endpoint} sent an incomplete response: ${(cause as Error)?.message ?? cause}`, { cause })
    this.name = 'SparqlIncompleteResponseError'
  }
}

/** Errors worth one more attempt (or the fallback endpoint): rate limits, 5xx and broken-off responses. */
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

export async function sparqlSelect(
  endpoint: string,
  query: string,
  opts: { timeoutMs: number, userAgent: string },
): Promise<SparqlResult> {
  const started = performance.now()
  // The timeout covers the whole exchange: it can also fire while the response body is still downloading.
  const signal = AbortSignal.timeout(opts.timeoutMs)
  let json: SparqlJson
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/sparql-results+json',
        'User-Agent': opts.userAgent,
      },
      body: new URLSearchParams({ query }),
      signal,
    })
    if (!res.ok) {
      throw new SparqlHttpError(endpoint, res.status, await res.text().catch(() => ''))
    }
    json = (await res.json()) as SparqlJson
  }
  catch (err) {
    if (signal.aborted) throw new SparqlTimeoutError(endpoint, opts.timeoutMs)
    // fetch throws TypeError("terminated") when the body breaks off, res.json() a SyntaxError on garbage.
    if (err instanceof TypeError || err instanceof SyntaxError) throw new SparqlIncompleteResponseError(endpoint, err)
    throw err
  }
  const rows = json.results.bindings.map(binding =>
    Object.fromEntries(Object.entries(binding).map(([key, term]) => [key, term.value])),
  )
  return { rows, endpoint, ms: performance.now() - started }
}

/** Escape a user string for use inside a SPARQL double-quoted literal. */
export function sparqlString(value: string): string {
  return `"${value.replace(/[\\"]/g, m => `\\${m}`).replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`
}

/** Only allow IRIs we are willing to splice into a query as <...>. */
export function sparqlIri(iri: string): string {
  if (!/^https?:\/\/[^\s<>"{}|\\^`]+$/.test(iri)) {
    throw new Error(`Refusing to use "${iri}" as an IRI in a SPARQL query`)
  }
  return `<${iri}>`
}

/** Keeps track of queries made while answering one API request. */
export class QueryLog {
  queries = 0
  readonly endpoints = new Set<string>()

  record(result: SparqlResult): SparqlResult {
    this.queries++
    this.endpoints.add(result.endpoint)
    return result
  }
}
