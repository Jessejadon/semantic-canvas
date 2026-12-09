import type { Route } from '#shared/types/route'

export interface PhotoCredit {
  id: string
  work: string
  page: string
  license?: string
  credit?: string
}

/** "CC0", "CC BY-NC-ND 4.0", "auteursrechtelijk beschermd" */
export function licenseLabel(license: string): string {
  if (/publicdomain\/zero/.test(license)) return 'CC0'
  if (/publicdomain\/mark/.test(license)) return 'publiek domein'
  const [, code, version] = license.match(/licenses\/([a-z-]+)\/([\d.]+)/) ?? []
  if (code) return `CC ${code.toUpperCase()} ${version}`
  if (/rightsstatements\.org\/vocab\/InC/.test(license)) return 'auteursrechtelijk beschermd'
  return 'licentie'
}

export function photoCreditsOf(route: Route): PhotoCredit[] {
  return route.nodes
    .filter(node => node.image)
    .map(node => ({
      id: node.id,
      work: node.label,
      page: node.page ?? node.id,
      license: node.image!.license,
      // DMG credit lines end in "Licentie: CC0"; the license link after it says the same.
      credit: node.image!.license ? node.image!.credit?.replace(/;?\s*Licentie:[^;]*$/i, '') : node.image!.credit,
    }))
}
