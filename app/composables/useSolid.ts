import type { PodProfile } from '~/utils/solidPod'

interface SolidState {
  /** Pending until the browser has checked for a session; the server never knows. */
  status: 'pending' | 'loggedOut' | 'loggedIn'
  webId: string | null
  profile: PodProfile | null
}

const LOGGED_OUT: SolidState = { status: 'loggedOut', webId: null, profile: null }
const authn = () => import('@inrupt/solid-client-authn-browser')

export const SOLID_ISSUERS = ['https://solidcommunity.net', 'https://login.inrupt.com', 'https://solidweb.org']

/** Solid-OIDC login through Inrupt's browser library, one session for the whole app. */
export function useSolid() {
  const state = useState<SolidState>('solid', () => ({ status: 'pending', webId: null, profile: null }))

  /** Finishes a login redirect, or silently restores an earlier session. */
  async function restore() {
    const { handleIncomingRedirect, getDefaultSession, EVENTS } = await authn()
    const session = getDefaultSession()
    session.events.on(EVENTS.SESSION_RESTORED, (url) => {
      const { pathname, search, hash } = new URL(url)
      navigateTo(pathname + search + hash, { replace: true })
    })
    const info = await handleIncomingRedirect({ restorePreviousSession: true }).catch(() => undefined)
    if (!info?.isLoggedIn || !info.webId) {
      state.value = LOGGED_OUT
      return
    }
    const webId = info.webId
    const profile = await loadProfile(webId, session.fetch)
      .catch((): PodProfile => ({ name: new URL(webId).hostname, podRoot: new URL('/', webId).href }))
    state.value = { status: 'loggedIn', webId, profile }
  }

  async function login(issuer: string) {
    const { login: start } = await authn()
    await start({ oidcIssuer: issuer, redirectUrl: window.location.origin + window.location.pathname, clientName: 'Semantic Canvas' })
  }

  async function logout() {
    const { logout: end } = await authn()
    await end()
    state.value = LOGGED_OUT
  }

  async function authFetch() {
    return (await authn()).getDefaultSession().fetch
  }

  return { state: readonly(state), restore, login, logout, authFetch }
}
