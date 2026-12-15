
import React, { useState, useEffect, useRef, useMemo } from 'react';

const VIEW_LABELS = [
  'Anterior View',
  'Left Lateral View',
  'Posterior View',
  'Right Oblique View',
];

const DEFAULT_VESSELS = {
  LAD: 0,
  LCX: 0,
  RCA: 0,
};

function getStenosisRGB(pct) {
  if (pct >= 75) return [255, 42, 60];
  if (pct >= 45) return [245, 197, 66];
  return [56, 189, 248];
}

function getBadgeStyle(vessel, pct, selectedVessel) {
  const active = selectedVessel === vessel;

  const border =
    pct >= 75
      ? 'border-rose-400/80 shadow-[0_0_18px_rgba(244,63,94,0.45)]'
      : pct >= 45
      ? 'border-amber-300/80 shadow-[0_0_16px_rgba(245,197,66,0.35)]'
      : 'border-sky-400/80 shadow-[0_0_16px_rgba(56,189,248,0.35)]';

  const text =
    pct >= 75
      ? 'text-rose-200'
      : pct >= 45
      ? 'text-amber-200'
      : 'text-sky-200';

  return `px-3 py-1.5 rounded-lg bg-slate-900/85 backdrop-blur-md border ${border} ${
    active ? 'ring-2 ring-white/75 scale-105' : ''
  } text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap transition-all ${text}`;
}

