import type { Particle, SimMode, CollisionHeatmapData, HeatmapCell } from '../types'

const BOUND = 12

export function applyPhysics(
  particles: Particle[],
  mode: SimMode,
  gravity: number,
  damping: number,
  bounce: number,
  attractorStrength: number,
  dt: number
): Particle[] {
  return particles.map(p => {
    const vel: [number, number, number] = [...p.velocity]
    const pos: [number, number, number] = [...p.position]

    if (mode === 'gravity') {
      vel[1] -= gravity * dt
      // Attractor to center
      const dx = -pos[0], dy = -pos[1], dz = -pos[2]
      const dist = Math.sqrt(dx*dx + dy*dy + dz*dz) + 0.01
      const f = attractorStrength / (dist * dist) * dt
      vel[0] += dx / dist * f
      vel[1] += dy / dist * f
      vel[2] += dz / dist * f
    } else if (mode === 'collision') {
      vel[1] -= gravity * dt
      // Elastic collision approximation with neighbours
      for (const q of particles) {
        if (q.id === p.id) continue
        const dx = q.position[0] - pos[0]
        const dy = q.position[1] - pos[1]
        const dz = q.position[2] - pos[2]
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz)
        if (dist < p.radius + q.radius + 0.1) {
          const nx = dx / (dist + 0.001)
          const ny = dy / (dist + 0.001)
          const nz = dz / (dist + 0.001)
          vel[0] -= nx * 0.5
          vel[1] -= ny * 0.5
          vel[2] -= nz * 0.5
        }
      }
    } else if (mode === 'fluid') {
      // Viscous fluid simulation (simplified SPH)
      const pressure = 2.0
      for (const q of particles) {
        if (q.id === p.id) continue
        const dx = q.position[0] - pos[0]
        const dy = q.position[1] - pos[1]
        const dz = q.position[2] - pos[2]
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz)
        if (dist < 2.0) {
          const h = 2.0 - dist
          const force = pressure * h * h * dt
          vel[0] -= (dx / (dist+0.001)) * force
          vel[1] -= (dy / (dist+0.001)) * force - gravity * dt * 0.3
          vel[2] -= (dz / (dist+0.001)) * force
        }
      }
      vel[1] -= gravity * dt * 0.5
    } else if (mode === 'vortex') {
      // Rotational vortex force
      const r = Math.sqrt(pos[0]*pos[0] + pos[2]*pos[2]) + 0.01
      const omega = attractorStrength / (r + 1) * dt
      vel[0] += -pos[2] / r * omega
      vel[2] +=  pos[0] / r * omega
      vel[1] -= gravity * dt * 0.2
      // Pull towards axis
      vel[0] -= pos[0] / r * dt * 2
      vel[2] -= pos[2] / r * dt * 2
    }

    // Damping
    const d = 1 - damping
    vel[0] *= d; vel[1] *= d; vel[2] *= d

    // Integrate
    pos[0] += vel[0] * dt * 10
    pos[1] += vel[1] * dt * 10
    pos[2] += vel[2] * dt * 10

    // Boundary bounce
    for (let i = 0; i < 3; i++) {
      if (pos[i] > BOUND)  { pos[i] = BOUND;  vel[i] *= -bounce }
      if (pos[i] < -BOUND) { pos[i] = -BOUND; vel[i] *= -bounce }
    }

    return { ...p, position: pos, velocity: vel }
  })
}

const GRID_SIZE = 8
const CELL_SIZE = (BOUND * 2) / GRID_SIZE

function createEmptyHeatmap(): CollisionHeatmapData {
  const cells: HeatmapCell[] = []
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        cells.push({ x, y, z, intensity: 0 })
      }
    }
  }
  return { cells, maxIntensity: 0, gridSize: GRID_SIZE, cellSize: CELL_SIZE }
}

function posToGridIndex(pos: number): number {
  const idx = Math.floor((pos + BOUND) / CELL_SIZE)
  return Math.max(0, Math.min(GRID_SIZE - 1, idx))
}

function getCellIndex(x: number, y: number, z: number): number {
  return x * GRID_SIZE * GRID_SIZE + y * GRID_SIZE + z
}

export function updateHeatmap(
  particles: Particle[],
  prevHeatmap: CollisionHeatmapData | null,
  decay: number
): CollisionHeatmapData {
  const heatmap = prevHeatmap || createEmptyHeatmap()

  heatmap.cells.forEach(cell => {
    cell.intensity *= decay
  })

  const collisionPositions: [number, number, number][] = []

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    for (let j = i + 1; j < particles.length; j++) {
      const q = particles[j]
      const dx = q.position[0] - p.position[0]
      const dy = q.position[1] - p.position[1]
      const dz = q.position[2] - p.position[2]
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dist < p.radius + q.radius + 0.1) {
        const midX = (p.position[0] + q.position[0]) / 2
        const midY = (p.position[1] + q.position[1]) / 2
        const midZ = (p.position[2] + q.position[2]) / 2
        collisionPositions.push([midX, midY, midZ])
      }
    }
  }

  collisionPositions.forEach(([x, y, z]) => {
    const gx = posToGridIndex(x)
    const gy = posToGridIndex(y)
    const gz = posToGridIndex(z)
    const idx = getCellIndex(gx, gy, gz)
    heatmap.cells[idx].intensity += 2.0
  })

  particles.forEach(p => {
    const speed = Math.sqrt(
      p.velocity[0] ** 2 + p.velocity[1] ** 2 + p.velocity[2] ** 2
    )
    if (speed > 0.1) {
      const gx = posToGridIndex(p.position[0])
      const gy = posToGridIndex(p.position[1])
      const gz = posToGridIndex(p.position[2])
      const idx = getCellIndex(gx, gy, gz)
      heatmap.cells[idx].intensity += speed * 0.05
    }
  })

  heatmap.maxIntensity = Math.max(
    ...heatmap.cells.map(c => c.intensity),
    0.001
  )

  return heatmap
}
