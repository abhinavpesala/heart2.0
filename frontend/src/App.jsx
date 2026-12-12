import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, XCircle, Activity } from 'lucide-react';
import CardiacMesh from './components/CardiacMesh';

const ENV_API = import.meta.env.VITE_API_URL?.trim();
const API_BASE = ENV_API
  ? `${ENV_API.replace(/\/+$/, '').replace(/\/predict$/, '')}`
  : '';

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

const INITIAL_RESULT = {
  overall_cad: {
    probability: 97,
    is_high_risk: true,
    automated_allowed: true,
    confidence_pct: 97,
  },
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
};

const inputClass = 'w-full min-h-11 px-3 py-2 rounded-lg glass-input text-base sm:text-sm';
const labelClass = 'block text-slate-400 mb-1';

export default function App() {
  const [patient, setPatient] = useState(INITIAL_PATIENT);
  const [liveUpdate, setLiveUpdate] = useState(true);
  const [apiStatus, setApiStatus] = useState('connecting');
  const [openSection, setOpenSection] = useState('clinical');
  const [selectedVessel, setSelectedVessel] = useState(null);
  const [result, setResult] = useState(INITIAL_RESULT);
  // Small screens use focused panels instead of stacking the entire dashboard.
  const [mobileTab, setMobileTab] = useState('inputs');

  const bmi =
    patient.Length > 0
      ? (patient.Weight / Math.pow(patient.Length / 100, 2)).toFixed(1)
      : '—';

  const updateField = (key, value) => {
    setPatient((previous) => ({ ...previous, [key]: value }));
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
    setPatient((previous) => ({
      ...previous,
      'Typical Chest Pain': nextType === 'typical' ? 1 : 0,
      Atypical: nextType === 'atypical' ? 'Y' : 'N',
      Nonanginal: nextType === 'nonanginal' ? 'Y' : 'N',
      Dyspnea: nextType === 'dyspnea' ? 'Y' : 'N',
    }));
  };

  const runPrediction = async (payload, signal) => {
    if (!API_BASE) {
      setApiStatus('offline');
      return;
    }

    setApiStatus('updating');
    try {
      const response = await fetch(`${API_BASE}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient: payload }),
        signal,
      });

      if (!response.ok) {
        setApiStatus('error');
        return;
      }

      const data = await response.json();

      // Ignore malformed responses instead of breaking the dashboard.
      if (
        !data ||
        !data.overall_cad ||
        !data.vessels ||
        !Array.isArray(data.safety) ||
        !Array.isArray(data.shap_drivers)
      ) {
        setApiStatus('error');
        return;
      }

      setResult(data);
      setApiStatus('live');
    } catch (error) {
      if (error.name !== 'AbortError') setApiStatus('offline');
    }
  };

  useEffect(() => {
    if (!liveUpdate) return undefined;

    const controller = new AbortController();
    const timer = window.setTimeout(
      () => runPrediction(patient, controller.signal),
      300,
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [patient, liveUpdate]);

  const toggleSection = (section) => {
    setOpenSection((current) => (current === section ? '' : section));
  };

  const statusText = {
    connecting: '● Connecting to ML engine...',
    updating: '● Calculating...',
    live: '● Live ML Engine Connected',
    offline: '● ML server unavailable / API URL missing',
    error: '● Prediction response error',
  }[apiStatus];

  const renderNumberField = (key, label, suffix = '') => (
    <div key={key}>
      <label className={labelClass}>
        {label}{suffix ? ` (${suffix})` : ''}
      </label>
      <input
        type="number"
        value={patient[key]}
        onChange={(event) => updateField(key, Number(event.target.value))}
        className={inputClass}
      />
    </div>
  );

  const renderBinaryField = (key, label) => (
    <label key={key} className="flex items-center gap-2 text-slate-200 cursor-pointer">
      <input
        type="checkbox"
        checked={patient[key] === 1}
        onChange={(event) => updateField(key, event.target.checked ? 1 : 0)}
        className="accent-sky-400 rounded"
      />
      {label}
    </label>
  );

  return (
    <main className="min-h-screen w-full grid grid-cols-12 gap-3 sm:gap-4 p-2 sm:p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-4 overflow-x-hidden select-none bg-slate-950 text-white">
      {/* LEFT PANEL */}
      <aside className={`col-span-12 lg:col-span-3 glass-panel rounded-2xl flex flex-col overflow-hidden min-w-0 ${mobileTab === 'inputs' ? 'flex' : 'hidden'} lg:flex`}>
        <div className="px-4 py-3.5 border-b border-sky-400/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-sky-400" />
            <div>
              <h1 className="font-semibold text-base tracking-tight text-white leading-tight">
                Cardiac Risk Engine
              </h1>
              <span className="text-[10px] text-sky-300/80">{statusText}</span>
            </div>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={liveUpdate}
              onChange={(event) => setLiveUpdate(event.target.checked)}
              className="accent-sky-400 rounded"
            />
            Live update
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
          {/* CLINICAL & HISTORY */}
          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('clinical')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-100 bg-sky-950/40"
            >
              <span>Clinical &amp; History</span>
              {openSection === 'clinical' ? <ChevronDown className="w-4 h-4 text-sky-400" /> : <ChevronRight className="w-4 h-4" />}
            </button>

            {openSection === 'clinical' && (
              <div className="p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  {renderNumberField('Age', 'Age', 'years')}
                  <div>
                    <label className={labelClass}>Sex</label>
                    <select
                      value={patient.Sex}
                      onChange={(event) => updateField('Sex', event.target.value)}
                      className={inputClass}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {renderNumberField('Weight', 'Weight', 'kg')}
                  {renderNumberField('Length', 'Height', 'cm')}
                </div>

                <div>
                  <label className={labelClass}>Body mass index (kg/m²)</label>
                  <div className="px-2.5 py-1.5 rounded-lg glass-input text-sky-300 font-medium">
                    {bmi}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {renderNumberField('BP', 'Systolic BP', 'mmHg')}
                  {renderNumberField('PR', 'Pulse rate', 'bpm')}
                </div>

                <div className="space-y-1.5 pt-1">
                  {[
                    ['DM', 'Diabetes mellitus'],
                    ['HTN', 'Hypertension'],
                    ['Current Smoker', 'Current smoker'],
                    ['EX-Smoker', 'Ex-smoker'],
                    ['FH', 'Family history of CAD'],
                    ['DLP', 'Dyslipidemia'],
                  ].map(([key, label]) => renderBinaryField(key, label))}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-sky-400/15">
                  {[
                    ['typical', 'Typical chest pain'],
                    ['atypical', 'Atypical chest pain'],
                    ['nonanginal', 'Non-anginal chest pain'],
                    ['dyspnea', 'Dyspnea'],
                  ].map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeChestPain === value}
                        onChange={() => toggleChestPain(value)}
                        className="accent-sky-400 rounded-full cursor-pointer"
                      />
                      {label}
                    </label>
                  ))}
                </div>

                <div>
                  <label className={labelClass}>Functional class (NYHA I–IV)</label>
                  <select
                    value={patient['Function Class']}
                    onChange={(event) => updateField('Function Class', Number(event.target.value))}
                    className={inputClass}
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
          </section>

          {/* ECG */}
          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('ecg')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              ECG findings
              {openSection === 'ecg' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'ecg' && (
              <div className="p-3 space-y-2">
                {[
                  ['Q Wave', 'Q wave'],
                  ['St Elevation', 'ST elevation'],
                  ['St Depression', 'ST depression'],
                  ['Tinversion', 'T-wave inversion'],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 text-slate-300">
                    {label}
                    <input
                      type="checkbox"
                      checked={patient[key] === 1}
                      onChange={(event) => updateField(key, event.target.checked ? 1 : 0)}
                      className="accent-sky-400"
                    />
                  </label>
                ))}
              </div>
            )}
          </section>

          {/* LABORATORY */}
          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('lab')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Laboratory
              {openSection === 'lab' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'lab' && (
              <div className="p-3 grid grid-cols-2 gap-2.5">
                {[
                  ['FBS', 'Fasting blood sugar', 'mg/dL'],
                  ['LDL', 'LDL', 'mg/dL'],
                  ['HDL', 'HDL', 'mg/dL'],
                  ['TG', 'Triglycerides', 'mg/dL'],
                  ['Neut', 'Neutrophils', '%'],
                  ['Lymph', 'Lymphocytes', '%'],
                ].map(([key, label, unit]) => (
                  <div key={key}>
                    <label className={labelClass}>{label} ({unit})</label>
                    <input
                      type="number"
                      value={patient[key]}
                      onChange={(event) => updateField(key, Number(event.target.value))}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ECHOCARDIOGRAPHY */}
          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('echo')}
              className="w-full px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Echocardiography
              {openSection === 'echo' ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {openSection === 'echo' && (
              <div className="p-3 space-y-3">
                <div>
                  <label className={labelClass}>Ejection fraction (EF-TTE %)</label>
                  <input
                    type="number"
                    value={patient['EF-TTE']}
                    onChange={(event) => updateField('EF-TTE', Number(event.target.value))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Regional wall motion abnormality</label>
                  <select
                    value={patient['Region RWMA']}
                    onChange={(event) => updateField('Region RWMA', Number(event.target.value))}
                    className={inputClass}
                  >
                    <option value={0}>0 — Normal</option>
                    <option value={1}>1 — Mild hypokinesia</option>
                    <option value={2}>2 — Moderate</option>
                    <option value={3}>3 — Severe</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Valvular heart disease</label>
                  <select
                    value={patient.VHD}
                    onChange={(event) => updateField('VHD', event.target.value)}
                    className={inputClass}
                  >
                    <option value="None">None</option>
                    <option value="Mild">Mild</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Severe">Severe</option>
                  </select>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>

      {/* CENTER PANEL: 3D MODEL */}
      <section className={`col-span-12 lg:col-span-6 glass-panel rounded-2xl overflow-hidden min-h-[65vh] sm:min-h-[420px] flex flex-col min-w-0 ${mobileTab === 'model' ? 'flex' : 'hidden'} lg:flex`}>
        <div className="px-4 py-3 border-b border-sky-400/20">
          <h2 className="font-semibold text-sm">Interactive cardiac anatomy</h2>
          <p className="text-[11px] text-slate-400">
            Select a coronary artery to inspect its predicted stenosis probability.
          </p>
        </div>
        <div className="flex-1 min-h-[360px] relative">
          {/* CardiacMesh is rendered without props because its prop contract
              is not included in the supplied source file. */}
          <CardiacMesh />
        </div>
        <div className="p-3 border-t border-sky-400/20 flex flex-wrap gap-2">
          {Object.entries(result.vessels).map(([vessel, probability]) => (
            <button
              type="button"
              key={vessel}
              onClick={() => setSelectedVessel(vessel)}
              className={`px-3 py-2 rounded-lg border text-xs ${
                selectedVessel === vessel
                  ? 'border-sky-400 bg-sky-400/15 text-sky-200'
                  : 'border-slate-700 text-slate-300'
              }`}
            >
              {vessel}: {probability}%
            </button>
          ))}
        </div>
      </section>

      {/* RIGHT PANEL */}
      <aside className={`col-span-12 lg:col-span-3 space-y-3 overflow-y-visible lg:overflow-y-auto min-w-0 ${mobileTab === 'results' ? 'block' : 'hidden'} lg:block`}>
        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Overall CAD risk</h2>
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
          <p className="text-xs text-slate-400">
            {result.overall_cad?.automated_allowed
              ? `Automated decision allowed (${result.overall_cad?.confidence_pct ?? '—'}% confidence)`
              : 'Defer to cardiologist (borderline uncertainty)'}
          </p>
          <p className="text-[10px] text-amber-300/80">
            Prototype output only; not a clinical diagnosis or a substitute for medical assessment.
          </p>
        </section>

        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-sm">Vessel-specific stenosis probability</h2>
          {Object.entries(result.vessels || {}).map(([vessel, probability]) => {
            const pct = Math.max(0, Math.min(100, Number(probability) || 0));
            const barColor =
              pct >= 75 ? 'bg-rose-500' : pct >= 45 ? 'bg-amber-400' : 'bg-sky-400';

            return (
              <button
                type="button"
                key={vessel}
                onClick={() => setSelectedVessel(vessel)}
                className={`w-full flex items-center gap-3 p-2 rounded text-left ${
                  selectedVessel === vessel ? 'bg-sky-400/15' : ''
                }`}
              >
                <span className="w-10 text-xs text-slate-200">{vessel}</span>
                <span className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <span
                    className={`block h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className="w-10 text-right text-xs font-mono">{pct}%</span>
              </button>
            );
          })}
          {selectedVessel && (
            <p className="text-xs text-sky-300">
              Selected artery: {selectedVessel}
            </p>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <div>
            <h2 className="font-semibold text-sm">Prediction safety / uncertainty</h2>
            <p className="text-[10px] text-slate-400">3-Stage Mondrian Conformal Cascade</p>
          </div>
          {(result.safety || []).map((row, index) => (
            <div key={`${row.signal}-${index}`} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-300">{row.signal}</span>
              <span className="font-mono text-slate-200">{row.value}</span>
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

        <section className="glass-panel rounded-2xl p-4 space-y-3">
          <div>
            <h2 className="font-semibold text-sm">Why: Overall CAD (TreeSHAP)</h2>
            <p className="text-[10px] text-slate-400">
              Bars show how much each measurement pushed the estimate up or down.
            </p>
          </div>
          {(result.shap_drivers || []).slice(0, 6).map((item, index) => {
            const widthPct = Math.min(100, Math.abs(Number(item.pp) || 0) * 7.5);
            const isPositive = Number(item.pp) >= 0;

            return (
              <div key={`${item.feature}-${index}`} className="grid grid-cols-5 gap-2 items-center text-xs">
                <span className="col-span-2 text-slate-300 truncate" title={item.feature}>
                  {item.feature}
                </span>
                <span className="col-span-2 h-2 rounded-full bg-slate-800 overflow-hidden">
                  <span
                    className={`block h-full rounded-full ${
                      isPositive ? 'bg-rose-500' : 'bg-sky-400'
                    }`}
                    style={{ width: `${widthPct}%` }}
                  />
                </span>
                <span
                  className={`text-right font-mono text-[11px] ${
                    isPositive ? 'text-rose-300' : 'text-sky-300'
                  }`}
                >
                  {isPositive ? '+' : ''}{Number(item.pp).toFixed(1)} pp
                </span>
              </div>
            );
          })}
        </section>
      </aside>

      {/* MOBILE PANEL SWITCHER: keeps the three dashboard areas usable on phones. */}
      <nav
        aria-label="Dashboard sections"
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 gap-1 border-t border-sky-400/20 bg-slate-950/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
      >
        {[
          { id: 'inputs', label: 'Inputs', icon: '☷' },
          { id: 'model', label: '3D Model', icon: '◉' },
          { id: 'results', label: 'Results', icon: '▤' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={mobileTab === tab.id ? 'page' : undefined}
            onClick={() => setMobileTab(tab.id)}
            className={`min-h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors ${
              mobileTab === tab.id
                ? 'bg-sky-400/15 text-sky-300 border border-sky-400/40'
                : 'text-slate-400 border border-transparent hover:bg-slate-800'
            }`}
          >
            <span aria-hidden="true" className="text-base leading-none">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </nav>
    </main>
  );
}
