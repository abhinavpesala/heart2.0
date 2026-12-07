<img width="257" height="4748" alt="image" src="https://github.com/user-attachments/assets/84695d92-e485-42f6-bf36-1e158c60b806" />
The Cardiac Risk Engine is an end-to-end, uncertainty-aware clinical decision support system designed to predict obstructive Coronary Artery Disease (CAD) and localized coronary artery stenosis (LAD, LCX, RCA) from tabular patient records. Rather than outputting uncalibrated black-box probabilities, the architecture pairs a multi-level stacked ensemble with temperature scaling, a 3-Stage Mondrian Conformal Safety Cascade for automated cardiologist deferral, real-time TreeSHAP attribution, and an interactive HTML5 Canvas 3D cardiac visualizer.

1. System Architecture & Technology Stack

Layer	Technologies & Artifacts	Core Responsibilities
Offline Training & Audit	Python, CatBoost (GPU), Optuna, Scikit-Learn, SHAP, LIME, SciPy	Executes nested repeated cross-validation, Bayesian hyperparameter search, post-hoc calibration, conformal quantile fitting, subgroup fairness auditing, and serialization to cad_clinical_cascade_bundle.joblib.
Inference Microservice	FastAPI 0.115.0, Uvicorn 0.30.6, Pydantic 2.9.2, Pandas 2.2.2, Joblib 1.4.2	Serves /health and /predict endpoints, reconstructs engineered clinical features, evaluates the 3-stage conformal safety gate, and computes C++ TreeSHAP percentage-point drivers.
Clinical Workstation UI	React, Vite, Tailwind CSS, Lucide Icons, HTML5 Canvas	Provides real-time patient parameter entry, debounced API inference with cold-start retry polling, safety gate telemetry, and an interactive 4-view recolorable heart mesh.
Cloud Infrastructure	Render Blueprint (render.yaml), Git LFS/Tracking (.gitignore)	Deploys a Python 3.11.11 web service (cardiac-risk-api) alongside a static SPA (cardiac-risk-ui) with automated host URL injection and model artifact tracking.


2. Clinical Feature Engineering & Data Hygiene

The pipeline ingests 59 raw clinical columns spanning demographics, vital signs, comorbidities, symptom classifications, physical exam findings, resting ECG, transthoracic echocardiography, and hematological/metabolic panels.
• Data Sanitization and Leakage Prevention. The preprocessing pipeline strips string whitespace, standardizes categorical typos (Fmale to Female and mild to Mild), and drops the angiographic vessel columns (LAD, LCX, RCA) prior to training so the binary Cath target (CAD = 1, Normal = 0) is predicted strictly from non-invasive clinical inputs.
• Domain-Specific Feature Synthesis. Both the training script and backend/main.py deterministically compute five physiological indices to expand the feature space to 60 predictors (39 numeric and 21 categorical):
	• Body Mass Index (BMI). Calculated as Weight / (Length/100)².
	• Neutrophil-to-Lymphocyte Ratio (NLR). Calculated as Neut / Lymph to capture systemic vascular inflammation.
	• Atherogenic Lipid Ratio (TG_HDL_Ratio). Calculated as TG / HDL as a surrogate marker for insulin resistance and small dense LDL particles.
	• Myocardial Workload (Rate_Pressure_Product). Calculated as BP × PR to estimate myocardial oxygen demand.
	• Cumulative Ischemic ECG Score (ECG_Ischemia_Burden). Summed across Q Wave, St Elevation, St Depression, and Tinversion.

3. Nested Validation & Multi-Stage Ensemble Modeling

To prevent overfitting on small-sample clinical cohorts, the training pipeline enforces strict out-of-fold isolation across a Repeated Stratified 5-Fold Cross-Validation scheme (min_repeats = 3, max_repeats = 6) with early convergence termination when running ROC-AUC and selective accuracy deltas fall below 0.0015.
• Level-1 Gradient Boosted Trees. Within each outer training fold, a 3-fold inner StratifiedKFold drives a multivariate Optuna TPE search (20 trials) over CatBoostClassifier depth (3–6), learning rate, L2 regularization, Bernoulli subsample rate, and random strength using fold-isolated median imputation.
• Level-2 Heterogeneous Stacking. Out-of-fold CatBoost probabilities (oof_cb) are concatenated with ColumnTransformer features (SimpleImputer + StandardScaler for numerics and OneHotEncoder for categoricals) to train two diverse second-stage learners:
	• Sparse Linear Learner. An L1-regularized LogisticRegression (liblinear) tuned across \(C \in \{0.05, 0.1, 0.5, 1.0, 2.0, 5.0\}\) to eliminate noisy covariates.
	• Randomized Tree Ensemble. A depth-constrained ExtraTreesClassifier (200 estimators, max_features='sqrt') tuned across shallow depths (3–5) and leaf sizes (2–5) to capture non-linear interactions without memorization.
