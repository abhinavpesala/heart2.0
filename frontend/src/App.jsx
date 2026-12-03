import React, { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, XCircle, Activity } from 'lucide-react';
import CardiacMesh from './components/CardiacMesh';

const RAW_API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const API_BASE = RAW_API.startsWith('http') ? RAW_API : `https://${RAW_API}`;

const INITIAL_PATIENT = {
  Age: 58,
  Sex: 'Male',
  Weight: 78,
  Length: 171,
  BP: 130,
  PR: 70,
  DM: 0,
  HTN: 1,
  'Current Smoker': 1,
  'EX-Smoker': 0,
  FH: 0,
  DLP: 0,
  'Typical Chest Pain': 1,
  Atypical: 'N',
  Nonanginal: 'N',
  Dyspnea: 'N',
  'Function Class': 0,
  'Q Wave': 0,
  'St Elevation': 0,
  'St Depression': 1,
  Tinversion: 1,
  FBS: 98,
  LDL: 115,
  HDL: 42,
  TG: 155,
  Neut: 58,
  Lymph: 32,
  'EF-TTE': 50,
  'Region RWMA': 1,
  VHD: 'Mild',
};

export default function App() {
  const [patient, setPatient] = useState(INITIAL_PATIENT);
  const [liveUpdate, setLiveUpdate] = useState(true);
  const [openSection, setOpenSection] = useState('clinical');
  const [selectedVessel, setSelectedVessel] = useState(null);
  const [result, setResult] = useState({
    overall_cad: { probability: 97.0, is_high_risk: true, automated_allowed: true, confidence_pct: 97 },
    vessels: { LAD: 93, LCX: 50, RCA: 42 },
    safety: [
      { signal: 'Probability', value: '97%', pass: true },
      { signal: 'Confidence', value: '97%', pass: true },
      { signal: 'Margin', value: '0.95', pass: true },
      { signal: 'Conformal set', value: '{1}', pass: true },
      { signal: 'Ensemble variance', value: '0.000', pass: true },
      { signal: 'Pairwise disagreement', value: '0.000', pass: true },
    ],
    shap_drivers: [
      { feature: 'Typical Chest Pain', value: '1', pp: 12.7 },
      { feature: 'Nonanginal', value: 'N', pp: 2.1 },
      { feature: 'Atypical', value: 'N', pp: 1.8 },
      { feature: 'EF-TTE', value: '50', pp: 1.5 },
      { feature: 'Age', value: '58', pp: 1.4 },
      { feature: 'HTN', value: '1', pp: 1.3 },
    ],
  });

  const bmi = (patient.Weight / Math.pow(patient.Length / 100, 2)).toFixed(1);

  const runPrediction = async (payload) => {
    try {
      const res = await fetch(`${API_BASE}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient: payload }),
      });
      if (res.ok) {
        const data = await res.json();
        setResult(data);
      }
    } catch {
      // Keeps UI responsive while Render cold-starts
    }
  };

  useEffect(() => {
    if (liveUpdate) {
      const timer = setTimeout(() => runPrediction(patient), 250);
      return () => clearTimeout(timer);
    }
  }, [patient, liveUpdate]);

  const updateField = (key, value) => {
    setPatient((prev) => ({ ...prev, [key]: value }));
  };

  const setChestPain = (type) => {
    const nextType = activeChestPain === type ? 'none' : type;
    setPatient((prev) => ({
      ...prev,
      'Typical Chest Pain': nextType === 'typical' ? 1 : 0,
      Atypical: nextType === 'atypical' ? 'Y' : 'N',
      Nonanginal: nextType === 'nonanginal' ? 'Y' : 'N',
      Dyspnea: nextType === 'dyspnea' ? 'Y' : 'N',
    }));
  };


  const activeChestPain =
    patient['Typical Chest Pain'] === 1
      ? 'typical'
      : patient.Atypical === 'Y'
      ? 'atypical'
      : patient.Nonanginal === 'Y'
      ? 'nonanginal'
      : patient.Dyspnea === 'Y'
      ? 'dyspnea'
      : 'none';

  return (
    <div className="h-screen w-screen grid grid-cols-12 gap-4 p-4 overflow-hidden select-none">
      {/* LEFT PANEL */}
      <aside className="col-span-3 glass-panel rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-sky-400/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-sky-400" />
            <h1 className="font-semibold text-base tracking-tight text-white">Cardiac Risk Engine</h1>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={liveUpdate}
              onChange={(e) => setLiveUpdate(e.target.checked)}
              className="accent-sky-400 rounded"
            />
            Live update
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
          {/* Clinical & History */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              onClick={() => setOpenSection(openSection === 'clinical' ? '' : 'clinical')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-100 bg-sky-950/40"
            >
              <span>Clinical &amp; History</span>
              {openSection === 'clinical' ? <ChevronDown className="w-4 h-4 text-sky-400" /> : <ChevronRight className="w-4 h-4" />}
            </button>

            {openSection === 'clinical' && (
              <div className="p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 mb-1">Age (years)</label>
                    <input
                      type="number"
                      value={patient.Age}
                      onChange={(e) => updateField('Age', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Sex</label>
                    <select
                      value={patient.Sex}
                      onChange={(e) => updateField('Sex', e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg glass-input"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Body mass index (kg/m&sup2;)</label>
                  <div className="px-2.5 py-1.5 rounded-lg glass-input text-sky-300 font-medium">{bmi}</div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 mb-1">Systolic BP (mmHg)</label>
                    <input
                      type="number"
                      value={patient.BP}
                      onChange={(e) => updateField('BP', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Pulse rate (bpm)</label>
                    <input
                      type="number"
                      value={patient.PR}
                      onChange={(e) => updateField('PR', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input"
                    />
                  </div>
                </div>
                <div className="space-y-1.5 pt-1 border-t border-sky-400/15">
                  {[
                    ['typical', 'Typical chest pain'],
                    ['atypical', 'Atypical chest pain'],
                    ['nonanginal', 'Non-anginal chest pain'],
                    ['dyspnea', 'Dyspnea'],
                  ].map(([val, label]) => (
                    <label key={val} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="chestPain"
                        checked={activeChestPain === val}
                        onChange={() => {}}
                        onClick={() => setChestPain(val)}
                        className="accent-sky-400 cursor-pointer"
                      />
                      {label}
                    </label>
                  ))}
                </div>


                <div className="space-y-1.5 pt-1 border-t border-sky-400/15">
                  {[
                    ['typical', 'Typical chest pain'],
                    ['atypical', 'Atypical chest pain'],
                    ['nonanginal', 'Non-anginal chest pain'],
                    ['dyspnea', 'Dyspnea'],
                  ].map(([val, label]) => (
                    <label key={val} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="radio"
                        name="chestPain"
                        checked={activeChestPain === val}
                        onChange={() => setChestPain(val)}
                        className="accent-sky-400"
                      />
                      {label}
                    </label>
                  ))}
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Functional class (NYHA I&ndash;IV)</label>
                  <select
                    value={patient['Function Class']}
                    onChange={(e) => updateField('Function Class', Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg glass-input"
                  >
                    <option value={0}>0 &mdash; Asymptomatic</option>
                    <option value={1}>Class I</option>
                    <option value={2}>Class II</option>
                    <option value={3}>Class III</option>
                    <option value={4}>Class IV</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* ECG Findings */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30">
            <button
              onClick={() => setOpenSection(openSection === 'ecg' ? '' : 'ecg')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              <span>ECG findings</span>
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>
            {openSection === 'ecg' && (
              <div className="p-3 pt-0 space-y-1.5">
                {['Q Wave', 'St Elevation', 'St Depression', 'Tinversion'].map((col) => (
                  <label key={col} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={patient[col] === 1}
                      onChange={(e) => updateField(col, e.target.checked ? 1 : 0)}
                      className="accent-sky-400"
                    />
                    {col}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Laboratory */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30">
            <button
              onClick={() => setOpenSection(openSection === 'lab' ? '' : 'lab')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              <span>Laboratory</span>
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>
            {openSection === 'lab' && (
              <div className="p-3 pt-0 grid grid-cols-2 gap-2">
                {['FBS', 'LDL', 'HDL', 'TG', 'Neut', 'Lymph'].map((col) => (
                  <div key={col}>
                    <label className="block text-slate-400 mb-0.5">{col}</label>
                    <input
                      type="number"
                      value={patient[col]}
                      onChange={(e) => updateField(col, Number(e.target.value))}
                      className="w-full px-2 py-1 rounded glass-input"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Echocardiography */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30">
            <button
              onClick={() => setOpenSection(openSection === 'echo' ? '' : 'echo')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              <span>Echocardiography</span>
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>
            {openSection === 'echo' && (
              <div className="p-3 pt-0 space-y-2">
                <div>
                  <label className="block text-slate-400 mb-0.5">Ejection Fraction (EF-TTE %)</label>
                  <input
                    type="number"
                    value={patient['EF-TTE']}
                    onChange={(e) => updateField('EF-TTE', Number(e.target.value))}
                    className="w-full px-2 py-1 rounded glass-input"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-0.5">Regional Wall Motion Abnormality</label>
                  <select
                    value={patient['Region RWMA']}
                    onChange={(e) => updateField('Region RWMA', Number(e.target.value))}
                    className="w-full px-2 py-1 rounded glass-input"
                  >
                    <option value={0}>0 &mdash; Normal</option>
                    <option value={1}>1 &mdash; Mild Hypokinesia</option>
                    <option value={2}>2 &mdash; Moderate</option>
                    <option value={3}>3 &mdash; Severe</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* CENTER PANEL */}
      <main className="col-span-5 relative flex items-center justify-center">
        <CardiacMesh
          vessels={result.vessels}
          pulseRate={patient.PR}
          selectedVessel={selectedVessel}
          onSelectVessel={setSelectedVessel}
        />
      </main>

      {/* RIGHT PANEL */}
      <aside className="col-span-4 flex flex-col gap-3 overflow-y-auto pr-0.5">
        {/* Card 1 */}
        <section className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-5 h-5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-xs font-bold flex items-center justify-center">
              1
            </span>
            <h2 className="text-sm font-semibold text-white">Overall CAD</h2>
          </div>

          <div className="flex flex-col items-center">
            <div
              className={`w-full py-2 rounded-full text-center font-semibold text-sm border ${
                result.overall_cad.is_high_risk
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.25)]'
                  : 'bg-sky-500/20 border-sky-400/60 text-sky-200'
              }`}
            >
              {result.overall_cad.is_high_risk ? 'High risk' : 'Low risk'} &bull; {result.overall_cad.probability}%
            </div>
            <p className="text-xs text-slate-300 mt-2">
              {result.overall_cad.automated_allowed
                ? `Automated decision allowed (${result.overall_cad.confidence_pct}% confidence)`
                : 'Defer to cardiologist (borderline uncertainty)'}
            </p>
          </div>
        </section>

        {/* Card 2 */}
        <section className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="w-5 h-5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-xs font-bold flex items-center justify-center">
              2
            </span>
            <h2 className="text-sm font-semibold text-white">Vessel-specific stenosis probability</h2>
          </div>

          <div className="space-y-2 text-xs">
            {Object.entries(result.vessels).map(([vessel, pct]) => {
              const barColor = pct >= 75 ? 'bg-rose-500' : pct >= 45 ? 'bg-amber-400' : 'bg-sky-400';
              return (
                <div
                  key={vessel}
                  onClick={() => setSelectedVessel(vessel)}
                  className={`flex items-center gap-3 p-1 rounded cursor-pointer ${
                    selectedVessel === vessel ? 'bg-sky-400/15' : ''
                  }`}
                >
                  <span className="w-9 font-semibold text-slate-200">{vessel}</span>
                  <div className="flex-1 h-2 bg-slate-900/90 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-9 text-right font-medium text-slate-200">{pct}%</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Card 3 */}
        <section className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-5 h-5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-xs font-bold flex items-center justify-center">
              3
            </span>
            <h2 className="text-sm font-semibold text-white">Prediction safety / uncertainty</h2>
          </div>
          <p className="text-[11px] text-sky-300/80 mb-2">3-Stage Mondrian Conformal Cascade</p>

          <div className="divide-y divide-sky-400/10 text-xs">
            {result.safety.map((row) => (
              <div key={row.signal} className="py-1 flex items-center justify-between">
                <span className="text-slate-300">{row.signal}</span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-slate-100">{row.value}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      row.pass
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {row.pass ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                    {row.pass ? 'PASS' : 'DEFER'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Card 4 */}
        <section className="glass-panel rounded-2xl p-3.5 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-5 h-5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-xs font-bold flex items-center justify-center">
              4
            </span>
            <h2 className="text-sm font-semibold text-white">Why: Overall CAD (TreeSHAP)</h2>
          </div>
          <p className="text-[11px] text-slate-400 mb-2.5">
            Bars show how much each measurement pushed the estimate up or down.
          </p>

          <div className="space-y-1.5 text-xs">
            {result.shap_drivers.slice(0, 6).map((item) => {
              const widthPct = Math.min(100, Math.abs(item.pp) * 7.5);
              const isPos = item.pp >= 0;
              return (
                <div key={item.feature} className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-5 truncate text-slate-200" title={item.feature}>
                    {item.feature}
                  </div>
                  <div className="col-span-5 h-2 bg-slate-900/90 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isPos ? 'bg-rose-500' : 'bg-sky-400'}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <div
                    className={`col-span-2 text-right font-mono text-[11px] ${
                      isPos ? 'text-rose-300' : 'text-sky-300'
                    }`}
                  >
                    {isPos ? `+${item.pp}` : item.pp} pp
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </aside>
    </div>
  );
}
