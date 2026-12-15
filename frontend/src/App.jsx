
import React, { useEffect, useState } from 'react';

import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Activity,
  UserRound,
  HeartPulse,
  LayoutDashboard,
  Pencil,
  X,
} from 'lucide-react';

import CardiacMesh from './components/CardiacMesh';

// ============================================================
// API CONFIGURATION
// ============================================================

const ENV_API = import.meta.env.VITE_API_URL?.trim();

const API_BASE = (
  ENV_API || 'https://cardiac-risk-api-e4zx.onrender.com'
)
  .replace(/\/+$/, '')
  .replace(/\/predict$/, '');

// ============================================================
// INITIAL PATIENT DATA
// ============================================================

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

  'Typical Chest Pain': 0,
  Atypical: 'N',
  Nonanginal: 'Y',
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

// ============================================================
// INITIAL RESULT STATE
// ============================================================

const INITIAL_RESULT = {
  overall_cad: {
    probability: 97,
    is_high_risk: true,
    automated_allowed: true,
    confidence_pct: 97,
  },

  vessels: {
    LAD: 93,
    LCX: 50,
    RCA: 42,
  },

  safety: [
    { signal: 'Probability', value: '97%', pass: true },
    { signal: 'Confidence', value: '97%', pass: true },
    { signal: 'Margin', value: '0.95', pass: true },
    { signal: 'Conformal set', value: '{1}', pass: true },
    { signal: 'Ensemble variance', value: '0.000', pass: true },
    { signal: 'Pairwise disagreement', value: '0.000', pass: true },
  ],

  shap_drivers: [
    { feature: 'Typical Chest Pain', value: '0', pp: -4.2 },
    { feature: 'Nonanginal', value: 'Y', pp: -2.1 },
    { feature: 'EF-TTE', value: '50', pp: 1.5 },
    { feature: 'Age', value: '58', pp: 1.4 },
    { feature: 'HTN', value: '1', pp: 1.3 },
  ],
};

const DEFAULT_VESSELS = {
  LAD: 0,
  LCX: 0,
  RCA: 0,
};

const inputClass =
  'w-full min-w-0 px-3 py-2 rounded-lg glass-input text-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-400';

const labelClass = 'block text-slate-400 mb-1';

// ============================================================
// MAIN APPLICATION
// ============================================================

