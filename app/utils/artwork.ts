import type { Artwork } from '#shared/types/artwork'

export const artworkAlt = (artwork: Artwork) =>
  `Generatief kunstwerk: ${artwork.route.nodes.map(node => node.label).join(' → ')}`
