
import React, { useState, useEffect } from 'react';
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
  ENV_API && ENV_API !== 'https://onrender.com' && ENV_API !== 'onrender.com'
    ? ENV_API
    : 'https://cardiac-risk-api-e4zx.onrender.com'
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
// INITIAL DISPLAY RESULT
// These are demonstration values until the API responds.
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

// ============================================================
// REUSABLE INPUT STYLES
// ============================================================

const inputClass =
  'w-full min-w-0 min-h-11 px-3 py-2 rounded-lg glass-input text-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-400';

const labelClass = 'block text-slate-400 mb-1';

// ============================================================
// VITAL-SIGN VALIDATION
// ============================================================

const validateVitals = (values) => {
  const errors = {};

  const systolicBP =
    values.BP === '' || values.BP === null || values.BP === undefined
      ? NaN
      : Number(values.BP);

  const pulseRate =
    values.PR === '' || values.PR === null || values.PR === undefined
      ? NaN
      : Number(values.PR);

  if (!Number.isFinite(systolicBP)) {
    errors.BP = 'Systolic BP is required.';
  } else if (systolicBP < 50 || systolicBP > 370) {
    errors.BP = 'Enter a systolic BP between 50 and 370 mmHg.';
  }

  if (!Number.isFinite(pulseRate)) {
    errors.PR = 'Pulse rate is required.';
  } else if (pulseRate < 26 || pulseRate > 600) {
    errors.PR = 'Enter a pulse rate between 26 and 600 bpm.';
  }

  return errors;
};

// ============================================================
// MAIN APP
// ============================================================

