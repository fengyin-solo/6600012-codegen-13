import { useRef, useMemo, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useSimStore } from '../store/simulation'
import { updateHeatmap } from '../simulations/physics'
import type { CollisionHeatmapData } from '../types'

const tempObject = new THREE.Object3D()
const tempColor = new THREE.Color()

function intensityToColor(intensity: number): THREE.Color {
  const t = Math.min(1, Math.max(0, intensity))
  if (t < 0.25) {
    const f = t / 0.25
    return tempColor.setRGB(0, f * 0.5, 1)
  } else if (t < 0.5) {
    const f = (t - 0.25) / 0.25
    return tempColor.setRGB(0, 0.5 + f * 0.5, 1 - f * 0.5)
  } else if (t < 0.75) {
    const f = (t - 0.5) / 0.25
    return tempColor.setRGB(f * 0.8, 1, 0)
  } else {
    const f = (t - 0.75) / 0.25
    return tempColor.setRGB(0.8 + f * 0.2, 1 - f * 0.5, 0)
  }
}

const GRID_SIZE = 8
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE * GRID_SIZE

export default function CollisionHeatmap() {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const heatmapRef = useRef<CollisionHeatmapData | null>(null)
  const resetRef = useRef(false)

  const particles = useSimStore(s => s.particles)
  const showHeatmap = useSimStore(s => s.showHeatmap)
  const heatmapDecay = useSimStore(s => s.heatmapDecay)
  const paused = useSimStore(s => s.paused)
  const slowMotion = useSimStore(s => s.slowMotion)
  const particleCount = useSimStore(s => s.particleCount)

  const colorArray = useMemo(
    () => new Float32Array(TOTAL_CELLS * 3),
    []
  )

  useEffect(() => {
    resetRef.current = true
  }, [particleCount])

  useFrame((_, delta) => {
    if (!showHeatmap || !meshRef.current) return

    if (resetRef.current) {
      heatmapRef.current = null
      resetRef.current = false
    }

    const dt = slowMotion ? delta * 0.1 : delta
    const decayFactor = Math.pow(heatmapDecay, dt * 60)

    if (!paused) {
      heatmapRef.current = updateHeatmap(particles, heatmapRef.current, decayFactor)
    }

    const heatmap = heatmapRef.current
    if (!heatmap) return

    const threshold = heatmap.maxIntensity * 0.1

    for (let i = 0; i < heatmap.cells.length; i++) {
      const cell = heatmap.cells[i]
      if (cell.intensity < threshold) {
        tempObject.scale.set(0.001, 0.001, 0.001)
        tempObject.position.set(0, 0, -1000)
      } else {
        const size = heatmap.cellSize * 0.9
        const x = (cell.x - GRID_SIZE / 2 + 0.5) * heatmap.cellSize
        const y = (cell.y - GRID_SIZE / 2 + 0.5) * heatmap.cellSize
        const z = (cell.z - GRID_SIZE / 2 + 0.5) * heatmap.cellSize
        tempObject.position.set(x, y, z)
        tempObject.scale.set(size, size, size)
      }
      tempObject.updateMatrix()
      meshRef.current.setMatrixAt(i, tempObject.matrix)

      const intensity = cell.intensity / heatmap.maxIntensity
      const color = intensityToColor(intensity)
      colorArray[i * 3] = color.r
      colorArray[i * 3 + 1] = color.g
      colorArray[i * 3 + 2] = color.b
    }

    meshRef.current.instanceMatrix.needsUpdate = true
    const colorAttr = meshRef.current.geometry.attributes.color as THREE.InstancedBufferAttribute
    if (colorAttr) {
      colorAttr.needsUpdate = true
    }
  })

  if (!showHeatmap) return null

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_CELLS]}>
      <boxGeometry args={[1, 1, 1]}>
        <instancedBufferAttribute attach="attributes-color" args={[colorArray, 3]} />
      </boxGeometry>
      <meshBasicMaterial vertexColors transparent opacity={0.4} depthWrite={false} />
    </instancedMesh>
  )
}
