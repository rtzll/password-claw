// The letter outlines made by tools/glyphs.py, with a shape the compiler can check.
import raw from './glyphs.json' with { type: 'json' }

export type Point = number[] // [x, y]
export interface Glyph {
  coarse: Point[][]
  fine: Point[][]
  solid: boolean[]
  cell: number
  dowel?: number[] | null
}
export interface Font {
  depth: number
  cols: number
  rows: number
  span: number
  range: number
  glyphs: Record<string, Glyph>
}

const font: Font = raw
export default font
