// Trade a little sharpness for speed on slower graphics, one step per run of slow frames.
export function createPace() {
  let slow = 0,
    sum = 0,
    count = 0,
    before = 0,
    limit = 21,
    detail = 1
  // Takes the time since the last frame in ms. Returns the new detail when it should change.
  return (gap: number): number | null => {
    if (!(gap < 120)) return null // a hidden tab or a hiccup, not the graphics
    if (gap <= limit) {
      slow = Math.max(0, slow - 2)
      if (!slow) sum = count = 0
      return null
    }
    sum += gap
    count++
    if (++slow <= 50) return null
    const mean = sum / count
    slow = sum = count = 0
    if (detail > 0.5) {
      if (detail === 1) before = mean
      return (detail -= 0.125)
    }
    // A quarter of the pixels and no faster: the screen or the system sets this rate (30 Hz, Low Power Mode).
    // Take the sharpness back and only worry about frames slower than these.
    if (mean <= before * 0.9) return null
    limit = mean * 1.25
    return (detail = 1)
  }
}
