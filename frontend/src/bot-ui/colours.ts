import '../../../workshop-preview/colours.js'

// The standalone editors run as classic scripts, including when opened from disk.
type Choices = readonly [fallback: string, ...rest: string[]]
type Colour = { en: string; fr: string; flight: number[] }
declare global {
  var DDColours: {
    palette: Choices
    scarf: Choices
    paint(id?: string): Colour
    cloth(id?: string): Colour
  }
}

export const colours = globalThis.DDColours
