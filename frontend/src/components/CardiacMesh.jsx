import React, { useState, useEffect, useRef, useMemo } from 'react';

const VIEW_LABELS = ['Anterior View', 'Left Lateral View', 'Posterior View', 'Right Oblique View'];

function getStenosisRGB(pct) {
  if (pct >= 75) return [244, 63, 94];   // High stenosis: vivid crimson red
  if (pct >= 45) return [245, 197, 66];  // Moderate stenosis: warm golden yellow
  return [56, 189, 248];                // Low stenosis: cool cyan blue
}

function getBadgeStyle(vessel, pct, selectedVessel) {
  const active = selectedVessel === vessel;
  const border =
    pct >= 75
      ? 'border-rose-400/80 shadow-[0_0_18px_rgba(244,63,94,0.45)]'
      : pct >= 45
      ? 'border-amber-300/80 shadow-[0_0_16px_rgba(245,197,66,0.35)]'
      : 'border-sky-400/80 shadow-[0_0_16px_rgba(56,189,248,0.35)]';
  const text = pct >= 75 ? 'text-rose-200' : pct >= 45 ? 'text-amber-200' : 'text-sky-200';
  return `px-3 py-1.5 rounded-lg bg-slate-900/85 backdrop-blur-md border ${border} ${
    active ? 'ring-2 ring-white/75 scale-105' : ''
  } text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap transition-all ${text}`;
}

