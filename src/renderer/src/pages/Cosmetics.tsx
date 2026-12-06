import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import mechanicalWingsTexture from '../assets/mechanical_wings.png'
import parrotPetTexture from '../assets/parrot-pet.png'
import parrotPetModelData from '../assets/parrot-pet-model.json'
import starCapeTexture from '../assets/star-cape.png'

const mechanicalWingsMeshUrl = new URL('../assets/mechanical_wings_mesh.json', import.meta.url).href

interface Props {
  account: LauncherAccount | null
  onAccountUpdate: (account: LauncherAccount) => void
  onSignIn: () => void
}

interface CapeDisplayEntry {
  id: string
  slot: 'cape' | 'wings' | 'pet'
  assetUrl: string
  equipped: boolean
  source: 'bolt' | 'minecraft'
  name: string
  cosmetic?: OwnedCosmetic
  minecraftCape?: MinecraftCape
}

const SKIN_SCALE = 7
const UV = (x: number, y: number) => ({ x, y })
const capeSnapshotCache = new Map<string, string>()

interface SkinUvs {
  front: { x: number; y: number }
  back: { x: number; y: number }
  left: { x: number; y: number }
  right: { x: number; y: number }
  top: { x: number; y: number }
  bottom: { x: number; y: number }
}

interface SkinModelPart {
  name: string
  x: number
  y: number
  width: number
  height: number
  depth: number
  base: SkinUvs
  outer: SkinUvs
}

function skinUvs(
  front: [number, number],
  back: [number, number],
  left: [number, number],
  right: [number, number],
  top: [number, number],
  bottom: [number, number]
): SkinUvs {
  return {
    front: UV(...front),
    back: UV(...back),
    left: UV(...left),
    right: UV(...right),
    top: UV(...top),
    bottom: UV(...bottom)
  }
}

const SKIN_MODEL: SkinModelPart[] = [
  {
    name: 'head',
    x: 4,
    y: 0,
    width: 8,
    height: 8,
    depth: 8,
    base: skinUvs([8, 8], [24, 8], [0, 8], [16, 8], [8, 0], [16, 0]),
    outer: skinUvs([40, 8], [56, 8], [32, 8], [48, 8], [40, 0], [48, 0])
  },
  {
    name: 'body',
    x: 4,
    y: 8,
    width: 8,
    height: 12,
    depth: 4,
    base: skinUvs([20, 20], [32, 20], [16, 20], [28, 20], [20, 16], [28, 16]),
    outer: skinUvs([20, 36], [32, 36], [16, 36], [28, 36], [20, 32], [28, 32])
  },
  {
    name: 'right-arm',
    x: 0,
    y: 8,
    width: 4,
    height: 12,
    depth: 4,
    base: skinUvs([44, 20], [52, 20], [40, 20], [48, 20], [44, 16], [48, 16]),
    outer: skinUvs([44, 36], [52, 36], [40, 36], [48, 36], [44, 32], [48, 32])
  },
  {
    name: 'left-arm',
    x: 12,
    y: 8,
    width: 4,
    height: 12,
    depth: 4,
    base: skinUvs([36, 52], [44, 52], [32, 52], [40, 52], [36, 48], [40, 48]),
    outer: skinUvs([52, 52], [60, 52], [48, 52], [56, 52], [52, 48], [56, 48])
  },
  {
    name: 'right-leg',
    x: 4,
    y: 20,
    width: 4,
    height: 12,
    depth: 4,
    base: skinUvs([4, 20], [12, 20], [0, 20], [8, 20], [4, 16], [8, 16]),
    outer: skinUvs([4, 36], [12, 36], [0, 36], [8, 36], [4, 32], [8, 32])
  },
  {
    name: 'left-leg',
    x: 8,
    y: 20,
    width: 4,
    height: 12,
    depth: 4,
    base: skinUvs([20, 52], [28, 52], [16, 52], [24, 52], [20, 48], [24, 48]),
    outer: skinUvs([4, 52], [12, 52], [0, 52], [8, 52], [4, 48], [8, 48])
  }
]

const SLIM_SKIN_MODEL = SKIN_MODEL.map((part): SkinModelPart => {
  if (part.name === 'right-arm') {
    return {
      ...part,
      x: 1,
      width: 3,
      base: skinUvs([44, 20], [51, 20], [40, 20], [47, 20], [44, 16], [47, 16]),
      outer: skinUvs([44, 36], [51, 36], [40, 36], [47, 36], [44, 32], [47, 32])
    }
  }
  if (part.name === 'left-arm') {
    return {
      ...part,
      width: 3,
      base: skinUvs([36, 52], [43, 52], [32, 52], [39, 52], [36, 48], [39, 48]),
      outer: skinUvs([52, 52], [59, 52], [48, 52], [55, 52], [52, 48], [55, 48])
    }
  }
  return part
})

type CubeFace = keyof SkinUvs

function SkinCube({
  skinUrl,
  part,
  outer
}: {
  skinUrl?: string
  part: SkinModelPart
  outer: boolean
}) {
  const padding = outer ? 1.75 : 0
  const width = part.width * SKIN_SCALE + padding * 2
  const height = part.height * SKIN_SCALE + padding * 2
  const depth = part.depth * SKIN_SCALE + padding * 2
  const uv = outer ? part.outer : part.base
  const faces: Array<{
    name: CubeFace
    width: number
    height: number
    uvWidth: number
    uvHeight: number
    left: number
    top: number
    transform: string
  }> = [
    { name: 'front', width, height, uvWidth: part.width, uvHeight: part.height, left: 0, top: 0, transform: `translateZ(${depth / 2}px)` },
    { name: 'back', width, height, uvWidth: part.width, uvHeight: part.height, left: 0, top: 0, transform: `rotateY(180deg) translateZ(${depth / 2}px)` },
    {
      name: 'left',
      width: depth,
      height,
      uvWidth: part.depth,
      uvHeight: part.height,
      left: (width - depth) / 2,
      top: 0,
      transform: `rotateY(-90deg) translateZ(${width / 2}px)`
    },
    {
      name: 'right',
      width: depth,
      height,
      uvWidth: part.depth,
      uvHeight: part.height,
      left: (width - depth) / 2,
      top: 0,
      transform: `rotateY(90deg) translateZ(${width / 2}px)`
    },
    {
      name: 'top',
      width,
      height: depth,
      uvWidth: part.width,
      uvHeight: part.depth,
      left: 0,
      top: (height - depth) / 2,
      transform: `rotateX(90deg) translateZ(${height / 2}px)`
    },
    {
      name: 'bottom',
      width,
      height: depth,
      uvWidth: part.width,
      uvHeight: part.depth,
      left: 0,
      top: (height - depth) / 2,
      // The head's bottom UV is oriented opposite the other cube bottoms in
      // this CSS model. Rotate that face so the skin's front/back details line up.
      transform: `rotateX(-90deg) translateZ(${height / 2}px)${part.name === 'head' ? ' rotateZ(180deg)' : ''}`
    }
  ]

  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{
        width,
        height,
        left: part.x * SKIN_SCALE - padding,
        top: part.y * SKIN_SCALE - padding,
        transform: 'scale3d(1.08, 1.08, 1.08)'
      }}
    >
      {faces.map((face) => (
        <div
          key={face.name}
          className="absolute bg-no-repeat"
          style={{
            // Outer-layer cubes are slightly larger than their UV patches.
            // Stretch each patch to its face so transparent pixels stay aligned
            // instead of leaving uncovered strips along the face edges.
            width: face.width,
            height: face.height,
            left: face.left,
            top: face.top,
            transform: face.transform,
            backfaceVisibility: 'hidden',
            backgroundColor: skinUrl || outer ? 'transparent' : '#65635f',
            backgroundImage: skinUrl ? `url("${skinUrl}")` : undefined,
            backgroundPosition: `${-uv[face.name].x * (face.width / face.uvWidth)}px ${-uv[face.name].y * (face.height / face.uvHeight)}px`,
            backgroundSize: `${64 * (face.width / face.uvWidth)}px ${64 * (face.height / face.uvHeight)}px`,
            imageRendering: 'pixelated'
          }}
        />
      ))}
    </div>
  )
}

function CapeCube({ assetUrl }: { assetUrl: string }) {
  const textureUrl = assetUrl.toLowerCase().includes('star-cape.png') ? starCapeTexture : assetUrl
  const width = 10 * SKIN_SCALE
  const height = 16 * SKIN_SCALE
  const depth = SKIN_SCALE

  const faces = [
    { name: 'front', width, height, left: 0, top: 0, x: 12, transform: `translateZ(${depth / 2}px)` },
    {
      name: 'back',
      width,
      height,
      left: 0,
      top: 0,
      x: 1,
      transform: `rotateY(180deg) translateZ(${depth / 2}px)`
    },
    {
      name: 'left',
      width: depth,
      height,
      left: (width - depth) / 2,
      top: 0,
      x: 11,
      transform: `rotateY(-90deg) translateZ(${width / 2}px)`
    },
    {
      name: 'right',
      width: depth,
      height,
      left: (width - depth) / 2,
      top: 0,
      x: 0,
      transform: `rotateY(90deg) translateZ(${width / 2}px)`
    },
    {
      name: 'top',
      width,
      height: depth,
      left: 0,
      top: (height - depth) / 2,
      x: 1,
      transform: `rotateX(90deg) translateZ(${height / 2}px)`
    },
    {
      name: 'bottom',
      width,
      height: depth,
      left: 0,
      top: (height - depth) / 2,
      x: 12,
      transform: `rotateX(-90deg) translateZ(${height / 2}px)`
    }
  ]

  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{
        width,
        height,
        left: 3 * SKIN_SCALE,
        top: 8 * SKIN_SCALE,
        transform: `translateZ(-${2 * SKIN_SCALE + 1.75 + 1 + depth / 2}px) scaleX(1.1)`
      }}
    >
      {faces.map((face) => (
        <div
          key={face.name}
          className="absolute bg-no-repeat"
          style={{
            width: face.width,
            height: face.height,
            left: face.left,
            top: face.top,
            transform: face.transform,
            backfaceVisibility: 'hidden',
            backgroundColor: '#292521',
            backgroundImage: `url("${textureUrl}")`,
            // UV coordinates are expressed in the 64x32 cape layout. Keeping
            // this CSS size fixed scales each texel down for 128x64 capes,
            // while the UV rectangle itself doubles to the same rendered size.
            backgroundPosition: `${-face.x * SKIN_SCALE}px ${-SKIN_SCALE}px`,
            backgroundSize: `${64 * SKIN_SCALE}px ${32 * SKIN_SCALE}px`,
            imageRendering: 'pixelated'
          }}
        />
      ))}
    </div>
  )
}