• Meta-Learner Fusion and Calibration. A LogisticRegressionCV meta-learner combines the three base probability streams ([cb_p, lr_p, et_p]). Out-of-fold meta-logits are calibrated via Temperature Scaling (L-BFGS-B minimizing negative log-likelihood), and the operating cutoff (decision_thresh) is selected via a composite clinical objective (\(0.45 \cdot F_{1.35} + 0.35 \cdot \text{Balanced Accuracy} + 0.20 \cdot \text{Accuracy}\)).
• Statistical and Fairness Auditing. Model superiority is verified using the Nadeau-Bengio corrected resampled t-test across ROC-AUC, PR-AUC, LogLoss, and Brier score, paired with subgroup audits stratified by Sex and Age (< 55 vs. >= 55).

4. Uncertainty Quantification & 3-Stage Mondrian Conformal Cascade

Instead of forcing automated predictions on ambiguous cases, ClinicalSafetyCascade routes borderline patients to human cardiologist review through three sequential gates:
1. Stage 1 — Peak Confidence Gate. Requires \(\max(p_1, 1 - p_1) \ge \tau_{\text{conf}}\). During training, \(\tau _{\text{conf}}\) is optimized with a 3x asymmetric clinical penalty for false negatives (missed CAD) and a minimum Negative Predictive Value constraint (NPV ≥ 0.88).
2. Stage 2 — Epistemic Ensemble Disagreement Gate. Requires the standard deviation across the three heterogeneous model families (\(\sigma([p_{\text{CB}}, p_{\text{LR}}, p_{\text{ET}}])\)) to remain below \(\tau _{\text{std}}\), flagging cases where tree and linear models diverge.
3. Stage 3 — Class-Conditional (Mondrian) Conformal Prediction. Computes separate nonconformity quantiles (q̂₀ for Normal and q̂₁ for CAD at α = 0.10) to guarantee class-specific marginal coverage. Only predictions yielding a singleton conformal set (\(\{1\}\) or \(\{0\}\), where set_size == 1) pass for safe clinical automation, whereas ambiguous sets (\(\{0, 1\}\)) trigger deferral.

5. Dual-Paradigm Explainability & Backend Inference

• Offline Hybrid SHAP-LIME Auditing. HybridShapLimeExplainer fuses exact CatBoost TreeSHAP log-odds (60% weight) with discretized LimeTabularExplainer local surrogate weights (40% weight) and flags feature-level direction agreement (AGREE vs. CONFLICT).
• Real-Time FastAPI Serving (backend/main.py). On startup, the API registers TemperatureScaler and ClinicalSafetyCascade into sys.modules["__main__"] so joblib.load() deserializes the Kaggle-trained bundle cleanly under Uvicorn. Each /predict request computes live C++ Pool ShapValues scaled into intuitive percentage-point (pp) risk shifts. It also derives vessel-specific stenosis probabilities (LAD, LCX, RCA) by combining the calibrated CAD probability with localized ischemic and wall-motion markers (Q Wave, St Depression, Tinversion, Region RWMA).

6. Interactive 3D Cardiac Visualization & Cloud Deployment

• Four-Quadrant Canvas Mesh (CardiacMesh.jsx). The center viewport slices a 4-view anatomical heart sprite (Anterior, Left Lateral, Posterior, Right Oblique) into four HTML5 canvases. A pixel-level shader loop identifies coronary artery highlights and dynamically recolors the LAD, LCX, and RCA territories based on stenosis probability (>= 75% crimson, >= 45% amber, < 45% cyan).
• Physiological Animation and Interaction. The heart stage runs a dual-peak cardiacLubDub CSS keyframe cycle whose period scales dynamically with the patient's pulse rate (60 / PR), while supporting pointer-drag 3D perspective rotation (yaw and pitch), scroll-wheel zoom, and clickable artery callout badges.
• Resilient SPA Dashboard (App.jsx & render.yaml). The React dashboard groups patient inputs into collapsible Clinical, ECG, Laboratory, and Echocardiography panels, debounces live updates (250 ms), and automatically polls /predict every 4 seconds while Render's free-tier backend wakes from cold start.







The safety pipeline in this project is a cost-sensitive, uncertainty-quantified Human-in-the-Loop (HITL) deferral system built around a 3-Stage Mondrian Conformal Cascade. Instead of forcing an automated binary diagnosis on every patient, the architecture mathematically separates high-certainty cases from borderline or out-of-distribution profiles and automatically routes ambiguous cases to a cardiologist.

1. Pre-Gate Calibration & Asymmetric Clinical Optimization

