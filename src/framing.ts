// Where the machine and the board go on the screen. Shared by the still picture and the live scene, so one can replace the other.
export const FOV = 26
export interface Layout {
  name: 'wide' | 'phone'
  zoom: number
}
export function boardLayout(w: number, h: number): Layout {
  const wide = w > h && h >= 560
  if (wide) return { name: 'wide', zoom: Math.min(1.4, Math.max(0.74, Math.min(h / 780, w / 1240))) }
  if (w <= h) return { name: 'phone', zoom: Math.min(1.5, (w - 16) / 360) }
  return { name: 'phone', zoom: Math.min(1.1, (h - 24) / 226, (w * 0.42) / 360) }
}
export function framing(w: number, h: number, card: { top: number; right: number }) {
  const tall = w / h <= 1
  // Free area for the machine, next to or above the form.
  const box = tall ? { x: 0, y: 0, w, h: card.top } : { x: card.right, y: 0, w: w - card.right, h }
  const need = tall ? { w: 10.1, h: 13.2, y: 4.6 } : { w: 11.6, h: 14.1, y: 4.35 }
  const t = Math.tan((FOV * Math.PI) / 360)
  const distance = Math.max(need.h / (2 * t * (box.h / h)), need.w / (2 * t * (box.w / h))) + 3.5
  // Slide the picture so the machine sits in the middle of the free area.
  const cx = tall ? 0.5 : Math.min((box.x + box.w / 2) / w, 0.68),
    cy = (box.y + box.h / 2) / h
  // Pixels per unit at the machine's middle.
  const scale = h / (2 * t * Math.hypot(distance, 5.1))
  return { tall, t, distance, cx, cy, aim: need.y, scale }
}
