import React, { useState, useEffect } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, XCircle, Activity } from 'lucide-react';
import CardiacMesh from './components/CardiacMesh';

const ENV_API = import.meta.env.VITE_API_URL;
const RAW_API =
  ENV_API && ENV_API !== 'https://onrender.com' && ENV_API !== 'onrender.com'
    ? ENV_API
    : 'https://onrender.com';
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
  const [apiStatus, setApiStatus] = useState('connecting');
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
    setApiStatus('updating');
    try {
      const res = await fetch(`${API_BASE}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient: payload }),
      });
      if (res.ok) {
        const data = await res.json();
        setResult(data);
        setApiStatus('live');
      } else {
        setApiStatus('waking');
      }
    } catch {
      setApiStatus('waking');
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

  const toggleChestPain = (type) => {
    const nextType = activeChestPain === type ? 'none' : type;
    setPatient((prev) => ({
      ...prev,
      'Typical Chest Pain': nextType === 'typical' ? 1 : 0,
      Atypical: nextType === 'atypical' ? 'Y' : 'N',
      Nonanginal: nextType === 'nonanginal' ? 'Y' : 'N',
      Dyspnea: nextType === 'dyspnea' ? 'Y' : 'N',
    }));
  };

  return (
    <main className="h-screen w-screen grid grid-cols-12 gap-4 p-4 overflow-hidden select-none">
      {/* LEFT PANEL */}
      <aside className="col-span-3 glass-panel rounded-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-sky-400/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-sky-400" />
            <div>
              <h1 className="font-semibold text-base tracking-tight text-white leading-tight">Cardiac Risk Engine</h1>
              <span className="text-[10px] text-sky-300/80">
                {apiStatus === 'live'
                  ? '● Live ML Engine Connected'
                  : apiStatus === 'updating'
                  ? '● Calculating...'
                  : '● Waking ML Server (~20s)...'}
              </span>
            </div>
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

                <div className="space-y-1.5 pt-1">
                  {[
                    ['DM', 'Diabetes mellitus'],
                    ['HTN', 'Hypertension'],
                    ['Current Smoker', 'Current smoker'],
                    ['EX-Smoker', 'Ex-smoker'],
                    ['FH', 'Family history of CAD'],
                    ['DLP', 'Dyslipidemia'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={patient[key] === 1}
                        onChange={(e) => updateField(key, e.target.checked ? 1 : 0)}
                        className="accent-sky-400 rounded"
                      />
                      {label}
                    </label>
                  ))}
                </div>

                {/* Exclusive Toggleable Symptoms (Click again to turn off) */}
                <div className="space-y-1.5 pt-1 border-t border-sky-400/15">
                  {[
                    ['typical', 'Typical chest pain'],
                    ['atypical', 'Atypical chest pain'],
                    ['nonanginal', 'Non-anginal chest pain'],
                    ['dyspnea', 'Dyspnea'],
                  ].map(([val, label]) => (
                    <label key={val} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeChestPain === val}
                        onChange={() => toggleChestPain(val)}
                        className="accent-sky-400 rounded-full cursor-pointer"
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
                    <option value={0}>0 — Asymptomatic</option>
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
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              onClick={() => setOpenSection(openSection === 'ecg' ? '' : 'ecg')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              ECG findings
              {openSection === 'ecg' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'ecg' && (
              <div className="p-3 space-y-2">
                {['Q Wave', 'St Elevation', 'St Depression', 'Tinversion'].map((col) => (
                  <label key={col} className="flex items-center justify-between gap-2 text-slate-300">
                    <span>{col}</span>
                    <input
                      type="checkbox"
                      checked={patient[col] === 1}
                      onChange={(e) => updateField(col, e.target.checked ? 1 : 0)}
                      className="accent-sky-400"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Laboratory */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              onClick={() => setOpenSection(openSection === 'lab' ? '' : 'lab')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Laboratory
              {openSection === 'lab' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'lab' && (
              <div className="p-3 grid grid-cols-2 gap-2.5">
                {['FBS', 'LDL', 'HDL', 'TG', 'Neut', 'Lymph'].map((col) => (
                  <label key={col} className="block text-slate-400">
                    {col}
                    <input
                      type="number"
                      value={patient[col]}
                      onChange={(e) => updateField(col, Number(e.target.value))}
                      className="w-full px-2 py-1 rounded glass-input"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Echocardiography */}
          <div className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              onClick={() => setOpenSection(openSection === 'echo' ? '' : 'echo')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Echocardiography
              {openSection === 'echo' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'echo' && (
              <div className="p-3 space-y-3">
                <div>
                  <label className="block text-slate-400 mb-1">Ejection Fraction (EF-TTE %)</label>
                  <input
                    type="number"
                    value={patient['EF-TTE']}
                    onChange={(e) => updateField('EF-TTE', Number(e.target.value))}
                    className="w-full px-2 py-1 rounded glass-input"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Regional Wall Motion Abnormality</label>
                  <select
                    value={patient['Region RWMA']}
                    onChange={(e) => updateField('Region RWMA', Number(e.target.value))}
                    className="w-full px-2 py-1 rounded glass-input"
                  >
                    <option value={0}>0 — Normal</option>
                    <option value={1}>1 — Mild Hypokinesia</option>
                    <option value={2}>2 — Moderate</option>
                    <option value={3}>3 — Severe</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* CENTER PANEL */}
      <section className="col-span-6 glass-panel rounded-2xl overflow-hidden">
        <CardiacMesh />
      </section>

      {/* RIGHT PANEL */}
      <aside className="col-span-3 space-y-3 overflow-y-auto">
        {/* Card 1 */}
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Overall CAD</h2>
          <div
            className={`w-full py-2 rounded-full text-center font-semibold text-sm border ${
              result.overall_cad?.is_high_risk
                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                : 'bg-sky-500/20 border-sky-400/60 text-sky-200'
            }`}
          >
            {result.overall_cad?.is_high_risk ? 'High risk' : 'Low risk'} ·{' '}
            {result.overall_cad?.probability ?? '—'}%
          </div>
          <p className="text-xs text-slate-300">
            {result.overall_cad?.automated_allowed
              ? `Automated decision allowed (${result.overall_cad?.confidence_pct ?? '—'}% confidence)`
              : 'Defer to cardiologist (borderline uncertainty)'}
          </p>
        </section>

        {/* Card 2 */}
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Vessel-specific stenosis probability</h2>
          {Object.entries(result.vessels || {}).map(([vessel, pct]) => {
            const barColor = pct >= 75 ? 'bg-rose-500' : pct >= 45 ? 'bg-amber-400' : 'bg-sky-400';
            return (
              <div
                key={vessel}
                onClick={() => setSelectedVessel(vessel)}
                className={`flex items-center gap-3 p-1 rounded cursor-pointer ${
                  selectedVessel === vessel ? 'bg-sky-400/15' : ''
                }`}
              >
                <span className="w-10 text-xs">{vessel}</span>
                <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-10 text-right text-xs">{pct}%</span>
              </div>
            );
          })}
        </section>

        {/* Card 3 */}
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Prediction safety / uncertainty</h2>
          <p className="text-[10px] text-slate-400">3-Stage Mondrian Conformal Cascade</p>
          {(result.safety || []).map((row, index) => (
            <div key={`${row.signal}-${index}`} className="flex items-center justify-between gap-2 text-xs">
              <span>{row.signal}</span>
              <span>{row.value}</span>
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
          ))}
        </section>

        {/* Card 4 */}
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Why: Overall CAD (TreeSHAP)</h2>
          <p className="text-[10px] text-slate-400">
            Bars show how much each measurement pushed the estimate up or down.
          </p>
          {(result.shap_drivers || []).slice(0, 6).map((item) => {
            const widthPct = Math.min(100, Math.abs(item.pp) * 7.5);
            const isPos = item.pp >= 0;
            return (
              <div key={item.feature} className="grid grid-cols-5 gap-2 items-center text-xs">
                <span className="col-span-2 truncate">{item.feature}</span>
                <div className="col-span-2 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isPos ? 'bg-rose-500' : 'bg-sky-400'}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
                <span
                  className={`text-right font-mono text-[11px] ${
                    isPos ? 'text-rose-300' : 'text-sky-300'
                  }`}
                >
                  {isPos ? '+' : ''}{item.pp} pp
                </span>
              </div>
            );
          })}
        </section>
      </aside>
    </main>
  );
}