export default function App() {
  const [patient, setPatient] = useState(INITIAL_PATIENT);

  const [liveUpdate, setLiveUpdate] = useState(true);
  const [apiStatus, setApiStatus] = useState('connecting');

  const [selectedVessel, setSelectedVessel] = useState(null);

  // Each accordion section has independent open/close state.
  const [openSections, setOpenSections] = useState(
    () => new Set(['clinical'])
  );

  // BMI editor
  const [showBmiEditor, setShowBmiEditor] = useState(false);

  // Mobile navigation
  const [activeMobilePanel, setActiveMobilePanel] = useState('clinical');

  // Prediction result
  const [result, setResult] = useState(INITIAL_RESULT);

  // Validate vital signs before any prediction can be requested.
  const vitalErrors = validateVitals(patient);
  const hasVitalErrors = Object.keys(vitalErrors).length > 0;

  // ==========================================================
  // ACCORDION HANDLER
  // ==========================================================

  const toggleSection = (section) => {
    setOpenSections((previous) => {
      const updated = new Set(previous);

      if (updated.has(section)) {
        updated.delete(section);
      } else {
        updated.add(section);
      }

      return updated;
    });
  };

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
  // PATIENT FIELD UPDATE
  // ==========================================================

  const updateField = (key, value) => {
    setPatient((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  // ==========================================================
  // API PREDICTION
  // ==========================================================

  const runPrediction = async (payload) => {
    const errors = validateVitals(payload);

    if (Object.keys(errors).length > 0) {
      setApiStatus('invalid');
      return;
    }

    setApiStatus('updating');

    try {
      const response = await fetch(`${API_BASE}/predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          patient: payload,
        }),
      });

      if (!response.ok) {
        setApiStatus('waking');
        return;
      }

      const data = await response.json();

      // Keep the UI safe if the API omits optional fields.
      setResult((previous) => ({
        ...previous,
        ...data,
        overall_cad: {
          ...previous.overall_cad,
          ...(data.overall_cad || {}),
        },
        vessels: {
          ...previous.vessels,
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
      console.error('Prediction API error:', error);
      setApiStatus('waking');
    }
  };

  // ==========================================================
  // AUTOMATIC PREDICTION UPDATE
  // ==========================================================

  useEffect(() => {
    if (!liveUpdate) return undefined;

    // Do not schedule or send a request while either vital sign is invalid.
    if (Object.keys(validateVitals(patient)).length > 0) {
      setApiStatus('invalid');
      return undefined;
    }

    const timer = setTimeout(() => {
      runPrediction(patient);
    }, 400);

    return () => clearTimeout(timer);
  }, [patient, liveUpdate]);

  // ==========================================================
  // SAFE VESSEL DATA FOR 3D COMPONENT
  // ==========================================================

  const vessels = {
    LAD: 0,
    LCX: 0,
    RCA: 0,
    ...(result?.vessels || {}),
  };

  // ==========================================================
  // SHARED ACCORDION HEADER
  // ==========================================================

  const AccordionHeader = ({ id, children }) => {
    const isOpen = openSections.has(id);

    return (
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => toggleSection(id)}
        className="w-full min-h-12 px-3 py-3 flex items-center justify-between gap-3 font-medium text-slate-100 text-left touch-manipulation active:bg-sky-400/10"
      >
        <span>{children}</span>

        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-sky-400 shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>
    );
  };

  // ==========================================================
  // MAIN LAYOUT
  // ==========================================================

  return (
    <main
      className="
        h-[100dvh]
        min-h-0
        w-full
        overflow-hidden
        grid
        grid-cols-1
        lg:grid-cols-12
        gap-3
        sm:gap-4
        p-2
        sm:p-4
        select-none
      "
    >

      {/* ====================================================== */}
      {/* LEFT PANEL - PATIENT INPUTS */}
      {/* ====================================================== */}

      <aside
        className={`
          lg:col-span-3
          glass-panel
          rounded-2xl
          flex
          flex-col
          h-full
          min-h-0
          min-w-0
          overflow-hidden
          ${
            activeMobilePanel === 'clinical'
              ? 'flex'
              : 'hidden lg:flex'
          }
        `}
      >

        {/* PANEL HEADER */}

        <div className="px-3 sm:px-4 py-3.5 border-b border-sky-400/20 flex items-center justify-between gap-2 shrink-0">

          <div className="flex items-center gap-2 min-w-0">

            <Activity className="w-5 h-5 text-sky-400 shrink-0" />

            <div className="min-w-0">

              <h1 className="font-semibold text-base tracking-tight text-white leading-tight">
                Cardiac Risk Engine
              </h1>

              <span className="text-[10px] text-sky-300/80">
                {apiStatus === 'invalid'
                  ? '● Enter valid BP and pulse to predict'
                  : apiStatus === 'live'
                  ? '● Live ML Engine Connected'
                  : apiStatus === 'updating'
                  ? '● Calculating...'
                  : '● Connecting to ML Server...'}
              </span>

            </div>

          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">

            <input
              type="checkbox"
              checked={liveUpdate}
              onChange={(event) => setLiveUpdate(event.target.checked)}
              className="accent-sky-400 rounded"
            />

            Live update

          </label>

        </div>

        {/* SCROLLABLE PATIENT INPUT AREA */}

        <div
          className="
            flex-1
            min-h-0
            overflow-y-auto
            overflow-x-hidden
            overscroll-y-contain
            touch-pan-y
            p-3
            pb-28
            space-y-2.5
            text-xs
          "
          style={{
            WebkitOverflowScrolling: 'touch',
          }}
        >

          {/* ================================================== */}
          {/* CLINICAL & HISTORY */}
          {/* ================================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <AccordionHeader id="clinical">
              Clinical &amp; History
            </AccordionHeader>

            {openSections.has('clinical') && (

              <div className="p-3 space-y-3">

                {/* AGE AND SEX */}

                <div className="grid grid-cols-2 gap-2.5">

                  <div>

                    <label className={labelClass}>
                      Age (years)
                    </label>

                    <input
                      type="number"
                      value={patient.Age}
                      onChange={(event) =>
                        updateField('Age', Number(event.target.value))
                      }
                      className={inputClass}
                    />

                  </div>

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

                {/* BMI EDITOR */}

                <div>

                  <label className={labelClass}>
                    Body mass index (kg/m²)
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowBmiEditor((value) => !value)}
                    aria-expanded={showBmiEditor}
                    className="
                      w-full
                      min-h-11
                      px-3
                      py-2
                      rounded-lg
                      glass-input
                      text-sky-300
                      font-semibold
                      flex
                      items-center
                      justify-between
                      gap-2
                      touch-manipulation
                      focus:outline-none
                      focus:ring-2
                      focus:ring-sky-400
                    "
                  >

                    <span>{bmi} kg/m²</span>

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
                        BMI is calculated from weight and height. It is not
                        automatically a trained-model input.
                      </p>

                      <button
                        type="button"
                        onClick={() => setShowBmiEditor(false)}
                        className="w-full min-h-11 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30 touch-manipulation"
                      >
                        Done
                      </button>

                    </div>

                  )}

                </div>

                {/* BP AND PULSE */}

                <div className="grid grid-cols-2 gap-2.5">

                  <div>

                    <label className={labelClass}>
                      Systolic BP (mmHg)
                    </label>

                    <input
                      type="number"
                      min="50"
                      max="370"
                      step="1"
                      required
                      inputMode="numeric"
                      aria-invalid={Boolean(vitalErrors.BP)}
                      aria-describedby={vitalErrors.BP ? 'bp-error' : undefined}
                      value={patient.BP ?? ''}
                      onChange={(event) =>
                        updateField(
                          'BP',
                          event.target.value === '' ? '' : Number(event.target.value)
                        )
                      }
                      className={`${inputClass} ${
                        vitalErrors.BP ? 'border border-rose-400 focus:ring-rose-400' : ''
                      }`}
                    />
                    {vitalErrors.BP && (
                      <p id="bp-error" role="alert" className="mt-1 text-[10px] text-rose-300">
                        {vitalErrors.BP}
                      </p>
                    )}

                  </div>

                  <div>

                    <label className={labelClass}>
                      Pulse rate (bpm)
                    </label>

                    <input
                      type="number"
                      min="26"
                      max="600"
                      step="1"
                      required
                      inputMode="numeric"
                      aria-invalid={Boolean(vitalErrors.PR)}
                      aria-describedby={vitalErrors.PR ? 'pulse-error' : undefined}
                      value={patient.PR ?? ''}
                      onChange={(event) =>
                        updateField(
                          'PR',
                          event.target.value === '' ? '' : Number(event.target.value)
                        )
                      }
                      className={`${inputClass} ${
                        vitalErrors.PR ? 'border border-rose-400 focus:ring-rose-400' : ''
                      }`}
                    />
                    {vitalErrors.PR && (
                      <p id="pulse-error" role="alert" className="mt-1 text-[10px] text-rose-300">
                        {vitalErrors.PR}
                      </p>
                    )}

                  </div>

                </div>

                {hasVitalErrors && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
                  >
                    Prediction is paused. Enter a valid systolic BP (50–370 mmHg)
                    and pulse rate (26–600 bpm) to continue.
                  </div>
                )}

                {/* RISK FACTORS */}

                <div className="space-y-2 pt-1">

                  {[
                    ['DM', 'Diabetes mellitus'],
                    ['HTN', 'Hypertension'],
                    ['Current Smoker', 'Current smoker'],
                    ['EX-Smoker', 'Ex-smoker'],
                    ['FH', 'Family history of CAD'],
                    ['DLP', 'Dyslipidemia'],
                  ].map(([key, label]) => (

                    <label
                      key={key}
                      className="flex items-center gap-2 min-h-9 text-slate-200 cursor-pointer touch-manipulation"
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
                        className="w-4 h-4 accent-sky-400 rounded"
                      />

                      {label}

                    </label>

                  ))}

                </div>

                {/* CHEST PAIN AND SYMPTOMS */}

                <div className="space-y-2 pt-2 border-t border-sky-400/15">

                  {[
                    {
                      key: 'Typical Chest Pain',
                      label: 'Typical chest pain',
                      onVal: 1,
                      offVal: 0,
                    },
                    {
                      key: 'Atypical',
                      label: 'Atypical chest pain',
                      onVal: 'Y',
                      offVal: 'N',
                    },
                    {
                      key: 'Nonanginal',
                      label: 'Non-anginal chest pain',
                      onVal: 'Y',
                      offVal: 'N',
                    },
                    {
                      key: 'Dyspnea',
                      label: 'Dyspnea',
                      onVal: 'Y',
                      offVal: 'N',
                    },
                  ].map(({ key, label, onVal, offVal }) => (

                    <label
                      key={key}
                      className="flex items-center gap-2 min-h-9 text-slate-200 cursor-pointer touch-manipulation"
                    >

                      <input
                        type="checkbox"
                        checked={patient[key] === onVal}
                        onChange={(event) =>
                          updateField(
                            key,
                            event.target.checked ? onVal : offVal
                          )
                        }
                        className="w-4 h-4 accent-sky-400 rounded"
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

          {/* ================================================== */}
          {/* ECG FINDINGS */}
          {/* ================================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <AccordionHeader id="ecg">
              ECG findings
            </AccordionHeader>

            {openSections.has('ecg') && (

              <div className="p-3 space-y-2">

                {[
                  ['Q Wave', 'Q Wave'],
                  ['St Elevation', 'ST Elevation'],
                  ['St Depression', 'ST Depression'],
                  ['Tinversion', 'T inversion'],
                ].map(([key, label]) => (

                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 min-h-11 text-slate-200 touch-manipulation"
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
                      className="w-4 h-4 accent-sky-400 rounded"
                    />

                  </label>

                ))}

              </div>

            )}

          </section>

          {/* ================================================== */}
          {/* LABORATORY */}
          {/* ================================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <AccordionHeader id="lab">
              Laboratory
            </AccordionHeader>

            {openSections.has('lab') && (

              <div className="p-3 grid grid-cols-2 gap-2">

                {['FBS', 'LDL', 'HDL', 'TG', 'Neut', 'Lymph'].map((key) => (

                  <label key={key} className="block text-slate-400">

                    {key}

                    <input
                      type="number"
                      value={patient[key]}
                      onChange={(event) =>
                        updateField(key, Number(event.target.value))
                      }
                      className={inputClass}
                    />

                  </label>

                ))}

              </div>

            )}

          </section>

          {/* ================================================== */}
          {/* ECHOCARDIOGRAPHY */}
          {/* ================================================== */}

          <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 overflow-hidden">

            <AccordionHeader id="echo">
              Echocardiography
            </AccordionHeader>

            {openSections.has('echo') && (

              <div className="p-3 space-y-3">

                <label className="block text-slate-400">

                  Ejection Fraction (EF-TTE %)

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

                </label>

                <label className="block text-slate-400">

                  Regional Wall Motion Abnormality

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

                </label>

                <label className="block text-slate-400">

                  Valvular Heart Disease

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

                </label>

              </div>

            )}

          </section>

        </div>

      </aside>

      {/* ====================================================== */}
      {/* CENTER PANEL - 3D CARDIAC VISUALIZATION */}
      {/* ====================================================== */}

      <section
        className={`
          lg:col-span-5
          glass-panel
          rounded-2xl
          overflow-hidden
          relative
          min-h-0
          min-w-0
          h-full
          ${
            activeMobilePanel === 'heart'
              ? 'block'
              : 'hidden lg:block'
          }
        `}
      >

        <div className="absolute top-3 sm:top-4 left-3 sm:left-4 z-10 pointer-events-none">

          <h2 className="text-sm font-semibold text-white">
            3D Cardiac Visualization
          </h2>

          <p className="text-xs text-slate-400">
            Select an artery to inspect its predicted status
          </p>

        </div>

        <div className="w-full h-full min-h-0">

          <CardiacMesh
            vessels={vessels}
            pulseRate={Number(patient.PR) || 70}
            selectedVessel={selectedVessel}
            onSelectVessel={setSelectedVessel}
          />

        </div>

        {selectedVessel && (

          <div className="absolute bottom-4 left-4 z-10 rounded-lg bg-slate-950/80 border border-sky-400/30 px-3 py-2 text-xs text-sky-300 pointer-events-none">
            Selected artery: {selectedVessel}
          </div>

        )}

      </section>

      {/* ====================================================== */}
      {/* RIGHT PANEL - MODEL OUTPUTS */}
      {/* ====================================================== */}

      <aside
        className={`
          lg:col-span-4
          glass-panel
          rounded-2xl
          p-3
          sm:p-4
          min-w-0
          min-h-0
          h-full
          overflow-y-auto
          overflow-x-hidden
          overscroll-y-contain
          touch-pan-y
          space-y-3
          sm:space-y-4
          pb-28
          ${
            activeMobilePanel === 'results'
              ? 'block'
              : 'hidden lg:block'
          }
        `}
        style={{
          WebkitOverflowScrolling: 'touch',
        }}
      >

        {hasVitalErrors ? (
          <section
            role="alert"
            className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-4"
          >
            <h2 className="text-sm font-semibold text-rose-200">
              Prediction unavailable
            </h2>
            <p className="mt-2 text-xs text-slate-200">
              A CAD prediction will not be requested or displayed until both
              vital signs are valid.
            </p>
            <ul className="mt-3 space-y-1 text-xs text-rose-200">
              {vitalErrors.BP && <li>• {vitalErrors.BP}</li>}
              {vitalErrors.PR && <li>• {vitalErrors.PR}</li>}
            </ul>
          </section>
        ) : (
          <>
        {/* OVERALL CAD */}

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

          <p className="text-[10px] text-slate-500 mt-2">
            Prototype output only; not a clinical diagnosis or a substitute
            for medical assessment.
          </p>

        </section>

        {/* VESSEL PROBABILITIES */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-3">

            <span className="text-sky-400 font-bold">2</span>

            <h2 className="text-sm font-semibold text-white">
              Vessel-specific stenosis probability
            </h2>

          </div>

          <div className="space-y-2">

            {Object.entries(vessels).map(([vessel, probability]) => {

              const pct = Math.max(
                0,
                Math.min(100, Number(probability) || 0)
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
                  className={`
                    w-full
                    min-h-11
                    flex
                    items-center
                    gap-3
                    p-2
                    rounded
                    text-left
                    touch-manipulation
                    ${
                      selectedVessel === vessel
                        ? 'bg-sky-400/15'
                        : 'hover:bg-sky-400/5'
                    }
                  `}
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

            })}

          </div>

          {selectedVessel && (

            <p className="text-xs text-sky-300 mt-2">
              Selected artery: {selectedVessel}
            </p>

          )}

        </section>

        {/* PREDICTION SAFETY */}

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
                  className={`
                    inline-flex
                    items-center
                    gap-1
                    px-1.5
                    py-0.5
                    rounded
                    text-[10px]
                    font-semibold
                    ${
                      row.pass
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                    }
                  `}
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

        {/* TREESHAP EXPLANATION */}

        <section className="rounded-xl border border-sky-400/20 bg-slate-950/30 p-3">

          <div className="flex items-center gap-2 mb-1">

            <span className="text-sky-400 font-bold">4</span>

            <h2 className="text-sm font-semibold text-white">
              Why: Overall CAD (TreeSHAP)
            </h2>

          </div>

          <p className="text-[10px] text-slate-400 mb-3">
            Bars show how much each measurement pushed the estimate up
            or down.
          </p>

          <div className="space-y-2">

            {(result.shap_drivers || []).slice(0, 6).map((item, index) => {

              const widthPct = Math.min(
                100,
                Math.abs(Number(item.pp) || 0) * 7.5
              );

              const isPositive = Number(item.pp) >= 0;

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
          </>
        )}

      </aside>

      {/* ====================================================== */}
      {/* MOBILE BOTTOM NAVIGATION */}
      {/* ====================================================== */}

      <nav
        className="
          lg:hidden
          fixed
          bottom-0
          left-0
          right-0
          z-[100]
          px-3
          pt-2
          pb-[max(10px,env(safe-area-inset-bottom))]
          bg-slate-950/95
          backdrop-blur-xl
          border-t
          border-sky-400/20
        "
      >

        <div className="grid grid-cols-3 gap-2 max-w-lg mx-auto">

          {/* PATIENT TAB */}

          <button
            type="button"
            onClick={() => setActiveMobilePanel('clinical')}
            aria-current={
              activeMobilePanel === 'clinical' ? 'page' : undefined
            }
            className={`
              min-h-12
              flex
              flex-col
              items-center
              justify-center
              gap-1
              rounded-xl
              text-[10px]
              font-medium
              transition-colors
              touch-manipulation
              ${
                activeMobilePanel === 'clinical'
                  ? 'bg-sky-400/15 text-sky-300'
                  : 'text-slate-400'
              }
            `}
          >

            <UserRound className="w-5 h-5" />

            Patient

          </button>

          {/* HEART TAB */}

          <button
            type="button"
            onClick={() => setActiveMobilePanel('heart')}
            aria-current={
              activeMobilePanel === 'heart' ? 'page' : undefined
            }
            className={`
              min-h-12
              flex
              flex-col
              items-center
              justify-center
              gap-1
              rounded-xl
              text-[10px]
              font-medium
              transition-colors
              touch-manipulation
              ${
                activeMobilePanel === 'heart'
                  ? 'bg-sky-400/15 text-sky-300'
                  : 'text-slate-400'
              }
            `}
          >

            <HeartPulse className="w-5 h-5" />

            3D Heart

          </button>

          {/* RESULTS TAB */}

          <button
            type="button"
            onClick={() => setActiveMobilePanel('results')}
            aria-current={
              activeMobilePanel === 'results' ? 'page' : undefined
            }
            className={`
              min-h-12
              flex
              flex-col
              items-center
              justify-center
              gap-1
              rounded-xl
              text-[10px]
              font-medium
              transition-colors
              touch-manipulation
              ${
                activeMobilePanel === 'results'
                  ? 'bg-sky-400/15 text-sky-300'
                  : 'text-slate-400'
              }
            `}
          >

            <LayoutDashboard className="w-5 h-5" />

            Results

          </button>

        </div>

      </nav>

    </main>
  );
}