Before any safety gate is evaluated, the pipeline enforces strict probabilistic calibration and clinically weighted threshold tuning so raw model scores reflect true patient risk.
• Post-hoc temperature scaling. Out-of-fold logits from the LogisticRegressionCV meta-learner are scaled by a learned temperature parameter (T) using L-BFGS-B optimization to minimize negative log-likelihood (LogLoss). This prevents stacked tree ensembles from pushing probabilities artificially close to 0.0 or 1.0.
• Asymmetric false-negative penalty (3x cost). During ClinicalSafetyCascade.fit_thresholds(), missing an actual CAD case (y = 1, pred = 0) is penalized three times more heavily than a false alarm (y = 0, pred = 1) using a custom clinical selective accuracy formula.
• Negative Predictive Value (NPV) floor. Candidate thresholds are only eligible for full automation if they maintain an automated NPV of at least 0.88 alongside a target selective accuracy of 0.92. This ensures patients cleared as Normal carry minimal risk of silent obstructive disease.
• Bounded deferral budget. The threshold optimizer maximizes safe automation while keeping cardiologist deferral rates within a practical operational cap (max_deferral_rate = 0.15 during cross-validation).

2. The 3-Stage Mondrian Conformal Safety Cascade

Every incoming patient record must pass three sequential, orthogonal uncertainty filters in evaluate_gate() before automated decision support is permitted.

Gate Stage	Uncertainty Type	Mathematical Criterion	What It Catches
Stage 1: Peak Confidence	Aleatoric / Boundary Uncertainty	\(\max(p_1, 1 - p_1) \ge \tau_{\text{conf}}\)	Patients whose calibrated risk sits too close to the decision_thresh cutoff to call safely.
Stage 2: Ensemble Disagreement	Epistemic / Model Uncertainty	\(\text{std}([p_{\text{CB}}, p_{\text{LR}}, p_{\text{ET}}]) \le \tau_{\text{std}}\)	Cases where gradient boosted trees (CatBoost), sparse linear models (L1 Logistic Regression), and randomized trees (ExtraTrees) disagree.
Stage 3: Mondrian Conformal Set	Class-Conditional Coverage	set_size == 1 using q̂₀, q̂₁ (α = 0.10)	Class-specific ambiguity ({0, 1}) or extreme out-of-distribution anomalies ({}), guaranteeing ≥ 90% marginal coverage independently for both Normal and CAD cohorts.


Why Mondrian Conformal Prediction Matters Here

Standard conformal prediction computes a single global error quantile across all patients, which can under-cover the minority class (Normal vs. CAD). By computing separate class-conditional quantiles (q_hat_0 for Normal and q_hat_1 for CAD), the cascade guarantees statistical validity for each diagnosis independently:
• Singleton {1} or {0} (PASS). Only one diagnosis satisfies the conformal nonconformity threshold, allowing safe automated output.
• Doubleton {0, 1} (DEFER). Both CAD and Normal remain statistically plausible at the 90% confidence level, triggering mandatory cardiologist review.

3. Live API Telemetry & Clinical Dashboard Guardrails

At inference time, backend/main.py exposes 6 granular safety signals to Panel 3 of the React dashboard (App.jsx), giving clinicians full visibility into why a prediction was accepted or deferred.

UI Safety Signal	Computation in backend/main.py	Pass Condition	Clinical Purpose
Probability	Calibrated meta-learner score p₁ × 100%	Informational baseline	Displays calibrated likelihood of obstructive CAD.
Confidence	\(\max(p_1, 1 - p_1)\)	\(\ge \tau _{\text{conf}}\) (capped at 0.65 in API)	Verifies Stage 1 aleatoric certainty.
Margin	\(\vert{}p_1 - \text{decision\_thresh}\vert{}\)	≥ 0.12	Measures distance from the binary decision boundary.
Conformal set	Inclusion check against q_hat_0 and q_hat_1	set_size == 1 ({0} or {1})	Enforces Stage 3 finite-sample coverage guarantee.
Ensemble variance	\(\text{Var}([p_{\text{CB}}, p_{\text{LR}}, p_{\text{ET}}])\)	\(\text{std} \le \tau_{\text{std}}\) (floored at 0.13 in API)	Verifies Stage 2 cross-architecture consensus.
Pairwise disagreement	Mean binary vote mismatch across the 3 base models	≤ 0.34 (at least 2 of 3 models agree)	Detects split decisions between tree and linear learners.


4. Offline Auditing & Governance Safeguards

Beyond real-time gating, the training pipeline embeds three governance checks to validate safety before deployment:
• Subgroup fairness auditing. Automatically evaluates Auto_Rate, Selective_Acc, Sensitivity, and Specificity across Male, Female, Age < 55, and Age >= 55 slices to verify that deferral does not disproportionately fail on under-represented patient groups.
• SHAP–LIME explanation consensus. HybridShapLimeExplainer cross-checks global exact TreeSHAP log-odds against local LIME perturbations (60/40 blend) and flags AGREE vs. CONFLICT per feature so clinicians can spot unstable feature attributions.
• Non-autonomous UI framing. App.jsx locks automated decision badges behind result.overall_cad.automated_allowed and displays a persistent clinical disclaimer stating that outputs are prototype decision-support estimates rather than standalone diagnoses.

