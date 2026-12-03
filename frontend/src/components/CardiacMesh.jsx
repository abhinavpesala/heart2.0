import React, { useRef, useMemo, useState, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html, Line, useGLTF, Center, Environment } from '@react-three/drei';
import * as THREE from 'three';

function getVesselColor(pct) {
  if (pct >= 75) return '#ff2a3c';
  if (pct >= 45) return '#f5c542';
  return '#38bdf8';
}

function createTaperingTube(points, rStart, rEnd, tubularSegments = 48, radialSegments = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const ringCount = tubularSegments + 1;
  const vertsPerRing = radialSegments + 1;

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    for (let j = 0; j < vertsPerRing; j++) {
      const idx = i * vertsPerRing + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * radius, center.y + vy * radius, center.z + vz * radius);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function CoronaryOverlayTrees({ vessels, selectedVessel, onSelectVessel }) {
  const trees = useMemo(
    () => ({
      LAD: [
        {
          rStart: 0.036,
          rEnd: 0.009,
          points: [
            [0.26, 0.82, 0.48],
            [0.28, 0.42, 0.88],
            [0.34, -0.1, 0.98],
            [0.42, -0.68, 0.82],
            [0.44, -1.16, 0.46],
          ],
        },
        {
          rStart: 0.022,
          rEnd: 0.006,
          points: [
            [0.28, 0.45, 0.87],
            [0.54, 0.16, 0.84],
            [0.7, -0.28, 0.68],
          ],
        },
        {
          rStart: 0.019,
          rEnd: 0.006,
          points: [
            [0.33, 0.02, 0.97],
            [0.58, -0.34, 0.82],
            [0.72, -0.76, 0.58],
          ],
        },
      ],
      LCX: [
        {
          rStart: 0.032,
          rEnd: 0.009,
          points: [
            [0.28, 0.8, 0.46],
            [0.68, 0.66, 0.44],
            [0.98, 0.34, 0.22],
            [1.06, -0.08, -0.08],
            [0.92, -0.52, -0.44],
          ],
        },
        {
          rStart: 0.021,
          rEnd: 0.006,
          points: [
            [0.72, 0.62, 0.42],
            [0.88, 0.16, 0.48],
            [0.94, -0.38, 0.38],
          ],
        },
      ],
      RCA: [
        {
          rStart: 0.034,
          rEnd: 0.009,
          points: [
            [-0.22, 0.78, 0.56],
            [-0.64, 0.56, 0.64],
            [-0.92, 0.16, 0.54],
            [-0.96, -0.34, 0.36],
            [-0.72, -0.78, -0.18],
            [-0.26, -0.96, -0.56],
          ],
        },
        {
          rStart: 0.02,
          rEnd: 0.006,
          points: [
            [-0.62, 0.54, 0.65],
            [-0.46, 0.12, 0.86],
            [-0.3, -0.38, 0.91],
          ],
        },
      ],
    }),
    []
  );

  return (
    <group>
      {(['LAD', 'LCX', 'RCA']).map((vessel) => {
        const pct = vessels[vessel] ?? 0;
        const color = getVesselColor(pct);
        const isSelected = selectedVessel === vessel;

        return (
          <group
            key={vessel}
            onClick={(e) => {
              e.stopPropagation();
              onSelectVessel(vessel);
            }}
          >
            {trees[vessel].map((branch, idx) => {
              const geo = createTaperingTube(branch.points, branch.rStart, branch.rEnd);
              return (
                <mesh key={idx} geometry={geo}>
                  <meshStandardMaterial
                    color={color}
                    emissive={color}
                    emissiveIntensity={isSelected ? 0.95 : pct >= 75 ? 0.65 : 0.35}
                    roughness={0.25}
                    metalness={0.1}
                  />
                </mesh>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

function VesselCallouts({ vessels, selectedVessel, onSelectVessel }) {
  const badgeStyle = (vessel, pct) => {
    const active = selectedVessel === vessel;
    const border =
      pct >= 75
        ? 'border-rose-400/80 shadow-[0_0_16px_rgba(244,63,94,0.4)]'
        : pct >= 45
        ? 'border-amber-300/80 shadow-[0_0_14px_rgba(245,197,66,0.3)]'
        : 'border-sky-400/80 shadow-[0_0_14px_rgba(56,189,248,0.3)]';
    const text = pct >= 75 ? 'text-rose-200' : pct >= 45 ? 'text-amber-200' : 'text-sky-200';
    return `px-2.5 py-1 rounded-lg bg-slate-900/85 backdrop-blur-md border ${border} ${
      active ? 'ring-2 ring-white/70 scale-105' : ''
    } text-xs font-semibold cursor-pointer whitespace-nowrap transition-transform ${text}`;
  };

  return (
    <>
      <Line points={[[0.3, 0.55, 0.82], [1.18, 0.85, 0.65]]} color="#cbd5e1" lineWidth={1} transparent opacity={0.75} />
      <Line points={[[0.92, 0.28, 0.34], [1.32, 0.28, 0.34]]} color="#cbd5e1" lineWidth={1} transparent opacity={0.75} />
      <Line points={[[-0.84, -0.25, 0.52], [-1.32, -0.45, 0.52]]} color="#cbd5e1" lineWidth={1} transparent opacity={0.75} />

      <Html position={[1.22, 0.86, 0.65]} center distanceFactor={6}>
        <button type="button" onClick={() => onSelectVessel('LAD')} className={badgeStyle('LAD', vessels.LAD ?? 0)}>
          LAD {vessels.LAD ?? 0}%
        </button>
      </Html>
      <Html position={[1.36, 0.28, 0.34]} center distanceFactor={6}>
        <button type="button" onClick={() => onSelectVessel('LCX')} className={badgeStyle('LCX', vessels.LCX ?? 0)}>
          LCX {vessels.LCX ?? 0}%
        </button>
      </Html>
      <Html position={[-1.36, -0.46, 0.52]} center distanceFactor={6}>
        <button type="button" onClick={() => onSelectVessel('RCA')} className={badgeStyle('RCA', vessels.RCA ?? 0)}>
          RCA {vessels.RCA ?? 0}%
        </button>
      </Html>
    </>
  );
}

function RealGLBHeart({ vessels, xrayMode, showLabels, selectedVessel, onSelectVessel }) {
  const { scene } = useGLTF('/VH_M_Heart.glb');

  const { clonedScene, normalizedScale } = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((child) => {
      if (!child.isMesh) return;
      const name = (child.name || '').toLowerCase();
      child.material = child.material.clone();

      if (name.includes('lad') || name.includes('anterior_interventricular')) {
        const c = new THREE.Color(getVesselColor(vessels.LAD ?? 0));
        child.material.color = c;
        child.material.emissive = c;
        child.material.emissiveIntensity = 0.55;
      } else if (name.includes('circumflex') || name.includes('lcx')) {
        const c = new THREE.Color(getVesselColor(vessels.LCX ?? 0));
        child.material.color = c;
        child.material.emissive = c;
        child.material.emissiveIntensity = 0.55;
      } else if (name.includes('right_coronary') || name.includes('rca')) {
        const c = new THREE.Color(getVesselColor(vessels.RCA ?? 0));
        child.material.color = c;
        child.material.emissive = c;
        child.material.emissiveIntensity = 0.55;
      } else {
        child.material.transparent = xrayMode;
        child.material.opacity = xrayMode ? 0.28 : 1.0;
        child.material.depthWrite = !xrayMode;
      }
    });

    // Auto-scale NIH Visible Human millimeter/meter units to fit comfortably inside the 3D stage
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const scale = 2.6 / maxDim;

    return { clonedScene: clone, normalizedScale: scale };
  }, [scene, vessels.LAD, vessels.LCX, vessels.RCA, xrayMode]);

  return (
    <group>
      <Center>
        <primitive object={clonedScene} scale={normalizedScale} />
      </Center>
      <CoronaryOverlayTrees
        vessels={vessels}
        selectedVessel={selectedVessel}
        onSelectVessel={onSelectVessel}
      />
      {showLabels && (
        <VesselCallouts
          vessels={vessels}
          selectedVessel={selectedVessel}
          onSelectVessel={onSelectVessel}
        />
      )}
    </group>
  );
}

function BeatingWrapper({ pulseRate, children }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const freq = (pulseRate || 72) / 60;
    const phase = (clock.getElapsedTime() * freq) % 1;
    const lub = Math.exp(-Math.pow((phase - 0.12) * 14, 2)) * 0.028;
    const dub = Math.exp(-Math.pow((phase - 0.28) * 18, 2)) * 0.014;
    const s = 1 + lub + dub;
    ref.current.scale.set(s, s, s);
  });
  return <group ref={ref}>{children}</group>;
}

export default function CardiacMesh({ vessels, pulseRate, selectedVessel, onSelectVessel }) {
  const [xrayMode, setXrayMode] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [hasGLB, setHasGLB] = useState(false);

  useEffect(() => {
    fetch('/VH_M_Heart.glb', { method: 'HEAD' })
      .then((res) =>
        setHasGLB(res.ok && !(res.headers.get('content-type') || '').includes('text/html'))
      )
      .catch(() => setHasGLB(false));
  }, []);

  return (
    <div className="w-full h-full relative">
     
      {/* Top MSD-Style Viewer Controls */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/80 backdrop-blur-md border border-sky-400/25 text-[11px]">
        <button
          type="button"
          onClick={() => setXrayMode((v) => !v)}
          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
            xrayMode
              ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {xrayMode ? 'X-Ray Muscle: ON' : 'X-Ray Muscle: OFF'}
        </button>

        <span className="text-slate-600">|</span>

        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
            showLabels
              ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {showLabels ? 'Labels: ON' : 'Labels: OFF'}
        </button>
      </div>

      <Canvas
        camera={{ position: [0, 0.15, 4.6], fov: 40 }}
        dpr={[1, 2]}
      >
        <ambientLight intensity={0.6} />

        <directionalLight
          position={[4, 5, 5]}
          intensity={1.8}
          color="#fff5f5"
        />

        <directionalLight
          position={[-4, 2, 3]}
          intensity={1.1}
          color="#7dd3fc"
        />

        <pointLight
          position={[0, -3, -3]}
          intensity={0.8}
          color="#38bdf8"
        />

        <BeatingWrapper pulseRate={pulseRate}>
          {hasGLB ? (
            <RealGLBHeart
              vessels={vessels}
              xrayMode={xrayMode}
              showLabels={showLabels}
              selectedVessel={selectedVessel}
              onSelectVessel={onSelectVessel}
            />
          ) : (
            <group>
              <CoronaryOverlayTrees
                vessels={vessels}
                selectedVessel={selectedVessel}
                onSelectVessel={onSelectVessel}
              />

              {showLabels && (
                <VesselCallouts
                  vessels={vessels}
                  selectedVessel={selectedVessel}
                  onSelectVessel={onSelectVessel}
                />
              )}
            </group>
          )}
        </BeatingWrapper>

        <OrbitControls
          enableDamping
          dampingFactor={0.05}
          minDistance={2}
          maxDistance={8}
        />

        <Environment preset="city" />
      </Canvas>

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-2 rounded-lg bg-slate-900/80 border border-sky-400/20 text-slate-300 text-xs text-center whitespace-nowrap">
        {hasGLB
          ? 'Drag 360° to rotate – scroll to zoom – toggle X-Ray to inspect posterior vessels'
          : 'Upload VH_M_Heart.glb to frontend/public/ to mount full 3D anatomical mesh'}
      </div>
    </div>
  );
}
