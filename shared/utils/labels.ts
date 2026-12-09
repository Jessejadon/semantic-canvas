import type { DataSource, HopType, NodeKind } from '../types/route'

export const HOP_LABEL: Record<HopType, string> = {
  maker: 'maker',
  material: 'materiaal',
  technique: 'techniek',
  objectType: 'objecttype',
  place: 'plaats',
}

export const KIND_LABEL: Record<NodeKind, string> = { work: 'werk', agent: 'maker', concept: 'begrip', place: 'plaats' }
export const SOURCE_LABEL: Record<DataSource, string> = { dmg: 'DMG', wikidata: 'Wikidata' }
export const SOURCE_NAME: Record<DataSource, string> = { dmg: 'Design Museum Gent', wikidata: 'Wikidata' }
