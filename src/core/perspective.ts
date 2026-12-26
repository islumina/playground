/** One-point perspective: scales a point towards the vanishing point by how far behind the screen plane it lies. */
export function perspective(vx: number, vy: number, distance: number) {
  return (x: number, y: number, z: number) => {
    const k = distance / (distance + z)
    return { x: vx + (x - vx) * k, y: vy + (y - vy) * k, k }
  }
}
