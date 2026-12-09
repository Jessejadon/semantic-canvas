import type { NodePosition } from '#shared/types/artwork'

export interface CanvasApi {
  exportArtwork: () => Promise<{ png: string, positions: NodePosition[] }>
}

export type PanelHighlight = { kind: 'node' | 'step', index: number } | null

export interface CanvasHighlight {
  nodes: number[]
  steps: number[]
}
