import React, { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html, Line } from '@react-three/drei';
import * as THREE from 'three';

function createTissueTextures() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 12 + Math.random() * 28;
    const angle = -0.55 + (Math.random() - 0.5) * 0.45;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(215,215,215,0.14)' : 'rgba(55,55,55,0.16)';
    ctx.lineWidth = 0.8 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * len * 0.5,
      y + Math.sin(angle) * len * 0.5 + 3,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len
    );
    ctx.stroke();
  }

  const bumpMap = new THREE.CanvasTexture(canvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  return bumpMap;
}

function getVesselColor(pct) {
  if (pct >= 75) return '#ff2a3c';
  if (pct >= 45) return '#f5c542';
  return '#60c5ff';
}

function createTaperingTube(points, rStart, rEnd, tubularSegments = 44, radialSegments = 10) {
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

function VesselBranchNetwork({ branches, pct, isSelected, onClick }) {
  const color = getVesselColor(pct);
  const geometries = useMemo(
    () => branches.map((b) => createTaperingTube(b.points, b.rStart, b.rEnd)),
    [branches]
  );

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {geometries.map((geo, idx) => (
        <mesh key={idx} geometry={geo}>
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={isSelected ? 0.95 : pct >= 75 ? 0.65 : 0.35}
            roughness={0.28}
            metalness={0.08}
          />
        </mesh>
      ))}
    </group>
  );
}