export default function CardiacMesh({
  vessels = DEFAULT_VESSELS,
  pulseRate = 72,
  selectedVessel = null,
  onSelectVessel = () => {},
}) {
  // Normalize vessel data to prevent undefined access.
  const safeVessels = {
    LAD: Number(vessels?.LAD) || 0,
    LCX: Number(vessels?.LCX) || 0,
    RCA: Number(vessels?.RCA) || 0,
  };

  const [baseImg, setBaseImg] = useState(null);
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);

  const dragStart = useRef({
    x: 0,
    y: 0,
    yaw: 0,
    pitch: 0,
  });

  const canvasRefs = [
    useRef(null),
    useRef(null),
    useRef(null),
    useRef(null),
  ];

  // Load the heart visualization image.
  useEffect(() => {
    const img = new Image();

    img.crossOrigin = 'anonymous';

    img.onload = () => {
      if (img.naturalWidth >= 2 && img.naturalHeight >= 2) {
        setBaseImg(img);
      }
    };

    img.onerror = () => setBaseImg(null);

    img.src = '/image.png';

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, []);

  // Color the coronary vessels using prediction values.
  useEffect(() => {
    if (!baseImg) return;

    const halfW = Math.floor(baseImg.width / 2);
    const halfH = Math.floor(baseImg.height / 2);

    if (!halfW || !halfH) return;

    const quadrants = [
      { sx: 0, sy: 0 },
      { sx: halfW, sy: 0 },
      { sx: 0, sy: halfH },
      { sx: halfW, sy: halfH },
    ];

    const ladRGB = getStenosisRGB(safeVessels.LAD);
    const lcxRGB = getStenosisRGB(safeVessels.LCX);
    const rcaRGB = getStenosisRGB(safeVessels.RCA);

    quadrants.forEach((q, qIdx) => {
      const canvas = canvasRefs[qIdx].current;

      if (!canvas) return;

      canvas.width = halfW;
      canvas.height = halfH;

      const ctx = canvas.getContext('2d', {
        willReadFrequently: true,
      });

      if (!ctx) return;

      ctx.clearRect(0, 0, halfW, halfH);

      ctx.drawImage(
        baseImg,
        q.sx,
        q.sy,
        halfW,
        halfH,
        0,
        0,
        halfW,
        halfH
      );

      if (qIdx === 3) {
        try {
          const bgSample = ctx.getImageData(
            12,
            halfH - 12,
            1,
            1
          ).data;

          ctx.fillStyle = `rgb(${bgSample[0]}, ${bgSample[1]}, ${bgSample[2]})`;

          ctx.fillRect(
            Math.floor(halfW * 0.84),
            Math.floor(halfH * 0.86),
            Math.ceil(halfW * 0.16),
            Math.ceil(halfH * 0.14)
          );
        } catch (error) {
          console.warn('Unable to process heart image:', error);
        }
      }

      try {
        const imgData = ctx.getImageData(
          0,
          0,
          halfW,
          halfH
        );

        const data = imgData.data;

        for (let y = 0; y < halfH; y++) {
          const ny = y / halfH;

          for (let x = 0; x < halfW; x++) {
            const nx = x / halfW;
            const idx = (y * halfW + x) * 4;

            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];

            const isWarmBright =
              r > 175 &&
              g > 72 &&
              r - b > 85 &&
              ny > 0.34 &&
              ny < 0.88;

            const isYellowVessel =
              r > 165 &&
              g > 115 &&
              b < 115 &&
              ny > 0.34 &&
              ny < 0.88;

            if (isWarmBright || isYellowVessel) {
              let targetRGB = ladRGB;

              if (qIdx === 2) {
                targetRGB = nx < 0.52 ? rcaRGB : lcxRGB;
              } else if (nx < 0.47) {
                targetRGB = rcaRGB;
              } else if (nx > 0.67) {
                targetRGB = lcxRGB;
              }

              const lum =
                (0.299 * r + 0.587 * g + 0.114 * b) / 225;

              const boost = Math.min(
                1.25,
                Math.max(0.55, lum * 1.15)
              );

              data[idx] = Math.min(
                255,
                Math.round(targetRGB[0] * boost)
              );

              data[idx + 1] = Math.min(
                255,
                Math.round(targetRGB[1] * boost)
              );

              data[idx + 2] = Math.min(
                255,
                Math.round(targetRGB[2] * boost)
              );
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
      } catch (error) {
        console.warn('Heart vessel rendering failed:', error);
      }
    });
  }, [
    baseImg,
    safeVessels.LAD,
    safeVessels.LCX,
    safeVessels.RCA,
  ]);

  // Calculate the displayed heart angle.
  const {
    primaryIdx,
    secondaryIdx,
    blendAlpha,
    localTiltY,
  } = useMemo(() => {
    const normYaw = ((yaw % 360) + 360) % 360;

    const sector = normYaw / 90;
    const pIdx = Math.floor(sector) % 4;
    const sIdx = (pIdx + 1) % 4;

    const frac = sector - Math.floor(sector);

    const alpha =
      frac > 0.65 ? (frac - 0.65) / 0.35 : 0;

    const tilt = (frac - 0.5) * 18;

    return {
      primaryIdx: pIdx,
      secondaryIdx: sIdx,
      blendAlpha: alpha,
      localTiltY: tilt,
    };
  }, [yaw]);

  const handlePointerDown = (e) => {
    if (e.target.closest('button')) return;

    setIsDragging(true);

    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      yaw,
      pitch,
    };

    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;

    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;

    setYaw(dragStart.current.yaw + dx * 0.55);

    setPitch(
      Math.max(
        -16,
        Math.min(
          16,
          dragStart.current.pitch - dy * 0.15
        )
      )
    );
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e) => {
    e.preventDefault();

    setZoom((z) =>
      Math.max(
        0.82,
        Math.min(1.55, z - e.deltaY * 0.0008)
      )
    );
  };

  const beatDuration = `${
    (
      60 /
      Math.max(
        45,
        Math.min(160, Number(pulseRate) || 72)
      )
    ).toFixed(2)
  }s`;

  const calloutCoords =
    primaryIdx === 2
      ? {
          RCA: {
            badge: 'left-[14%] top-[56%]',
            line: ['28%', '58%', '42%', '56%'],
          },
          LAD: {
            badge: 'right-[14%] top-[44%]',
            line: ['72%', '46%', '58%', '50%'],
          },
          LCX: {
            badge: 'right-[12%] top-[62%]',
            line: ['74%', '63%', '62%', '60%'],
          },
        }
      : {
          RCA: {
            badge: 'left-[11%] top-[64%]',
            line: ['24%', '65%', '38%', '56%'],
          },
          LAD: {
            badge: 'right-[12%] top-[39%]',
            line: ['76%', '41%', '60%', '46%'],
          },
          LCX: {
            badge: 'right-[10%] top-[53%]',
            line: ['78%', '54%', '66%', '52%'],
          },
        };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
      className="relative w-full h-full min-h-[420px] flex items-center justify-center select-none overflow-hidden cursor-grab active:cursor-grabbing touch-pan-y"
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

      {/* Angle selector */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap justify-center items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/75 backdrop-blur-md border border-sky-400/25 max-w-[95%]">
        {VIEW_LABELS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setYaw(idx * 90);
              setPitch(0);
            }}
            className={`px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-medium transition-colors ${
              primaryIdx === idx
                ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label.replace(' View', '')}
          </button>
        ))}
      </div>

      {/* Heart stage */}
      <div
        className="relative w-[min(360px,95vw)] h-[440px] sm:w-[410px] sm:h-[500px] flex items-center justify-center transition-transform duration-75"
        style={{
          transform: `scale(${zoom}) rotateX(${pitch}deg) rotateY(${localTiltY}deg)`,
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{
            animation: `cardiacLubDub ${beatDuration} infinite ease-in-out`,
          }}
        >
          {[0, 1, 2, 3].map((idx) => {
            let opacity = 0;

            if (idx === primaryIdx) {
              opacity = 1 - blendAlpha;
            } else if (idx === secondaryIdx) {
              opacity = blendAlpha;
            }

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

          {/* Vessel leader lines */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {['RCA', 'LAD', 'LCX'].map((v) => {
              const [x1, y1, x2, y2] =
                calloutCoords[v].line;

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

          {/* Vessel badges */}
          {['LAD', 'LCX', 'RCA'].map((v) => (
            <button
              key={v}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectVessel(v);
              }}
              className={`absolute ${calloutCoords[v].badge} ${getBadgeStyle(
                v,
                safeVessels[v],
                selectedVessel
              )}`}
            >
              {v} {safeVessels[v]}%
            </button>
          ))}

          {/* Interaction hint */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 rounded-full border border-slate-600/50 bg-slate-900/75 px-3 py-1.5 text-[9px] sm:text-[10px] text-slate-300 backdrop-blur-md whitespace-nowrap">
            Drag to rotate · Scroll to zoom · Select artery
          </div>
        </div>
      </div>
    </div>
  );
}
