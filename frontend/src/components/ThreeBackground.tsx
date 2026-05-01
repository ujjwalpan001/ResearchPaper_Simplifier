import { useEffect, useRef } from 'react'
import * as THREE from 'three'

export default function ThreeBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(window.innerWidth, window.innerHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200)
    camera.position.set(0, 0, 14)

    // ── Floating particles ──────────────────────────────────────────
    const particleCount = 700
    const positions = new Float32Array(particleCount * 3)
    const colors = new Float32Array(particleCount * 3)
    const colA = new THREE.Color('#a78bfa') // violet
    const colB = new THREE.Color('#22d3ee') // cyan
    const colC = new THREE.Color('#f472b6') // pink

    for (let i = 0; i < particleCount; i++) {
      positions[i * 3]     = (Math.random() - 0.5) * 40
      positions[i * 3 + 1] = (Math.random() - 0.5) * 30
      positions[i * 3 + 2] = (Math.random() - 0.5) * 30
      const pick = [colA, colB, colC][Math.floor(Math.random() * 3)]
      colors[i * 3]     = pick.r
      colors[i * 3 + 1] = pick.g
      colors[i * 3 + 2] = pick.b
    }
    const pGeo = new THREE.BufferGeometry()
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const pMat = new THREE.PointsMaterial({
      size: 0.09,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      sizeAttenuation: true,
    })
    const particles = new THREE.Points(pGeo, pMat)
    scene.add(particles)

    // ── DNA Helix (two interleaved spirals) ─────────────────────────
    const helixGroup = new THREE.Group()
    const helixCount = 80
    const helixRadius = 2.5
    const helixHeight = 20

    for (let strand = 0; strand < 2; strand++) {
      const helixPositions: number[] = []
      const helixColors: number[] = []
      const strandColor = strand === 0 ? new THREE.Color('#a78bfa') : new THREE.Color('#22d3ee')

      for (let i = 0; i < helixCount; i++) {
        const t = i / helixCount
        const angle = t * Math.PI * 6 + (strand * Math.PI)
        const x = Math.cos(angle) * helixRadius
        const y = (t - 0.5) * helixHeight
        const z = Math.sin(angle) * helixRadius
        helixPositions.push(x, y, z)
        helixColors.push(strandColor.r, strandColor.g, strandColor.b)
      }

      const hGeo = new THREE.BufferGeometry()
      hGeo.setAttribute('position', new THREE.Float32BufferAttribute(helixPositions, 3))
      hGeo.setAttribute('color', new THREE.Float32BufferAttribute(helixColors, 3))
      const hMat = new THREE.PointsMaterial({
        size: 0.18,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        sizeAttenuation: true,
      })
      helixGroup.add(new THREE.Points(hGeo, hMat))

      // Rungs connecting the two strands
      if (strand === 1) {
        for (let i = 0; i < helixCount; i += 4) {
          const t = i / helixCount
          const angle0 = t * Math.PI * 6
          const angle1 = t * Math.PI * 6 + Math.PI
          const y = (t - 0.5) * helixHeight

          const pA = new THREE.Vector3(Math.cos(angle0) * helixRadius, y, Math.sin(angle0) * helixRadius)
          const pB = new THREE.Vector3(Math.cos(angle1) * helixRadius, y, Math.sin(angle1) * helixRadius)

          const rungGeo = new THREE.BufferGeometry().setFromPoints([pA, pB])
          const rungMat = new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.12,
          })
          helixGroup.add(new THREE.Line(rungGeo, rungMat))
        }
      }
    }

    helixGroup.position.set(-6, 0, -4)
    helixGroup.rotation.z = 0.2
    scene.add(helixGroup)

    // ── Glowing orbs (icosahedron wireframes) ─────────────────────
    const orbData = [
      { pos: [8, 3, -6],  color: '#a78bfa', r: 1.6 },
      { pos: [-9, -2, -8], color: '#22d3ee', r: 1.2 },
      { pos: [6, -5, -5],  color: '#f472b6', r: 0.9 },
    ]
    const orbs: THREE.Mesh[] = []
    orbData.forEach(({ pos, color, r }) => {
      const geo = new THREE.IcosahedronGeometry(r, 1)
      const mat = new THREE.MeshBasicMaterial({
        color,
        wireframe: true,
        transparent: true,
        opacity: 0.18,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(...(pos as [number, number, number]))
      scene.add(mesh)
      orbs.push(mesh)

      // Solid glowing core
      const coreGeo = new THREE.SphereGeometry(r * 0.28, 16, 16)
      const coreMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 })
      const core = new THREE.Mesh(coreGeo, coreMat)
      core.position.copy(mesh.position)
      scene.add(core)
    })

    // ── Floating torus knot ────────────────────────────────────────
    const tkGeo = new THREE.TorusKnotGeometry(1.2, 0.28, 120, 16, 2, 3)
    const tkMat = new THREE.MeshBasicMaterial({
      color: '#a78bfa',
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    })
    const torusKnot = new THREE.Mesh(tkGeo, tkMat)
    torusKnot.position.set(7, 1, -3)
    scene.add(torusKnot)

    // ── Mouse parallax ────────────────────────────────────────────
    let mouseX = 0, mouseY = 0
    const onMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('mousemove', onMouseMove)

    // ── Resize handler ────────────────────────────────────────────
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight
      camera.updateProjectionMatrix()
      renderer.setSize(window.innerWidth, window.innerHeight)
    }
    window.addEventListener('resize', onResize)

    // ── Animate ───────────────────────────────────────────────────
    let frameId: number
    const clock = new THREE.Clock()

    const animate = () => {
      frameId = requestAnimationFrame(animate)
      const t = clock.getElapsedTime()

      // Slow drift for particles
      particles.rotation.y = t * 0.018
      particles.rotation.x = t * 0.009

      // Helix spinning
      helixGroup.rotation.y = t * 0.25

      // Orbs pulsing + rotating
      orbs.forEach((orb, i) => {
        orb.rotation.x = t * 0.4 + i
        orb.rotation.y = t * 0.55 + i
        const s = 1 + 0.08 * Math.sin(t * 1.2 + i * 2)
        orb.scale.setScalar(s)
      })

      // Torus knot
      torusKnot.rotation.x = t * 0.35
      torusKnot.rotation.y = t * 0.5

      // Camera parallax
      camera.position.x += (mouseX * 1.2 - camera.position.x) * 0.04
      camera.position.y += (-mouseY * 0.8 - camera.position.y) * 0.04
      camera.lookAt(0, 0, 0)

      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(frameId)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('resize', onResize)
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: -1,
        pointerEvents: 'none',
        width: '100%',
        height: '100%',
      }}
    />
  )
}