export default function App() {
  const [patient, setPatient] = useState(INITIAL_PATIENT);

  const [result, setResult] = useState(INITIAL_RESULT);

  const [liveUpdate, setLiveUpdate] = useState(true);

  const [apiStatus, setApiStatus] = useState('connecting');

  const [openSection, setOpenSection] = useState('clinical');

  const [selectedVessel, setSelectedVessel] = useState(null);

  const [showBmiEditor, setShowBmiEditor] = useState(false);

  const [activeMobilePanel, setActiveMobilePanel] =
    useState('clinical');

  // ==========================================================
  // BMI CALCULATION
  // ==========================================================

  const weight = Number(patient.Weight);
  const height = Number(patient.Length);

  const bmi =
    weight > 0 && height > 0
      ? (weight / Math.pow(height / 100, 2)).toFixed(1)
      : '—';

  // ==========================================================
  // PATIENT INPUT UPDATES
  // ==========================================================

  const updateField = (key, value) => {
    setPatient((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  // ==========================================================
  // CHEST PAIN SELECTION
  // Maintains one selected symptom at a time.
  // ==========================================================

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
    const nextType =
      activeChestPain === type ? 'none' : type;

    setPatient((previous) => ({
      ...previous,

      'Typical Chest Pain':
        nextType === 'typical' ? 1 : 0,

      Atypical:
        nextType === 'atypical' ? 'Y' : 'N',

      Nonanginal:
        nextType === 'nonanginal' ? 'Y' : 'N',

      Dyspnea:
        nextType === 'dyspnea' ? 'Y' : 'N',
    }));
  };

  // ==========================================================
  // API PREDICTION
  // ==========================================================

  const runPrediction = async (payload, signal) => {
    setApiStatus('updating');

    try {
      const response = await fetch(
        `${API_BASE}/predict`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify({
            patient: payload,
          }),

          signal,
        }
      );

      if (!response.ok) {
        setApiStatus('error');
        return;
      }

      const data = await response.json();

      if (!data || typeof data !== 'object') {
        setApiStatus('error');
        return;
      }

      // Preserve previous dashboard structure if an API
      // response omits optional fields.

      setResult((previous) => ({
        ...previous,
        ...data,

        overall_cad: {
          ...previous.overall_cad,
          ...(data.overall_cad || {}),
        },

        vessels: {
          ...DEFAULT_VESSELS,
          ...(previous.vessels || {}),
          ...(data.vessels || {}),
        },

        safety: Array.isArray(data.safety)
          ? data.safety
          : previous.safety,

        shap_drivers: Array.isArray(data.shap_drivers)
          ? data.shap_drivers
          : previous.shap_drivers,
      }));

      setApiStatus('live');

    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Prediction API error:', error);
        setApiStatus('offline');
      }
    }
  };

  // ==========================================================
  // AUTOMATIC PREDICTION UPDATES
  // ==========================================================

  useEffect(() => {
    if (!liveUpdate) return undefined;

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      runPrediction(patient, controller.signal);
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [patient, liveUpdate]);

  // ==========================================================
  // SECTION TOGGLE
  // ==========================================================

  const toggleSection = (section) => {
    setOpenSection((current) =>
      current === section ? '' : section
    );
  };

  // ==========================================================
  // API STATUS
  // ==========================================================

  const statusText = {
    connecting: '● Connecting to ML engine...',
    updating: '● Calculating...',
    live: '● Live ML Engine Connected',
    offline: '● ML server unavailable',
    error: '● Prediction response error',
  }[apiStatus];

  // ==========================================================
  // REUSABLE INPUT COMPONENTS
  // ==========================================================

  const renderNumberField = (key, label, suffix = '') => (
    <div key={key}>
      <label className={labelClass}>
        {label}
        {suffix ? ` (${suffix})` : ''}
      </label>

      <input
        type="number"
        value={patient[key]}
        onChange={(event) =>
          updateField(
            key,
            event.target.value === ''
              ? ''
              : Number(event.target.value)
          )
        }
        className={inputClass}
      />
    </div>
  );

  const renderBinaryField = (key, label) => (
    <label
      key={key}
      className="flex items-center gap-2 min-h-8 text-slate-200 cursor-pointer"
    >
      <input
        type="checkbox"
        checked={patient[key] === 1}
        onChange={(event) =>
          updateField(
            key,
            event.target.checked ? 1 : 0
          )
        }
        className="accent-sky-400 rounded"
      />

      {label}
    </label>
  );

  // ==========================================================
  // NORMALIZED VESSEL VALUES
  // ==========================================================

  const vessels = {
    ...DEFAULT_VESSELS,
    ...(result?.vessels || {}),
  };

  // ==========================================================
  // APPLICATION UI
  // ==========================================================

  return (
    <main className="min-h-screen w-full lg:h-screen lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 p-2 sm:p-4 pb-24 lg:pb-4 overflow-x-hidden select-none bg-slate-950 text-white">

      {/* ================================================== */}
      {/* LEFT PANEL - PATIENT INPUTS */}
      {/* ================================================== */}

      <aside
        className={`lg:col-span-3 glass-panel rounded-2xl flex flex-col min-h-0 overflow-hidden ${
          activeMobilePanel === 'clinical'
            ? 'flex'
            : 'hidden lg:flex'
        } lg:h-full`}
      >

        {/* HEADER */}

        <div className="px-3 sm:px-4 py-3.5 border-b border-sky-400/20 flex items-center justify-between gap-2 shrink-0">

          <div className="flex items-center gap-2 min-w-0">

            <Activity className="w-5 h-5 text-sky-400 shrink-0" />

            <div className="min-w-0">

              <h1 className="font-semibold text-base tracking-tight text-white leading-tight">
                Cardiac Risk Engine
              </h1>

              <span className="text-[10px] text-sky-300/80">
                {statusText}
              </span>

            </div>

          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">

            <input
              type="checkbox"
              checked={liveUpdate}
              onChange={(event) =>
                setLiveUpdate(event.target.checked)
              }
              className="accent-sky-400 rounded"
            />

            Live update

          </label>

        </div>

        {/* PATIENT INPUT SCROLL AREA */}

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2.5 text-xs">

          {/* ============================================== */}
          {/* CLINICAL AND HISTORY */}
          {/* ============================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <button
              type="button"
              onClick={() => toggleSection('clinical')}
              className="w-full min-h-11 px-3 py-2.5 flex items-center justify-between font-medium text-slate-100 bg-sky-950/40"
            >
              <span>Clinical &amp; History</span>

              {openSection === 'clinical' ? (
                <ChevronDown className="w-4 h-4 text-sky-400" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>

            {openSection === 'clinical' && (

              <div className="p-3 space-y-3">

                {/* AGE AND SEX */}

                <div className="grid grid-cols-2 gap-2.5">

                  {renderNumberField('Age', 'Age', 'years')}

                  <div>
                    <label className={labelClass}>
                      Sex
                    </label>

                    <select
                      value={patient.Sex}
                      onChange={(event) =>
                        updateField('Sex', event.target.value)
                      }
                      className={inputClass}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>

                </div>

                {/* CLICKABLE BMI */}

                <div>

                  <label className={labelClass}>
                    Body mass index (kg/m²)
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setShowBmiEditor((previous) => !previous)
                    }
                    aria-expanded={showBmiEditor}
                    className="w-full min-h-11 px-3 py-2 rounded-lg glass-input text-sky-300 font-semibold flex items-center justify-between gap-2 hover:bg-sky-400/10 active:scale-[0.99] transition-all focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >

                    <span>
                      {bmi} kg/m²
                    </span>

                    {showBmiEditor ? (
                      <X className="w-4 h-4" />
                    ) : (
                      <Pencil className="w-4 h-4" />
                    )}

                  </button>

                  {showBmiEditor && (

                    <div className="mt-2 p-3 rounded-lg bg-slate-900/70 border border-sky-400/20 space-y-3">

                      <div className="grid grid-cols-2 gap-2">

                        <div>
                          <label className={labelClass}>
                            Weight (kg)
                          </label>

                          <input
                            type="number"
                            min="1"
                            step="0.1"
                            value={patient.Weight}
                            onChange={(event) =>
                              updateField(
                                'Weight',
                                event.target.value === ''
                                  ? ''
                                  : Number(event.target.value)
                              )
                            }
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className={labelClass}>
                            Height (cm)
                          </label>

                          <input
                            type="number"
                            min="1"
                            step="0.1"
                            value={patient.Length}
                            onChange={(event) =>
                              updateField(
                                'Length',
                                event.target.value === ''
                                  ? ''
                                  : Number(event.target.value)
                              )
                            }
                            className={inputClass}
                          />
                        </div>

                      </div>

                      <div className="flex items-center justify-between gap-2">

                        <span className="text-slate-400">
                          Calculated BMI
                        </span>

                        <span className="text-lg font-bold text-sky-300">
                          {bmi}
                        </span>

                      </div>

                      <p className="text-[10px] text-slate-400">
                        BMI is calculated automatically from weight and height.
                      </p>

                      <button
                        type="button"
                        onClick={() => setShowBmiEditor(false)}
                        className="w-full min-h-10 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30"
                      >
                        Done
                      </button>

                    </div>

                  )}

                </div>

                {/* BLOOD PRESSURE AND PULSE */}

                <div className="grid grid-cols-2 gap-2.5">

                  {renderNumberField('BP', 'Systolic BP', 'mmHg')}

                  {renderNumberField('PR', 'Pulse rate', 'bpm')}

                </div>

                {/* RISK FACTORS */}

                <div className="space-y-2 pt-1">

                  {[
                    ['DM', 'Diabetes mellitus'],
                    ['HTN', 'Hypertension'],
                    ['Current Smoker', 'Current smoker'],
                    ['EX-Smoker', 'Ex-smoker'],
                    ['FH', 'Family history of CAD'],
                    ['DLP', 'Dyslipidemia'],
                  ].map(([key, label]) =>
                    renderBinaryField(key, label)
                  )}

                </div>

                {/* CHEST PAIN AND SYMPTOMS */}

                <div className="space-y-2 pt-2 border-t border-sky-400/15">

                  {[
                    ['typical', 'Typical chest pain'],
                    ['atypical', 'Atypical chest pain'],
                    ['nonanginal', 'Non-anginal chest pain'],
                    ['dyspnea', 'Dyspnea'],
                  ].map(([value, label]) => (

                    <label
                      key={value}
                      className="flex items-center gap-2 min-h-8 text-slate-200 cursor-pointer"
                    >

                      <input
                        type="checkbox"
                        checked={activeChestPain === value}
                        onChange={() => toggleChestPain(value)}
                        className="accent-sky-400 rounded"
                      />

                      {label}

                    </label>

                  ))}

                </div>

                {/* FUNCTIONAL CLASS */}

                <div>

                  <label className={labelClass}>
                    Functional class (NYHA I–IV)
                  </label>

                  <select
                    value={patient['Function Class']}
                    onChange={(event) =>
                      updateField(
                        'Function Class',
                        Number(event.target.value)
                      )
                    }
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

          {/* ============================================== */}
          {/* ECG FINDINGS */}
          {/* ============================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <button
              type="button"
              onClick={() => toggleSection('ecg')}
              className="w-full min-h-11 px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              ECG findings

              {openSection === 'ecg' ? (
                <ChevronDown className="w-4 h-4 text-sky-400" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>

            {openSection === 'ecg' && (

              <div className="p-3 space-y-2">

                {[
                  ['Q Wave', 'Q wave'],
                  ['St Elevation', 'ST elevation'],
                  ['St Depression', 'ST depression'],
                  ['Tinversion', 'T-wave inversion'],
                ].map(([key, label]) => (

                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 min-h-9 text-slate-200"
                  >

                    <span>{label}</span>

                    <input
                      type="checkbox"
                      checked={patient[key] === 1}
                      onChange={(event) =>
                        updateField(
                          key,
                          event.target.checked ? 1 : 0
                        )
                      }
                      className="accent-sky-400 rounded"
                    />

                  </label>

                ))}

              </div>

            )}

          </section>

          {/* ============================================== */}
          {/* LABORATORY */}
          {/* ============================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <button
              type="button"
              onClick={() => toggleSection('lab')}
              className="w-full min-h-11 px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Laboratory

              {openSection === 'lab' ? (
                <ChevronDown className="w-4 h-4 text-sky-400" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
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

                    <label className={labelClass}>
                      {label} ({unit})
                    </label>

                    <input
                      type="number"
                      value={patient[key]}
                      onChange={(event) =>
                        updateField(
                          key,
                          event.target.value === ''
                            ? ''
                            : Number(event.target.value)
                        )
                      }
                      className={inputClass}
                    />

                  </div>

                ))}

              </div>

            )}

          </section>

          {/* ============================================== */}
          {/* ECHOCARDIOGRAPHY */}
          {/* ============================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <button
              type="button"
              onClick={() => toggleSection('echo')}
              className="w-full min-h-11 px-3 py-2.5 flex items-center justify-between font-medium text-slate-200"
            >
              Echocardiography

              {openSection === 'echo' ? (
                <ChevronDown className="w-4 h-4 text-sky-400" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>

            {openSection === 'echo' && (

              <div className="p-3 space-y-3">

                <div>

                  <label className={labelClass}>
                    Ejection Fraction (EF-TTE %)
                  </label>

                  <input
                    type="number"
                    value={patient['EF-TTE']}
                    onChange={(event) =>
                      updateField(
                        'EF-TTE',
                        Number(event.target.value)
                      )
                    }
                    className={inputClass}
                  />

                </div>

                <div>

                  <label className={labelClass}>
                    Regional Wall Motion Abnormality
                  </label>

                  <select
                    value={patient['Region RWMA']}
                    onChange={(event) =>
                      updateField(
                        'Region RWMA',
                        Number(event.target.value)
                      )
                    }
                    className={inputClass}
                  >
                    <option value={0}>0 — Normal</option>
                    <option value={1}>1 — Mild Hypokinesia</option>
                    <option value={2}>2 — Moderate</option>
                    <option value={3}>3 — Severe</option>
                  </select>

                </div>

                <div>

                  <label className={labelClass}>
                    Valvular heart disease
                  </label>

                  <select
                    value={patient.VHD}
                    onChange={(event) =>
                      updateField('VHD', event.target.value)
                    }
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

      {/* ================================================== */}
      {/* CENTER PANEL - 3D CARDIAC VISUALIZATION */}
      {/* ================================================== */}

      <section
        className={`lg:col-span-5 glass-panel rounded-2xl overflow-hidden relative min-h-[420px] sm:min-h-[500px] lg:min-h-0 ${
          activeMobilePanel === 'heart'
            ? 'block'
            : 'hidden lg:block'
        } lg:h-full`}
      >

        <div className="absolute top-3 sm:top-4 left-3 sm:left-4 z-10 pointer-events-none">

          <h2 className="text-sm font-semibold text-white">
            3D Cardiac Visualization
          </h2>

          <p className="text-xs text-slate-400">
            Select an artery to inspect its predicted status
          </p>

        </div>

        <div className="w-full h-full min-h-[420px]">

          {/* IMPORTANT:
              Pass vessel data and interaction callbacks.
              This prevents undefined LAD/LCX/RCA errors. */}

          <CardiacMesh
            vessels={vessels}
            pulseRate={patient.PR}
            selectedVessel={selectedVessel}
            onSelectVessel={setSelectedVessel}
          />

        </div>

        {selectedVessel && (

          <div className="absolute bottom-4 left-4 z-10 rounded-lg bg-slate-950/80 border border-sky-400/30 px-3 py-2 text-xs text-sky-300">
            Selected artery: {selectedVessel}
          </div>

        )}

      </section>

      {/* ================================================== */}
      {/* RIGHT PANEL - MODEL OUTPUTS */}
      {/* ================================================== */}

      <aside
        className={`lg:col-span-4 glass-panel rounded-2xl p-3 sm:p-4 min-w-0 overflow-y-auto overscroll-contain space-y-3 sm:space-y-4 ${
          activeMobilePanel === 'results'
            ? 'block'
            : 'hidden lg:block'
        } lg:h-full`}
      >

        {/* ================================================ */}
        {/* OVERALL CAD */}
        {/* ================================================ */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-3">

            <span className="text-sky-400 font-bold">1</span>

            <h2 className="text-sm font-semibold text-white">
              Overall CAD
            </h2>

          </div>

          <div
            className={`w-full py-2 rounded-full text-center font-semibold text-sm border ${
              result.overall_cad?.is_high_risk
                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                : 'bg-sky-500/20 border-sky-400/60 text-sky-200'
            }`}
          >

            {result.overall_cad?.is_high_risk
              ? 'High risk'
              : 'Low risk'}

            {' · '}

            {result.overall_cad?.probability ?? '—'}%

          </div>

          <p className="text-xs text-slate-300 mt-2">

            {result.overall_cad?.automated_allowed
              ? `Automated decision allowed (${result.overall_cad?.confidence_pct ?? '—'}% confidence)`
              : 'Defer to cardiologist (borderline uncertainty)'}

          </p>

          <p className="text-[10px] text-amber-300/80 mt-2">
            Prototype output only; not a clinical diagnosis or substitute for medical assessment.
          </p>

        </section>

        {/* ================================================ */}
        {/* VESSEL PROBABILITIES */}
        {/* ================================================ */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-3">

            <span className="text-sky-400 font-bold">2</span>

            <h2 className="text-sm font-semibold text-white">
              Vessel-specific stenosis probability
            </h2>

          </div>

          <div className="space-y-2">

            {Object.entries(vessels).map(
              ([vessel, probability]) => {

                const pct = Math.max(
                  0,
                  Math.min(
                    100,
                    Number(probability) || 0
                  )
                );

                const barColor =
                  pct >= 75
                    ? 'bg-rose-500'
                    : pct >= 45
                      ? 'bg-amber-400'
                      : 'bg-sky-400';

                return (

                  <button
                    type="button"
                    key={vessel}
                    onClick={() => setSelectedVessel(vessel)}
                    className={`w-full min-h-10 flex items-center gap-3 p-1.5 rounded text-left ${
                      selectedVessel === vessel
                        ? 'bg-sky-400/15'
                        : 'hover:bg-sky-400/5'
                    }`}
                  >

                    <span className="w-10 text-xs font-semibold text-slate-200">
                      {vessel}
                    </span>

                    <span className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">

                      <span
                        className={`block h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{
                          width: `${pct}%`,
                        }}
                      />

                    </span>

                    <span className="w-10 text-right text-xs text-slate-300">
                      {pct}%
                    </span>

                  </button>

                );
              }
            )}

          </div>

          {selectedVessel && (

            <p className="text-xs text-sky-300 mt-2">
              Selected artery: {selectedVessel}
            </p>

          )}

        </section>

        {/* ================================================ */}
        {/* PREDICTION SAFETY */}
        {/* ================================================ */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-1">

            <span className="text-sky-400 font-bold">3</span>

            <h2 className="text-sm font-semibold text-white">
              Prediction safety / uncertainty
            </h2>

          </div>

          <p className="text-[10px] text-slate-400 mb-3">
            3-Stage Mondrian Conformal Cascade
          </p>

          <div className="space-y-2">

            {(result.safety || []).map((row, index) => (

              <div
                key={`${row.signal}-${index}`}
                className="flex items-center justify-between gap-2 text-xs"
              >

                <span className="text-slate-300">
                  {row.signal}
                </span>

                <span className="text-slate-200 font-mono">
                  {row.value}
                </span>

                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                    row.pass
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                  }`}
                >

                  {row.pass ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <XCircle className="w-3 h-3" />
                  )}

                  {row.pass ? 'PASS' : 'DEFER'}

                </span>

              </div>

            ))}

          </div>

        </section>

        {/* ================================================ */}
        {/* TREESHAP */}
        {/* ================================================ */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-1">

            <span className="text-sky-400 font-bold">4</span>

            <h2 className="text-sm font-semibold text-white">
              Why: Overall CAD (TreeSHAP)
            </h2>

          </div>

          <p className="text-[10px] text-slate-400 mb-3">
            Bars show how much each measurement pushed the estimate up or down.
          </p>

          <div className="space-y-2">

            {(result.shap_drivers || [])
              .slice(0, 6)
              .map((item, index) => {

                const widthPct = Math.min(
                  100,
                  Math.abs(Number(item.pp) || 0) * 7.5
                );

                const isPositive =
                  Number(item.pp) >= 0;

                return (

                  <div
                    key={`${item.feature}-${index}`}
                    className="grid grid-cols-5 gap-2 items-center text-xs"
                  >

                    <span className="col-span-2 text-slate-300 truncate">
                      {item.feature}
                    </span>

                    <span className="col-span-2 h-2 bg-slate-800 rounded-full overflow-hidden">

                      <span
                        className={`block h-full rounded-full ${
                          isPositive
                            ? 'bg-rose-500'
                            : 'bg-sky-400'
                        }`}
                        style={{
                          width: `${widthPct}%`,
                        }}
                      />

                    </span>

                    <span
                      className={`text-right font-mono text-[11px] ${
                        isPositive
                          ? 'text-rose-300'
                          : 'text-sky-300'
                      }`}
                    >

                      {isPositive ? '+' : ''}
                      {Number(item.pp).toFixed(1)} pp

                    </span>

                  </div>

                );
              })}

          </div>

        </section>

      </aside>

      {/* ================================================== */}
      {/* MOBILE BOTTOM NAVIGATION */}
      {/* ================================================== */}

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] bg-slate-950/95 backdrop-blur-xl border-t border-sky-400/20">

        <div className="grid grid-cols-3 gap-2 max-w-lg mx-auto">

          {/* PATIENT */}

          <button
            type="button"
            onClick={() =>
              setActiveMobilePanel('clinical')
            }
            className={`min-h-12 flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
              activeMobilePanel === 'clinical'
                ? 'bg-sky-400/15 text-sky-300'
                : 'text-slate-400'
            }`}
          >

            <UserRound className="w-5 h-5" />

            Patient

          </button>

          {/* HEART */}

          <button
            type="button"
            onClick={() =>
              setActiveMobilePanel('heart')
            }
            className={`min-h-12 flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
              activeMobilePanel === 'heart'
                ? 'bg-sky-400/15 text-sky-300'
                : 'text-slate-400'
            }`}
          >

            <HeartPulse className="w-5 h-5" />

            3D Heart

          </button>

          {/* RESULTS */}

          <button
            type="button"
            onClick={() =>
              setActiveMobilePanel('results')
            }
            className={`min-h-12 flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
              activeMobilePanel === 'results'
                ? 'bg-sky-400/15 text-sky-300'
                : 'text-slate-400'
            }`}
          >

            <LayoutDashboard className="w-5 h-5" />

            Results

          </button>

        </div>

      </nav>

    </main>
  );
}