function AnatomicalHeart({ vessels, pulseRate, selectedVessel, onSelectVessel }) {
  const heartRef = useRef();
  const bumpMap = useMemo(() => createTissueTextures(), []);

  const myocardiumGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(1.38, 72, 72);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const ny = (y + 1.38) / 2.76;
      const taper = 0.42 + 0.64 * Math.pow(ny, 0.65);
      x *= taper * 1.05;
      z *= taper * 0.88;
      y *= 1.18;

      x += (1 - ny) * 0.34;
      z += (1 - ny) * 0.14;

      const groove = Math.exp(-Math.pow((x - 0.15 * (1 - ny)) * 4.2, 2)) * (z > 0 ? -0.045 : 0);
      const tissueWave =
        Math.sin(x * 5.5 + y * 4.0) * 0.014 + Math.cos(y * 6.5 - z * 5.0) * 0.012;

      pos.setXYZ(i, x + groove, y + tissueWave, z + groove);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const greatVessels = useMemo(() => {
    const aortaArch = createTaperingTube(
      [
        [0.05, 1.05, 0.08],
        [-0.08, 1.65, 0.05],
        [-0.02, 2.08, -0.08],
        [0.24, 2.06, -0.25],
        [0.34, 1.55, -0.35],
      ],
      0.27,
      0.23,
      48,
      18
    );
    const branch1 = createTaperingTube(
      [
        [-0.04, 1.98, -0.04],
        [-0.12, 2.38, -0.02],
      ],
      0.085,
      0.072,
      16,
      12
    );
    const branch2 = createTaperingTube(
      [
        [0.08, 2.05, -0.11],
        [0.08, 2.44, -0.1],
      ],
      0.072,
      0.06,
      16,
      12
    );
    const branch3 = createTaperingTube(
      [
        [0.2, 2.04, -0.19],
        [0.25, 2.41, -0.2],
      ],
      0.072,
      0.06,
      16,
      12
    );
    const pulmonaryTrunk = createTaperingTube(
      [
        [0.18, 0.92, 0.34],
        [0.14, 1.38, 0.28],
        [0.38, 1.54, 0.14],
        [0.72, 1.48, 0.02],
      ],
      0.24,
      0.18,
      36,
      16
    );
    const pulmonaryLeft = createTaperingTube(
      [
        [0.15, 1.42, 0.25],
        [-0.25, 1.52, 0.12],
      ],
      0.17,
      0.14,
      20,
      14
    );
    const svc = createTaperingTube(
      [
        [-0.58, 0.95, -0.05],
        [-0.6, 1.65, -0.06],
        [-0.58, 2.25, -0.05],
      ],
      0.22,
      0.2,
      28,
      16
    );
    const pulmVeins = [
      createTaperingTube(
        [
          [0.72, 0.92, -0.15],
          [1.08, 0.98, -0.18],
        ],
        0.1,
        0.09,
        14,
        12
      ),
      createTaperingTube(
        [
          [0.74, 0.68, -0.18],
          [1.1, 0.68, -0.22],
        ],
        0.1,
        0.09,
        14,
        12
      ),
    ];

    return { aortaArch, branch1, branch2, branch3, pulmonaryTrunk, pulmonaryLeft, svc, pulmVeins };
  }, []);

  const ladBranches = useMemo(
    () => [
      {
        rStart: 0.042,
        rEnd: 0.011,
        points: [
          [0.34, 0.96, 0.56],
          [0.32, 0.52, 0.95],
          [0.36, -0.05, 1.07],
          [0.44, -0.68, 0.91],
          [0.45, -1.22, 0.54],
        ],
      },
      {
        rStart: 0.026,
        rEnd: 0.008,
        points: [
          [0.32, 0.55, 0.94],
          [0.56, 0.25, 0.92],
          [0.74, -0.18, 0.76],
          [0.78, -0.62, 0.56],
        ],
      },
      {
        rStart: 0.022,
        rEnd: 0.007,
        points: [
          [0.35, 0.12, 1.06],
          [0.62, -0.22, 0.92],
          [0.76, -0.68, 0.68],
        ],
      },
      {
        rStart: 0.019,
        rEnd: 0.006,
        points: [
          [0.33, 0.35, 1.01],
          [0.12, 0.02, 1.12],
          [-0.04, -0.45, 1.02],
        ],
      },
      {
        rStart: 0.018,
        rEnd: 0.006,
        points: [
          [0.41, -0.42, 1.01],
          [0.24, -0.82, 0.85],
          [0.16, -1.16, 0.62],
        ],
      },
    ],
    []
  );

  const lcxBranches = useMemo(
    () => [
      {
        rStart: 0.036,
        rEnd: 0.01,
        points: [
          [0.36, 0.92, 0.54],
          [0.74, 0.76, 0.52],
          [1.06, 0.44, 0.32],
          [1.16, 0.05, 0.06],
        ],
      },
      {
        rStart: 0.025,
        rEnd: 0.008,
        points: [
          [0.76, 0.74, 0.5],
          [0.94, 0.28, 0.56],
          [1.01, -0.25, 0.48],
          [0.94, -0.78, 0.34],
        ],
      },
      {
        rStart: 0.02,
        rEnd: 0.006,
        points: [
          [1.04, 0.42, 0.32],
          [1.14, -0.08, 0.26],
          [1.06, -0.58, 0.16],
        ],
      },
    ],
    []
  );

  const rcaBranches = useMemo(
    () => [
      {
        rStart: 0.038,
        rEnd: 0.01,
        points: [
          [-0.24, 0.86, 0.64],
          [-0.68, 0.64, 0.72],
          [-0.98, 0.24, 0.64],
          [-1.04, -0.28, 0.54],
          [-0.86, -0.84, 0.42],
        ],
      },
      {
        rStart: 0.024,
        rEnd: 0.007,
        points: [
          [-0.66, 0.62, 0.73],
          [-0.52, 0.22, 0.95],
          [-0.36, -0.26, 1.01],
          [-0.22, -0.74, 0.88],
        ],
      },
      {
        rStart: 0.021,
        rEnd: 0.006,
        points: [
          [-0.92, 0.32, 0.67],
          [-0.78, -0.14, 0.84],
          [-0.62, -0.64, 0.76],
        ],
      },
      {
        rStart: 0.018,
        rEnd: 0.006,
        points: [
          [-0.54, 0.26, 0.94],
          [-0.26, 0.04, 1.07],
          [-0.08, -0.24, 1.08],
        ],
      },
    ],
    []
  );

  useFrame(({ clock }) => {
    if (!heartRef.current) return;
    const freq = (pulseRate || 72) / 60;
    const phase = (clock.getElapsedTime() * freq) % 1;
    const lub = Math.exp(-Math.pow((phase - 0.12) * 14, 2)) * 0.034;
    const dub = Math.exp(-Math.pow((phase - 0.28) * 18, 2)) * 0.018;
    const s = 1 + lub + dub;
    heartRef.current.scale.set(s, s, s);
  });

  const badgeStyle = (vessel, pct) => {
    const active = selectedVessel === vessel;

    const border =
      pct >= 75
        ? 'border-rose-400/70 shadow-[0_0_16px_rgba(244,63,94,0.35)]'
        : pct >= 45
        ? 'border-amber-300/70 shadow-[0_0_14px_rgba(245,197,66,0.25)]'
        : 'border-sky-400/70 shadow-[0_0_14px_rgba(56,189,248,0.25)]';

    const text =
      pct >= 75
        ? 'text-rose-200'
        : pct >= 45
        ? 'text-amber-200'
        : 'text-sky-200';

    return `px-3 py-1 rounded-lg bg-slate-900/80 backdrop-blur-md border ${border} ${
      active ? 'ring-2 ring-white/60 scale-105' : ''
    } text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap transition-transform ${text}`;
  };

  return (
    <group ref={heartRef} position={[0, -0.18, 0]} rotation={[0.06, -0.14, 0]}>
      {/* Sculpted Myocardium */}
      <mesh geometry={myocardiumGeo}>
        <meshStandardMaterial
          color="#a83245"
          bumpMap={bumpMap}
          bumpScale={0.035}
          roughness={0.65}
        />
      </mesh>

      {/* Right & Left Atrial Auricles */}
      <mesh position={[-0.78, 0.72, 0.18]} scale={[0.46, 0.56, 0.44]}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial color="#a83245" roughness={0.65} />
      </mesh>

      <mesh position={[0.64, 0.84, -0.02]} scale={[0.38, 0.42, 0.36]}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial color="#a83245" roughness={0.65} />
      </mesh>

      {/* Aortic Arch & Superior Branches */}
      {[
        greatVessels.aortaArch,
        greatVessels.branch1,
        greatVessels.branch2,
        greatVessels.branch3,
        ...greatVessels.pulmVeins,
      ].map((geo, i) => (
        <mesh key={`art-${i}`} geometry={geo}>
          <meshStandardMaterial color="#b52b35" roughness={0.35} />
        </mesh>
      ))}

      {/* Pulmonary Trunk & Superior Vena Cava */}
      {[
        greatVessels.pulmonaryTrunk,
        greatVessels.pulmonaryLeft,
        greatVessels.svc,
      ].map((geo, i) => (
        <mesh key={`ven-${i}`} geometry={geo}>
          <meshStandardMaterial color="#397da8" roughness={0.35} />
        </mesh>
      ))}

      {/* Branching Coronary Artery Networks */}
      <VesselBranchNetwork
        branches={ladBranches}
        pct={vessels.LAD}
        isSelected={selectedVessel === 'LAD'}
        onClick={() => onSelectVessel('LAD')}
      />
      <VesselBranchNetwork
        branches={lcxBranches}
        pct={vessels.LCX}
        isSelected={selectedVessel === 'LCX'}
        onClick={() => onSelectVessel('LCX')}
      />
      <VesselBranchNetwork
        branches={rcaBranches}
        pct={vessels.RCA}
        isSelected={selectedVessel === 'RCA'}
        onClick={() => onSelectVessel('RCA')}
      />

      {/* Pointer Leader Lines */}
      <Line
        points={[[0.34, 0.72, 0.78], [1.22, 0.94, 0.65]]}
        color="#e2e8f0"
        lineWidth={1}
        transparent
        opacity={0.75}
      />
      <Line
        points={[[0.98, 0.34, 0.44], [1.36, 0.34, 0.44]]}
        color="#e2e8f0"
        lineWidth={1}
        transparent
        opacity={0.75}
      />
      <Line
        points={[[-0.84, -0.34, 0.64], [-1.34, -0.52, 0.64]]}
        color="#e2e8f0"
        lineWidth={1}
        transparent
        opacity={0.75}
      />

      {/* Floating Glass Vessel Callouts */}
      <Html position={[1.26, 0.95, 0.65]} center distanceFactor={6}>
        <div
          onClick={() => onSelectVessel('LAD')}
          className={badgeStyle('LAD', vessels.LAD)}
        >
          LAD {vessels.LAD}%
        </div>
      </Html>

      <Html position={[1.4, 0.34, 0.44]} center distanceFactor={6}>
        <div
          onClick={() => onSelectVessel('LCX')}
          className={badgeStyle('LCX', vessels.LCX)}
        >
          LCX {vessels.LCX}%
        </div>
      </Html>

      <Html position={[-1.38, -0.53, 0.64]} center distanceFactor={6}>
        <div
          onClick={() => onSelectVessel('RCA')}
          className={badgeStyle('RCA', vessels.RCA)}
        >
          RCA {vessels.RCA}%
        </div>
      </Html>
    </group>
  );
}

