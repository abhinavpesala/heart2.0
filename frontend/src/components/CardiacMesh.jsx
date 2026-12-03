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
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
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
        </div>
      </div>

      {/* Bottom Interactive Hint Pill */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-slate-900/75 border border-sky-400/20 text-[10px] text-slate-300 whitespace-nowrap">
        Drag to rotate – scroll to zoom – click a vessel to inspect it
      </div>
    </div>
);
}
