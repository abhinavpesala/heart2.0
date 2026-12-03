import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, Environment } from '@react-three/drei';
import * as THREE from 'three';

function getStenosisColor(pct) {
  if (pct >= 75) return '#ef4444'; // Glowing Crimson Red
  if (pct >= 45) return '#facc15'; // Glowing Amber-Yellow
  return '#38bdf8';                // Calm Cyan
}

function VesselTube({ points, radius, pct, label, labelPos, selected, onSelect }) {
  const curve = useMemo(
    () => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    [points]
  );
  const color = getStenosisColor(pct);
  const isSelected = selected === label;

  return (
    <group onClick={(e) => { e.stopPropagation(); onSelect(label); }}>
      <mesh>
        <tubeGeometry args={[curve, 48, isSelected ? radius * 1.35 : radius, 16, false]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={pct >= 75 ? 1.4 : 0.85}
          roughness={0.25}
          metalness={0.1}
        />
      </mesh>
      <Html position={labelPos} center distanceFactor={8}>
        <button
          onClick={() => onSelect(label)}
          className="px-2.5 py-1 rounded-md text-xs font-semibold tracking-wide whitespace-nowrap transition-transform hover:scale-105"
          style={{
            background: 'rgba(8, 22, 46, 0.82)',
            backdropFilter: 'blur(12px)',
            border: `1px solid ${color}`,
            color: '#f8fafc',
            boxShadow: `0 0 12px ${color}55`,
          }}
        >
          <span>{label} </span>
          <span style={{ color }}>{pct}%</span>
        </button>
      </Html>
    </group>
  );
}

function HeartModel({ vessels, pulseRate, selectedVessel, onSelectVessel }) {
  const heartRef = useRef();

  useFrame(({ clock }) => {
    if (!heartRef.current) return;
    const freq = (pulseRate || 70) / 60;
    const t = clock.getElapsedTime() * freq * Math.PI * 2;
    const beat = Math.pow(Math.max(0, Math.sin(t)), 6) * 0.045;
    heartRef.current.scale.set(1 + beat, 1 + beat * 0.8, 1 + beat);
  });

  const aortaCurve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, 0.75, 0.0),
    new THREE.Vector3(0.0, 1.35, 0.05),
    new THREE.Vector3(-0.28, 1.55, -0.05),
    new THREE.Vector3(-0.42, 1.15, -0.18),
  ]), []);

  const svcCurve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 0.45, 0.12),
    new THREE.Vector3(-0.58, 1.15, 0.08),
    new THREE.Vector3(-0.55, 1.65, 0.05),
  ]), []);

  const pulmCurve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.15, 0.65, 0.32),
    new THREE.Vector3(-0.12, 1.05, 0.25),
    new THREE.Vector3(-0.65, 1.12, 0.18),
  ]), []);

  return (
    <group ref={heartRef} position={[0, -0.15, 0]}>
      {/* Crimson Red Myocardium */}
      <mesh position={[0.05, -0.15, 0]} rotation={[0.12, -0.25, -0.32]} scale={[0.95, 1.32, 0.85]}>
        <sphereGeometry args={[1.0, 64, 64]} />
        <meshPhysicalMaterial
          color="#991b1b"
          emissive="#450a0a"
          emissiveIntensity={0.35}
          roughness={0.28}
          metalness={0.05}
          clearcoat={0.85}
          clearcoatRoughness={0.2}
        />
      </mesh>

      {/* Right Atrium */}
      <mesh position={[-0.52, 0.32, 0.12]} scale={[0.52, 0.58, 0.48]}>
        <sphereGeometry args={[0.85, 48, 48]} />
        <meshPhysicalMaterial color="#b91c1c" roughness={0.3} clearcoat={0.8} />
      </mesh>

      {/* Red Aortic Arch */}
      <mesh>
        <tubeGeometry args={[aortaCurve, 48, 0.24, 24, false]} />
        <meshPhysicalMaterial color="#dc2626" emissive="#7f1d1d" emissiveIntensity={0.3} roughness={0.25} clearcoat={0.9} />
      </mesh>
      <mesh position={[-0.02, 1.68, 0.03]}>
        <cylinderGeometry args={[0.065, 0.075, 0.42, 20]} />
        <meshPhysicalMaterial color="#dc2626" roughness={0.25} clearcoat={0.9} />
      </mesh>
      <mesh position={[-0.18, 1.72, 0.0]}>
        <cylinderGeometry args={[0.055, 0.065, 0.42, 20]} />
        <meshPhysicalMaterial color="#dc2626" roughness={0.25} clearcoat={0.9} />
      </mesh>

      {/* Blue Venous Structures (SVC & Pulmonary Trunk) */}
      <mesh>
        <tubeGeometry args={[svcCurve, 32, 0.18, 24, false]} />
        <meshPhysicalMaterial color="#1d4ed8" emissive="#1e3a8a" emissiveIntensity={0.45} roughness={0.25} clearcoat={0.9} />
      </mesh>
      <mesh>
        <tubeGeometry args={[pulmCurve, 32, 0.17, 24, false]} />
        <meshPhysicalMaterial color="#2563eb" emissive="#1e40af" emissiveIntensity={0.4} roughness={0.25} clearcoat={0.9} />
      </mesh>

      {/* Dynamic Coronary Vessels */}
      <VesselTube
        label="LAD"
        pct={vessels.LAD}
        radius={0.042}
        points={[
          [0.18, 0.48, 0.68],
          [0.28, 0.15, 0.82],
          [0.36, -0.35, 0.78],
          [0.32, -0.95, 0.52],
        ]}
        labelPos={[1.25, 0.55, 0.4]}
        selected={selectedVessel}
        onSelect={onSelectVessel}
      />

      <VesselTube
        label="LCX"
        pct={vessels.LCX}
        radius={0.036}
        points={[
          [0.18, 0.48, 0.68],
          [0.58, 0.35, 0.56],
          [0.86, 0.08, 0.25],
          [0.88, -0.35, -0.15],
        ]}
        labelPos={[1.38, -0.05, 0.1]}
        selected={selectedVessel}
        onSelect={onSelectVessel}
      />

      <VesselTube
        label="RCA"
        pct={vessels.RCA}
        radius={0.038}
        points={[
          [-0.18, 0.46, 0.66],
          [-0.58, 0.25, 0.62],
          [-0.78, -0.25, 0.46],
          [-0.55, -0.82, 0.35],
        ]}
        labelPos={[-1.35, -0.58, 0.35]}
        selected={selectedVessel}
        onSelect={onSelectVessel}
      />
    </group>
  );
}

export default function CardiacMesh({ vessels, pulseRate, selectedVessel, onSelectVessel }) {
  return (
    <div className="relative w-full h-full">
      <Canvas camera={{ position: [0, 0.1, 4.3], fov: 42 }}>
        <ambientLight intensity={0.65} />
        <directionalLight position={[4, 6, 5]} intensity={1.6} color="#ffffff" />
        <directionalLight position={[-4, -3, -4]} intensity={0.7} color="#38bdf8" />
        <pointLight position={[0, 0, 3]} intensity={0.8} color="#f8fafc" />
        <Environment preset="city" />
        <HeartModel
          vessels={vessels}
          pulseRate={pulseRate}
          selectedVessel={selectedVessel}
          onSelectVessel={onSelectVessel}
        />
        <OrbitControls enablePan={false} minDistance={2.8} maxDistance={6.5} />
      </Canvas>

      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full text-xs text-slate-300 glass-panel pointer-events-none whitespace-nowrap">
        &harr; Drag to rotate &bull; scroll to zoom &bull; click a vessel to inspect
      </div>
    </div>
  );
}