export default function CardiacMesh({
  vessels,
  pulseRate,
  selectedVessel,
  onSelectVessel,
}) {
  return (
    <Canvas camera={{ position: [0, 0.22, 4.9], fov: 40 }} dpr={[1, 2]}>
      <ambientLight intensity={0.5} />

      <directionalLight
        position={[3.5, 5, 4.5]}
        intensity={1.9}
        color="#fff5f5"
      />
      <directionalLight
        position={[-4, 2.5, 3]}
        intensity={1.15}
        color="#7dd3fc"
      />
      <pointLight
        position={[0, -3.5, 3]}
        intensity={0.85}
        color="#38bdf8"
      />
      <pointLight
        position={[0, 1.5, -3.5]}
        intensity={0.7}
        color="#60a5fa"
      />

      <AnatomicalHeart
        vessels={vessels}
        pulseRate={pulseRate}
        selectedVessel={selectedVessel}
        onSelectVessel={onSelectVessel}
      />

      <OrbitControls
        enablePan={false}
        minDistance={3.1}
        maxDistance={7.2}
        minPolarAngle={Math.PI / 4}
        maxPolarAngle={(3 * Math.PI) / 4}
      />

      <Html fullscreen>
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/80 px-4 py-2 text-xs text-white">
          Drag to rotate – scroll to zoom – click a vessel to inspect it
        </div>
      </Html>
    </Canvas>
  );
}