function PlayerModel({
  skinUrl,
  skinModel,
  capeUrl,
  wings,
  petUrl
}: {
  skinUrl?: string
  skinModel?: LauncherAccount['skinModel']
  capeUrl?: string
  wings?: boolean
  petUrl?: string
}) {
  const modelParts = skinModel === 'slim' ? SLIM_SKIN_MODEL : SKIN_MODEL
  return (
    <>
      {capeUrl && <CapeCube assetUrl={capeUrl} />}
      {wings && <MechanicalWings />}
      {modelParts.map((part) => (
        <SkinCube key={`${part.name}-base`} skinUrl={skinUrl} part={part} outer={false} />
      ))}
      {modelParts.map((part) => (
        <SkinCube key={`${part.name}-outer`} skinUrl={skinUrl} part={part} outer />
      ))}
      {petUrl && <PetPreview assetUrl={petUrl} />}
    </>
  )
}

function PlayerPreview({
  account,
  cosmetics
}: {
  account: LauncherAccount
  cosmetics: EquippedCosmetic[]
}) {
  const [camera, setCamera] = useState({ yaw: -20, pitch: -6 })
  const [dragging, setDragging] = useState(false)
  const cape = cosmetics.find((cosmetic) => cosmetic.slot === 'cape')
  const wings = cosmetics.some((cosmetic) => cosmetic.slot === 'wings')
  const pet = cosmetics.find((cosmetic) => cosmetic.slot === 'pet')
  const dragStart = useRef<{
    pointerId: number
    x: number
    y: number
    yaw: number
    pitch: number
  } | null>(null)

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      yaw: camera.yaw,
      pitch: camera.pitch
    }
    setDragging(true)
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStart.current
    if (!start || start.pointerId !== event.pointerId) return
    setCamera({
      yaw: start.yaw - (event.clientX - start.x) * 0.8,
      pitch: Math.max(-35, Math.min(35, start.pitch - (event.clientY - start.y) * 0.5))
    })
  }

  function stopDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragStart.current?.pointerId !== event.pointerId) return
    dragStart.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div
      role="img"
      aria-label="Drag to orbit the camera around your Minecraft skin"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      className={`relative flex h-[330px] select-none items-center justify-center overflow-hidden rounded-xl border border-line bg-ink/70 ${
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{ touchAction: 'none' }}
    >
      <div className="absolute left-1/2 top-1/2 h-52 w-52 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brass/10 blur-3xl" />
      <div className="absolute inset-x-7 bottom-8 h-px bg-gradient-to-r from-transparent via-brass/35 to-transparent" />
      <span className="absolute bottom-3 text-[9px] font-semibold uppercase tracking-[0.16em] text-mute/80">
        Drag to orbit
      </span>
      <div className="relative h-[224px] w-[112px]" style={{ perspective: '700px' }}>
        <div
          className="absolute inset-0 [transform-style:preserve-3d]"
          style={{
            transform: `rotateX(${camera.pitch}deg) rotateY(${-camera.yaw}deg)`,
            transition: dragging ? 'none' : 'transform 160ms ease-out'
          }}
        >
          <PlayerModel
            skinUrl={account.skinUrl}
            skinModel={account.skinModel}
            capeUrl={cape?.assetUrl}
            wings={wings}
            petUrl={pet?.assetUrl}
          />
        </div>
      </div>
    </div>
  )
}

function GubbyCuboid({
  assetUrl,
  width,
  height,
  depth,
  left,
  top,
  transform,
  face = false
}: {
  assetUrl: string
  width: number
  height: number
  depth: number
  left: number
  top: number
  transform?: string
  face?: boolean
}) {
  const side = face ? 'absolute bg-[#ecf8fc]' : 'absolute border border-[#bdd3dc] bg-[#cbdce2]'
  const edge = depth / 2
  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{ width, height, left, top, transform }}
      aria-hidden="true"
    >
      <div
        className={face ? 'absolute inset-0 bg-[#ecf8fc]' : 'absolute inset-0 border border-[#c7e3ee] bg-[#ecf8fc]'}
        style={{
          transform: `translateZ(${edge}px)`,
          backgroundImage: face ? `url("${assetUrl}")` : undefined,
          backgroundSize: face ? '112px 112px' : undefined,
          backgroundPosition: face ? '-25px -5.5px' : undefined,
          backgroundRepeat: 'no-repeat',
          imageRendering: 'pixelated'
        }}
      />
      <div
        className={`${side} inset-0`}
        style={{
          transform: `rotateY(180deg) translateZ(${edge}px)`,
          backgroundColor: face ? '#ecf8fc' : undefined,
          backgroundImage: face ? `url("${assetUrl}")` : undefined,
          backgroundSize: face ? '112px 112px' : undefined,
          backgroundPosition: face ? '-25px -5.5px' : undefined,
          backgroundRepeat: 'no-repeat',
          imageRendering: 'pixelated'
        }}
      />
      <div
        className={`${side} absolute top-0 h-full`}
        style={{ width: depth, left: (width - depth) / 2, transform: `rotateY(-90deg) translateZ(${width / 2}px)` }}
      />
      <div
        className={`${side} absolute top-0 h-full`}
        style={{ width: depth, left: (width - depth) / 2, transform: `rotateY(90deg) translateZ(${width / 2}px)` }}
      />
      <div
        className={`${side} absolute left-0`}
        style={{ width, height: depth, top: (height - depth) / 2, transform: `rotateX(90deg) translateZ(${height / 2}px)` }}
      />
      <div
        className={`${side} absolute left-0`}
        style={{ width, height: depth, top: (height - depth) / 2, transform: `rotateX(-90deg) translateZ(${height / 2}px)` }}
      />
    </div>
  )
}

const GUBBY_SCALE = 7
type GubbyVec3 = [number, number, number]

const GUBBY_ELEMENTS: Array<{
  name: string
  from: GubbyVec3
  to: GubbyVec3
  rotation: GubbyVec3
  origin: GubbyVec3
}> = [
  { name: 'upper', from: [-1.5, 34, -1.4], to: [1.5, 37, 1.6], rotation: [180, 0, 180], origin: [0, 34, -2.4] },
  { name: 'body', from: [-1.75, 32, -6], to: [1.75, 35, 0], rotation: [180, 0, 180], origin: [0, 32, -2.4] },
  { name: 'right-front-leg', from: [2.54146, 32.43412, -5.16906], to: [5.04146, 33.93412, -3.66906], rotation: [180, -25, -170], origin: [0, 32, -2.4] },
  { name: 'right-rear-leg', from: [0.56085, 33.09357, -2.17231], to: [4.56085, 34.59357, -0.67231], rotation: [-172.5, 25, -130], origin: [0, 32.6, -2.4] },
  { name: 'left-front-leg', from: [-4.93838, 32.4949, -5.20465], to: [-2.43838, 33.9949, -3.70465], rotation: [180, 25, 170], origin: [0, 32, -2.4] },
  { name: 'left-rear-leg', from: [-3.53976, 32.58464, -1.85972], to: [0.46024, 34.08464, -0.35972], rotation: [-172.5, -25, 130], origin: [0, 31.2, -2.4] },
  { name: 'nose', from: [-0.7, 34.1, -6.8], to: [0.8, 35.6, -5.3], rotation: [180, 0, 180], origin: [0, 34.1, -2.4] },
  { name: 'left-ear', from: [-1.57223, 36.98042, -0.6], to: [-0.57223, 38.98042, 0.4], rotation: [-180, 0, 162.5], origin: [0, 36.8, -2.4] },
  { name: 'right-ear', from: [0.57223, 37.08042, -0.6], to: [1.57223, 39.08042, 0.4], rotation: [180, 0, -162.5], origin: [0, 36.9, -2.4] }
]

function GubbyModelElement({
  assetUrl,
  from,
  to,
  rotation,
  origin
}: {
  assetUrl: string
  from: GubbyVec3
  to: GubbyVec3
  rotation: GubbyVec3
  origin: GubbyVec3
}) {
  const [ox, oy, oz] = origin
  const [x1, y1, z1] = from
  const [x2, y2, z2] = to
  const [rx, ry, rz] = rotation
  const width = (x2 - x1) * GUBBY_SCALE
  const height = (y2 - y1) * GUBBY_SCALE
  const depth = (z2 - z1) * GUBBY_SCALE
  const modelRotation = `rotateZ(${-rz}deg) rotateY(${ry}deg) rotateX(${-rx}deg)`
  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{
        left: 36 + ox * GUBBY_SCALE,
        top: (39 - oy) * GUBBY_SCALE,
        transform: `translateZ(${(oz + 3) * GUBBY_SCALE}px)`,
        transformStyle: 'preserve-3d'
      }}
    >
      <div className="absolute [transform-style:preserve-3d]" style={{ transform: modelRotation }}>
        <GubbyCuboid
          assetUrl={assetUrl}
          width={width}
          height={height}
          depth={depth}
          left={(x1 - ox) * GUBBY_SCALE}
          top={(oy - y2) * GUBBY_SCALE}
          transform={`translateZ(${(z1 - oz + (z2 - z1) / 2) * GUBBY_SCALE}px)`}
        />
      </div>
    </div>
  )
}

function GubbyFacePanel({ assetUrl }: { assetUrl: string }) {
  const origin: GubbyVec3 = [0, 34, -2.4]
  const rotation: GubbyVec3 = [180, 0, 180]
  const [ox, oy, oz] = origin
  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{
        left: 36 + ox * GUBBY_SCALE,
        top: (39 - oy) * GUBBY_SCALE,
        transform: `translateZ(${(oz + 3) * GUBBY_SCALE}px) rotateZ(180deg) rotateY(0deg) rotateX(-180deg)`,
        transformStyle: 'preserve-3d'
      }}
    >
      <GubbyCuboid
        assetUrl={assetUrl}
        width={1.75 * GUBBY_SCALE}
        height={1.5 * GUBBY_SCALE}
        depth={0.03 * GUBBY_SCALE}
        left={-0.875 * GUBBY_SCALE}
        top={-2.25 * GUBBY_SCALE}
        transform={`translateZ(${(4.03 + 0.015) * GUBBY_SCALE}px)`}
        face
      />
    </div>
  )
}

function GubbyModelPreview({ assetUrl }: { assetUrl: string }) {
  return (
    <div
      className="relative h-[49px] w-[72px] [transform-style:preserve-3d]"
      style={{ transform: 'rotateY(180deg)' }}
      aria-label="Gubby pet"
    >
      {GUBBY_ELEMENTS.map((element) => (
        <GubbyModelElement key={element.name} assetUrl={assetUrl} {...element} />
      ))}
      <GubbyFacePanel assetUrl={assetUrl} />
    </div>
  )
}

function GubbyPetPreview({ assetUrl }: { assetUrl: string }) {
  return (
    <div
      className="absolute left-1/2 top-[-49px] z-10 [transform-style:preserve-3d]"
      style={{ transform: 'translateX(-50%) translateZ(24px)' }}
      aria-label="Gubby pet"
    >
      <GubbyModelPreview assetUrl={assetUrl} />
    </div>
  )
}

type ParrotVec3 = [number, number, number]
type ParrotFaceName = 'north' | 'south' | 'east' | 'west' | 'up' | 'down'
type ParrotFaceUvs = Partial<Record<ParrotFaceName, [number, number, number, number]>>
type ParrotModelPart = {
  name: string
  from: ParrotVec3
  to: ParrotVec3
  origin: ParrotVec3
  rotation: ParrotVec3
  faces: ParrotFaceUvs
}

const parrotPetParts = (parrotPetModelData as unknown as { parts: ParrotModelPart[] }).parts
const PARROT_FACE_TRANSFORMS: Record<ParrotFaceName, string> = {
  north: 'rotateY(180deg) translateZ(var(--parrot-half-depth))',
  south: 'translateZ(var(--parrot-half-depth))',
  east: 'rotateY(90deg) translateZ(var(--parrot-half-width))',
  west: 'rotateY(-90deg) translateZ(var(--parrot-half-width))',
  up: 'rotateX(90deg) translateZ(var(--parrot-half-height))',
  down: 'rotateX(-90deg) translateZ(var(--parrot-half-height))'
}

function ParrotModelCube({ part, scale }: { part: ParrotModelPart; scale: number }) {
  const [x1, y1, z1] = part.from
  const [x2, y2, z2] = part.to
  const [ox, oy, oz] = part.origin
  const [rx, ry, rz] = part.rotation
  const width = Math.max(0.03, x2 - x1) * scale
  const height = (y2 - y1) * scale
  const depth = Math.max(0.03, z2 - z1) * scale
  const faces: Array<{ name: ParrotFaceName; width: number; height: number; left: number; top: number }> = [
    { name: 'north', width, height, left: 0, top: 0 },
    { name: 'south', width, height, left: 0, top: 0 },
    { name: 'east', width: depth, height, left: (width - depth) / 2, top: 0 },
    { name: 'west', width: depth, height, left: (width - depth) / 2, top: 0 },
    { name: 'up', width, height: depth, left: 0, top: (height - depth) / 2 },
    { name: 'down', width, height: depth, left: 0, top: (height - depth) / 2 }
  ]
  const modelRotation = `rotateZ(${-rz}deg) rotateY(${ry}deg) rotateX(${-rx}deg)`

  return (
    <div
      className="absolute [transform-style:preserve-3d]"
      style={{
        left: 6 * scale + ox * scale,
        top: (46 - oy) * scale,
        transform: `translateZ(${oz * scale}px)`,
        transformStyle: 'preserve-3d'
      }}
      aria-hidden="true"
    >
      <div className="absolute [transform-style:preserve-3d]" style={{ transform: modelRotation }}>
        <div
          className="absolute [transform-style:preserve-3d]"
          style={{
            left: (x1 - ox) * scale,
            top: (oy - y2) * scale,
            width,
            height,
            transform: `translateZ(${((z1 + z2) / 2 - oz) * scale}px)`,
            '--parrot-half-width': `${width / 2}px`,
            '--parrot-half-height': `${height / 2}px`,
            '--parrot-half-depth': `${depth / 2}px`
          } as CSSProperties}
        >
          {faces.map((face) => {
            const uv = part.faces[face.name]
            if (!uv) return null
            const [u1, v1, u2, v2] = uv
            const uvWidth = Math.abs(u2 - u1)
            const uvHeight = Math.abs(v2 - v1)
            if (!uvWidth || !uvHeight) return null
            const scaleX = face.width / uvWidth
            const scaleY = face.height / uvHeight
            return (
              <div
                key={face.name}
                className="absolute overflow-hidden bg-no-repeat"
                style={{
                  width: face.width,
                  height: face.height,
                  left: face.left,
                  top: face.top,
                  transform: PARROT_FACE_TRANSFORMS[face.name],
                  backfaceVisibility: 'hidden'
                }}
              >
                <div
                  className="absolute inset-0 bg-no-repeat"
                  style={{
                    backgroundImage: `url("${parrotPetTexture}")`,
                    backgroundPosition: `${-Math.min(u1, u2) * scaleX}px ${-Math.min(v1, v2) * scaleY}px`,
                    backgroundSize: `${64 * scaleX}px ${64 * scaleY}px`,
                    imageRendering: 'pixelated',
                    transform: `${u2 < u1 ? 'scaleX(-1)' : ''} ${v2 < v1 ? 'scaleY(-1)' : ''}`.trim() || undefined
                  }}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ParrotModelPreview({ scale = 8 }: { scale?: number }) {
  return (
    <div
      className="relative [transform-style:preserve-3d]"
      style={{ width: 12 * scale, height: 18 * scale }}
      role="img"
      aria-label="3D parrot pet"
    >
      <div
        className="absolute inset-0 [transform-style:preserve-3d]"
        style={{ transform: 'rotateY(145deg) rotateX(-5deg)' }}
      >
        {parrotPetParts.map((part) => <ParrotModelCube key={part.name} part={part} scale={scale} />)}
      </div>
    </div>
  )
}

function ParrotPetPreview() {
  return (
    <div
      className="absolute left-1/2 top-[-53px] z-10 [transform-style:preserve-3d]"
      style={{ transform: 'translateX(-50%) translateZ(24px)', filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.5))' }}
    >
      <ParrotModelPreview scale={3} />
    </div>
  )
}

function PetPreview({ assetUrl }: { assetUrl: string }) {
  return assetUrl.toLowerCase().includes('parrot-pet.png')
    ? <ParrotPetPreview />
    : <GubbyPetPreview assetUrl={assetUrl} />
}

function GubbyCardArtwork({ assetUrl }: { assetUrl: string }) {
  return (
    <div className="relative grid aspect-[1.65] place-items-center overflow-hidden bg-gradient-to-br from-raised via-panel to-ink [perspective:500px]">
      <div className="[transform:rotateY(-20deg)_rotateX(-8deg)] [transform-style:preserve-3d]">
        <GubbyModelPreview assetUrl={assetUrl} />
      </div>
    </div>
  )
}

function PetCardArtwork({ assetUrl }: { assetUrl: string }) {
  if (assetUrl.toLowerCase().includes('parrot-pet.png')) {
    return (
      <div className="relative grid aspect-[1.65] place-items-center overflow-hidden bg-gradient-to-br from-raised via-panel to-ink [perspective:500px]">
        <div className="absolute h-28 w-28 rounded-full bg-cyan-300/10 blur-2xl" />
        <div className="relative [transform:rotateY(-15deg)_rotateX(-5deg)] drop-shadow-[0_8px_8px_rgba(0,0,0,0.45)]">
          <ParrotModelPreview scale={7} />
        </div>
      </div>
    )
  }
  return <GubbyCardArtwork assetUrl={assetUrl} />
}

function MechanicalWings() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let active = true
    const image = new Image()
    image.src = mechanicalWingsTexture

    Promise.all([
      fetch(mechanicalWingsMeshUrl).then((response) => {
        if (!response.ok) throw new Error('Could not load the mechanical wings model.')
        return response.json() as Promise<number[][]>
      }),
      image.decode()
    ]).then(([triangles]) => {
      if (!active || !canvasRef.current) return
      const canvas = canvasRef.current
      const context = canvas.getContext('2d')
      if (!context) return
      canvas.width = 280
      canvas.height = 224
      context.clearRect(0, 0, canvas.width, canvas.height)

      const depthSorted = [...triangles].sort((first, second) => {
        const firstDepth = (first[2] + first[7] + first[12]) / 3
        const secondDepth = (second[2] + second[7] + second[12]) / 3
        return secondDepth - firstDepth
      })

      for (const triangle of depthSorted) {
        const points = [0, 5, 10].map((offset) => ({
          x: 140 + triangle[offset] * SKIN_SCALE,
          y: (32 - triangle[offset + 1]) * SKIN_SCALE,
          u: triangle[offset + 3],
          v: triangle[offset + 4]
        }))
        const [first, second, third] = points
        if (!first || !second || !third) continue
        const determinant = (first.u - third.u) * (second.v - third.v)
          - (second.u - third.u) * (first.v - third.v)
        if (Math.abs(determinant) < 0.0001) continue

        const a = ((first.x - third.x) * (second.v - third.v) - (second.x - third.x) * (first.v - third.v)) / determinant
        const c = ((first.u - third.u) * (second.x - third.x) - (second.u - third.u) * (first.x - third.x)) / determinant
        const e = first.x - a * first.u - c * first.v
        const b = ((first.y - third.y) * (second.v - third.v) - (second.y - third.y) * (first.v - third.v)) / determinant
        const d = ((first.u - third.u) * (second.y - third.y) - (second.u - third.u) * (first.y - third.y)) / determinant
        const f = first.y - b * first.u - d * first.v

        context.save()
        context.setTransform(a, b, c, d, e, f)
        context.beginPath()
        context.moveTo(first.u, first.v)
        context.lineTo(second.u, second.v)
        context.lineTo(third.u, third.v)
        context.closePath()
        context.clip()
        context.drawImage(image, 0, 0)
        context.restore()
      }
    }).catch((error: unknown) => {
      console.error('Could not render the mechanical wings preview.', error)
    })

    return () => { active = false }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="absolute left-[-84px] top-0 z-0 h-[224px] w-[280px] [transform:translateZ(-20px)]"
      aria-hidden="true"
    />
  )
}

function CapeArtwork({
  assetUrl,
  skinModel
}: {
  assetUrl: string
  skinModel?: LauncherAccount['skinModel']
}) {
  const previewAssetUrl = assetUrl.toLowerCase().includes('star-cape.png') ? starCapeTexture : assetUrl
  const [failed, setFailed] = useState(false)
  const [assetLoaded, setAssetLoaded] = useState(false)
  const [visible, setVisible] = useState(false)
  const [captureError, setCaptureError] = useState(false)
  const [snapshot, setSnapshot] = useState<{ key: string; dataUrl: string } | null>(null)
  const [cacheLookupKey, setCacheLookupKey] = useState<string | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const snapshotKey = `${skinModel ?? 'classic'}:${previewAssetUrl}:frame-v9`
  const snapshotUrl = snapshot?.key === snapshotKey ? snapshot.dataUrl : null
  const cacheReady = cacheLookupKey === snapshotKey

  useEffect(() => {
    setFailed(false)
    setAssetLoaded(false)
    setCaptureError(false)
    const cached = capeSnapshotCache.get(snapshotKey)
    if (cached) {
      setSnapshot({ key: snapshotKey, dataUrl: cached })
      setCacheLookupKey(snapshotKey)
      return
    }

    let active = true
    setSnapshot(null)
    setCacheLookupKey(null)
    window.launcher.cosmetics
      .getSnapshot(snapshotKey)
      .then((dataUrl) => {
        if (!active) return
        if (dataUrl) {
          capeSnapshotCache.set(snapshotKey, dataUrl)
          setSnapshot({ key: snapshotKey, dataUrl })
        }
        setCacheLookupKey(snapshotKey)
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('Could not load the saved cape preview snapshot.', error)
        setCaptureError(true)
        setCacheLookupKey(snapshotKey)
      })

    return () => {
      active = false
    }
  }, [snapshotKey])

  useEffect(() => {
    if (!cacheReady || snapshotUrl) return
    const node = previewRef.current
    if (!node) return
    if (!('IntersectionObserver' in window)) {
      setVisible(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && entries[0].intersectionRatio >= 0.99) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 1 }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [cacheReady, snapshotUrl])

  useEffect(() => {
    if (!cacheReady || !visible || !assetLoaded || failed || snapshotUrl) return
    const node = previewRef.current
    if (!node) return

    let active = true
    let firstFrame = 0
    let secondFrame = 0
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(async () => {
        const bounds = node.getBoundingClientRect()
        try {
          const dataUrl = await window.launcher.cosmetics.captureSnapshot(snapshotKey, {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height
          })
          if (!active) return
          capeSnapshotCache.set(snapshotKey, dataUrl)
          setSnapshot({ key: snapshotKey, dataUrl })
          setCaptureError(false)
        } catch (error) {
          if (!active) return
          console.error('Could not capture the cape preview snapshot.', error)
          setCaptureError(true)
        }
      })
    })

    return () => {
      active = false
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
    }
  }, [assetLoaded, cacheReady, failed, snapshotKey, snapshotUrl, visible])

  return (
    <div
      ref={previewRef}
      className="relative grid aspect-[1.65] place-items-center overflow-hidden bg-gradient-to-br from-raised via-panel to-ink"
    >
      {snapshotUrl ? (
        <img
          src={snapshotUrl}
          alt="A blank gray Minecraft avatar wearing the cape"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <>
          <div className="absolute h-32 w-32 rounded-full bg-brass/10 blur-3xl" />
          {visible && cacheReady && (
            <>
              <img
                src={previewAssetUrl}
                alt=""
                aria-hidden
                draggable={false}
                onError={() => {
                  setFailed(true)
                  setAssetLoaded(false)
                }}
                onLoad={() => {
                  setFailed(false)
                  setAssetLoaded(true)
                }}
                className="absolute h-px w-px opacity-0"
              />
              <div
                role="img"
                aria-label="A blank gray Minecraft avatar wearing the cape"
                className="relative h-[224px] w-[112px] drop-shadow-[0_8px_8px_rgba(0,0,0,0.5)]"
                style={{ perspective: '700px', transform: 'scale(0.73)' }}
              >
                <div
                  className="absolute inset-0 [transform-style:preserve-3d]"
                  style={{ transform: 'rotateX(-3deg) rotateY(145deg)' }}
                >
                  <PlayerModel skinModel={skinModel} capeUrl={failed ? undefined : previewAssetUrl} />
                </div>
              </div>
            </>
          )}
          {failed && (
            <span className="absolute right-3 top-3 rounded bg-black/35 px-2 py-1 text-[9px] font-medium text-mute">
              Preview unavailable
            </span>
          )}
          {captureError && (
            <span className="absolute right-3 top-3 rounded bg-black/35 px-2 py-1 text-[9px] font-medium text-mute">
              Snapshot unavailable
            </span>
          )}
          <span className="absolute bottom-3 left-3 rounded bg-black/35 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-brass">
            Cape
          </span>
        </>
      )}
    </div>
  )
}

function AvatarArtwork({
  cacheKey,
  skinUrl,
  skinModel,
  capeUrl,
  wings,
  label
}: {
  cacheKey: string
  skinUrl?: string
  skinModel?: LauncherAccount['skinModel']
  capeUrl?: string
  wings?: boolean
  label: string
}) {
  const [snapshot, setSnapshot] = useState<string | null>(null)
  const [cacheLoaded, setCacheLoaded] = useState(false)
  const [visible, setVisible] = useState(false)
  const [skinLoaded, setSkinLoaded] = useState(!skinUrl)
  const [capeLoaded, setCapeLoaded] = useState(!capeUrl)
  const [captureError, setCaptureError] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const snapshotKey = `${cacheKey}:geometry-v9:wings-${wings ? '1' : '0'}`

  useEffect(() => {
    let active = true
    setCacheLoaded(false)
    setSnapshot(null)
    setVisible(false)
    setSkinLoaded(!skinUrl)
    setCapeLoaded(!capeUrl)
    setCaptureError(false)
    const cached = capeSnapshotCache.get(snapshotKey)
    if (cached) {
      setSnapshot(cached)
      setCacheLoaded(true)
      return () => {
        active = false
      }
    }

    window.launcher.cosmetics
      .getSnapshot(snapshotKey)
      .then((dataUrl) => {
        if (!active) return
        if (dataUrl) {
          capeSnapshotCache.set(snapshotKey, dataUrl)
          setSnapshot(dataUrl)
        }
        setCacheLoaded(true)
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('Could not load the saved player preview snapshot.', error)
        setCaptureError(true)
        setCacheLoaded(true)
      })

    return () => {
      active = false
    }
  }, [snapshotKey, skinUrl, capeUrl])

  useEffect(() => {
    if (!cacheLoaded || snapshot || !previewRef.current) return
    const node = previewRef.current
    if (!('IntersectionObserver' in window)) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && entries[0].intersectionRatio >= 0.99) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 1 }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [cacheLoaded, snapshot])

  useEffect(() => {
    if (!cacheLoaded || !visible || !skinLoaded || !capeLoaded || snapshot) return
    const node = previewRef.current
    if (!node) return
    let active = true
    let firstFrame = 0
    let secondFrame = 0
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(async () => {
        const bounds = node.getBoundingClientRect()
        try {
          const dataUrl = await window.launcher.cosmetics.captureSnapshot(snapshotKey, {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height
          })
          if (!active) return
          capeSnapshotCache.set(snapshotKey, dataUrl)
          setSnapshot(dataUrl)
        } catch (error) {
          if (!active) return
          console.error('Could not capture the player preview snapshot.', error)
          setCaptureError(true)
        }
      })
    })
    return () => {
      active = false
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
    }
  }, [snapshotKey, cacheLoaded, capeLoaded, skinLoaded, snapshot, visible])

  return (
    <div
      ref={previewRef}
      className="relative grid aspect-[1.65] place-items-center overflow-hidden bg-gradient-to-br from-raised via-panel to-ink"
    >
      {snapshot ? (
        <img src={snapshot} alt={`${label} 3D preview`} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          {visible && cacheLoaded && (
            <>
              {skinUrl && (
                <img
                  src={skinUrl}
                  alt=""
                  aria-hidden
                  className="absolute h-px w-px opacity-0"
                  onLoad={() => setSkinLoaded(true)}
                  onError={() => {
                    setSkinLoaded(true)
                    setCaptureError(true)
                  }}
                />
              )}
              {capeUrl && (
                <img
                  src={capeUrl}
                  alt=""
                  aria-hidden
                  className="absolute h-px w-px opacity-0"
                  onLoad={() => setCapeLoaded(true)}
                  onError={() => {
                    setCapeLoaded(true)
                    setCaptureError(true)
                  }}
                />
              )}
              <div
                role="img"
                aria-label={`${label} 3D preview`}
                className="relative h-[224px] w-[112px] drop-shadow-[0_8px_8px_rgba(0,0,0,0.5)]"
                style={{ perspective: '700px', transform: 'scale(0.78)' }}
              >
                <div
                  className="absolute inset-0 [transform-style:preserve-3d]"
                  style={{ transform: 'rotateX(-6deg) rotateY(20deg)' }}
                >
                  <PlayerModel skinUrl={skinUrl} skinModel={skinModel} capeUrl={capeUrl} wings={wings} />
                </div>
              </div>
            </>
          )}
          {captureError && (
            <span className="absolute right-3 top-3 rounded bg-black/35 px-2 py-1 text-[9px] font-medium text-mute">
              Preview snapshot unavailable
            </span>
          )}
          <span className="absolute bottom-3 left-3 rounded bg-black/35 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-brass">
            {label}
          </span>
        </>
      )}
    </div>
  )
}

function cosmeticName(id: string): string {
  if (id === 'test-cape') return 'Alpha Cape'
  return id
    .split(/[-_.]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not load your cosmetics.'
}

function BoltSymbol() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <path d="M8 2.5h8l3 3v3l-3 3H8l-3-3v-3l3-3Z" fill="currentColor" />
      <path
        d="M10 11.5h4v2.2l2 1.2-2 1.3 2 1.3-2 1.3 2 1.2-4 3-4-3 2-1.2-2-1.3 2-1.3-2-1.3 2-1.2v-2.2Z"
        fill="currentColor"
      />
      <path d="M9 6.5h6" stroke="#171510" strokeOpacity=".45" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function CosmeticsPage({ account, onAccountUpdate, onSignIn }: Props) {
  const [cosmetics, setCosmetics] = useState<OwnedCosmetic[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'equipped' | 'capes' | 'wings' | 'pets' | 'skins' | 'outfits'>('equipped')
  const [skins, setSkins] = useState<SavedSkin[]>([])
  const [minecraftCapes, setMinecraftCapes] = useState<MinecraftCape[]>([])
  const [equippedMinecraftCapeId, setEquippedMinecraftCapeId] = useState<string | null>(null)
  const [minecraftCapeLoading, setMinecraftCapeLoading] = useState(false)
  const [minecraftCapeError, setMinecraftCapeError] = useState('')
  const [outfits, setOutfits] = useState<SavedOutfit[]>([])
  const [selectedSkinId, setSelectedSkinId] = useState<string | null>(null)
  const [selectedOutfitId, setSelectedOutfitId] = useState<string | null>(null)
  const [editingOutfitId, setEditingOutfitId] = useState<string | null>(null)
  const [editingOutfitName, setEditingOutfitName] = useState('')
  const [skinModel, setSkinModel] = useState<SkinModel>('classic')
  const [outfitName, setOutfitName] = useState('')
  const [skinLoading, setSkinLoading] = useState(false)
  const [outfitLoading, setOutfitLoading] = useState(false)
  const [libraryAction, setLibraryAction] = useState<string | null>(null)
  const [libraryError, setLibraryError] = useState('')
  const [boltBalance, setBoltBalance] = useState<number | null>(null)
  const [balanceError, setBalanceError] = useState('')
  const [showBalanceReload, setShowBalanceReload] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [mutationId, setMutationId] = useState<string | null>(null)
  const [mutationError, setMutationError] = useState('')

  useEffect(() => {
    let active = true
    if (!account) {
      setCosmetics([])
      setSelectedId(null)
      setLoading(false)
      setError('')
      setMutationError('')
      return () => {
        active = false
      }
    }

    setLoading(true)
    setError('')
    window.launcher.cosmetics
      .getWardrobe()
      .then((result) => {
        if (!active) return
        if (!result.ok) {
          setError(result.error)
          setCosmetics([])
          return
        }
        setCosmetics(result.cosmetics)
        setSelectedId((previous) =>
          result.cosmetics.some((cosmetic) => cosmetic.id === previous)
            ? previous
            : result.cosmetics[0]?.id ?? null
        )
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(errorText(reason))
        setCosmetics([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [account?.uuid, refreshKey])

  useEffect(() => {
    let active = true
    if (!account) {
      setMinecraftCapes([])
      setEquippedMinecraftCapeId(null)
      setMinecraftCapeError('')
      setMinecraftCapeLoading(false)
      return () => {
        active = false
      }
    }

    setMinecraftCapeLoading(true)
    setMinecraftCapeError('')
    window.launcher.cosmetics
      .getMinecraftCapes()
      .then((result) => {
        if (!active) return
        if (!result.ok) {
          setMinecraftCapeError(result.error)
          setMinecraftCapes([])
          setEquippedMinecraftCapeId(null)
          return
        }
        setMinecraftCapes(result.capes)
        setEquippedMinecraftCapeId(result.equippedCapeId)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setMinecraftCapeError(errorText(reason))
        setMinecraftCapes([])
        setEquippedMinecraftCapeId(null)
      })
      .finally(() => {
        if (active) setMinecraftCapeLoading(false)
      })

    return () => {
      active = false
    }
  }, [account?.uuid, refreshKey])

  useEffect(() => {
    let active = true
    if (!account) {
      setSkins([])
      setOutfits([])
      setSelectedSkinId(null)
      setSelectedOutfitId(null)
      setSkinLoading(false)
      setOutfitLoading(false)
      setLibraryError('')
      return () => {
        active = false
      }
    }

    setSkinLoading(true)
    setOutfitLoading(true)
    setLibraryError('')
    Promise.all([window.launcher.cosmetics.getSkins(), window.launcher.cosmetics.getOutfits()])
      .then(([skinResult, outfitResult]) => {
        if (!active) return
        if (!skinResult.ok) {
          setLibraryError(skinResult.error)
          setSkins([])
        } else {
          setSkins(skinResult.skins)
          setSelectedSkinId((previous) =>
            skinResult.skins.some((skin) => skin.id === previous) ? previous : skinResult.skins[0]?.id ?? null
          )
        }
        if (!outfitResult.ok) {
          setLibraryError((previous) => previous || outfitResult.error)
          setOutfits([])
        } else {
          setOutfits(outfitResult.outfits)
          setSelectedOutfitId((previous) =>
            outfitResult.outfits.some((outfit) => outfit.id === previous)
              ? previous
              : outfitResult.outfits[0]?.id ?? null
          )
        }
      })
      .catch((reason: unknown) => {
        if (!active) return
        setLibraryError(errorText(reason))
        setSkins([])
        setOutfits([])
      })
      .finally(() => {
        if (active) {
          setSkinLoading(false)
          setOutfitLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [account?.uuid, refreshKey])

  useEffect(() => {
    let active = true
    setBoltBalance(null)
    setBalanceError('')
    if (!account) return () => {
      active = false
    }

    window.launcher.cosmetics
      .getBalance()
      .then((result) => {
        if (!active) return
        if (result.ok) {
          setBoltBalance(result.balance)
        } else {
          setBalanceError(result.error)
        }
      })
      .catch((error: unknown) => {
        if (active) setBalanceError(errorText(error))
      })

    return () => {
      active = false
    }
  }, [account?.uuid, refreshKey])

  useEffect(() => {
    setShowBalanceReload(false)
    if (!account || boltBalance !== null) return

    const timer = window.setTimeout(() => setShowBalanceReload(true), 15_000)
    return () => window.clearTimeout(timer)
  }, [account?.uuid, boltBalance, refreshKey])

  const minecraftCapeCards: CapeDisplayEntry[] = minecraftCapes.map((cape) => ({
    id: `minecraft-${cape.id}`,
    slot: 'cape',
    assetUrl: cape.assetUrl,
    equipped: cape.id === equippedMinecraftCapeId,
    source: 'minecraft',
    name: cape.name,
    minecraftCape: cape
  }))
  const boltCapeCards: CapeDisplayEntry[] = cosmetics
    .filter((cosmetic) => cosmetic.slot === 'cape')
    .map((cosmetic) => ({
      ...cosmetic,
      slot: 'cape' as const,
      source: 'bolt',
      name: cosmeticName(cosmetic.id),
      cosmetic
    }))
  const boltWingCards: CapeDisplayEntry[] = cosmetics
    .filter((cosmetic) => cosmetic.slot === 'wings')
    .map((cosmetic) => ({
      ...cosmetic,
      slot: 'wings' as const,
      source: 'bolt',
      name: cosmeticName(cosmetic.id),
      cosmetic
    }))
  const boltPetCards: CapeDisplayEntry[] = cosmetics
    .filter((cosmetic) => cosmetic.slot === 'pet')
    .map((cosmetic) => ({
      ...cosmetic,
      slot: 'pet' as const,
      source: 'bolt',
      name: cosmeticName(cosmetic.id),
      cosmetic
    }))
  const equippedMinecraftCape = minecraftCapes.find((cape) => cape.id === equippedMinecraftCapeId)
  const minecraftPreviewCape: EquippedCosmetic | null = equippedMinecraftCape
    ? { id: `minecraft-${equippedMinecraftCape.id}`, slot: 'cape', assetUrl: equippedMinecraftCape.assetUrl }
    : null
  const visibleCosmetics: CapeDisplayEntry[] =
    activeTab === 'equipped'
      ? [
          ...boltCapeCards.filter((cosmetic) => cosmetic.equipped),
          ...boltWingCards.filter((cosmetic) => cosmetic.equipped),
          ...boltPetCards.filter((cosmetic) => cosmetic.equipped),
          ...minecraftCapeCards.filter((cosmetic) => cosmetic.equipped)
        ]
      : activeTab === 'capes'
        ? [...boltCapeCards, ...minecraftCapeCards]
        : activeTab === 'wings'
          ? boltWingCards
          : activeTab === 'pets'
            ? boltPetCards
        : []
  const selected = visibleCosmetics.find((cosmetic) => cosmetic.id === selectedId) ?? visibleCosmetics[0]
  const selectedSkin = skins.find((skin) => skin.id === selectedSkinId)
  const selectedOutfit = outfits.find((outfit) => outfit.id === selectedOutfitId)
  const equippedCosmetics = cosmetics.filter((cosmetic) => cosmetic.equipped)
  const equippedCount = equippedCosmetics.length + (equippedMinecraftCape ? 1 : 0)
  const previewSkin = activeTab === 'skins' ? selectedSkin : undefined
  const previewOutfitSkin =
    activeTab === 'outfits' && selectedOutfit
      ? skins.find((skin) => skin.id === selectedOutfit.skinId)
      : undefined
  const previewOutfitCape =
    activeTab === 'outfits' && selectedOutfit?.capeId
      ? cosmetics.find((cosmetic) => cosmetic.id === selectedOutfit.capeId)
      : undefined
  const previewOutfitWings =
    activeTab === 'outfits' && selectedOutfit?.wingsId
      ? cosmetics.find((cosmetic) => cosmetic.id === selectedOutfit.wingsId)
      : undefined
  const previewAccount =
    account && (previewSkin || previewOutfitSkin || selectedOutfit?.skinUrl)
      ? {
          ...account,
          skinUrl: previewSkin?.dataUrl ?? previewOutfitSkin?.dataUrl ?? selectedOutfit?.skinUrl ?? account.skinUrl,
          skinModel: previewSkin?.model ?? previewOutfitSkin?.model ?? selectedOutfit?.skinModel ?? account.skinModel
        }
      : account
  const previewCosmetics =
    activeTab === 'outfits' && selectedOutfit
      ? [previewOutfitCape, previewOutfitWings].filter((cosmetic): cosmetic is OwnedCosmetic => !!cosmetic)
      : [...equippedCosmetics, ...(minecraftPreviewCape ? [minecraftPreviewCape] : [])]
  async function toggleCosmetic(cosmetic: CapeDisplayEntry) {
    if (mutationId || !account) return
    setMutationId(cosmetic.id)
    setMutationError('')
    try {
      const result = cosmetic.source === 'minecraft'
        ? await window.launcher.cosmetics.setMinecraftCape(cosmetic.equipped ? null : cosmetic.minecraftCape ?? null)
        : cosmetic.equipped
          ? await window.launcher.cosmetics.unequip(cosmetic.cosmetic?.id ?? cosmetic.id)
          : await window.launcher.cosmetics.equip(cosmetic.cosmetic?.id ?? cosmetic.id)
      if (!result.ok) {
        setMutationError(result.error)
        return
      }
      setRefreshKey((key) => key + 1)
    } catch (reason: unknown) {
      setMutationError(errorText(reason))
    } finally {
      setMutationId(null)
    }
  }

  function currentAppearance(): OutfitAppearance {
    const savedSkin = skins.find((skin) => skin.textureUrl && skin.textureUrl === account?.skinUrl)
    const cape = equippedCosmetics.find((cosmetic) => cosmetic.slot === 'cape')
    return {
      skinId: savedSkin?.id ?? null,
      skinUrl: account?.skinUrl ?? null,
      skinModel: account?.skinModel ?? null,
      capeId: cape?.id ?? null,
      wingsId: equippedCosmetics.find((cosmetic) => cosmetic.slot === 'wings')?.id ?? null
    }
  }

  async function uploadSkin() {
    if (libraryAction) return
    setLibraryAction('upload')
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.uploadSkin(skinModel)
      if (result.ok) {
        setSkins((previous) => [result.skin, ...previous])
        setSelectedSkinId(result.skin.id)
      } else if (!result.cancelled) {
        setLibraryError(result.error)
      }
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function applySkin(skin: SavedSkin) {
    if (libraryAction) return
    setLibraryAction(skin.id)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.applySkin(skin.id)
      if (!result.ok) {
        if (result.account) {
          onAccountUpdate(result.account)
          setRefreshKey((key) => key + 1)
        }
        setLibraryError(result.error)
        return
      }
      onAccountUpdate(result.account)
      setSkins((previous) =>
        previous.map((entry) =>
          entry.id === skin.id ? { ...entry, textureUrl: result.account.skinUrl } : entry
        )
      )
      setRefreshKey((key) => key + 1)
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function deleteSkin(skin: SavedSkin) {
    if (libraryAction) return
    setLibraryAction(skin.id)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.deleteSkin(skin.id)
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }
      setSkins((previous) => previous.filter((entry) => entry.id !== skin.id))
      setOutfits((previous) =>
        previous.map((outfit) => (outfit.skinId === skin.id ? { ...outfit, skinId: null } : outfit))
      )
      setSelectedSkinId((previous) => (previous === skin.id ? null : previous))
      setRefreshKey((key) => key + 1)
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function saveCurrentOutfit() {
    if (libraryAction) return
    setLibraryAction('save-outfit')
    setLibraryError('')
    try {
      const name = outfitName.trim() || `Outfit ${outfits.length + 1}`
      const result = await window.launcher.cosmetics.saveOutfit(name, currentAppearance())
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }
      setOutfits((previous) => [result.outfit, ...previous])
      setSelectedOutfitId(result.outfit.id)
      setOutfitName('')
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function updateSavedOutfit(outfit: SavedOutfit) {
    if (libraryAction) return
    setLibraryAction(outfit.id)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.updateOutfit(outfit.id, currentAppearance())
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }
      setOutfits((previous) => previous.map((entry) => (entry.id === outfit.id ? result.outfit : entry)))
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function renameSavedOutfit(outfit: SavedOutfit) {
    if (libraryAction) return
    setLibraryAction(`rename:${outfit.id}`)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.renameOutfit(outfit.id, editingOutfitName)
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }
      setOutfits((previous) => previous.map((entry) => (entry.id === outfit.id ? result.outfit : entry)))
      setEditingOutfitId(null)
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function applyOutfit(outfit: SavedOutfit) {
    if (libraryAction) return
    setLibraryAction(outfit.id)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.applyOutfit(outfit.id)
      if (result.account) onAccountUpdate(result.account)
      if (!result.ok) {
        setLibraryError(result.error)
        setRefreshKey((key) => key + 1)
        return
      }
      setRefreshKey((key) => key + 1)
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  async function deleteOutfit(outfit: SavedOutfit) {
    if (libraryAction) return
    setLibraryAction(outfit.id)
    setLibraryError('')
    try {
      const result = await window.launcher.cosmetics.deleteOutfit(outfit.id)
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }
      setOutfits((previous) => previous.filter((entry) => entry.id !== outfit.id))
      setSelectedOutfitId((previous) => (previous === outfit.id ? null : previous))
      setEditingOutfitId((previous) => (previous === outfit.id ? null : previous))
    } catch (reason: unknown) {
      setLibraryError(errorText(reason))
    } finally {
      setLibraryAction(null)
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[132px_minmax(280px,1fr)_260px]">
      <aside className="border-r border-line px-3 py-6">
        <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-brass/60">Wardrobe</p>
        <button
          type="button"
          aria-current={activeTab === 'equipped' ? 'page' : undefined}
          onClick={() => setActiveTab('equipped')}
          className={`mt-4 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs font-medium transition-colors ${
            activeTab === 'equipped'
              ? 'border-brass/25 bg-brass/10 text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Equipped
          <span className="rounded-full bg-brass/15 px-1.5 py-0.5 text-[10px]">{equippedCount}</span>
        </button>
        <button
          type="button"
          aria-current={activeTab === 'capes' ? 'page' : undefined}
          onClick={() => setActiveTab('capes')}
          className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs transition-colors ${
            activeTab === 'capes'
              ? 'border-brass/25 bg-brass/10 font-medium text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Capes
          <span className="rounded-full bg-raised px-1.5 py-0.5 text-[10px]">
            {cosmetics.filter((cosmetic) => cosmetic.slot === 'cape').length + minecraftCapes.length}
          </span>
        </button>
        <button
          type="button"
          aria-current={activeTab === 'skins' ? 'page' : undefined}
          onClick={() => setActiveTab('skins')}
          className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs transition-colors ${
            activeTab === 'skins'
              ? 'border-brass/25 bg-brass/10 font-medium text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Skins
          <span className="rounded-full bg-raised px-1.5 py-0.5 text-[10px]">{skins.length}</span>
        </button>
        <button
          type="button"
          aria-current={activeTab === 'wings' ? 'page' : undefined}
          onClick={() => setActiveTab('wings')}
          className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs transition-colors ${
            activeTab === 'wings'
              ? 'border-brass/25 bg-brass/10 font-medium text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Wings
          <span className="rounded-full bg-raised px-1.5 py-0.5 text-[10px]">{boltWingCards.length}</span>
        </button>
        <button
          type="button"
          aria-current={activeTab === 'pets' ? 'page' : undefined}
          onClick={() => setActiveTab('pets')}
          className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs transition-colors ${
            activeTab === 'pets'
              ? 'border-brass/25 bg-brass/10 font-medium text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Pets
          <span className="rounded-full bg-raised px-1.5 py-0.5 text-[10px]">{boltPetCards.length}</span>
        </button>
        <button
          type="button"
          aria-current={activeTab === 'outfits' ? 'page' : undefined}
          onClick={() => setActiveTab('outfits')}
          className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2.5 text-left text-xs transition-colors ${
            activeTab === 'outfits'
              ? 'border-brass/25 bg-brass/10 font-medium text-brass'
              : 'border-transparent text-mute hover:border-line hover:bg-panel/60 hover:text-snow'
          }`}
        >
          Outfits
          <span className="rounded-full bg-raised px-1.5 py-0.5 text-[10px]">{outfits.length}</span>
        </button>
        <div className="mx-2 my-5 h-px bg-line" />
        <p className="px-2 text-[11px] leading-relaxed text-mute">Manage Bolt capes, wings, pets, and your Minecraft cape collection.</p>
      </aside>

      <section className="min-w-0 overflow-y-auto px-5 py-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brass/60">Bolt Client</p>
            <h1 className="mt-1 font-display text-2xl font-semibold">Cosmetics</h1>
            <p className="mt-1 text-xs text-mute">Your collection and equipped look, all in one place.</p>
          </div>
          <div className="flex items-center gap-2">
            {account && (
              <div
                title={balanceError || 'Your saved Bolt balance'}
                aria-label={
                  balanceError
                    ? `Bolt balance unavailable: ${balanceError}`
                    : `Bolt balance: ${boltBalance === null ? 'loading' : boltBalance}`
                }
                className="flex h-9 items-center gap-1.5 rounded-lg border border-brass/20 bg-brass/5 px-2.5 text-brass"
              >
                <BoltSymbol />
                <span aria-live="polite" className="min-w-5 text-right text-xs font-semibold tabular-nums">
                  {balanceError ? '—' : boltBalance === null ? '…' : new Intl.NumberFormat().format(boltBalance)}
                </span>
              </div>
            )}
            {account && boltBalance === null && showBalanceReload && (
              <button
                type="button"
                aria-label="Reload cosmetics and Bolt balance"
                title="Reload"
                onClick={() => {
                  setBoltBalance(null)
                  setBalanceError('')
                  setShowBalanceReload(false)
                  setRefreshKey((key) => key + 1)
                }}
                className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-panel text-mute transition-colors hover:border-brass/40 hover:text-brass"
              >
                <svg viewBox="0 0 24 24" className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M20 7v5h-5M4 17v-5h5" />
                  <path d="M5.5 9a7 7 0 0 1 11.6-2L20 12M4 12l2.9 5a7 7 0 0 0 11.6-2" />
                </svg>
              </button>
            )}
          </div>
        </div>
        {balanceError && account && (
          <p role="alert" className="mt-2 text-right text-[11px] text-red-300">
            Couldn’t load Bolts balance: {balanceError}
          </p>
        )}

        {!account ? (
          <div className="mt-7 rounded-xl border border-line bg-panel/70 p-5">
            <h2 className="font-display text-lg font-semibold">Sign in to view your wardrobe</h2>
            <p className="mt-2 text-sm text-mute">Choose capes for Bolt Client. Minecraft cape choices here do not change your Minecraft profile.</p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-4 rounded-lg bg-gradient-to-b from-accent to-copper px-4 py-2 text-sm font-semibold text-ink hover:brightness-110"
            >
              Sign in
            </button>
          </div>
        ) : activeTab === 'skins' ? (
          <div className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Saved skins</h2>
                <p className="mt-1 text-xs text-mute">Upload PNG skins, preview them in 3D, and wear one on your account.</p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-mute">
                  Model
                  <select
                    value={skinModel}
                    onChange={(event) => setSkinModel(event.target.value as SkinModel)}
                    className="ml-2 rounded-lg border border-line bg-panel px-2 py-2 text-xs text-snow"
                  >
                    <option value="classic">Classic</option>
                    <option value="slim">Slim</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={libraryAction !== null}
                  onClick={() => void uploadSkin()}
                  className="rounded-lg bg-gradient-to-b from-accent to-copper px-3 py-2 text-xs font-semibold text-ink hover:brightness-110 disabled:opacity-50"
                >
                  {libraryAction === 'upload' ? 'Choosing…' : 'Upload skin'}
                </button>
              </div>
            </div>
            {libraryError && (
              <p role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-950/20 px-3 py-2 text-xs text-red-200">
                {libraryError}
              </p>
            )}
            {skinLoading ? (
              <div className="mt-5 grid animate-pulse grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="aspect-[1.65] rounded-xl bg-panel" />
                <div className="aspect-[1.65] rounded-xl bg-panel" />
              </div>
            ) : skins.length ? (
              <div className="mt-5 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
                {skins.map((skin) => (
                  <article
                    key={skin.id}
                    className={`overflow-hidden rounded-xl border bg-panel/70 ${
                      selectedSkinId === skin.id ? 'border-brass/45' : 'border-line'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={selectedSkinId === skin.id}
                      onClick={() => setSelectedSkinId(skin.id)}
                      className="w-full text-left"
                    >
                      <AvatarArtwork
                        cacheKey={`skin:${skin.id}`}
                        skinUrl={skin.dataUrl}
                        skinModel={skin.model}
                        label="Skin"
                      />
                      <div className="px-4 py-3">
                        <h3 className="truncate font-display text-base font-semibold">{skin.name}</h3>
                        <p className="mt-0.5 text-[11px] capitalize text-mute">{skin.model} model</p>
                      </div>
                    </button>
                    <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5">
                      <button
                        type="button"
                        disabled={libraryAction !== null}
                        onClick={() => void applySkin(skin)}
                        className="rounded-lg bg-gradient-to-b from-accent to-copper px-3 py-2 text-xs font-semibold text-ink hover:brightness-110 disabled:opacity-50"
                      >
                        {libraryAction === skin.id ? 'Applying…' : 'Wear skin'}
                      </button>
                      <button
                        type="button"
                        disabled={libraryAction !== null}
                        onClick={() => void deleteSkin(skin)}
                        className="rounded-lg border border-line px-3 py-2 text-xs text-mute hover:border-red-400/40 hover:text-red-200 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-line bg-panel/35 px-5 py-10 text-center">
                <h3 className="font-display text-lg font-semibold">No saved skins yet</h3>
                <p className="mt-1 text-sm text-mute">Upload a 64 × 64 PNG skin to build your collection.</p>
              </div>
            )}
          </div>
        ) : activeTab === 'outfits' ? (
          <div className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Saved outfits</h2>
                <p className="mt-1 text-xs text-mute">Save your current skin, cape, and wings together, with a 3D preview.</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  aria-label="New outfit name"
                  value={outfitName}
                  onChange={(event) => setOutfitName(event.target.value)}
                  placeholder={`Outfit ${outfits.length + 1}`}
                  maxLength={48}
                  className="w-36 rounded-lg border border-line bg-panel px-3 py-2 text-xs text-snow placeholder:text-mute/60"
                />
                <button
                  type="button"
                  disabled={libraryAction !== null}
                  onClick={() => void saveCurrentOutfit()}
                  className="rounded-lg bg-gradient-to-b from-accent to-copper px-3 py-2 text-xs font-semibold text-ink hover:brightness-110 disabled:opacity-50"
                >
                  {libraryAction === 'save-outfit' ? 'Saving…' : 'Save outfit'}
                </button>
              </div>
            </div>
            {libraryError && (
              <p role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-950/20 px-3 py-2 text-xs text-red-200">
                {libraryError}
              </p>
            )}
            {outfitLoading ? (
              <div className="mt-5 grid animate-pulse grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="aspect-[1.65] rounded-xl bg-panel" />
                <div className="aspect-[1.65] rounded-xl bg-panel" />
              </div>
            ) : outfits.length ? (
              <div className="mt-5 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
                {outfits.map((outfit) => {
                  const outfitSkin = skins.find((skin) => skin.id === outfit.skinId)
                  const outfitCape = outfit.capeId
                    ? cosmetics.find((cosmetic) => cosmetic.id === outfit.capeId)
                    : undefined
                  const outfitWings = outfit.wingsId
                    ? cosmetics.find((cosmetic) => cosmetic.id === outfit.wingsId)
                    : undefined
                  return (
                    <article
                      key={outfit.id}
                      className={`overflow-hidden rounded-xl border bg-panel/70 ${
                        selectedOutfitId === outfit.id ? 'border-brass/45' : 'border-line'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Preview outfit ${outfit.name}`}
                        aria-pressed={selectedOutfitId === outfit.id}
                        onClick={() => setSelectedOutfitId(outfit.id)}
                        className="w-full text-left"
                      >
                        <AvatarArtwork
                          cacheKey={`outfit:${outfit.id}:${outfit.updatedAt}`}
                          skinUrl={outfitSkin?.dataUrl ?? outfit.skinUrl ?? undefined}
                          skinModel={outfitSkin?.model ?? outfit.skinModel ?? account?.skinModel}
                          capeUrl={outfitCape?.assetUrl}
                          wings={!!outfitWings}
                          label="Outfit"
                        />
                      </button>
                      <div className="px-4 py-3">
                        {editingOutfitId === outfit.id ? (
                          <div>
                            <input
                              autoFocus
                              aria-label="Rename outfit"
                              value={editingOutfitName}
                              maxLength={48}
                              onChange={(event) => setEditingOutfitName(event.target.value)}
                              onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()
                                  void renameSavedOutfit(outfit)
                                } else if (event.key === 'Escape') {
                                  setEditingOutfitId(null)
                                }
                              }}
                              className="w-full rounded-md border border-brass/40 bg-ink px-2 py-1 font-display text-base font-semibold text-snow outline-none focus:border-brass"
                            />
                            <div className="mt-2 flex gap-2">
                              <button
                                type="button"
                                disabled={libraryAction !== null}
                                onClick={() => void renameSavedOutfit(outfit)}
                                className="rounded-md bg-brass/15 px-2.5 py-1 text-[11px] font-medium text-brass hover:bg-brass/25 disabled:opacity-50"
                              >
                                {libraryAction === `rename:${outfit.id}` ? 'Saving…' : 'Save name'}
                              </button>
                              <button
                                type="button"
                                disabled={libraryAction !== null}
                                onClick={() => setEditingOutfitId(null)}
                                className="rounded-md px-2.5 py-1 text-[11px] text-mute hover:text-snow disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            title="Click to rename outfit"
                            onClick={() => {
                              setSelectedOutfitId(outfit.id)
                              setEditingOutfitId(outfit.id)
                              setEditingOutfitName(outfit.name)
                              setLibraryError('')
                            }}
                            className="block max-w-full text-left"
                          >
                            <h3 className="truncate font-display text-base font-semibold underline decoration-brass/50 underline-offset-4 hover:decoration-brass">
                              {outfit.name}
                            </h3>
                          </button>
                        )}
                      </div>
                      <div className="flex flex-col gap-2 border-t border-line px-3 py-2.5">
                        <button
                          type="button"
                          disabled={libraryAction !== null}
                          onClick={() => void applyOutfit(outfit)}
                          className="w-full rounded-lg bg-gradient-to-b from-accent to-copper px-3 py-2 text-xs font-semibold text-ink hover:brightness-110 disabled:opacity-50"
                        >
                          {libraryAction === outfit.id ? 'Applying…' : 'Wear outfit'}
                        </button>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={libraryAction !== null}
                            onClick={() => void updateSavedOutfit(outfit)}
                            className="rounded-lg border border-line px-3 py-2 text-xs text-mute hover:border-brass/40 hover:text-brass disabled:opacity-50"
                          >
                            Update save
                          </button>
                          <button
                            type="button"
                            disabled={libraryAction !== null}
                            onClick={() => void deleteOutfit(outfit)}
                            className="rounded-lg border border-line px-3 py-2 text-xs text-mute hover:border-red-400/40 hover:text-red-200 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-line bg-panel/35 px-5 py-10 text-center">
                <h3 className="font-display text-lg font-semibold">No saved outfits yet</h3>
                <p className="mt-1 text-sm text-mute">Enter a name and save the skin and cape you’re wearing.</p>
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="mt-7 grid animate-pulse grid-cols-1 gap-3">
            <div className="aspect-[1.65] rounded-xl bg-panel" />
            <div className="h-4 w-2/3 rounded bg-panel" />
          </div>
        ) : error ? (
          <div role="alert" className="mt-7 rounded-xl border border-red-400/20 bg-red-950/20 p-5">
            <h2 className="font-medium text-red-200">Couldn’t load cosmetics</h2>
            <p className="mt-2 text-sm text-mute">{error}</p>
            <button
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              className="mt-4 rounded-lg border border-line bg-panel px-3 py-2 text-sm font-medium hover:border-brass/40"
            >
              Try again
            </button>
          </div>
        ) : selected ? (
          <div className="mt-6">
            {activeTab === 'capes' && (
              <p className="mb-3 text-xs text-mute">
                Capes equipped here appear only to players using Bolt Client. Your Minecraft profile cape stays unchanged.
              </p>
            )}
            {activeTab === 'wings' && (
              <p className="mb-3 text-xs text-mute">
                Mechanical wings appear on the backs of Bolt Client players who have them equipped.
              </p>
            )}
            {activeTab === 'pets' && (
              <p className="mb-3 text-xs text-mute">
                Pets perch on the heads of Bolt Client players who have them equipped.
              </p>
            )}
            {activeTab === 'capes' && minecraftCapeError && (
              <p role="alert" className="mb-3 rounded-lg border border-red-400/20 bg-red-950/20 px-3 py-2 text-xs text-red-200">
                Could not load your Minecraft capes: {minecraftCapeError}
              </p>
            )}
            <div className="grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
              {visibleCosmetics.map((cosmetic) => (
                <div
                  key={cosmetic.id}
                  className={`overflow-hidden rounded-xl border bg-panel/70 shadow-[0_10px_30px_rgba(0,0,0,0.18)] transition-colors ${
                    cosmetic.id === selected.id ? 'border-brass/45' : 'border-line'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={cosmetic.id === selected.id}
                    onClick={() => setSelectedId(cosmetic.id)}
                    className="group w-full text-left"
                  >
                    {cosmetic.slot === 'cape' ? (
                      <CapeArtwork assetUrl={cosmetic.assetUrl} skinModel={account?.skinModel} />
                    ) : cosmetic.slot === 'wings' ? (
                      <div className="relative grid aspect-[1.65] place-items-center overflow-hidden bg-gradient-to-br from-raised via-panel to-ink">
                        <div className="relative h-[210px] w-[112px] scale-[0.9]">
                          <MechanicalWings />
                        </div>
                      </div>
                    ) : cosmetic.slot === 'pet' ? (
                      <PetCardArtwork assetUrl={cosmetic.assetUrl} />
                    ) : (
                      <div className="grid aspect-[1.65] place-items-center bg-gradient-to-br from-raised via-panel to-ink">
                        <img src={cosmetic.assetUrl} alt="" className="max-h-32 max-w-full object-contain" />
                      </div>
                    )}
                    <div className="px-4 py-3.5">
                      <h2 className="truncate font-display text-lg font-semibold">{cosmetic.name}</h2>
                      <p className="mt-0.5 text-xs text-mute">
                        {cosmetic.source === 'minecraft'
                          ? 'Minecraft cape · Bolt Client only'
                          : cosmetic.slot === 'wings'
                            ? 'Bolt mechanical wings · Bolt Client only'
                            : cosmetic.slot === 'pet'
                              ? 'Bolt pet · Bolt Client only'
                              : 'Bolt cape · Bolt Client only'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                        cosmetic.equipped
                          ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
                          : 'border-line bg-raised text-mute'
                      }`}
                    >
                      {cosmetic.equipped ? 'Equipped' : 'Not equipped'}
                    </span>
                    <button
                      type="button"
                      disabled={mutationId !== null}
                      onClick={() => void toggleCosmetic(cosmetic)}
                      className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-50 ${
                        cosmetic.equipped
                          ? 'border border-line bg-panel text-mute hover:border-red-400/40 hover:text-red-200'
                          : 'bg-gradient-to-b from-accent to-copper text-ink hover:brightness-110'
                      }`}
                    >
                      {mutationId === cosmetic.id
                        ? cosmetic.equipped
                          ? 'Unequipping…'
                          : 'Equipping…'
                        : cosmetic.equipped
                          ? 'Unequip'
                          : 'Equip'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {mutationError && (
              <p role="alert" className="mt-3 text-xs text-red-300">
                {mutationError}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-7 rounded-xl border border-dashed border-line bg-panel/35 px-5 py-10 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-brass/20 bg-raised text-brass/65">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                <path d="m3 8 5 4 4-7 4 7 5-4-2 12H5L3 8Z" />
              </svg>
            </div>
            <h2 className="mt-4 font-display text-lg font-semibold">
              {activeTab === 'equipped'
                ? cosmetics.length > 0
                  ? 'Nothing equipped yet'
                  : 'Your wardrobe is empty'
                : activeTab === 'wings'
                  ? 'No wings in your collection'
                : activeTab === 'pets'
                  ? 'No pets in your collection'
                : minecraftCapeLoading
                  ? 'Loading your Minecraft capes…'
                : 'No capes in your collection'}
            </h2>
            <p className="mx-auto mt-1 max-w-xs text-sm text-mute">
              {activeTab === 'equipped'
                ? cosmetics.length > 0
                  ? 'Choose Capes to browse your collection and equip one.'
                  : 'Cosmetics owned by your Minecraft account will show up here.'
                : activeTab === 'wings'
                  ? 'Mechanical wings owned by your Minecraft account will show up here.'
                : activeTab === 'pets'
                  ? 'Pets owned by your Minecraft account will show up here.'
                : minecraftCapeError
                  ? minecraftCapeError
                  : 'Capes owned by your Minecraft account will show up here.'}
            </p>
          </div>
        )}
      </section>

      <aside className="flex min-h-0 flex-col border-l border-line bg-ink/25 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brass/60">Preview</p>
            <h2 className="mt-1 font-display text-base font-semibold">Your player</h2>
          </div>
        </div>
        {account ? (
          <>
            <div className="mt-4">
              <PlayerPreview account={previewAccount ?? account} cosmetics={previewCosmetics} />
            </div>
            <p className="mt-3 truncate text-center text-sm font-medium">{account.name}</p>
            <p className="mt-1 text-center text-[11px] text-mute">
              {activeTab === 'skins'
                ? selectedSkin?.name ?? 'No saved skin selected'
                : activeTab === 'outfits'
                  ? selectedOutfit?.name ?? 'No saved outfit selected'
                  : selected
                    ? selected.name
                    : 'No equipped cosmetics'}
            </p>
          </>
        ) : (
          <div className="mt-4 grid min-h-0 flex-1 place-items-center rounded-xl border border-line bg-panel/40 text-center text-sm text-mute">
            Sign in to preview your player.
          </div>
        )}
      </aside>
    </div>
  )
}