export default function CardiacMesh({ vessels = {}, pulseRate = 72, selectedVessel = null, onSelectVessel = () => {} }) {
  const [baseImg, setBaseImg] = useState(null);
  const [yaw, setYaw] = useState(0); // 0 to 360 degrees
  const [pitch, setPitch] = useState(0); // -18 to 18 degrees
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, yaw: 0, pitch: 0 });
  const canvasRefs = [useRef(null), useRef(null), useRef(null), useRef(null)];

  // Load multi-angle anatomical heart image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => setBaseImg(null);
    img.src = '/heart-views.png';
    img.onload = () => {
      if (img.naturalWidth >= 2 && img.naturalHeight >= 2) setBaseImg(img);
    };
  }, []);

  // Recolor coronary vessels in each of the 4 quadrants based on LAD, LCX, RCA stenosis
  useEffect(() => {
    if (!baseImg) return;

    const halfW = Math.floor(baseImg.width / 2);
    const halfH = Math.floor(baseImg.height / 2);
    const quadrants = [
      { sx: 0, sy: 0 },         // 0: Anterior
      { sx: halfW, sy: 0 },     // 1: Left Lateral
      { sx: 0, sy: halfH },     // 2: Posterior
      { sx: halfW, sy: halfH }, // 3: Right Oblique
    ];

    const ladRGB = getStenosisRGB(vessels.LAD ?? 93);
    const lcxRGB = getStenosisRGB(vessels.LCX ?? 50);
    const rcaRGB = getStenosisRGB(vessels.RCA ?? 42);

    quadrants.forEach((q, qIdx) => {
      const canvas = canvasRefs[qIdx].current;
      if (!canvas) return;
      canvas.width = halfW;
      canvas.height = halfH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, halfW, halfH);
      ctx.drawImage(baseImg, q.sx, q.sy, halfW, halfH, 0, 0, halfW, halfH);

      // Clean out bottom-right corner sparkle watermark on quadrant 3
      if (qIdx === 3 && halfW > 12 && halfH > 12) {
        const bgSample = ctx.getImageData(12, halfH - 12, 1, 1).data;
        ctx.fillStyle = `rgb(${bgSample[0]}, ${bgSample[1]}, ${bgSample[2]})`;
        ctx.fillRect(Math.floor(halfW * 0.84), Math.floor(halfH * 0.86), Math.ceil(halfW * 0.16), Math.ceil(halfH * 0.14));
      }

      const imgData = ctx.getImageData(0, 0, halfW, halfH);
      const data = imgData.data;

      for (let y = 0; y < halfH; y++) {
        const ny = y / halfH;
        for (let x = 0; x < halfW; x++) {
          const nx = x / halfW;
          const idx = (y * halfW + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          // Detect coronary vessel pixels (bright warm yellow/orange/red vessels on myocardium)
          const isWarmBright = r > 175 && g > 72 && r - b > 85 && ny > 0.34 && ny < 0.88;
          const isYellowVessel = r > 165 && g > 115 && b < 115 && ny > 0.34 && ny < 0.88;

          if (isWarmBright || isYellowVessel) {
            // Smooth spatial blending between RCA (left), LAD (center-right), and LCX (far right)
            let targetRGB = ladRGB;
            if (qIdx === 2) {
              // Posterior view: RCA dominates left/center-left, LCX dominates right
              targetRGB = nx < 0.52 ? rcaRGB : lcxRGB;
            } else {
              // Anterior & Lateral views
              if (nx < 0.47) {
                targetRGB = rcaRGB;
              } else if (nx > 0.67) {
                targetRGB = lcxRGB;
              } else {
                targetRGB = ladRGB;
              }
            }

            // Preserve original 3D shading and specular highlight intensity
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 225;
            const boost = Math.min(1.25, Math.max(0.55, lum * 1.15));

            data[idx] = Math.min(255, Math.round(targetRGB[0] * boost));
            data[idx + 1] = Math.min(255, Math.round(targetRGB[1] * boost));
            data[idx + 2] = Math.min(255, Math.round(targetRGB[2] * boost));
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
    });
  }, [baseImg, vessels.LAD, vessels.LCX, vessels.RCA]);

  // Determine active angle & smooth cross-fade between the 4 reconstructed views
  const { primaryIdx, secondaryIdx, blendAlpha, localTiltY } = useMemo(() => {
    const normYaw = ((yaw % 360) + 360) % 360;
    const sector = normYaw / 90; // 0..4
    const pIdx = Math.floor(sector) % 4;
    const sIdx = (pIdx + 1) % 4;
    const frac = sector - Math.floor(sector);
    // Smoothly cross-fade near sector boundaries while adding subtle 3D parallax tilt
    const alpha = frac > 0.65 ? (frac - 0.65) / 0.35 : 0;
    const tilt = (frac - 0.5) * 18;
    return { primaryIdx: pIdx, secondaryIdx: sIdx, blendAlpha: alpha, localTiltY: tilt };
  }, [yaw]);

  // Pointer drag-to-rotate handlers
  const handlePointerDown = (e) => {
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, yaw, pitch };
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setYaw(dragStart.current.yaw + dx * 0.55);
    setPitch(Math.max(-16, Math.min(16, dragStart.current.pitch - dy * 0.15)));
  };

  const handlePointerUp = () => setIsDragging(false);

  const handleWheel = (e) => {
    e.preventDefault();
    setZoom((z) => Math.max(0.82, Math.min(1.55, z - e.deltaY * 0.0008)));
  };

  const beatDuration = `${(60 / Math.max(45, Math.min(160, pulseRate || 72))).toFixed(2)}s`;

  // Callout positions tailored for Anterior vs rotated views
  const calloutCoords =
    primaryIdx === 2
      ? {
          RCA: { badge: 'left-[14%] top-[56%]', line: ['28%', '58%', '42%', '56%'] },
          LAD: { badge: 'right-[14%] top-[44%]', line: ['72%', '46%', '58%', '50%'] },
          LCX: { badge: 'right-[12%] top-[62%]', line: ['74%', '63%', '62%', '60%'] },
        }
      : {
          RCA: { badge: 'left-[11%] top-[64%]', line: ['24%', '65%', '38%', '56%'] },
          LAD: { badge: 'right-[12%] top-[39%]', line: ['76%', '41%', '60%', '46%'] },
          LCX: { badge: 'right-[10%] top-[53%]', line: ['78%', '54%', '66%', '52%'] },
        };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
      className="relative w-full h-full flex items-center justify-center select-none overflow-hidden cursor-grab active:cursor-grabbing"
      style={{ perspective: '1100px' }}
    >
      <style>{`
        @keyframes cardiacLubDub {
          0%, 100% { transform: scale(1); }
          14% { transform: scale(1.028); }
          28% { transform: scale(1.006); }
          40% { transform: scale(1.016); }
          55% { transform: scale(1); }
        }
      `}</style>

      {/* Top Angle Selector Pills */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/75 backdrop-blur-md border border-sky-400/25">
        {VIEW_LABELS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setYaw(idx * 90);
              setPitch(0);
            }}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
              primaryIdx === idx
                ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label.replace(' View', '')}
          </button>
        ))}
      </div>

      {/* 3D Interactive Heart Stage */}
      <div
        className="relative w-[360px] h-[440px] sm:w-[410px] sm:h-[500px] flex items-center justify-center transition-transform duration-75"
        style={{
          transform: `scale(${zoom}) rotateX(${pitch}deg) rotateY(${localTiltY}deg)`,
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{ animation: `cardiacLubDub ${beatDuration} infinite ease-in-out` }}
        >
          {[0, 1, 2, 3].map((idx) => {
            let opacity = 0;
            if (idx === primaryIdx) opacity = 1 - blendAlpha;
            else if (idx === secondaryIdx) opacity = blendAlpha;

            return (
              <canvas
                key={idx}
                ref={canvasRefs[idx]}
                className="absolute inset-0 w-full h-full object-contain rounded-2xl transition-opacity duration-75"
                style={{
                  opacity,
                  WebkitMaskImage:
                    'radial-gradient(ellipse 68% 74% at 50% 50%, #000 62%, transparent 96%)',
                  maskImage:
                    'radial-gradient(ellipse 68% 74% at 50% 50%, #000 62%, transparent 96%)',
                }}
              />
            );
})}
{/* Pointer Leader Lines */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            {(['RCA', 'LAD', 'LCX']).map((v) => {
              const [x1, y1, x2, y2] = calloutCoords[v].line;
              return (
                <line
                  key={v}
                  x1={parseFloat(x1)}
                  y1={parseFloat(y1)}
                  x2={parseFloat(x2)}
                  y2={parseFloat(y2)}
                  stroke="rgba(148, 163, 184, 0.8)"
                  strokeWidth="0.35"
                  strokeDasharray="1.2 0.8"
                />
              );
            })}
          </svg>

          {/* Interactive Vessel Stenosis Badges */}
          {(['LAD', 'LCX', 'RCA']).map((v) => (
            <button
              key={v}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectVessel(v);
              }}
              className={`absolute ${calloutCoords[v].badge} ${getBadgeStyle(
                v,
                vessels[v] ?? 0,
                selectedVessel
              )}`}
            >
              {v} {vessels[v] ?? 0}%
            </button>
          ))}

          {/* Bottom Interactive Hint Pill */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-slate-500/40 bg-slate-900/80 px-3 py-1.5 text-[10px] text-slate-200 backdrop-blur-md whitespace-nowrap">
            Drag to rotate – scroll to zoom – click a vessel to inspect it
          </div>
        </div>
      </div>
    </div>
  );
}
